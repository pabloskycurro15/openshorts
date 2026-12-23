// Servidor HTTP de PF QUALITY: API común para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEMO_EXAMPLES } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, Agent, CHAIN_STATUS, TaskError } from './agent.js'
import { WORK_TYPES } from './content.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { Integrations } from './integrations/sources.js'
import { manifest } from './manifest.js'
import { ModelRouter } from './models/router.js'
import { openapi } from './openapi.js'
import { CRITERIA, DECISIONS, loadWeights } from './scoring.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, fetchImpl, modelAdapters, sleep }) {
  const weights = loadWeights(config.criteriaFile)
  const models = new ModelRouter({ db, config, adapters: modelAdapters })
  const integrations = new Integrations(config, { fetchImpl, sleep })
  const agent = new Agent({ db, config, models, integrations, weights })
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

const CSV_HEAD = ['revision', 'trabajo', 'titulo', 'proyecto', 'agente', 'tipo', 'version', 'decision', 'puntuacion', 'cobertura_pct', 'criticos', 'altos', 'medios', 'bajos', 'requisitos_cumplidos', 'revision_humana', 'comprobaciones_pendientes', 'coste_usd', 'ficticio', 'fecha']
const csvRow = (j) => {
  const n = (s) => j.issues.filter((i) => i.severity === s).length
  return [j.task_id, j.chain_id, j.title, j.project ?? '', j.source_agent, j.work_type, j.review_version, j.decision, j.quality_score ?? '', j.coverage_pct, n('critical'), n('high'), n('medium'), n('low'), j.requirements_met === null ? 'sin verificar' : j.requirements_met ? 'sí' : 'no', j.requires_human_review ? 'sí' : 'no', j.checks_pending.length, j.model_usage.cost_usd, j.example ? 'sí' : 'no', j.generated_at]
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
  async function readBody(req, max = config.maxResultBytes + 200_000) {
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
  const actor = (req, b) => String(b?.requestedBy ?? b?.actor ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const r = (s) => new RegExp(`^${s}$`)
  const R = '(rev_[\\w-]+)'
  const C = '(chn_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, chainStatuses: CHAIN_STATUS, decisions: DECISIONS, workTypes: WORK_TYPES, criteria: CRITERIA, weights: agent.weights,
      config: { maxRounds: config.maxRounds, approveMin: config.approveMin, minCoverage: config.minCoverage, depth: config.models.depth },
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

    ['POST', r('/v1/reviews'), async (req) => {
      const b = await readBody(req)
      return [202, agent.submit(b, actor(req, b))]
    }],
    ['GET', r('/v1/reviews'), (req, m, q) => ({ items: agent.listReviews({ agent: q.get('agent') || undefined, project: q.get('project') || undefined, status: q.get('status') || undefined, decision: q.get('decision') || undefined, chainStatus: q.get('chainStatus') || undefined, q: q.get('q') || undefined }) })],
    ['GET', r(`/v1/reviews/${R}`), (req, m) => agent.getReview(m[1])],
    ['GET', r(`/v1/reviews/${R}/report`), (req, m) => agent.reportJson(m[1])],
    ['GET', r(`/v1/reviews/${R}/report.txt`), (req, m, q, res) => send(res, 200, agent.reportText(m[1]), 'text/plain; charset=utf-8')],
    ['GET', r(`/v1/reviews/${R}/corrections`), (req, m) => agent.corrections(m[1])],
    ['POST', r(`/v1/reviews/${R}/retry`), (req, m) => agent.retry(m[1])],
    ['GET', r('/v1/chains'), () => ({ items: agent.listChains() })],
    ['GET', r(`/v1/chains/${C}`), (req, m) => agent.getChain(m[1])],
    ['POST', r(`/v1/chains/${C}/decision`), async (req, m) => agent.humanDecision(m[1], await readBody(req))],

    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/export/reviews.json'), (req, m, q, res) => {
      const at = new Date().toISOString()
      send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: at, items: agent.exportRows() }, null, 2), 'application/json; charset=utf-8', attach(`revisiones-${at.slice(0, 10)}.json`))
    }],
    ['GET', r('/v1/export/reviews.csv'), (req, m, q, res) => send(res, 200, toCsv(CSV_HEAD, agent.exportRows().map(csvRow)), 'text/csv; charset=utf-8', attach(`revisiones-${new Date().toISOString().slice(0, 10)}.csv`))],
    ['POST', r('/v1/demo/load'), async () => {
      const chains = await agent.loadDemo(DEMO_EXAMPLES)
      return { loaded: chains.length, note: 'Ejemplos FICTICIOS de demostración ([DEMO]); ningún dato es real.', chains: chains.map((c) => ({ id: c.id, title: c.title, status: c.statusLabel, versions: c.versions.length })) }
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
  server.listen(config.port, config.host, () => {
    const st = agent.models.status()
    console.log(`PF QUALITY escuchando en http://${config.host}:${config.port}`)
    console.log(`  · Rondas de corrección: máximo ${config.maxRounds} · aprobar desde ${config.approveMin}/100 · profundidad: ${config.models.depth}`)
    console.log(`  · Modelos de IA: presupuesto diario ${config.models.budgetDailyUsd} USD, ${config.models.budgetTaskUsd} USD y ${config.models.maxCallsTask} llamadas por revisión; disponibles: ${st.models.filter((m) => m.available).map((m) => m.id).join(', ') || 'ninguno (solo comprobaciones automáticas)'}`)
    console.log(`  · Responsable de decisiones: ${agent.authorizer().configured ? agent.authorizer().name : 'SIN CONFIGURAR (npm run autorizador)'}`)
  })
  const shutdown = () => {
    server.close()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
