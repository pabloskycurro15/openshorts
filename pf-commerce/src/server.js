// Servidor HTTP de PF COMMERCE: API para JARVIS (/agent, /v1/...) y panel de control (public/).
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACTION_TYPES, AGENT_ID, Agent, OPP_LABEL, TaskError } from './agent.js'
import { SERVICES, loadPricing } from './catalog.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { createIntegrations, integrationsStatus } from './integrations/agents.js'
import { createResearchSource } from './integrations/research.js'
import { manifest } from './manifest.js'
import { ModelRouter } from './models/router.js'
import { openapi } from './openapi.js'
import { PROPOSAL_STATUS } from './pfproposals.js'
import { NEED_SOURCES } from './proposal-doc.js'
import { pdfStatus } from './pdf.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

// Precios: servicios.json del usuario. Solo en modo demostración, y sin archivo propio, precios de EJEMPLO.
export function resolvePricing(config) {
  try {
    const own = loadPricing(config.servicesFile)
    if (own) return { pricing: own, source: 'servicios.json', error: null }
    if (config.research === 'demo') return { pricing: loadPricing(path.join(ROOT, 'fixtures/precios-ejemplo.json')), source: 'precios de EJEMPLO (demo)', error: null }
    return { pricing: null, source: null, error: null }
  } catch (e) {
    return { pricing: null, source: null, error: e.message }
  }
}

export function createAgent({ config, db, fetchImpl, modelAdapters, sleep, pricing }) {
  const integrations = createIntegrations(config, { fetchImpl })
  const research = createResearchSource(config, { fetchImpl, sleep })
  const models = new ModelRouter({ db, config, adapters: modelAdapters })
  const pr = pricing !== undefined ? { pricing, source: pricing ? 'test' : null, error: null } : resolvePricing(config)
  const agent = new Agent({ db, config, research, integrations, models, pricing: pr.pricing })
  agent.recoverInterrupted()
  agent.pricingInfo = { source: pr.source, error: pr.error, configured: Boolean(pr.pricing), example: Boolean(pr.pricing?.ejemplo) }
  return agent
}

export function createRateLimiter(limit, windowMs = 60_000, now = Date.now) {
  const hits = new Map()
  return (key) => {
    const t = now()
    let h = hits.get(key)
    if (!h || t - h.start >= windowMs) {
      if (hits.size > 10_000) for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k)
      h = { start: t, n: 0 }
      hits.set(key, h)
    }
    h.n++
    return h.n <= limit ? { ok: true } : { ok: false, retryAfter: Math.ceil((h.start + windowMs - t) / 1000) }
  }
}

const CSV_HEAD = ['id', 'negocio', 'municipio', 'sector', 'ficticio', 'estado', 'puntuacion', 'prioridad', 'servicio', 'web', 'web_estado', 'correo', 'correo_estado', 'telefono', 'telefono_estado', 'motivos_puntuacion', 'presupuesto', 'proximo_paso', 'fecha_proximo_paso', 'notas', 'fuente', 'creado', 'actualizado']
const csvRow = (r) => [r.id, r.name, r.municipality ?? '', r.sector ?? '', r.example ? 'sí' : 'no', OPP_LABEL[r.status], r.score ?? '', r.band ?? '', r.serviceName ?? '', r.web ?? '', r.webStatus, r.email ?? '', r.emailStatus, r.phone ?? '', r.phoneStatus, r.scoreReasons.join(' || '), r.budget ?? '', r.nextStep ?? '', r.nextStepAt ?? '', r.notes, r.source, r.createdAt, r.updatedAt]

