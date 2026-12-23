// Servidor HTTP: API para JARVIS (/agent, /v1/...) e interfaz mínima (public/).
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Agent, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { openDb } from './db.js'
import { createHttp } from './http.js'
import { ImportError, examples, fetchCitypulseProspects, parseRows } from './importers.js'
import { manifest } from './manifest.js'
import { openapi } from './openapi.js'
import { createModel } from './models.js'
import { osmProvider } from './providers/osm.js'
import { googleProvider } from './providers/google.js'
import { createWebsiteProvider } from './providers/website.js'
import { createExampleWebsiteProvider, exampleDirectoryProvider } from './providers/examples.js'

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

// Orden importante: la web oficial va al final porque usa las webs que señalan las demás fuentes.
export function defaultProviders() {
  return [osmProvider, googleProvider, createWebsiteProvider(), exampleDirectoryProvider, createExampleWebsiteProvider()]
}

export function createAgent({ config, db, http: httpClient, providers = defaultProviders(), fetchImpl, ...rest }) {
  const h = httpClient ?? createHttp({ userAgent: config.userAgent, ...(fetchImpl ? { fetchImpl } : {}) })
  return new Agent({ db, config, providers, http: h, model: rest.model ?? createModel(config), ...rest })
}

// Límite de llamadas a la propia API: ventana fija de 60 s por cliente (IP de la conexión).
// Si se pone detrás de un proxy, todas las llamadas llegarán con la IP del proxy: el límite pasa a ser global.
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
    return h.n <= limit ? { ok: true, remaining: limit - h.n } : { ok: false, retryAfter: Math.ceil((h.start + windowMs - t) / 1000) }
  }
}

function pathId(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    throw new TaskError(400, 'Identificador no válido')
  }
}

