// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Servidor HTTP común: API para JARVIS y los agentes (/agent, /v1/…) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AGENT_STATUS, TASK_STATUS, WORK_STATUS } from './kernel.js'
import { TaskError, bad, esc, isObj, slug, zip } from './util.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = ['../../public', '../public'].map((p) => path.join(HERE, p)).find((p) => fs.existsSync(p)) ?? HERE
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }
const CODES = { 400: 'bad_request', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked', 502: 'bad_gateway' }
const DOC_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; sandbox"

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
    return ++h.n <= limit ? 0 : Math.ceil((h.start + windowMs - t) / 1000)
  }
}

// Vista de una página entregada: un solo documento, con los estilos dentro y sin scripts.
export function selfContained(files, name) {
  return files[name].replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (all, href) => (files[href] === undefined ? '' : `<style>${files[href]}</style>`)).replace(/<script\b[\s\S]*?<\/script>/g, '')
}

export function banner(w) {
  return [w.approvedShown ? null : `BORRADOR · versión ${w.shownVersion} sin aprobar`, w.example ? 'FICTICIO · datos de demostración' : null].filter(Boolean)
}

export function exportWork(w, format) {
  const marks = banner(w)
  const name = `${slug(w.title)}-v${w.shownVersion}${w.approvedShown ? '' : '-borrador'}`
  if (format === 'json') return { type: 'application/json; charset=utf-8', name: `${name}.json`, body: JSON.stringify({ agent: w.agent, workId: w.id, type: w.type, title: w.title, version: w.shownVersion, approved: w.approvedShown, approvedBy: w.approvedShown ? w.approvedBy : null, example: w.example, summary: w.output.summary, data: w.output.data, tests: w.output.tests, warnings: w.output.warnings, blocking: w.output.blocking, files: Object.keys(w.output.files) }, null, 2) }
  if (format === 'md') return { type: 'text/markdown; charset=utf-8', name: `${name}.md`, body: `${marks.map((m) => `> **${m}**\n>\n`).join('')}${marks.length ? '\n' : ''}${w.output.markdown}\n` }
  if (!Object.keys(w.output.files).length) throw new TaskError(409, 'Este trabajo no tiene archivos')
  const notes = marks.length ? { 'LEEME.txt': `${marks.join('\n')}\n` } : {}
  return { type: 'application/zip', name: `${name}.zip`, body: zip({ ...w.output.files, ...notes }) }
}