export function createServer(agent, config) {
  const limiter = createRateLimiter(config.apiRateLimit ?? 240)
  const tokenOk = (req) => {
    if (!config.agentToken) return true
    const got = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''))
    const want = Buffer.from(config.agentToken)
    return got.length === want.length && crypto.timingSafeEqual(got, want)
  }
  const send = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
    const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status === 413 ? { connection: 'close' } : {}), ...extra })
    res.end(data)
  }
  async function readBody(req, max = 5_000_000) {
    let size = 0
    const chunks = []
    for await (const c of req) {
      size += c.length
      // Se termina de recibir sin guardarlo: si se corta aquí, el cliente ve un error de red en vez del 413.
      if (size > max * 4) throw new TaskError(413, 'Cuerpo demasiado grande (máx. 5 MB)')
      if (size <= max) chunks.push(c)
    }
    if (size > max) throw new TaskError(413, 'Cuerpo demasiado grande (máx. 5 MB)')
    const text = Buffer.concat(chunks).toString('utf8')
    if (!text) return {}
    let value
    try {
      // Claves que cambiarían el comportamiento del objeto ({"toString": 1}, "__proto__"…): fuera.
      value = JSON.parse(text, (k, v) => (['__proto__', 'constructor', 'prototype', 'toString', 'valueOf'].includes(k) ? undefined : v))
    } catch {
      throw new TaskError(400, 'JSON no válido')
    }
    if (value === null || typeof value !== 'object') throw new TaskError(400, 'El cuerpo debe ser un objeto JSON')
    return value
  }
  const actor = (req, b) => String(b?.actor ?? b?.requestedBy ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const O = '(opp_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), research: { id: agent.research.id, label: agent.research.label, configured: agent.research.configured() },
      pricing: agent.pricingInfo, authorizer: agent.authorizer(), integrations: await integrationsStatus(agent.integrations, { probe: q.get('probe') === '1' }),
      models: agent.models.status(), services: Object.entries(SERVICES).map(([id, s]) => ({ id, name: s.name })), actionTypes: ACTION_TYPES, statusLabels: OPP_LABEL,
      proposalStatuses: PROPOSAL_STATUS, needSources: NEED_SOURCES, pdf: pdfStatus(config),
      pricingTerms: agent.pricing?.terms ?? null, optionalItems: Object.fromEntries(Object.entries(agent.pricing?.services ?? {}).map(([id, p]) => [id, p.scope?.items ?? []])),
    })],
    ['GET', r('/v1/status/events'), (req, m, q) => ({ current: agent.currentStatus(), items: agent.statusEvents({ sinceId: Number(q.get('since')) || 0 }) })],
    ['GET', r('/v1/status/stream'), (req, m, q, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      const write = (ev) => res.write(`event: status\ndata: ${JSON.stringify(ev)}\n\n`)
      write(agent.currentStatus())
      agent.listeners.add(write)
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
      req.on('close', () => {
        clearInterval(ping)
        agent.listeners.delete(write)
      })
    }],
    ['GET', r('/v1/models'), () => agent.models.status()],

    ['POST', r('/v1/tasks'), async (req) => {
      const b = await readBody(req)
      // JARVIS: {type: 'preparar_propuesta', opportunityId, services?, taskId?} prepara una propuesta formal (PF PROPOSALS).
      if (b.type === 'preparar_propuesta') return [202, agent.proposals.createTask({ opportunityId: b.opportunityId, services: b.services, overrides: b.overrides, intro: b.intro, requestQuality: b.requestQuality, taskId: b.taskId ?? b.task_id ?? null, requestedBy: actor(req, b) })]
      return [202, agent.createTask({ request: b.request, fichas: b.fichas, requestedBy: actor(req, b) })]
    }],
    ['GET', r('/v1/tasks'), () => ({ items: agent.listTasks() })],
    ['GET', r('/v1/tasks/(task_[\\w-]+)'), (req, m) => agent.getTask(m[1])],
    ['GET', r('/v1/tasks/(task_[\\w-]+)/report'), (req, m) => agent.getTask(m[1]).report ?? (() => { throw new TaskError(409, 'El encargo aún no tiene informe') })()],
    ['POST', r('/v1/tasks/(task_[\\w-]+)/retry'), (req, m) => agent.retryTask(m[1])],

    ['GET', r('/v1/opportunities'), (req, m, q) => ({ items: agent.listOpportunities({ status: q.get('status'), service: q.get('service'), minScore: q.get('minScore'), q: q.get('q') }) })],
    ['POST', r('/v1/opportunities/import'), async (req) => {
      const b = await readBody(req)
      if (!Array.isArray(b.items)) throw new TaskError(400, 'items debe ser una lista de fichas o negocios')
      return agent.importBusinesses(b.items, actor(req, b))
    }],
    ['GET', r(`/v1/opportunities/${O}`), (req, m) => agent.getOpportunity(m[1])],
    ['DELETE', r(`/v1/opportunities/${O}`), (req, m) => agent.forget(m[1])],
    ['POST', r(`/v1/opportunities/${O}/status`), async (req, m) => {
      const b = await readBody(req)
      return agent.setStatus(m[1], b.status, actor(req, b), b.reason)
    }],
    ['POST', r(`/v1/opportunities/${O}/notes`), async (req, m) => {
      const b = await readBody(req)
      return agent.addNote(m[1], b.text, actor(req, b))
    }],
    ['PUT', r(`/v1/opportunities/${O}/next-step`), async (req, m) => agent.setNextStep(m[1], await readBody(req))],
    ['POST', r(`/v1/opportunities/${O}/rescore`), async (req, m) => {
      const b = await readBody(req)
      agent.scoreOpportunity(m[1], b.service && SERVICES[b.service] ? b.service : undefined)
      return agent.getOpportunity(m[1])
    }],
    ['POST', r(`/v1/opportunities/${O}/proposals`), async (req, m) => {
      const b = await readBody(req)
      return [201, await agent.createProposal(m[1], { useModel: b.useModel === undefined ? undefined : Boolean(b.useModel) })]
    }],
    ['POST', r(`/v1/opportunities/${O}/actions`), async (req, m) => {
      const b = await readBody(req)
      return [201, agent.requestAction(m[1], { type: b.type, detail: b.detail }, actor(req, b))]
    }],
    ['GET', r('/v1/proposals'), () => ({ items: agent.listProposals() })],
    // ---------- PF PROPOSALS ----------
    ['GET', r('/v1/formal-proposals'), (req, m, q) => ({ items: agent.proposals.list({ status: q.get('status') || undefined, q: q.get('q') || undefined }), stats: agent.proposals.stats() })],
    ['GET', r(`/v1/opportunities/${O}/needs`), (req, m) => ({ items: agent.proposals.listNeeds(m[1]) })],
    ['POST', r(`/v1/opportunities/${O}/needs`), async (req, m) => {
      const b = await readBody(req)
      return [201, { items: agent.proposals.addNeed(m[1], b, actor(req, b)) }]
    }],
    ['POST', r('/v1/needs/(need_[\\w-]+)/verify'), async (req, m) => ({ items: agent.proposals.verifyNeed(m[1], await readBody(req)) })],
    ['DELETE', r('/v1/needs/(need_[\\w-]+)'), (req, m) => ({ items: agent.proposals.deleteNeed(m[1]) })],
    ['GET', r(`/v1/opportunities/${O}/proposal/recommendation`), (req, m) => ({ items: agent.proposals.recommend(m[1]) })],
    ['POST', r(`/v1/opportunities/${O}/proposal`), async (req, m) => {
      const b = await readBody(req)
      const out = await agent.proposals.generate(m[1], b, actor(req, b))
      return [out.changed ? 201 : 200, out]
    }],
    ['GET', r(`/v1/opportunities/${O}/proposal`), (req, m, q) => agent.proposals.get(m[1], { version: q.get('version') || undefined })],
    ['GET', r(`/v1/opportunities/${O}/proposal/versions`), (req, m) => ({ items: agent.proposals.versions(m[1]) })],
    ['GET', r(`/v1/opportunities/${O}/proposal/history`), (req, m) => ({ items: agent.proposals.historyOf(m[1]) })],
    ['POST', r(`/v1/opportunities/${O}/proposal/quality`), async (req, m) => agent.proposals.requestQuality(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/opportunities/${O}/proposal/quality/refresh`), async (req, m) => agent.proposals.refreshQuality(m[1])],
    ['POST', r(`/v1/opportunities/${O}/proposal/request-approval`), async (req, m) => agent.proposals.requestApproval(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/opportunities/${O}/proposal/approve`), async (req, m) => agent.proposals.approve(m[1], await readBody(req))],
    ['POST', r(`/v1/opportunities/${O}/proposal/back-to-draft`), async (req, m) => {
      const b = await readBody(req)
      return agent.proposals.backToDraft(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/opportunities/${O}/proposal/sent`), async (req, m) => agent.proposals.markSent(m[1], await readBody(req))],
    ['POST', r(`/v1/opportunities/${O}/proposal/decision`), async (req, m) => agent.proposals.recordDecision(m[1], await readBody(req))],
    ['POST', r(`/v1/opportunities/${O}/proposal/withdraw`), async (req, m) => {
      const b = await readBody(req)
      return agent.proposals.withdraw(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/opportunities/${O}/proposal/pm-project`), async (req, m) => agent.proposals.createPmProject(m[1], await readBody(req))],
    ['GET', r(`/v1/opportunities/${O}/proposal/(export\\.(md|json|html|pdf)|deliverable)`), async (req, m, q, res) => {
      const deliverable = m[2] === 'deliverable'
      const format = deliverable ? q.get('format') || 'md' : m[3]
      const out = await agent.proposals.render(m[1], format, { version: q.get('version') || undefined, variant: q.get('variant') || 'detallada', deliverable })
      const extra = q.get('inline') === '1' ? {} : attach(out.name)
      if (out.type.startsWith('text/html')) extra['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'"
      send(res, 200, out.body, out.type, extra)
    }],
    ['GET', r('/v1/actions'), (req, m, q) => ({ items: agent.listActions({ status: q.get('status') || undefined }) })],
    ['POST', r('/v1/actions/(act_[\\w-]+)/authorize'), async (req, m) => agent.authorizeAction(m[1], (await readBody(req)).passphrase)],
    ['POST', r('/v1/actions/(act_[\\w-]+)/reject'), async (req, m) => agent.rejectAction(m[1], actor(req, await readBody(req)))],

    ['GET', r('/v1/summary/daily'), (req, m, q) => agent.dailySummary(q.get('date') || undefined)],
    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/export/opportunities.json'), (req, m, q, res) => {
      const out = { agent: AGENT_ID, exportedAt: agent.now(), note: 'Cada motivo de puntuación indica si es hecho, estimación o hipótesis.', items: agent.exportRows() }
      send(res, 200, JSON.stringify(out, null, 2), 'application/json; charset=utf-8', attach(`oportunidades-${out.exportedAt.slice(0, 10)}.json`))
    }],
    ['GET', r('/v1/export/opportunities.csv'), (req, m, q, res) => send(res, 200, toCsv(CSV_HEAD, agent.exportRows().map(csvRow)), 'text/csv; charset=utf-8', attach(`oportunidades-${agent.now().slice(0, 10)}.csv`))],
    ['GET', r('/v1/logs'), () => ({ items: agent.logs() })],
  ]

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local')
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true, agent: AGENT_ID })
      if (url.pathname === '/agent') return send(res, 200, manifest(agent))
      if (url.pathname === '/openapi.json') return send(res, 200, openapi())
      if (url.pathname.startsWith('/v1/')) {
        const rl = limiter(req.socket.remoteAddress ?? 'desconocido')
        if (!rl.ok) return send(res, 429, { error: { code: 'rate_limited', message: `Demasiadas peticiones; vuelve a intentarlo en ${rl.retryAfter} s` } }, undefined, { 'retry-after': String(rl.retryAfter) })
        if (!tokenOk(req)) return send(res, 401, { error: { code: 'unauthorized', message: 'Falta o no es válido el token (Authorization: Bearer …)' } })
        for (const [method, re, handler] of routes) {
          const m = re.exec(url.pathname)
          if (m && req.method === method) {
            const out = await handler(req, m, url.searchParams, res)
            if (res.headersSent) return
            return Array.isArray(out) ? send(res, out[0], out[1]) : send(res, 200, out)
          }
        }
        return send(res, 404, { error: { code: 'not_found', message: 'Ruta no encontrada' } })
      }
      if (req.method !== 'GET') return send(res, 405, { error: { code: 'method_not_allowed', message: 'Método no permitido' } })
      const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''))
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: { code: 'not_found', message: 'No encontrado' } })
      send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream', {
        'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      })
    } catch (e) {
      if (e instanceof TaskError) {
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked', 501: 'not_implemented', 502: 'bad_gateway' }[e.status] ?? 'bad_request'
        return send(res, e.status, { error: { code, message: e.message } })
      }
      console.error(e?.name ?? 'Error', e?.message ? String(e.message).slice(0, 200) : '')
      if (!res.headersSent) send(res, 500, { error: { code: 'internal', message: 'Error interno' } })
    }
  })
}

