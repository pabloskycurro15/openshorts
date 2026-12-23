// Servidor HTTP: API para JARVIS (/agent, /v1/...) e interfaz mínima (public/).
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Agent, TaskError } from './agent.js'
import { InputError } from './business.js'
import { agencyGaps, loadAgencyFile, loadExampleAgency } from './agency.js'
import { loadConfig, loadDotEnv } from './config.js'
import { openDb } from './db.js'
import { exampleFichas, fetchFromContactResearcher, parseInput } from './importers.js'
import { manifest } from './manifest.js'
import { openapi } from './openapi.js'
import { SupportWriter } from './support.js'

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, agency, fetchImpl, now }) {
  return new Agent({
    db,
    config,
    agency: agency ?? (() => loadAgencyFile(config.agencyFile)),
    exampleAgency: loadExampleAgency(),
    ...(fetchImpl ? { fetchImpl } : {}),
    ...(now ? { now } : {}),
  })
}

// Límite de llamadas: ventana fija de 60 s por cliente (IP de la conexión).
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
  const fail = (res, status, code, message, details) => send(res, status, { error: { code, message, ...(details ?? {}) } })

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
  const actor = (req, body) => String(body?.actor ?? body?.requestedBy ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const support = new SupportWriter(agent)
  const D = 'draft_[\\w-]+'
  const r = (s) => new RegExp(`^${s}$`)

  async function importFrom(body) {
    let list
    if (body.source === 'contact-researcher') list = await fetchFromContactResearcher(config, { taskId: body.taskId }, fetchImpl)
    else if (body.source === 'fichas' || body.source === 'manual') list = body.items
    else if (body.source === 'ejemplos') list = exampleFichas()
    else throw new TaskError(400, 'source debe ser contact-researcher, fichas, manual o ejemplos')
    const parsed = parseInput(list)
    return { ids: agent.importBusinesses(parsed.ok), errors: parsed.errors }
  }

  const routes = [
    ['GET', r('/v1/status'), () => {
      const { agency, error } = agent.agencySource()
      return { agencyConfigured: Boolean(agency), agencyError: error, agencyGaps: agencyGaps(agency), services: agency?.services ?? [], exampleServices: agent.exampleAgency.services, models: agent.listModels(), contactResearcherConfigured: Boolean(config.contactResearcher.url) }
    }],
    ['GET', r('/v1/businesses'), () => ({ items: agent.listBusinesses() })],
    ['POST', r('/v1/businesses/import'), async (req) => {
      const { ids, errors } = await importFrom(await readBody(req))
      return { imported: ids.length, businessIds: ids, errors }
    }],
    ['PUT', r('/v1/businesses/([^/]+)/evidences'), async (req, m) => {
      const b = await readBody(req)
      return agent.setEvidences(pathId(m[1]), b.evidences, actor(req, b))
    }],
    ['DELETE', r('/v1/businesses/([^/]+)'), (req, m) => agent.forgetBusiness(pathId(m[1]))],
    ['POST', r('/v1/tasks'), async (req) => {
      const body = await readBody(req)
      let ids = Array.isArray(body.businessIds) ? body.businessIds.map(String) : []
      // JARVIS puede mandar las fichas dentro de la propia tarea.
      if (Array.isArray(body.businesses)) {
        const parsed = parseInput(body.businesses)
        if (!parsed.ok.length) throw new TaskError(400, `Ningún negocio válido${parsed.errors[0] ? `: ${parsed.errors[0].error}` : ''}`)
        ids = [...ids, ...agent.importBusinesses(parsed.ok)]
      }
      return [202, agent.createTask({ businessIds: ids, serviceId: body.serviceId, language: body.language, generator: body.generator, modelId: body.modelId, force: Boolean(body.force), requestedBy: actor(req, body) })]
    }],
    ['GET', r('/v1/tasks'), () => ({ items: agent.listTasks() })],
    ['GET', r('/v1/tasks/(task_[\\w-]+)'), (req, m) => agent.getTask(m[1])],
    ['GET', r('/v1/tasks/(task_[\\w-]+)/results'), (req, m) => agent.results(m[1])],
    ['GET', r('/v1/drafts'), (req, m, q) => ({ items: agent.listDrafts({ status: q.get('status') || undefined, businessId: q.get('businessId') || undefined, taskId: q.get('taskId') || undefined }) })],
    ['GET', r('/v1/drafts/export'), (req, m, q, res) => {
      const ids = q.get('ids')?.split(',').filter(Boolean)
      const out = agent.exportDrafts({ status: q.get('status') || undefined })
      if (ids?.length) (out.items = out.items.filter((d) => ids.includes(d.draftId))), (out.count = out.items.length)
      send(res, 200, JSON.stringify(out, null, 2), 'application/json; charset=utf-8', { 'content-disposition': `attachment; filename="borradores-${out.exportedAt.slice(0, 10)}.json"` })
    }],
    ['GET', r(`/v1/drafts/(${D})`), (req, m) => agent.getDraft(m[1])],
    ['PATCH', r(`/v1/drafts/(${D})`), async (req, m) => {
      const b = await readBody(req)
      return agent.editDraft(m[1], { recipient: b.recipient, subject: b.subject, body: b.body, baseVersion: b.baseVersion, actor: actor(req, b) })
    }],
    ['GET', r(`/v1/drafts/(${D})/versions/(\\d+)`), (req, m) => {
      agent.requireDraft(m[1])
      const v = agent.version(m[1], Number(m[2]))
      if (!v) throw new TaskError(404, 'Versión no encontrada')
      return v
    }],
    ['POST', r(`/v1/drafts/(${D})/submit`), async (req, m) => agent.submit(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/drafts/(${D})/approve`), async (req, m) => {
      const b = await readBody(req)
      return agent.approve(m[1], { version: b.version, approvedBy: actor(req, b), confirmUnverifiedRecipient: b.confirmUnverifiedRecipient === true })
    }],
    ['POST', r(`/v1/drafts/(${D})/discard`), async (req, m) => {
      const b = await readBody(req)
      return agent.discard(m[1], { reason: b.reason, actor: actor(req, b) })
    }],
    ['POST', r(`/v1/drafts/(${D})/reopen`), async (req, m) => agent.reopen(m[1], actor(req, await readBody(req)))],
    // Modo soporte (PF CLIENT SUPPORT): sin destinatario, sin aprobación aquí y fuera de /v1/drafts/export.
    ['POST', r('/v1/support/emails'), async (req) => {
      const b = await readBody(req)
      return [201, await support.write(b, actor(req, b))]
    }],
    ['GET', r('/v1/support/emails'), (req, m, q) => ({ items: support.list({ ref: q.get('ref') || undefined }) })],
    ['GET', r('/v1/support/emails/(sup_[\\w-]+)'), (req, m) => support.get(m[1])],
    ['GET', r('/v1/history'), (req, m, q) => ({ items: agent.history({ draftId: q.get('draftId') || undefined }) })],
    ['GET', r('/v1/models'), () => ({ items: agent.listModels(), default: agent.defaultModelId() })],
    ['PUT', r('/v1/models/default'), async (req) => agent.setDefaultModel((await readBody(req)).id ?? null)],
    ['PUT', r('/v1/models/([\\w-]+)'), async (req, m) => agent.registerModel({ id: m[1], ...(await readBody(req)) })],
    ['DELETE', r('/v1/models/([\\w-]+)'), (req, m) => agent.removeModel(m[1])],
  ]

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local')
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true, agent: 'pf-email-writer' })
      if (url.pathname === '/agent') return send(res, 200, manifest(agent))
      if (url.pathname === '/openapi.json') return send(res, 200, openapi(agent))
      if (url.pathname.startsWith('/v1/')) {
        const rl = limiter(req.socket.remoteAddress ?? 'desconocido')
        if (!rl.ok) return send(res, 429, { error: { code: 'rate_limited', message: `Demasiadas peticiones; vuelve a intentarlo en ${rl.retryAfter} s` } }, undefined, { 'retry-after': String(rl.retryAfter) })
        if (!tokenOk(req)) return fail(res, 401, 'unauthorized', 'Falta o no es válido el token (Authorization: Bearer …)')
        for (const [method, re, handler] of routes) {
          const m = re.exec(url.pathname)
          if (m && req.method === method) {
            const out = await handler(req, m, url.searchParams, res)
            if (res.writableEnded) return
            return Array.isArray(out) ? send(res, out[0], out[1]) : send(res, 200, out)
          }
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
      if (e instanceof TaskError) return fail(res, e.status, { 404: 'not_found', 409: 'conflict', 413: 'too_large', 502: 'model_error' }[e.status] ?? 'bad_request', e.message, e.details)
      if (e instanceof InputError) return fail(res, 400, 'input_error', e.message)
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
    const { agency, error } = agent.agencySource()
    console.log(`PF EMAIL WRITER escuchando en http://${config.host}:${config.port}`)
    console.log(`  · PF Digital: ${agency ? `${agency.services.length} servicio(s)${agencyGaps(agency).length ? `, faltan datos: ${agencyGaps(agency).join(', ')}` : ''}` : error}`)
    console.log(`  · Modelo de IA: ${agent.defaultModelId() ?? 'ninguno (plantilla fija o redacción manual)'}`)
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