export function manifest(agent) {
  const { def } = agent
  return {
    id: def.id, name: def.name, version: def.version, ecosystem: 'PF Digital', role: def.role,
    taskTypes: Object.fromEntries(Object.entries(def.types).map(([k, t]) => [k, { label: t.label, input: t.input }])), capabilities: def.capabilities,
    agentStatuses: AGENT_STATUS, workStatuses: WORK_STATUS,
    worksWith: Object.entries(def.integrations).map(([id, i]) => ({ id, name: i.name, role: i.role, configured: agent.integrations?.configured(id) ?? false })),
    workflow: ['POST /v1/tasks {type, input, taskId?, requestQuality?}', 'GET /v1/tasks/{id} hasta status «completado»: report.workId', 'GET /v1/works/{workId} para ver el resultado, los avisos y los bloqueos', 'Para corregir: POST /v1/tasks {workId, input: {solo lo que cambia}} crea otra versión', 'Una persona aprueba: POST /v1/works/{id}/approve {version, passphrase, acknowledgeWarnings}', 'GET /v1/works/{id}/deliverable?format=md|json|zip entrega solo lo aprobado'],
    statusEvents: { endpoint: 'GET /v1/status/events?since= · GET /v1/status/stream (SSE)', fields: ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at'] },
    humanOnly: ['Aprobar o rechazar un trabajo: exige la clave personal; el token de la API no basta'], limits: { doesNot: def.doesNot },
    currentStatus: agent.currentStatus(), auth: 'Authorization: Bearer <AGENT_TOKEN>', openapi: '/openapi.json',
  }
}

export function openapi(def) {
  const op = (summary, body) => ({ summary, responses: { 200: { description: 'Correcto' } }, ...(body ? { requestBody: { content: { 'application/json': { schema: { type: 'object' }, example: body } } } } : {}) })
  const first = Object.entries(def.types)[0]
  const W = '/v1/works/{id}'
  return {
    openapi: '3.1.0', info: { title: def.name, version: def.version, description: def.role }, components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } }, security: [{ token: [] }],
    paths: {
      '/agent': { get: op('Descripción del agente') }, '/health': { get: op('Estado del servidor') }, '/v1/status': { get: op('Estado, tipos de encargo y conexiones') },
      '/v1/status/events': { get: op('Eventos para JARVIS HQ (?since=)') }, '/v1/status/stream': { get: op('Eventos en directo (SSE)') },
      '/v1/tasks': { get: op('Encargos'), post: op('Nuevo encargo, o corrección con workId', { type: first[0], input: first[1].sample, taskId: 'jarvis-1' }) }, '/v1/tasks/{id}': { get: op('Un encargo') }, '/v1/tasks/{id}/retry': { post: op('Reintentar', {}) },
      '/v1/works': { get: op('Trabajos (?status=&type=&q=)') }, [W]: { get: op('Un trabajo (?version=)'), delete: op('Borrar un trabajo') }, [`${W}/versions`]: { get: op('Versiones') }, [`${W}/history`]: { get: op('Historial') },
      [`${W}/files/{name}`]: { get: op('Un archivo del trabajo (?version=)') }, [`${W}/preview/{name}`]: { get: op('Vista de una página en un solo documento') }, [`${W}/export.{format}`]: { get: op('Exportar md, json o zip (marca los borradores)') }, [`${W}/deliverable`]: { get: op('Solo la versión aprobada (?format=)') },
      [`${W}/quality`]: { post: op('Pedir revisión a PF QUALITY', {}) }, [`${W}/quality/refresh`]: { post: op('Consultar la revisión', {}) },
      [`${W}/approve`]: { post: op('Aprobar (persona)', { version: 1, passphrase: '', acknowledgeWarnings: true }) }, [`${W}/reject`]: { post: op('Rechazar (persona)', { passphrase: '', reason: '' }) }, [`${W}/actions/{key}`]: { post: op('Entregar a otro agente', {}) },
      '/v1/inbox': { get: op('Encargos que otros agentes han dejado para este') }, '/v1/models': { get: op('Modelos de IA, presupuesto y consumo') }, '/v1/logs': { get: op('Registro') }, '/v1/stats': { get: op('Totales') },
    },
  }
}

