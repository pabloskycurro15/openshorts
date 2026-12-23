// Servidor HTTP de PF PROJECT MANAGER: API para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDemo } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, Agent, HEALTH, PRIORITIES, PROJECT_STATUS, TASK_STATUS, TaskError } from './agent.js'
import { AGENTS, CAPABILITIES } from './catalog.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { Integrations } from './integrations/agents.js'
import { manifest } from './manifest.js'
import { ModelRouter } from './models/router.js'
import { openapi } from './openapi.js'
import { PROJECT_TYPES } from './planner.js'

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

const PROJECT_CSV = ['proyecto', 'titulo', 'tipo', 'estado', 'salud', 'progreso_pct', 'prioridad', 'inicio', 'fecha_limite', 'fin_previsto', 'presupuesto_eur', 'coste_estimado_eur', 'partidas_sin_tarifa', 'coste_real_eur', 'tareas', 'tareas_terminadas', 'bloqueadas', 'aprobado_pf_quality', 'ficticio']
const TASK_CSV = ['tarea', 'proyecto', 'titulo', 'agente', 'estado', 'prioridad', 'horas_estimadas', 'inicio_previsto', 'fin_previsto', 'fecha_limite', 'ruta_critica', 'retrasada', 'intentos', 'bloqueo', 'horas_reales', 'coste_real_eur', 'ficticio']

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
  async function readBody(req, max = 2_500_000) {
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
  const actor = (req, b) => String(b?.by ?? b?.requestedBy ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const P = '(prj_[\\w-]+)'
  const T = '(tsk_[\\w-]+)'
  const A = '(aut_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })
  const day = () => new Date().toISOString().slice(0, 10)

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, taskStatuses: TASK_STATUS, projectStatuses: PROJECT_STATUS, health: HEALTH, priorities: PRIORITIES, projectTypes: PROJECT_TYPES, capabilities: CAPABILITIES,
      config: { hoursPerDay: config.hoursPerDay, maxAttempts: config.maxAttempts, maxReviewRounds: config.maxReviewRounds, defaultBudgetEur: config.defaultBudgetEur, maxActivePerAgent: config.maxActivePerAgent, planner: config.models.planner, ratesConfigured: agent.rates.configured },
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
    ['GET', r('/v1/agents'), () => ({ items: agent.agentsView() })],

    ['POST', r('/v1/projects'), async (req) => {
      const b = await readBody(req)
      return [201, await agent.createProject(b, actor(req, b))]
    }],
    ['GET', r('/v1/projects'), (req, m, q) => ({ items: agent.listProjects({ status: q.get('status') || undefined, health: q.get('health') || undefined, q: q.get('q') || undefined }) })],
    ['GET', r(`/v1/projects/${P}`), (req, m) => agent.getProject(m[1])],
    ['GET', r(`/v1/projects/${P}/report`), (req, m) => agent.report(m[1])],
    ['POST', r(`/v1/projects/${P}/decisions`), async (req, m) => {
      const b = await readBody(req)
      return [201, { items: agent.addDecision(m[1], { ...b, by: actor(req, b) }) }]
    }],
    ['POST', r(`/v1/projects/${P}/scope`), async (req, m) => {
      const b = await readBody(req)
      return agent.changeScope(m[1], { ...b, by: actor(req, b) })
    }],
    ['POST', r(`/v1/projects/${P}/budget`), async (req, m) => agent.setBudget(m[1], await readBody(req))],
    ['POST', r(`/v1/projects/${P}/close`), async (req, m) => agent.closeProject(m[1], await readBody(req))],

    ['GET', r('/v1/tasks'), (req, m, q) => ({ items: agent.listTasks({ project: q.get('project') || undefined, agent: q.get('agent') || undefined, status: q.get('status') || undefined, open: q.get('open') === '1' }) })],
    ['GET', r(`/v1/tasks/${T}`), (req, m) => agent.getTask(m[1])],
    ['POST', r(`/v1/tasks/${T}/report`), async (req, m) => {
      const b = await readBody(req)
      return agent.reportTask(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/tasks/${T}/retry`), async (req, m) => agent.retryTask(m[1], await readBody(req))],
    ['POST', r(`/v1/tasks/${T}/reassign`), async (req, m) => {
      const b = await readBody(req)
      return agent.reassignTask(m[1], { ...b, by: actor(req, b) })
    }],
    ['POST', r(`/v1/tasks/${T}/update`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateTask(m[1], b, actor(req, b))
    }],
    ['GET', r('/v1/assignments'), (req, m, q) => ({ items: agent.assignments({ agent: q.get('agent') || undefined }) })],
    ['GET', r('/v1/calendar'), (req, m, q) => ({ items: agent.calendar({ from: q.get('from') || undefined, to: q.get('to') || undefined }) })],

    ['GET', r('/v1/authorizations'), (req, m, q) => ({ items: agent.listAuthorizations({ status: q.get('status') || undefined }) })],
    ['POST', r(`/v1/authorizations/${A}/approve`), async (req, m) => agent.decideAuthorization(m[1], { ...(await readBody(req)), approve: true })],
    ['POST', r(`/v1/authorizations/${A}/reject`), async (req, m) => agent.decideAuthorization(m[1], { ...(await readBody(req)), approve: false })],

    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/export/projects.json'), (req, m, q, res) => send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: new Date().toISOString(), items: agent.exportProjects() }, null, 2), 'application/json; charset=utf-8', attach(`proyectos-${day()}.json`))],
    ['GET', r('/v1/export/projects.csv'), (req, m, q, res) => send(res, 200, toCsv(PROJECT_CSV, agent.listProjects().map((p) => [p.id, p.title, p.typeLabel, p.statusLabel, p.healthLabel, p.progress, p.priority, p.startDate, p.deadline ?? '', p.projectedEnd ?? '', p.budgetEur ?? '', p.costs.estimatedEur, p.costs.unknownItems, p.costs.actualEur, p.tasksTotal, p.tasksDone, p.blocked, p.qualityApproved ? 'sí' : 'no', p.example ? 'sí' : 'no'])), 'text/csv; charset=utf-8', attach(`proyectos-${day()}.csv`))],
    ['GET', r('/v1/export/tasks.csv'), (req, m, q, res) => send(res, 200, toCsv(TASK_CSV, agent.listTasks().map((t) => [t.id, t.projectTitle, t.title, t.agentName, t.statusLabel, t.priority, t.hours, t.plannedStart ?? '', t.plannedEnd ?? '', t.dueDate ?? '', t.critical ? 'sí' : 'no', t.overdue ? 'sí' : 'no', t.attempts, t.blocker ?? '', t.actualHours ?? '', t.actualCostEur ?? '', t.example ? 'sí' : 'no'])), 'text/csv; charset=utf-8', attach(`tareas-${day()}.csv`))],
    ['POST', r('/v1/demo/load'), async () => {
      const out = await agent.loadDemo(loadDemo)
      return { loaded: out.length, note: 'Proyectos FICTICIOS de demostración ([DEMO]); los avances de los agentes están simulados.', projects: out.map((p) => ({ id: p.id, title: p.title, health: p.healthLabel, progress: p.progress })) }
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
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked' }[e.status] ?? 'bad_request'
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
  // Seguimiento periódico: estado de las revisiones de PF QUALITY y alertas.
  const timer = setInterval(() => agent.tick().catch((e) => agent.log(null, 'error', `Seguimiento: ${e.message}`)), config.syncSeconds * 1000)
  timer.unref()
  server.listen(config.port, config.host, () => {
    const st = agent.models.status()
    console.log(`PF PROJECT MANAGER escuchando en http://${config.host}:${config.port}`)
    console.log(`  · Planificación: ${config.models.planner} · ${config.hoursPerDay} h/día · reintentos ${config.maxAttempts} · rondas de revisión ${config.maxReviewRounds}`)
    console.log(`  · PF QUALITY: ${agent.integrations.configured('pf-quality') ? 'conectado' : 'NO conectado (QUALITY_URL)'} · JARVIS: ${agent.integrations.configured('jarvis') ? 'conectado' : 'no conectado (las asignaciones quedan en GET /v1/assignments)'}`)
    console.log(`  · Tarifas: ${agent.rates.configured ? 'tarifas.json' : 'sin configurar (costes «sin tarifa»)'} · modelos disponibles: ${st.models.filter((m) => m.available).map((m) => m.id).join(', ') || 'ninguno (plantillas)'}`)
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
