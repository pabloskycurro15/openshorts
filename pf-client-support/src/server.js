// Servidor HTTP de PF CLIENT SUPPORT: API para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDemo } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, Agent, DRAFT_STATUS, PROJECT_STATUS, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { ASSIGNABLE_AGENTS, Integrations } from './integrations/agents.js'
import { manifest } from './manifest.js'
import { ModelRouter } from './models/router.js'
import { openapi } from './openapi.js'
import { CATEGORIES, CHANNELS, PRIORITIES, STATUSES } from './rules.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, fetchImpl, sleep, now, modelAdapters }) {
  const integrations = new Integrations(config, { fetchImpl, sleep })
  const models = new ModelRouter({ db, config, adapters: modelAdapters, ...(now ? { now } : {}) })
  return new Agent({ db, config, integrations, models, ...(now ? { now } : {}) })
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
  async function readRaw(req, max = 5_000_000) {
    let size = 0
    const chunks = []
    for await (const c of req) {
      size += c.length
      // Se termina de recibir sin guardarlo: si se corta aquí, el cliente ve un error de red en vez del 413.
      if (size > max * 4) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
      if (size <= max) chunks.push(c)
    }
    if (size > max) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
    return Buffer.concat(chunks).toString('utf8')
  }
  async function readBody(req) {
    const text = await readRaw(req)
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
  const actor = (req, b) => String(b?.by ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const T = '(tkt_[\\w-]+)'
  const D = '(drf_[\\w-]+)'
  const C = '(cli_[\\w-]+)'
  const P = '(prj_[\\w-]+)'
  const K = '(doc_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })
  const day = () => new Date().toISOString().slice(0, 10)
  const csvOut = (res, name, head, rows) => send(res, 200, toCsv(head, rows), 'text/csv; charset=utf-8', attach(`${name}-${day()}.csv`))
  const yn = (v) => (v ? 'sí' : 'no')
  const tf = (q) => ({ client: q.get('client') || undefined, status: q.get('status') || undefined, priority: q.get('priority') || undefined, category: q.get('category') || undefined, assignee: q.get('assignee') || undefined, q: q.get('q') || undefined, open: q.get('open') === '1' })

  const TK_CSV = ['consulta', 'fecha', 'cliente', 'proyecto', 'asunto', 'canal', 'categoria', 'categoria_automatica', 'prioridad', 'prioridad_automatica', 'estado', 'responsable', 'datos_que_faltan', 'repetida_de', 'primera_respuesta', 'horas_primera_respuesta', 'resuelta', 'horas_resolucion', 'resolucion', 'ficticio']
  const h = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','))

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, categories: CATEGORIES, priorities: PRIORITIES, statuses: STATUSES, channels: CHANNELS, draftStatuses: DRAFT_STATUS, projectStatuses: PROJECT_STATUS,
      assignableAgents: ASSIGNABLE_AGENTS, authorizer: agent.authorizer(), integrations: await agent.integrations.status({ probe: q.get('probe') === '1' }), models: agent.models.status(),
      config: { useModels: config.models.useModels, signature: config.signature, targets: config.targets },
    })],
    ['GET', r('/v1/status/events'), (req, m, q) => ({ current: agent.currentStatus(), items: agent.statusEvents({ sinceId: Number(q.get('since')) || 0 }) })],
    ['GET', r('/v1/status/stream'), (req, m, q, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' })
      const sendEv = (ev) => res.write(`event: status\ndata: ${JSON.stringify(ev)}\n\n`)
      sendEv(agent.currentStatus())
      agent.listeners.add(sendEv)
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
      req.on('close', () => {
        clearInterval(ping)
        agent.listeners.delete(sendEv)
      })
    }],
    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/summary.txt'), (req, m, q, res) => send(res, 200, agent.summaryText(), 'text/plain; charset=utf-8')],
    ['GET', r('/v1/doc-suggestions'), () => ({ items: agent.docSuggestions() })],

    ['GET', r('/v1/clients'), () => ({ items: agent.listClients() })],
    ['POST', r('/v1/clients'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createClient(b, actor(req, b))]
    }],
    ['GET', r(`/v1/clients/${C}`), (req, m) => agent.getClient(m[1])],
    ['PATCH', r(`/v1/clients/${C}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateClient(m[1], b, actor(req, b))
    }],
    ['GET', r(`/v1/clients/${C}/export.json`), (req, m, q, res) => send(res, 200, JSON.stringify(agent.exportClient(m[1]), null, 2), 'application/json; charset=utf-8', attach(`cliente-${m[1].slice(4, 12)}-${day()}.json`))],

    ['GET', r('/v1/projects'), (req, m, q) => ({ items: agent.listProjects({ client: q.get('client') || undefined }) })],
    ['POST', r('/v1/projects'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createProject(b, actor(req, b))]
    }],
    ['POST', r('/v1/projects/import-pm'), async (req) => agent.importFromPm(actor(req, await readBody(req)))],
    ['PATCH', r(`/v1/projects/${P}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateProject(m[1], b, actor(req, b))
    }],

    ['GET', r('/v1/docs'), (req, m, q) => ({ items: agent.listDocs({ client: q.get('client') || undefined, project: q.get('project') || undefined, authorized: q.get('authorized') === null ? undefined : q.get('authorized') === '1' }) })],
    ['POST', r('/v1/docs'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createDoc(b, actor(req, b))]
    }],
    ['GET', r(`/v1/docs/${K}`), (req, m) => agent.getDoc(m[1])],
    ['PATCH', r(`/v1/docs/${K}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateDoc(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/docs/${K}/authorize`), async (req, m) => agent.authorizeDoc(m[1], await readBody(req))],

    ['GET', r('/v1/tickets'), (req, m, q) => ({ items: agent.listTickets(tf(q)) })],
    ['POST', r('/v1/tickets'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createTicket(b, actor(req, b))]
    }],
    ['GET', r(`/v1/tickets/${T}`), (req, m) => agent.getTicket(m[1])],
    ['PATCH', r(`/v1/tickets/${T}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateTicket(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/status`), async (req, m) => {
      const b = await readBody(req)
      return agent.setStatus(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/assign`), async (req, m) => {
      const b = await readBody(req)
      return agent.assign(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/messages`), async (req, m) => {
      const b = await readBody(req)
      return agent.addClientMessage(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/notes`), async (req, m) => {
      const b = await readBody(req)
      return agent.addNote(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/updates`), async (req, m) => {
      const b = await readBody(req)
      return agent.addUpdate(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tickets/${T}/draft`), async (req, m) => {
      const b = await readBody(req)
      return [201, await agent.prepareDraft(m[1], { useModel: b.useModel, by: actor(req, b) })]
    }],
    ['GET', r('/v1/assignments'), (req, m, q) => ({ items: agent.assignments({ assignee: q.get('assignee') || undefined }) })],

    ['GET', r('/v1/drafts'), (req, m, q) => ({ items: agent.listDrafts({ status: q.get('status') || undefined, client: q.get('client') || undefined }) })],
    ['GET', r('/v1/outbox'), () => ({ items: agent.outbox() })],
    ['GET', r(`/v1/drafts/${D}`), (req, m) => agent.getDraft(m[1])],
    ['PATCH', r(`/v1/drafts/${D}`), async (req, m) => {
      const b = await readBody(req)
      return agent.editDraft(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/drafts/${D}/request-approval`), async (req, m) => agent.requestApproval(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/${D}/writer`), async (req, m) => {
      const b = await readBody(req)
      return agent.emailWithWriter(m[1], { useModel: b.useModel === true, by: actor(req, b) })
    }],
    ['POST', r(`/v1/drafts/${D}/quality`), async (req, m) => agent.submitQuality(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/${D}/approve`), async (req, m) => agent.approveDraft(m[1], await readBody(req))],
    ['POST', r(`/v1/drafts/${D}/reject`), async (req, m) => agent.rejectDraft(m[1], await readBody(req))],
    ['POST', r(`/v1/drafts/${D}/discard`), async (req, m) => agent.discardDraft(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/${D}/sent`), async (req, m) => {
      const b = await readBody(req)
      return agent.markSent(m[1], b, actor(req, b))
    }],

    ['GET', r('/v1/models'), () => agent.models.status()],
    ['GET', r('/v1/export/all.json'), (req, m, q, res) => send(res, 200, JSON.stringify(agent.exportAll(), null, 2), 'application/json; charset=utf-8', attach(`pf-client-support-${day()}.json`))],
    ['GET', r('/v1/export/tickets.json'), (req, m, q, res) => send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: new Date().toISOString(), items: agent.listTickets(tf(q)) }, null, 2), 'application/json; charset=utf-8', attach(`consultas-${day()}.json`))],
    ['GET', r('/v1/export/tickets.csv'), (req, m, q, res) => csvOut(res, 'consultas', TK_CSV, agent.listTickets(tf(q)).map((t) => [t.id, t.createdAt, t.clientName, t.projectName ?? '', t.subject, t.channelLabel, t.categoryLabel, CATEGORIES[t.categoryAuto], t.priorityLabel, PRIORITIES[t.priorityAuto], t.statusLabel, t.assigneeLabel ?? '', t.missing.map((x) => x.code).join(' '), t.similarTo ?? '', t.firstResponseAt ?? '', h(t.firstResponseHours), t.resolvedAt ?? '', h(t.resolutionHours), t.resolution ?? '', yn(t.example)]))],
    ['GET', r('/v1/export/drafts.json'), (req, m, q, res) => send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: new Date().toISOString(), items: agent.listDrafts({ client: q.get('client') || undefined }) }, null, 2), 'application/json; charset=utf-8', attach(`borradores-${day()}.json`))],
    ['POST', r('/v1/demo/load'), async () => agent.loadDemo(loadDemo)],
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
        'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      })
    } catch (e) {
      if (e instanceof TaskError) {
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked', 502: 'upstream' }[e.status] ?? 'bad_request'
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
  let config
  try {
    config = loadConfig()
  } catch (e) {
    console.error(`Configuración no válida: ${e.message}`)
    process.exit(1)
  }
  if (!config.loopback && !config.agentToken) {
    console.error('AGENT_TOKEN es obligatorio cuando HOST no es local. Defínelo en .env.')
    process.exit(1)
  }
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db })
  const server = createServer(agent, config)
  const timer = setInterval(() => agent.tick().catch((e) => agent.log(null, 'error', `Revisión de PF QUALITY: ${e.message}`)), config.syncSeconds * 1000)
  timer.unref()
  server.listen(config.port, config.host, () => {
    console.log(`PF CLIENT SUPPORT escuchando en http://${config.host}:${config.port}`)
    console.log('  · No envía respuestas: cada una la aprueba una persona con su clave y la envía ella misma')
    console.log(`  · Redacción: ${config.models.useModels ? 'modelos de IA activados (con presupuesto y controles) y plantilla de respaldo' : 'plantillas deterministas (USE_MODELS=0)'}`)
    console.log(`  · PF PROJECT MANAGER: ${agent.integrations.configured('pf-project-manager') ? 'conectado' : 'no'} · PF QUALITY: ${agent.integrations.configured('pf-quality') ? 'conectado' : 'no'} · JARVIS: ${agent.integrations.configured('jarvis') ? 'conectado' : 'no'}`)
    console.log(`  · Persona responsable: ${agent.authorizer().configured ? agent.authorizer().name : 'SIN CONFIGURAR (npm run autorizador)'}`)
  })
  const shutdown = () => {
    server.close()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