export function createServer(agent) {
  const { def, config } = agent
  const limiter = createRateLimiter(config.apiRateLimit)
  const want = crypto.createHash('sha256').update(config.agentToken).digest()
  const tokenOk = (req) => !config.agentToken || crypto.timingSafeEqual(crypto.createHash('sha256').update(String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')).digest(), want)
  const send = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status === 413 ? { connection: 'close' } : {}), ...extra })
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
  }
  const fail = (res, status, message, extra) => send(res, status, { error: { code: CODES[status] ?? 'error', message } }, undefined, extra)
  async function readBody(req, max = 3_000_000) {
    let size = 0
    const chunks = []
    for await (const c of req) {
      size += c.length
      // Se termina de recibir sin guardarlo: si se corta aquí, el cliente ve un error de red en vez del 413.
      if (size > max * 4) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
      if (size <= max) chunks.push(c)
    }
    if (size > max) throw new TaskError(413, `Cuerpo demasiado grande (máx. ${Math.round(max / 1024)} KB)`)
    if (!size) return {}
    let v
    try {
      v = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw bad('JSON no válido')
    }
    if (!isObj(v)) throw bad('El cuerpo debe ser un objeto JSON')
    return v
  }
  const actor = (req, b) => String((typeof b?.by === 'string' && b.by) || req.headers['x-requested-by'] || 'api').slice(0, 80)
  const versionOf = (q) => {
    if (!q.get('version')) return undefined
    const n = Number(q.get('version'))
    if (!Number.isInteger(n) || n < 1) throw bad('version debe ser un número entero')
    return n
  }
  const work = (id, version) => ({ ...agent.getWork(id, version), agent: def.id })
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })
  const file = (id, name, q) => {
    const w = work(id, versionOf(q))
    if (!Object.hasOwn(w.output.files, name)) throw new TaskError(404, 'Archivo no encontrado')
    return w.output.files
  }
  const out = (res, x) => send(res, 200, x.body, x.type, attach(x.name))
  const W = '/v1/works/(work_[\\w-]+)'
  const NAME = '([\\w-]+(?:\\.[\\w-]+)+)'
  const routes = [
    ['GET', '/v1/status', async (req, m, q) => ({ agent: agent.currentStatus(), def: { id: def.id, name: def.name, version: def.version, tagline: def.tagline, types: Object.fromEntries(Object.entries(def.types).map(([k, t]) => [k, { label: t.label, help: t.help, fields: t.fields, sample: t.sample }])) }, workStatuses: WORK_STATUS, taskStatuses: TASK_STATUS, authorizer: agent.authorizer(), integrations: await agent.integrations.status({ probe: q.get('probe') === '1' }), notes: def.notes?.(config) ?? [], stats: agent.stats() })],
    ['GET', '/v1/status/events', (req, m, q) => ({ current: agent.currentStatus(), items: agent.statusEvents(Math.max(0, Math.trunc(Number(q.get('since'))) || 0)) })],
    ['GET', '/v1/status/stream', (req, m, q, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' })
      const push = (ev) => res.write(`event: status\ndata: ${JSON.stringify(ev)}\n\n`)
      push(agent.currentStatus())
      agent.listeners.add(push)
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
      req.on('close', () => {
        clearInterval(ping)
        agent.listeners.delete(push)
      })
    }],
    ['POST', '/v1/tasks', async (req) => {
      const b = await readBody(req)
      return [202, agent.createTask(b, actor(req, b))]
    }],
    ['GET', '/v1/tasks', () => ({ items: agent.listTasks() })],
    ['GET', '/v1/tasks/(task_[\\w-]+)', (req, m) => agent.getTask(m[1])],
    ['GET', '/v1/tasks/(task_[\\w-]+)/report', (req, m) => {
      const t = agent.getTask(m[1])
      if (!t.report) throw new TaskError(409, t.error ? `El encargo terminó con error: ${t.error}` : 'El encargo no ha terminado')
      return t.report
    }],
    ['POST', '/v1/tasks/(task_[\\w-]+)/retry', (req, m) => [202, agent.retryTask(m[1])]],
    ['GET', '/v1/works', (req, m, q) => ({ items: agent.listWorks({ status: q.get('status'), type: q.get('type'), q: q.get('q') }) })],
    ['GET', W, (req, m, q) => work(m[1], versionOf(q))],
    ['DELETE', W, (req, m) => agent.removeWork(m[1])],
    ['GET', `${W}/versions`, (req, m) => ({ items: agent.versions(m[1]) })],
    ['GET', `${W}/history`, (req, m) => ({ items: agent.history(m[1]) })],
    // Los archivos se descargan (nunca se ejecutan en este origen); la vista previa va sin scripts y aislada.
    ['GET', `${W}/files/${NAME}`, (req, m, q, res) => send(res, 200, file(m[1], m[2], q)[m[2]], 'text/plain; charset=utf-8', { ...attach(m[2]), 'content-security-policy': DOC_CSP })],
    ['GET', `${W}/preview/${NAME}`, (req, m, q, res) => {
      const files = file(m[1], m[2], q)
      const html = /\.svg$/.test(m[2]) ? `<!doctype html><title>${esc(m[2])}</title><style>body{margin:0}img{max-width:100%}</style><img alt="" src="data:image/svg+xml;base64,${Buffer.from(files[m[2]]).toString('base64')}">` : /\.html$/.test(m[2]) ? selfContained(files, m[2]) : `<!doctype html><pre>${esc(files[m[2]])}</pre>`
      send(res, 200, html, MIME['.html'], { 'content-security-policy': DOC_CSP })
    }],
    ['GET', `${W}/export\\.(md|json|zip)`, (req, m, q, res) => out(res, exportWork(work(m[1], versionOf(q)), m[2]))],
    ['GET', `${W}/deliverable`, (req, m, q, res) => {
      const format = q.get('format') || 'md'
      if (!['md', 'json', 'zip'].includes(format)) throw bad('format debe ser md, json o zip')
      const w = agent.getWork(m[1])
      if (!w.approvedVersion) throw new TaskError(409, 'Todavía no hay ninguna versión aprobada')
      out(res, exportWork(work(m[1], w.approvedVersion), format))
    }],
    ['POST', `${W}/quality`, async (req, m) => agent.requestQuality(m[1], actor(req, await readBody(req)))],
    ['POST', `${W}/quality/refresh`, (req, m) => agent.refreshQuality(m[1])],
    ['POST', `${W}/approve`, async (req, m) => agent.approve(m[1], await readBody(req))],
    ['POST', `${W}/reject`, async (req, m) => agent.reject(m[1], await readBody(req))],
    ['POST', `${W}/actions/([a-z-]+)`, async (req, m) => {
      const b = await readBody(req)
      return agent.runAction(m[1], m[2], b, actor(req, b))
    }],
    ['GET', '/v1/inbox', () => agent.inbox()],
    ['GET', '/v1/models', () => agent.models.status()],
    ['GET', '/v1/stats', () => agent.stats()],
    ['GET', '/v1/logs', () => ({ items: agent.logs() })],
  ].map(([method, re, fn]) => [method, new RegExp(`^${re}$`), fn])

  const handle = async (req, res) => {
    if (!URL.canParse(req.url, 'http://local')) return fail(res, 400, 'Dirección no válida')
    const url = new URL(req.url, 'http://local')
    if (url.pathname === '/health') return send(res, 200, { ok: true, agent: def.id })
    if (url.pathname === '/agent') return send(res, 200, manifest(agent))
    if (url.pathname === '/openapi.json') return send(res, 200, openapi(def))
    if (url.pathname.startsWith('/v1/')) {
      const wait = limiter(req.socket.remoteAddress ?? 'desconocido')
      if (wait) return fail(res, 429, `Demasiadas peticiones; vuelve a intentarlo en ${wait} s`, { 'retry-after': String(wait) })
      if (!tokenOk(req)) return send(res, 401, { error: { code: 'unauthorized', message: 'Falta o no es válido el token (Authorization: Bearer …)' } })
      for (const [method, re, fn] of routes) {
        const m = req.method === method && re.exec(url.pathname)
        if (!m) continue
        const r = await fn(req, m, url.searchParams, res)
        if (res.headersSent) return
        return Array.isArray(r) ? send(res, r[0], r[1]) : send(res, 200, r)
      }
      return fail(res, 404, 'Ruta no encontrada')
    }
    if (req.method !== 'GET') return send(res, 405, { error: { code: 'method_not_allowed', message: 'Método no permitido' } })
    const f = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname))
    if (!f.startsWith(PUBLIC + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return fail(res, 404, 'No encontrado')
    // style-src 'unsafe-inline' solo hace falta para la vista previa aislada (iframe sandbox sin scripts).
    send(res, 200, fs.readFileSync(f), MIME[path.extname(f)] ?? 'application/octet-stream', { 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'referrer-policy': 'no-referrer' })
  }
  return http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!(e instanceof TaskError)) console.error(e?.name ?? 'Error', String(e?.message ?? '').slice(0, 200))
      if (res.headersSent) return res.destroy()
      e instanceof TaskError ? fail(res, e.status, e.message) : send(res, 500, { error: { code: 'internal', message: 'Error interno' } })
    })
  })
}
