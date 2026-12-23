// Servidor HTTP de PF MARKETING: API para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDemo } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, APPROVAL, AUTH_KIND, Agent, CAMPAIGN_STATUS, DRAFT_STATUS, TaskError } from './agent.js'
import { CHANNELS, OBJECTIVES } from './briefing.js'
import { DRAFT_KINDS } from './copy.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { Integrations } from './integrations/agents.js'
import { manifest } from './manifest.js'
import { ModelRouter } from './models/router.js'
import { METRICS } from './metrics.js'
import { openapi } from './openapi.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, fetchImpl, modelAdapters, sleep, now }) {
  const models = new ModelRouter({ db, config, adapters: modelAdapters, ...(now ? { now } : {}) })
  const integrations = new Integrations(config, { fetchImpl, sleep })
  return new Agent({ db, config, models, integrations, ...(now ? { now } : {}) })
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

const CAMPAIGN_CSV = ['campana', 'titulo', 'cliente', 'objetivo', 'estado', 'aprobacion', 'inicio', 'fin', 'presupuesto_eur', 'progreso_pct', 'borradores', 'borradores_aprobados', 'filas_metricas', 'kpi_cumplidos', 'kpi_total', 'kpi_por_debajo', 'proyecto_pm', 'ficticio']
const DRAFT_CSV = ['borrador', 'campana', 'fecha', 'canal', 'tipo', 'estado', 'version', 'origen', 'problemas_bloqueantes', 'texto', 'revision_pf_quality', 'aprobado_por', 'ficticio']
const CAL_CSV = ['fecha', 'campana', 'cliente', 'canal', 'formato', 'pilar', 'tema', 'estado', 'estado_borrador', 'ficticio']
const METRIC_CSV = ['campana', 'fecha', 'canal', 'metrica', 'valor', 'fuente', 'ficticio']
const draftText = (c) => [c.text, c.headline, c.primary, ...(c.headlines ?? []), ...(c.descriptions ?? []), c.subject, c.title, c.meta].filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 1000)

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
  async function readRaw(req, max = 2_500_000) {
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
  const actor = (req, b) => String(b?.by ?? b?.requestedBy ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const C = '(cmp_[\\w-]+)'
  const D = '(drf_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })
  const day = () => new Date().toISOString().slice(0, 10)
  const csvOut = (res, name, head, rows) => send(res, 200, toCsv(head, rows), 'text/csv; charset=utf-8', attach(`${name}-${day()}.csv`))
  const yn = (v) => (v ? 'sí' : 'no')

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, campaignStatuses: CAMPAIGN_STATUS, approvalStatuses: APPROVAL, draftStatuses: DRAFT_STATUS, authKinds: AUTH_KIND, objectives: OBJECTIVES, channels: CHANNELS, draftKinds: DRAFT_KINDS, metrics: METRICS,
      config: { useModels: config.models.useModels, allowWebFetch: config.allowWebFetch },
      authorizer: agent.authorizer(), integrations: await agent.integrations.status({ probe: q.get('probe') === '1' }), models: agent.models.status(),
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

    ['GET', r('/v1/clients'), () => ({ items: agent.listClients() })],
    ['POST', r('/v1/clients'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createClient(b, actor(req, b))]
    }],
    ['POST', r('/v1/clients/import-commerce'), async (req) => {
      const b = await readBody(req)
      return [201, await agent.importClientFromCommerce(b, actor(req, b))]
    }],
    ['GET', r('/v1/clients/(cli_[\\w-]+)'), (req, m) => agent.getClient(m[1])],

    ['GET', r('/v1/campaigns'), (req, m, q) => ({ items: agent.listCampaigns({ status: q.get('status') || undefined, client: q.get('client') || undefined, q: q.get('q') || undefined }) })],
    ['POST', r('/v1/campaigns'), async (req) => {
      const b = await readBody(req)
      return [201, await agent.createCampaign(b, actor(req, b))]
    }],
    ['GET', r(`/v1/campaigns/${C}`), (req, m) => agent.getCampaign(m[1])],
    ['GET', r(`/v1/campaigns/${C}/report`), (req, m) => agent.report(m[1])],
    ['GET', r(`/v1/campaigns/${C}/report.txt`), (req, m, q, res) => send(res, 200, agent.reportText(m[1]), 'text/plain; charset=utf-8', attach(`informe-${m[1].slice(4, 12)}-${day()}.txt`))],
    ['GET', r(`/v1/campaigns/${C}/results`), (req, m) => agent.results(m[1])],
    ['POST', r(`/v1/campaigns/${C}/kpis`), async (req, m) => {
      const b = await readBody(req)
      return { items: agent.setKpiTarget(m[1], b, actor(req, b)) }
    }],
    ['POST', r(`/v1/campaigns/${C}/metrics`), async (req, m) => {
      const b = await readBody(req)
      return agent.addMetrics(m[1], b.items, actor(req, b))
    }],
    ['POST', r(`/v1/campaigns/${C}/metrics/csv`), async (req, m) => agent.importMetricsCsv(m[1], await readRaw(req), actor(req))],
    ['POST', r(`/v1/campaigns/${C}/competitors`), async (req, m) => {
      const b = await readBody(req)
      return [201, { items: agent.addCompetitor(m[1], b, actor(req, b)) }]
    }],
    ['POST', r(`/v1/campaigns/${C}/competitors/web`), async (req, m) => {
      const b = await readBody(req)
      return [201, await agent.readCompetitorWeb(m[1], b, actor(req, b))]
    }],
    ['POST', r(`/v1/campaigns/${C}/ads`), async (req, m) => [201, await agent.createAdDraft(m[1], (await readBody(req)).channel)]],
    ['POST', r(`/v1/campaigns/${C}/request-approval`), async (req, m) => agent.requestCampaignApproval(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/campaigns/${C}/status`), async (req, m) => {
      const b = await readBody(req)
      return agent.setCampaignStatus(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/campaigns/${C}/pm-project`), async (req, m) => agent.createPmProject(m[1], actor(req, await readBody(req)))],

    ['GET', r('/v1/calendar'), (req, m, q) => ({ items: agent.calendar({ from: q.get('from') || undefined, to: q.get('to') || undefined, campaign: q.get('campaign') || undefined }) })],
    ['POST', r('/v1/calendar/(cal_[\\w-]+)/draft'), async (req, m) => {
      const b = await readBody(req)
      return [201, await agent.generateDraft(m[1], { by: actor(req, b), useModel: b.useModel === undefined ? undefined : Boolean(b.useModel) })]
    }],
    ['GET', r('/v1/drafts'), (req, m, q) => ({ items: agent.listDrafts({ campaign: q.get('campaign') || undefined, status: q.get('status') || undefined, channel: q.get('channel') || undefined }) })],
    ['GET', r(`/v1/drafts/${D}`), (req, m) => agent.getDraft(m[1])],
    ['PATCH', r(`/v1/drafts/${D}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateDraft(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/drafts/${D}/review`), async (req, m) => agent.submitDraftReview(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/${D}/review-result`), async (req, m) => {
      const b = await readBody(req)
      if (agent.integrations.configured('pf-quality')) throw new TaskError(409, 'PF QUALITY está conectado: el resultado llega de su revisión')
      return agent.applyReview(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/drafts/${D}/request-approval`), async (req, m) => agent.requestDraftApproval(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/${D}/published`), async (req, m) => {
      const b = await readBody(req)
      return agent.markPublished(m[1], { url: b.url, by: actor(req, b) })
    }],

    ['GET', r('/v1/handoffs'), (req, m, q) => ({ items: agent.listHandoffs({ agent: q.get('agent') || undefined, status: q.get('status') || undefined }) })],
    ['POST', r('/v1/handoffs/(hof_[\\w-]+)/complete'), async (req, m) => {
      const b = await readBody(req)
      return agent.completeHandoff(m[1], b, actor(req, b))
    }],
    ['GET', r('/v1/authorizations'), (req, m, q) => ({ items: agent.listAuthorizations({ status: q.get('status') || undefined }) })],
    ['POST', r('/v1/authorizations/(aut_[\\w-]+)/approve'), async (req, m) => agent.decideAuthorization(m[1], { ...(await readBody(req)), approve: true })],
    ['POST', r('/v1/authorizations/(aut_[\\w-]+)/reject'), async (req, m) => agent.decideAuthorization(m[1], { ...(await readBody(req)), approve: false })],

    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/export/campaigns.json'), (req, m, q, res) => send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: new Date().toISOString(), items: agent.exportCampaigns() }, null, 2), 'application/json; charset=utf-8', attach(`campanas-${day()}.json`))],
    ['GET', r('/v1/export/campaigns.csv'), (req, m, q, res) => csvOut(res, 'campanas', CAMPAIGN_CSV, agent.listCampaigns().map((c) => [c.id, c.title, c.clientName, c.objectiveLabel, c.statusLabel, c.approvalLabel, c.startDate, c.endDate, c.budgetEur ?? '', c.progress, c.draftsTotal, c.draftsApproved, c.metricsRows, c.kpisMet, c.kpisTotal, c.kpisBehind, c.pmProjectId ?? '', yn(c.example)]))],
    ['GET', r('/v1/export/drafts.csv'), (req, m, q, res) => csvOut(res, 'borradores', DRAFT_CSV, agent.listDrafts().map((d) => [d.id, d.campaignTitle, d.date ?? '', d.channelName, d.kindLabel, d.statusLabel, d.version, d.origin, d.checks.blocking, draftText(d.content), d.review?.decision ?? '', d.approvedBy ?? '', yn(d.example)]))],
    ['GET', r('/v1/export/calendar.csv'), (req, m, q, res) => csvOut(res, 'calendario', CAL_CSV, agent.calendar({ from: '0000-01-01' }).map((i) => [i.date, i.campaignTitle, i.clientName, i.channelName, i.format, i.pillar, i.topic, i.status, i.draftStatus ? DRAFT_STATUS[i.draftStatus] : '', yn(i.example)]))],
    ['GET', r('/v1/export/metrics.csv'), (req, m, q, res) => csvOut(res, 'metricas', METRIC_CSV, agent.exportMetrics().map((x) => [x.campaign_title, x.date, x.channel, x.metric, x.value, x.source, yn(x.example)]))],
    ['POST', r('/v1/demo/load'), async () => {
      const out = await agent.loadDemo(loadDemo)
      return { loaded: out.length, note: 'Clientes y campañas FICTICIOS ([DEMO]); sus métricas son inventadas para la demostración y están marcadas como tales.', campaigns: out.map((c) => ({ id: c.id, title: c.title })) }
    }],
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
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 422: 'not_allowed', 429: 'locked', 502: 'upstream' }[e.status] ?? 'bad_request'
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
  let agent
  try {
    agent = createAgent({ config, db })
  } catch (e) {
    console.error(`Configuración no válida: ${e.message}`)
    process.exit(1)
  }
  const server = createServer(agent, config)
  // Seguimiento periódico de las revisiones de PF QUALITY.
  const timer = setInterval(() => agent.tick().catch((e) => agent.log(null, 'error', `Seguimiento: ${e.message}`)), config.syncSeconds * 1000)
  timer.unref()
  server.listen(config.port, config.host, () => {
    const st = agent.models.status()
    console.log(`PF MARKETING escuchando en http://${config.host}:${config.port}`)
    console.log(`  · Textos: ${config.models.useModels ? `plantillas + modelo (${st.models.filter((m) => m.available).map((m) => m.id).join(', ') || 'ninguno disponible'})` : 'solo plantillas (USE_MODELS=false)'}`)
    console.log(`  · PF QUALITY: ${agent.integrations.configured('pf-quality') ? 'conectado' : 'no conectado (QUALITY_URL)'} · PF PROJECT MANAGER: ${agent.integrations.configured('pf-project-manager') ? 'conectado' : 'no'} · PF COMMERCE: ${agent.integrations.configured('pf-commerce') ? 'conectado' : 'no'} · JARVIS: ${agent.integrations.configured('jarvis') ? 'conectado' : 'no (encargos en GET /v1/handoffs)'}`)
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