// Arranque directo: `npm start`
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  loadDotEnv()
  const config = loadConfig()
  if (!config.loopback && !config.agentToken) {
    console.error('AGENT_TOKEN es obligatorio cuando HOST no es local. Defínelo en .env.')
    process.exit(1)
  }
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db })
  const server = createServer(agent, config)
  server.listen(config.port, config.host, () => {
    console.log(`PF COMMERCE escuchando en http://${config.host}:${config.port}`)
    console.log(`  · Investigación: ${agent.research.label}${agent.research.configured() ? '' : ' (sin configurar)'}`)
    console.log(`  · Precios: ${agent.pricingInfo.source ?? (agent.pricingInfo.error ? `ERROR: ${agent.pricingInfo.error}` : 'sin configurar (no habrá presupuestos)')}`)
    console.log(`  · Modelos de IA: presupuesto diario ${config.models.budgetDailyUsd} USD; disponibles: ${agent.models.status().models.filter((m) => m.available).map((m) => m.id).join(', ') || 'ninguno (se usan reglas)'}`)
    console.log(`  · Autorizador: ${agent.authorizer().configured ? agent.authorizer().name : 'SIN CONFIGURAR (npm run autorizador)'}`)
    console.log(`  · PF PROPOSALS: PF QUALITY ${agent.integrations.quality.configured() ? 'conectado' : 'sin conectar'} · PF PROJECT MANAGER ${agent.integrations.projectManager.configured() ? 'conectado' : 'sin conectar'} · PDF ${pdfStatus(config).available ? 'disponible' : 'no disponible'}. No envía propuestas.`)
  })
  // Consulta de las revisiones de PF QUALITY en curso (solo GET; no hace nada si no hay revisiones pendientes).
  const qTimer = config.qualitySyncSeconds ? setInterval(() => agent.proposals.tick().catch(() => {}), config.qualitySyncSeconds * 1000) : null
  qTimer?.unref()
  const shutdown = () => {
    server.close()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
