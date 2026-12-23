// Servidor HTTP de PF FINANCE: API para JARVIS y los agentes (/agent, /v1/...) y panel de control.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDemo } from '../fixtures/demo.js'
import { AGENT_ID, AGENT_STATUS, Agent, PROJECT_STATUS, REPORT_STATUS, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { toCsv } from './csv.js'
import { openDb } from './db.js'
import { Integrations } from './integrations/agents.js'
import { CATEGORIES, KINDS, STATUS } from './ledger.js'
import { manifest } from './manifest.js'
import { VAT_RATES } from './money.js'
import { openapi } from './openapi.js'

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

// Importes en CSV: euros con coma decimal (Excel en español) calculados desde céntimos, sin coma flotante.
const eur = (c) => (c === null || c === undefined ? '' : `${c < 0 ? '-' : ''}${Math.trunc(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')}`)
const MOV_CSV = ['movimiento', 'fecha', 'tipo', 'estado', 'importe', 'iva_pct', 'cuota_iva', 'total', 'concepto', 'contraparte', 'categoria', 'factura', 'vencimiento', 'fecha_pago', 'mes_contable', 'proyecto', 'cliente', 'estimado', 'base_estimacion', 'anulado', 'motivo_anulacion', 'origen', 'version', 'ficticio']
const PRJ_CSV = ['proyecto', 'nombre', 'cliente', 'estado', 'presupuesto_venta', 'presupuesto_coste', 'cobrado', 'facturado_pendiente', 'ingreso_previsto', 'pagado', 'gasto_previsto', 'gasto_estimado', 'ia_estimada_eur', 'resultado_caja', 'margen_caja_pct', 'resultado_previsto', 'coste_usado_pct', 'desviacion_coste', 'por_facturar', 'ficticio']
const MONTH_CSV = ['mes', 'cobrado', 'facturado_pendiente', 'ingreso_previsto', 'pagado', 'gasto_previsto', 'gasto_estimado', 'resultado_caja', 'ia_pagada', 'ia_estimada_usd', 'ia_estimada_eur', 'movimientos']
const AI_CSV = ['fecha', 'agente', 'modelo', 'proveedor', 'llamadas', 'tokens_entrada', 'tokens_salida', 'coste_usd', 'proyecto', 'origen', 'acumulado_inicial', 'tipo', 'ficticio']
const usd = (micros) => (micros === null || micros === undefined ? '' : (micros / 1_000_000).toFixed(6).replace('.', ','))
const pc = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','))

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
  const M = '(mov_[\\w-]+)'
  const P = '(prj_[\\w-]+)'
  const attach = (name) => ({ 'content-disposition': `attachment; filename="${name}"` })
  const day = () => new Date().toISOString().slice(0, 10)
  const csvOut = (res, name, head, rows) => send(res, 200, toCsv(head, rows), 'text/csv; charset=utf-8', attach(`${name}-${day()}.csv`))
  const yn = (v) => (v ? 'sí' : 'no')
  const names = () => ({ p: new Map(agent.db.prepare('select id, name from projects').all().map((x) => [x.id, x.name])), c: new Map(agent.db.prepare('select id, name from clients').all().map((x) => [x.id, x.name])) })
  const filters = (q) => ({ project: q.get('project') || undefined, client: q.get('client') || undefined, kind: q.get('kind') || undefined, status: q.get('status') || undefined, category: q.get('category') || undefined, from: q.get('from') || undefined, to: q.get('to') || undefined, q: q.get('q') || undefined, includeVoided: q.get('voided') !== '0' })

  const routes = [
    ['GET', r('/v1/status'), async (req, m, q) => ({
      agent: agent.currentStatus(), agentStatuses: AGENT_STATUS, kinds: KINDS, statuses: STATUS, categories: CATEGORIES, vatRates: VAT_RATES, projectStatuses: PROJECT_STATUS, reportStatuses: REPORT_STATUS,
      config: { usdEurRate: config.usdEurRate4 ? config.usdEurRate4 / 10000 : null, usageSources: config.usageSources.map((s) => s.id), usageSyncMinutes: config.usageSyncMinutes },
      authorizer: agent.authorizer(), integrations: await agent.integrations.status({ probe: q.get('probe') === '1' }),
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
    ['GET', r('/v1/summary'), () => agent.summary()],
    ['GET', r('/v1/monthly'), (req, m, q) => agent.monthly({ from: q.get('from') || undefined, to: q.get('to') || undefined })],
    ['GET', r('/v1/alerts'), () => ({ items: agent.alerts() })],

    ['GET', r('/v1/clients'), () => ({ items: agent.listClients() })],
    ['POST', r('/v1/clients'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createClient(b, actor(req, b))]
    }],
    ['GET', r('/v1/clients/(cli_[\\w-]+)'), (req, m) => agent.getClient(m[1])],
    ['POST', r('/v1/clients/import-commerce'), async (req) => agent.importFromCommerce(actor(req, await readBody(req)))],

    ['GET', r('/v1/projects'), (req, m, q) => ({ items: agent.listProjects({ status: q.get('status') || undefined }) })],
    ['POST', r('/v1/projects'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createProject(b, actor(req, b))]
    }],
    ['POST', r('/v1/projects/import-pm'), async (req) => agent.importFromPm(actor(req, await readBody(req)))],
    ['GET', r(`/v1/projects/${P}`), (req, m) => agent.getProject(m[1])],
    ['PATCH', r(`/v1/projects/${P}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateProject(m[1], b, actor(req, b))
    }],

    ['GET', r('/v1/movements'), (req, m, q) => ({ items: agent.movements(filters(q)) })],
    ['POST', r('/v1/movements'), async (req) => {
      const b = await readBody(req)
      return [201, agent.createMovement(b, actor(req, b))]
    }],
    ['POST', r('/v1/movements/csv'), async (req, m, q) => agent.importMovementsCsv(await readRaw(req), actor(req), { skipExact: q.get('skipExact') !== '0' })],
    ['GET', r(`/v1/movements/${M}`), (req, m) => agent.getMovement(m[1])],
    ['PATCH', r(`/v1/movements/${M}`), async (req, m) => {
      const b = await readBody(req)
      return agent.updateMovement(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/movements/${M}/void`), async (req, m) => {
      const b = await readBody(req)
      return agent.voidMovement(m[1], b, actor(req, b))
    }],
    ['POST', r(`/v1/movements/${M}/repeat`), async (req, m) => [201, agent.repeatMovement(m[1], actor(req, await readBody(req)))]],

    ['GET', r('/v1/duplicates'), () => ({ items: agent.duplicates() })],
    ['POST', r('/v1/duplicates/dismiss'), async (req) => {
      const b = await readBody(req)
      return agent.dismissDuplicate(b, actor(req, b))
    }],

    ['GET', r('/v1/ai-usage'), (req, m, q) => ({ items: agent.listAiUsage({ month: q.get('month') || undefined, project: q.get('project') || undefined, agent: q.get('agent') || undefined }) })],
    ['POST', r('/v1/ai-usage'), async (req) => {
      const b = await readBody(req)
      return [201, agent.addAiUsage(b.items, actor(req, b))]
    }],
    ['POST', r('/v1/ai-usage/sync'), async (req) => agent.syncModelUsage(actor(req, await readBody(req)))],
    ['GET', r('/v1/ai-costs'), (req, m, q) => agent.aiSummary({ month: q.get('month') || undefined })],

    ['GET', r('/v1/budgets'), () => agent.listBudgets()],
    ['POST', r('/v1/budgets'), async (req) => {
      const b = await readBody(req)
      return agent.setBudget(b, actor(req, b))
    }],
    ['DELETE', r('/v1/budgets/(bud_[\\w-]+)'), async (req, m) => agent.deleteBudget(m[1], actor(req))],

    ['GET', r('/v1/months/closed'), () => ({ items: agent.closedMonths() })],
    ['POST', r('/v1/months/close'), async (req) => agent.closeMonth(await readBody(req))],
    ['POST', r('/v1/months/reopen'), async (req) => agent.reopenMonth(await readBody(req))],

    ['GET', r('/v1/reports'), () => ({ items: agent.listReports() })],
    ['POST', r('/v1/reports'), async (req) => {
      const b = await readBody(req)
      return [201, agent.generateReport(b, actor(req, b))]
    }],
    ['GET', r('/v1/reports/(rep_[\\w-]+)'), (req, m) => agent.getReport(m[1])],
    ['GET', r('/v1/reports/(rep_[\\w-]+)\\.txt'), (req, m, q, res) => send(res, 200, agent.reportText(m[1]), 'text/plain; charset=utf-8', attach(`informe-${m[1].slice(4, 12)}-${day()}.txt`))],
    ['POST', r('/v1/reports/(rep_[\\w-]+)/review'), async (req, m) => {
      const b = await readBody(req)
      return agent.reviewReport(m[1], { ...b, approve: b.approve !== false })
    }],

    ['GET', r('/v1/changes'), (req, m, q) => ({ items: agent.changes({ entity: q.get('entity') || undefined, entityId: q.get('id') || undefined }) })],
    ['GET', r('/v1/jobs'), () => ({ items: agent.jobs() })],
    ['GET', r('/v1/stats'), () => agent.stats()],
    ['GET', r('/v1/export/all.json'), (req, m, q, res) => send(res, 200, JSON.stringify(agent.exportAll(), null, 2), 'application/json; charset=utf-8', attach(`pf-finance-${day()}.json`))],
    ['GET', r('/v1/export/movements.json'), (req, m, q, res) => send(res, 200, JSON.stringify({ agent: AGENT_ID, exportedAt: new Date().toISOString(), items: agent.movements(filters(q)) }, null, 2), 'application/json; charset=utf-8', attach(`movimientos-${day()}.json`))],
    ['GET', r('/v1/export/movements.csv'), (req, m, q, res) => {
      const n = names()
      return csvOut(res, 'movimientos', MOV_CSV, agent.movements(filters(q)).map((x) => [x.id, x.date, x.kind, x.status, eur(x.amountCents), x.vatPct ?? '', eur(x.vatCents), eur(x.totalCents), x.concept, x.counterparty ?? '', x.category, x.invoiceRef ?? '', x.dueDate ?? '', x.paidDate ?? '', x.month, n.p.get(x.projectId) ?? '', n.c.get(x.clientId) ?? '', yn(x.estimate), x.estimateBasis ?? '', yn(x.voided), x.voidReason ?? '', x.source, x.version, yn(x.example)]))
    }],
    ['GET', r('/v1/export/projects.csv'), (req, m, q, res) => csvOut(res, 'proyectos', PRJ_CSV, agent.listProjects().map((p) => {
      const t = p.totals
      const b = p.budget
      return [p.id, p.name, p.clientName ?? '', p.status, eur(p.budgetIncomeCents), eur(p.budgetCostCents), eur(t.income.cobrado), eur(t.income.facturado), eur(t.income.previsto), eur(t.expense.pagado), eur(t.expense.previsto), eur(t.expense.estimado), eur(t.expense.iaEstimada), eur(t.resultCash), pc(t.marginCashPct), eur(t.resultForecast), pc(b.costUsedPct), eur(b.costDeviation), eur(b.toInvoice), yn(p.example)]
    }))],
    ['GET', r('/v1/export/monthly.csv'), (req, m, q, res) => csvOut(res, 'evolucion-mensual', MONTH_CSV, agent.monthly({ from: q.get('from') || undefined, to: q.get('to') || undefined }).rows.map((x) => [x.month, eur(x.cobrado), eur(x.facturado), eur(x.ingresoPrevisto), eur(x.pagado), eur(x.gastoPrevisto), eur(x.estimado), eur(x.resultCash), eur(x.iaPagada), usd(x.iaEstimadaUsdMicros), eur(x.iaEstimadaEur), x.movements]))],
    ['GET', r('/v1/export/ai-usage.csv'), (req, m, q, res) => {
      const n = names()
      return csvOut(res, 'consumo-ia', AI_CSV, agent.listAiUsage().map((a) => [a.date, a.agent, a.model, a.provider, a.calls ?? '', a.inputTokens ?? '', a.outputTokens ?? '', usd(a.micros), n.p.get(a.projectId) ?? '', a.source, yn(a.baseline), 'estimación', yn(a.example)]))
    }],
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
  if (config.usageSyncMinutes && config.usageSources.length) {
    const timer = setInterval(() => agent.syncModelUsage('automático').catch((e) => agent.log(null, 'error', `Sincronización de consumo: ${e.message}`)), config.usageSyncMinutes * 60_000)
    timer.unref()
  }
  server.listen(config.port, config.host, () => {
    console.log(`PF FINANCE escuchando en http://${config.host}:${config.port}`)
    console.log('  · Registro y análisis: no mueve dinero, no paga, no se conecta a bancos ni presenta impuestos')
    console.log(`  · Tipo de cambio USD→EUR: ${config.usdEurRate4 ? config.usdEurRateText : 'sin configurar (USD_EUR_RATE): la IA estimada se muestra en USD'}`)
    console.log(`  · Consumo de modelos: ${config.usageSources.length ? config.usageSources.map((s) => s.id).join(', ') : 'sin fuentes (MODEL_USAGE_SOURCES)'} · PF PROJECT MANAGER: ${agent.integrations.configured('pf-project-manager') ? 'conectado' : 'no'} · PF COMMERCE: ${agent.integrations.configured('pf-commerce') ? 'conectado' : 'no'} · JARVIS: ${agent.integrations.configured('jarvis') ? 'conectado' : 'no'}`)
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