export function createServer(agent, config, { fetchImpl = globalThis.fetch } = {}) {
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
  const fail = (res, status, code, message) => send(res, status, { error: { code, message } })

  async function readBody(req, max = 2_000_000) {
    let size = 0
    const chunks = []
    for await (const c of req) {
      size += c.length
      // Se termina de recibir sin guardarlo: si se corta aquí, el cliente ve un error de red en vez del 413.
      if (size > max * 4) throw new TaskError(413, 'Cuerpo demasiado grande (máx. 2 MB)')
      if (size <= max) chunks.push(c)
    }
    if (size > max) throw new TaskError(413, 'Cuerpo demasiado grande (máx. 2 MB)')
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

  const routes = [
    ['GET', /^\/v1\/businesses$/, (req, res, m, q) => send(res, 200, { items: agent.listBusinesses({ state: q.get('state') === 'todos' ? 'todos' : 'pendientes' }) })],
    ['POST', /^\/v1\/businesses\/import$/, async (req, res) => {
      const body = await readBody(req)
      let parsed
      if (body.source === 'citypulse') {
        const r = await fetchCitypulseProspects(config, body.query ?? {}, fetchImpl)
        parsed = parseRows('citypulse', r.items)
        parsed.nextOffset = r.nextOffset
        parsed.candidates = r.candidates
      } else if (body.source === 'csv') parsed = parseRows('csv', String(body.csv ?? ''))
      else if (body.source === 'manual') parsed = parseRows('manual', body.items)
      else if (body.source === 'citypulse-items') parsed = parseRows('citypulse', body.items)
      else if (body.source === 'ejemplos') parsed = { ok: examples(), errors: [] }
      else throw new TaskError(400, 'source debe ser citypulse, citypulse-items, csv, manual o ejemplos')
      const { ids, excluded } = agent.importChecked(parsed.ok)
      send(res, 200, { imported: ids.length, businessIds: ids, excluded, errors: parsed.errors, nextOffset: parsed.nextOffset ?? null, candidates: parsed.candidates ?? null })
    }],
    ['POST', /^\/v1\/tasks$/, async (req, res) => {
      const body = await readBody(req)
      let ids = Array.isArray(body.businessIds) ? body.businessIds.map(String) : undefined
      // Interfaz de tareas para JARVIS: puede mandar los negocios directamente en la tarea.
      if (Array.isArray(body.businesses)) {
        const parsed = parseRows(body.format === 'citypulse' ? 'citypulse' : 'manual', body.businesses)
        if (parsed.errors.length && !parsed.ok.length) throw new TaskError(400, `Ningún negocio válido: ${parsed.errors[0].error}`)
        const r = agent.importChecked(parsed.ok)
        if (!r.ids.length && r.excluded) throw new TaskError(400, 'Todos los negocios enviados están excluidos (se pidió no volver a investigarlos)')
        ids = r.ids
      }
      const task = agent.createTask({ businessIds: ids, pendingLimit: Number.parseInt(body.pendingLimit, 10) || undefined, force: Boolean(body.force), requestedBy: body.requestedBy ?? (req.headers['x-requested-by'] || 'api') })
      send(res, 202, task)
    }],
    ['GET', /^\/v1\/tasks$/, (req, res) => send(res, 200, { items: agent.listTasks() })],
    ['GET', /^\/v1\/tasks\/(task_[\w-]+)$/, (req, res, m) => send(res, 200, agent.getTask(m[1]))],
    ['POST', /^\/v1\/tasks\/(task_[\w-]+)\/pause$/, (req, res, m) => send(res, 200, agent.pause(m[1]))],
    ['POST', /^\/v1\/tasks\/(task_[\w-]+)\/resume$/, (req, res, m) => send(res, 200, agent.resume(m[1]))],
    ['POST', /^\/v1\/tasks\/(task_[\w-]+)\/retry$/, (req, res, m) => send(res, 200, agent.retryFailed(m[1]))],
    ['GET', /^\/v1\/tasks\/(task_[\w-]+)\/results$/, (req, res, m) => send(res, 200, agent.results(m[1]))],
    ['GET', /^\/v1\/tasks\/(task_[\w-]+)\/results\.csv$/, (req, res, m) => {
      agent.requireTask(m[1])
      send(res, 200, agent.fichasCsv(agent.listFichas({ taskId: m[1] })), 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename="fichas-${m[1].slice(5, 13)}.csv"` })
    }],
    ['GET', /^\/v1\/tasks\/(task_[\w-]+)\/logs$/, (req, res, m) => send(res, 200, { items: agent.logs({ taskId: m[1] }) })],
    ['GET', /^\/v1\/fichas$/, (req, res) => send(res, 200, { items: agent.listFichas() })],
    ['GET', /^\/v1\/fichas\.csv$/, (req, res) => send(res, 200, agent.fichasCsv(agent.listFichas()), 'text/csv; charset=utf-8', { 'content-disposition': 'attachment; filename="fichas.csv"' })],
    ['GET', /^\/v1\/fichas\/(.+)$/, (req, res, m) => {
      const f = agent.getFicha(pathId(m[1]))
      return f ? send(res, 200, f) : fail(res, 404, 'not_found', 'Ficha no encontrada')
    }],
    ['DELETE', /^\/v1\/businesses\/([^/]+)$/, (req, res, m, q) => send(res, 200, agent.forget(pathId(m[1]), { exclude: q.get('exclude') !== 'false' }))],
    ['GET', /^\/v1\/exclusions$/, (req, res) => send(res, 200, { count: agent.exclusionsCount() })],
    ['DELETE', /^\/v1\/exclusions\/(.+)$/, (req, res, m) => send(res, 200, agent.unexclude(pathId(m[1])))],
    ['POST', /^\/v1\/maintenance\/purge$/, (req, res) => send(res, 200, agent.purge())],
    ['GET', /^\/v1\/logs$/, (req, res) => send(res, 200, { items: agent.logs({ limit: 300 }) })],
    ['GET', /^\/v1\/status$/, (req, res) => send(res, 200, { sources: agent.sourcesStatus(), usage: agent.usage(), citypulseConfigured: Boolean(config.citypulse.url && config.citypulse.key), model: agent.model.id, fichaTtlDays: config.fichaTtlDays, retention: config.retention, exclusions: agent.exclusionsCount() })],
  ]

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local')
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true, agent: 'pf-contact-researcher' })
      if (url.pathname === '/agent') return send(res, 200, manifest(agent))
      if (url.pathname === '/openapi.json') return send(res, 200, openapi(agent))
      if (url.pathname.startsWith('/v1/')) {
        const rl = limiter(req.socket.remoteAddress ?? 'desconocido')
        if (!rl.ok) return send(res, 429, { error: { code: 'rate_limited', message: `Demasiadas peticiones; vuelve a intentarlo en ${rl.retryAfter} s` } }, undefined, { 'retry-after': String(rl.retryAfter) })
        if (!tokenOk(req)) return fail(res, 401, 'unauthorized', 'Falta o no es válido el token (Authorization: Bearer …)')
        for (const [method, re, handler] of routes) {
          const m = re.exec(url.pathname)
          if (m && req.method === method) return await handler(req, res, m, url.searchParams)
        }
        return fail(res, 404, 'not_found', 'Ruta no encontrada')
      }
      if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed', 'Método no permitido')
      const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''))
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, 'not_found', 'No encontrado')
      send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream', {
        'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      })
    } catch (e) {
      if (e instanceof TaskError) return fail(res, e.status, { 404: 'not_found', 409: 'conflict', 413: 'too_large' }[e.status] ?? 'bad_request', e.message)
      if (e instanceof ImportError) return fail(res, 400, 'import_error', e.message)
      console.error(e)
      return fail(res, 500, 'internal', 'Error interno')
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
  agent.start()
  const server = createServer(agent, config)
  server.listen(config.port, config.host, () => {
    console.log(`PF CONTACT RESEARCHER escuchando en http://${config.host}:${config.port}`)
    for (const s of agent.sourcesStatus()) console.log(`  · ${s.label}: ${s.enabled ? 'activa' : `inactiva (${s.reason})`}`)
  })
  const shutdown = async () => {
    server.close()
    await agent.stop()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

