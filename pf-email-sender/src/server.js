// Servidor HTTP: API (/agent, /v1/...) e interfaz mínima (public/).
// Las claves de los aprobadores viajan solo en el cuerpo de las peticiones de aprobación y nunca se registran.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Agent, CONSENT_TYPES, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { exampleConsents, exampleDrafts, fetchApprovedFromWriter } from './importers.js'
import { manifest } from './manifest.js'
import { openapi } from './openapi.js'
import { createProvider } from './providers.js'

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export function createAgent({ config, db, provider, fetchImpl, now }) {
  return new Agent({ db, config, provider: provider ?? createProvider(config, { fetchImpl }), ...(now ? { now } : {}) })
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

export function loadExamples(agent) {
  for (const c of exampleConsents()) if (!agent.activeConsent(c.email, true)) agent.recordConsent({ ...c, example: true })
  return agent.runTask({ drafts: exampleDrafts(), requestedBy: 'ejemplos' }).results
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
  const actor = (req, b) => String(b?.actor ?? b?.requestedBy ?? req.headers['x-requested-by'] ?? 'api').slice(0, 80)
  const S = '(send_[\\w-]+)'
  const r = (s) => new RegExp(`^${s}$`)
  const pass = (b) => ({ usuario: b.passUsuario, adulto: b.passAdulto })

  const CSV_HEAD = ['envio_id', 'negocio_id', 'destinatario', 'asunto', 'estado', 'creado', 'intento', 'aceptado_por_proveedor', 'borrador_id', 'version_borrador',
    'aprobacion_writer', 'aprobacion_usuario', 'aprobacion_adulto', 'permiso_id', 'permiso_tipo', 'permiso_fecha', 'proveedor', 'simulacion', 'resultado', 'id_proveedor', 'ultimo_evento', 'detalle', 'motivos_bloqueo', 'ficticio']
  const csvRow = (h) => {
    const a = (role) => h.approvals.filter((x) => x.role === role).map((x) => `${x.name} ${x.approvedAt}${x.valid ? '' : ' (anulada)'}`).join(' | ')
    return [h.sendId, h.businessId, h.recipient, h.subject, h.status, h.createdAt, h.attemptAt ?? '', h.sentAt ?? '', h.draftId, h.draftVersion,
      h.writerApproval ? `v${h.writerApproval.version} ${h.writerApproval.approvedBy ?? ''} ${h.writerApproval.approvedAt ?? ''}` : '', a('usuario'), a('adulto'),
      h.permission?.id ?? '', h.permission?.type ?? '', h.permission?.obtainedAt ?? '', h.provider ?? '', h.simulated === null ? '' : h.simulated ? 'sí' : 'no',
      h.providerResult?.outcome ?? '', h.providerResult?.messageId ?? '', h.providerResult?.lastEvent ?? '', h.providerResult?.detail ?? '', h.blockReasons.join(' · '), h.example ? 'sí' : 'no']
  }

  const routes = [
    ['GET', r('/v1/account'), () => ({ ...agent.account(), approvers: agent.approvers(), suppressions: agent.suppressionsCount(), writerConfigured: Boolean(config.writer.url) })],
    ['POST', r('/v1/account/authorize'), async (req) => agent.authorizeAccount(pass(await readBody(req)))],
    ['POST', r('/v1/account/revoke'), async (req) => agent.revokeAccount(actor(req, await readBody(req)))],
    ['GET', r('/v1/approvers'), () => ({ items: agent.approvers(), note: 'Los aprobadores solo se configuran en la consola del servidor: npm run aprobadores' })],

    ['GET', r('/v1/sends'), (req, m, q) => ({ items: agent.listSends({ statuses: q.get('status') ? q.get('status').split(',') : undefined }) })],
    ['POST', r('/v1/sends'), async (req) => {
      const b = await readBody(req)
      const { send: s, created } = agent.prepare(b.draft, actor(req, b))
      return [created ? 201 : 200, s]
    }],
    ['POST', r('/v1/sends/import'), async (req) => {
      const b = await readBody(req)
      if (b.source === 'ejemplos') return { results: loadExamples(agent) }
      const drafts = b.source === 'writer' ? await fetchApprovedFromWriter(config, fetchImpl) : b.source === 'json' ? b.drafts : null
      if (!drafts) throw new TaskError(400, 'source debe ser writer, json o ejemplos')
      if (b.source === 'writer' && !drafts.length) throw new TaskError(400, 'Todavía no hay ningún borrador aprobado en PF EMAIL WRITER: apruébalo allí primero')
      return { results: agent.runTask({ drafts, requestedBy: actor(req, b) }).results }
    }],
    ['GET', r(`/v1/sends/${S}`), (req, m) => agent.getSend(m[1])],
    ['POST', r(`/v1/sends/${S}/approve`), async (req, m) => {
      const b = await readBody(req)
      return agent.approve(m[1], { role: b.role, passphrase: b.passphrase, sendHash: b.sendHash })
    }],
    ['POST', r(`/v1/sends/${S}/cancel-approvals`), async (req, m) => agent.cancelApprovals(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/sends/${S}/send`), async (req, m) => agent.send(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/sends/${S}/verify`), async (req, m) => agent.verify(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/sends/${S}/retry`), async (req, m) => agent.retryAfterError(m[1], actor(req, await readBody(req)))],
    ['POST', r(`/v1/sends/${S}/refresh`), async (req, m) => agent.refreshProviderStatus(m[1])],

    ['GET', r('/v1/history.json'), (req, m, q, res) => {
      const out = { agent: 'pf-email-sender', exportedAt: agent.now(), note: '«enviado» = aceptado por el proveedor. No significa entregado ni leído.', items: agent.historyRows() }
      send(res, 200, JSON.stringify(out, null, 2), 'application/json; charset=utf-8', { 'content-disposition': `attachment; filename="historial-envios-${out.exportedAt.slice(0, 10)}.json"` })
    }],
    ['GET', r('/v1/history.csv'), (req, m, q, res) => {
      send(res, 200, toCsv(CSV_HEAD, agent.historyRows().map(csvRow)), 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename="historial-envios-${agent.now().slice(0, 10)}.csv"` })
    }],
    ['GET', r('/v1/events'), () => ({ items: agent.events() })],

    ['GET', r('/v1/consents'), () => ({ items: agent.listConsents(), types: CONSENT_TYPES })],
    ['POST', r('/v1/consents'), async (req) => {
      const b = await readBody(req)
      return [201, agent.recordConsent({ email: b.email, businessId: b.businessId, type: b.type, evidence: b.evidence, obtainedAt: b.obtainedAt, passphrase: b.passphrase })]
    }],
    ['POST', r('/v1/consents/(perm_[\\w-]+)/withdraw'), async (req, m) => agent.withdrawConsent(m[1], actor(req, await readBody(req)))],
    ['GET', r('/v1/suppressions'), () => ({ count: agent.suppressionsCount() })],
    ['POST', r('/v1/suppressions'), async (req) => {
      const b = await readBody(req)
      return agent.addSuppression(b.email, b.reason, actor(req, b))
    }],
    ['POST', r('/v1/suppressions/remove'), async (req) => {
      const b = await readBody(req)
      return agent.removeSuppression(b.email, pass(b))
    }],

    ['POST', r('/v1/tasks'), async (req) => {
      const b = await readBody(req)
      return [201, agent.runTask({ type: b.type, drafts: b.drafts, requestedBy: actor(req, b) })]
    }],
    ['GET', r('/v1/tasks/(task_[\\w-]+)'), (req, m) => agent.getTask(m[1])],
  ]

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local')
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true, agent: 'pf-email-sender' })
      if (url.pathname === '/agent') return send(res, 200, manifest(agent))
      if (url.pathname === '/openapi.json') return send(res, 200, openapi(agent))
      if (url.pathname.startsWith('/v1/')) {
        const rl = limiter(req.socket.remoteAddress ?? 'desconocido')
        if (!rl.ok) return send(res, 429, { error: { code: 'rate_limited', message: `Demasiadas peticiones; vuelve a intentarlo en ${rl.retryAfter} s` } }, undefined, { 'retry-after': String(rl.retryAfter) })
        if (!tokenOk(req)) return send(res, 401, { error: { code: 'unauthorized', message: 'Falta o no es válido el token (Authorization: Bearer …)' } })
        for (const [method, re, handler] of routes) {
          const m = re.exec(url.pathname)
          if (m && req.method === method) {
            const out = await handler(req, m, url.searchParams, res)
            if (res.writableEnded) return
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
        const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 429: 'locked', 502: 'upstream_error' }[e.status] ?? 'bad_request'
        return send(res, e.status, { error: { code, message: e.message, ...(e.details ?? {}) } })
      }
      console.error(e?.name ?? 'Error', e?.message ? String(e.message).slice(0, 200) : '')
      return send(res, 500, { error: { code: 'internal', message: 'Error interno' } })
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
  const interrupted = agent.recoverInterrupted()
  if (interrupted) console.warn(`  · ${interrupted} envío(s) interrumpido(s) quedan como «incierto»: compruébalos en el panel`)
  const server = createServer(agent, config)
  server.listen(config.port, config.host, () => {
    const acc = agent.account()
    console.log(`PF EMAIL SENDER escuchando en http://${config.host}:${config.port}`)
    console.log(`  · Proveedor: ${acc.provider}${acc.simulated ? ' (SIMULACIÓN: no se envía ningún correo real)' : ''}${acc.ready ? '' : ` · no lista: ${acc.problem}`}`)
    console.log(`  · Cuenta autorizada: ${acc.authorized ? 'sí' : 'no'}`)
    for (const a of agent.approvers()) console.log(`  · ${a.label}: ${a.configured ? a.name : 'SIN CONFIGURAR (npm run aprobadores)'}`)
  })
  const shutdown = () => {
    server.close()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
