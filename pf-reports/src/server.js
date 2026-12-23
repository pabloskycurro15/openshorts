// Servidor HTTP de PF REPORTS: API para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDemo } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, Agent, REPORT_STATUS, TASK_TYPES, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { Integrations, KNOWN_AGENTS } from './integrations/agents.js'
import { manifest } from './manifest.js'
import { openapi } from './openapi.js'
import { BASIS, ITEM_SECTIONS } from './results.js'
import { REPORT_TYPES, SECTIONS } from './templates.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, fetchImpl, sleep, now }) {
  const integrations = new Integrations(config, { fetchImpl, sleep })
  const agent = new Agent({ db, config, integrations, ...(now ? { now } : {}) })
  agent.recoverInterrupted()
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
      if (size > max * 4) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
      if (size <= max) chunks.push(c)
    }
    if (size > max) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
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
  const actor = (req, b) => String(b?.by ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const R = '(rep_[\\w-]+)'
  const P = '(prj_[\\w-]+)'
  const S = '(res_[\\w-]+)'
  const attach = (name, inline = false) => ({ 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\w.-]/g, '_')}"` })
  // El HTML exportado es un documento aparte: se sirve con CSP propia (sin scripts) y sin estilos externos.
  const HTML_CSP = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'", 'referrer-policy': 'no-referrer' }
  const exportOut = async (res, id, format, q, deliverable) => {
    const out = await agent.render(id, format, { version: q.get('version') || undefined, deliverable })
    const inline = q.get('inline') === '1' && ['html', 'pdf'].includes(format)
    send(res, 200, out.body, out.type, { ...attach(out.name, inline), ...(format === 'html' ? HTML_CSP : {}) })
  }

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, reportTypes: REPORT_TYPES, reportStatuses: REPORT_STATUS, sections: SECTIONS, itemSections: ITEM_SECTIONS, basis: BASIS, taskTypes: TASK_TYPES,
      knownAgents: Object.fromEntries(Object.entries(KNOWN_AGENTS).map(([k, v]) => [k, v.name])), authorizer: agent.authorizer(), integrations: await agent.integrations.status({ probe: q.get('probe') === '1' }),
      stats: agent.stats(), config: { timezone: config.timezone, staleDays: config.staleDays, syncMinutes: config.syncMinutes }, today: agent.today(),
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
    ['GET', r('/v1/agents'), async (req, m, q) => ({ items: await agent.integrations.status({ probe: q.get('probe') === '1' }), syncRuns: agent.syncRuns() })],
    ['GET', r('/v1/stats'), () => agent.stats()],

    // Resultados
    ['POST', r('/v1/results'), async (req) => {
      const b = await readBody(req)
      const out = agent.ingest(b, { origin: 'push', by: actor(req, b) })
      return [out.status === 'sin_cambios' ? 200 : 201, out]
    }],
    ['GET', r('/v1/results'), (req, m, q) => ({ items: agent.listResults({ project: q.get('project') || undefined, agent: q.get('agent') || undefined, unassigned: q.get('unassigned') === '1', history: q.get('history') === '1' }) })],
    ['GET', r(`/v1/results/${S}`), (req, m) => agent.getResult(m[1])],
    ['POST', r(`/v1/results/${S}/project`), async (req, m) => {
      const b = await readBody(req)
      return agent.assignResult(m[1], b.projectId ?? null, actor(req, b))
    }],
    ['POST', r('/v1/sync'), async (req) => {
      const b = await readBody(req)
      return agent.sync({ agents: Array.isArray(b.agents) ? b.agents : undefined, by: actor(req, b) })
    }],

    // Proyectos unificados
    ['GET', r('/v1/projects'), () => ({ items: agent.listProjects() })],
    ['GET', r(`/v1/projects/${P}`), (req, m) => agent.getProject(m[1])],
    ['PATCH', r(`/v1/projects/${P}`), async (req, m) => agent.renameProject(m[1], (await readBody(req)).name)],
    ['POST', r(`/v1/projects/${P}/merge`), async (req, m) => {
      const b = await readBody(req)
      return agent.mergeProjects(m[1], String(b.into ?? ''), actor(req, b))
    }],

    // Plantillas
    ['GET', r('/v1/templates'), () => ({ items: agent.listTemplates(), sections: SECTIONS, types: REPORT_TYPES })],
    ['POST', r('/v1/templates'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createTemplate(b, actor(req, b))]
    }],
    ['PUT', r('/v1/templates/(tpl_[\\w-]+)'), async (req, m) => {
      const b = await readBody(req)
      return agent.updateTemplate(m[1], b, actor(req, b))
    }],

    // Informes
    ['POST', r('/v1/reports'), async (req) => {
      const b = await readBody(req)
      const out = agent.generateReport(b, { by: actor(req, b) })
      return [out.created ? 201 : 200, out]
    }],
    ['GET', r('/v1/reports'), (req, m, q) => ({ items: agent.listReports({ type: q.get('type') || undefined, project: q.get('project') || undefined, status: q.get('status') || undefined, from: q.get('from') || undefined, to: q.get('to') || undefined, q: q.get('q') || undefined }) })],
    ['GET', r(`/v1/reports/${R}`), (req, m, q) => agent.getReport(m[1], q.get('version') ? Number(q.get('version')) : undefined)],
    ['GET', r(`/v1/reports/${R}/versions`), (req, m) => ({ items: agent.versions(m[1]) })],
    ['GET', r(`/v1/reports/${R}/history`), (req, m) => ({ items: agent.reportHistory(m[1]) })],
    ['POST', r(`/v1/reports/${R}/regenerate`), async (req, m) => agent.regenerate(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/reports/${R}/request-approval`), async (req, m) => agent.requestApproval(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/reports/${R}/approve`), async (req, m) => agent.approve(m[1], await readBody(req))],
    ['POST', r(`/v1/reports/${R}/reject`), async (req, m) => agent.reject(m[1], await readBody(req))],
    ['POST', r(`/v1/reports/${R}/archive`), async (req, m) => agent.archive(m[1], actor(req, await readBody(req)))],
    ['GET', r(`/v1/reports/${R}/export\\.(md|json|csv|html|pdf)`), (req, m, q, res) => exportOut(res, m[1], m[2], q, false)],
    // Solo versiones aprobadas por una persona. PF REPORTS no envía: quien recoge (JARVIS) decide el envío.
    ['GET', r(`/v1/reports/${R}/deliverable`), (req, m, q, res) => exportOut(res, m[1], q.get('format') || 'md', q, true)],

    // Encargos de JARVIS
    ['POST', r('/v1/tasks'), async (req) => {
      const b = await readBody(req)
      return [202, agent.createTask(b, actor(req, b))]
    }],
    ['GET', r('/v1/tasks'), () => ({ items: agent.listTasks() })],
    ['GET', r('/v1/tasks/(task_[\\w-]+)'), (req, m) => agent.getTask(m[1])],

    // Demostración y registro
    ['POST', r('/v1/demo/load'), async (req) => [201, loadDemo(agent, actor(req, await readBody(req)))]],
    ['POST', r('/v1/demo/clear'), () => agent.clearDemo()],
    ['GET', r('/v1/logs'), () => ({ items: agent.logs() })],
    ['GET', r('/v1/export/reports.csv'), (req, m, q, res) => send(res, 200, toCsv(['informe', 'tipo', 'titulo', 'proyecto', 'desde', 'hasta', 'estado', 'version', 'version_aprobada', 'aprobado_por', 'contradicciones', 'huecos', 'ficticio'], agent.listReports().map((x) => [x.id, x.typeLabel, x.title, x.project ?? '', x.period?.from ?? '', x.period?.to ?? '', x.statusLabel, x.version, x.approvedVersion ?? '', x.approvedBy ?? '', x.counts?.contradictions ?? '', x.counts?.incomplete ?? '', x.example ? 'sí' : 'no'])), 'text/csv; charset=utf-8', attach(`informes-${agent.today()}.csv`))],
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
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked', 501: 'not_available', 502: 'upstream' }[e.status] ?? 'bad_request'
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
  if (config.syncMinutes) {
    const timer = setInterval(() => agent.sync({ by: 'sincronizacion-periodica' }).catch((e) => agent.log(null, 'error', `Sincronización: ${e.message}`)), config.syncMinutes * 60_000)
    timer.unref()
  }
  server.listen(config.port, config.host, () => {
    const pdf = agent.stats().pdf
    console.log(`PF REPORTS escuchando en http://${config.host}:${config.port}`)
    console.log('  · No publica ni envía informes: una persona aprueba cada versión con su clave; JARVIS solo recoge las aprobadas')
    console.log(`  · Lee de: ${Object.keys(KNOWN_AGENTS).filter((a) => KNOWN_AGENTS[a].pull).map((a) => `${KNOWN_AGENTS[a].name} ${agent.integrations.configured(a) ? 'sí' : 'no'}`).join(' · ')}`)
    console.log(`  · Sincronización: ${config.syncMinutes ? `cada ${config.syncMinutes} min` : 'a petición (POST /v1/sync o panel)'} · PDF: ${pdf.available ? pdf.tool : 'no disponible (se ofrece HTML)'}`)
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
