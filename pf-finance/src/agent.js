// PF FINANCE: control financiero interno de PF Digital. Registra y analiza ingresos, gastos y costes operativos
// (proyectos, clientes, modelos de IA y herramientas). Es una herramienta de REGISTRO Y ANÁLISIS: no mueve dinero,
// no paga, no compra, no invierte, no presenta impuestos y no se conecta a bancos.
// Cálculos deterministas en céntimos enteros (src/money.js, src/ledger.js); ningún modelo de IA hace cuentas.
import crypto from 'node:crypto'
import { parseCsv } from './csv.js'
import { CATEGORIES, KINDS, STATUS, alerts, budgetVsActual, findDuplicates, markSupersededAi, monthOf, monthly, normName, totals } from './ledger.js'
import { MoneyError, VAT_RATES, fmt, microsToEurCents, parseAmount, sum, usdToMicros, vatCents } from './money.js'

export const AGENT_ID = 'pf-finance'
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', registrando: 'Registrando movimientos', importando: 'Importando datos', analizando: 'Analizando', esperando_revision: 'Esperando revisión humana', completado: 'Completado', error: 'Error' }
export const PROJECT_STATUS = { abierto: 'Abierto', cerrado: 'Cerrado', cancelado: 'Cancelado' }
export const REPORT_STATUS = { pendiente_revision: 'Pendiente de revisión', revisado: 'Revisado por una persona', rechazado: 'Rechazado (hay que corregir datos)' }
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000
const PERSONAL = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+34\s?)?[6-9]\d{2}[\s.]?\d{3}[\s.]?\d{3}|\b\d{8}[A-Z]\b|\b[A-Z]{2}\d{2}(?:\s?\d{4}){5}\b/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const uid = (p) => `${p}_${crypto.randomUUID()}`
const J = (s, d = null) => (s ? JSON.parse(s) : d)
const str = (v, max) => (v === undefined || v === null || typeof v === 'object' ? null : String(v).trim().slice(0, max) || null)
const validDate = (d) => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
const money = (v, field) => {
  try {
    return parseAmount(v)
  } catch (e) {
    if (e instanceof MoneyError) throw new TaskError(400, `${field}: ${e.message}`)
    throw e
  }
}
const optMoney = (v, field) => (v === undefined || v === null || v === '' ? null : money(v, field))
const providerOf = (model) => (/claude|anthropic/i.test(model) ? 'anthropic' : /gpt|openai|^o\d/i.test(model) ? 'openai' : /gemini|google/i.test(model) ? 'google' : /ollama|local|llama/i.test(model) ? 'local' : 'otro')
const hash = (obj) => crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex')

export function rowMovement(r) {
  return {
    id: r.id, kind: r.kind, kindLabel: KINDS[r.kind], status: r.status, statusLabel: STATUS[r.kind][r.status], amountCents: r.amount_cents, amountEur: r.amount_cents / 100,
    vatPct: r.vat_pct, vatCents: r.vat_pct === null ? null : vatCents(r.amount_cents, r.vat_pct), totalCents: r.vat_pct === null ? null : r.amount_cents + vatCents(r.amount_cents, r.vat_pct),
    date: r.date, dueDate: r.due_date, paidDate: r.paid_date, category: r.category, categoryLabel: CATEGORIES[r.kind][r.category] ?? r.category, projectId: r.project_id, clientId: r.client_id,
    counterparty: r.counterparty, concept: r.concept, invoiceRef: r.invoice_ref, coversMonth: r.covers_month, estimate: Boolean(r.estimate), estimateBasis: r.estimate_basis,
    source: r.source, sourceRef: r.source_ref, voided: Boolean(r.voided), voidReason: r.void_reason, version: r.version, example: Boolean(r.example), createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
    month: null,
  }
}
const rowProject = (p) => ({ id: p.id, name: p.name, clientId: p.client_id, status: p.status, statusLabel: PROJECT_STATUS[p.status], budgetIncomeCents: p.budget_income_cents, budgetCostCents: p.budget_cost_cents, startDate: p.start_date, endDate: p.end_date, notes: p.notes, source: p.source, externalRef: p.external_ref, pmRef: J(p.pm_ref_json), example: Boolean(p.example), createdAt: p.created_at, updatedAt: p.updated_at })
const rowClient = (c) => ({ id: c.id, name: c.name, sector: c.sector, location: c.location, notes: c.notes, source: c.source, externalRef: c.external_ref, example: Boolean(c.example), createdAt: c.created_at })

export class Agent {
  constructor({ db, config, integrations, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, integrations, now })
    this.listeners = new Set()
    this.background = new Set()
  }

  today() {
    return this.now().slice(0, 10)
  }

  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 1000))
  }

  logs(limit = 300) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(limit)
  }

  // Historial de cambios: cada alta, cambio o anulación con el antes y el después.
  change(entity, entityId, action, before, after, actor, reason = null) {
    this.db.prepare('insert into changes (entity, entity_id, action, before_json, after_json, actor, reason, at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(entity, entityId, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, String(actor).slice(0, 80), reason ? String(reason).slice(0, 500) : null, this.now())
  }

  changes({ entity, entityId, limit = 300 } = {}) {
    const rows = entityId ? this.db.prepare('select * from changes where entity = ? and entity_id = ? order by id desc limit ?').all(entity, entityId, limit) : this.db.prepare('select * from changes order by id desc limit ?').all(limit)
    return rows.map((c) => ({ id: c.id, entity: c.entity, entityId: c.entity_id, action: c.action, before: J(c.before_json), after: J(c.after_json), actor: c.actor, reason: c.reason, at: c.at, diff: diff(J(c.before_json), J(c.after_json)) }))
  }

  // ---------- eventos para JARVIS HQ ----------
  publish({ status, taskId = null, startedAt = null, activity, progress = 0 }) {
    const ev = { agent_id: AGENT_ID, task_id: taskId, status, current_activity: String(activity).slice(0, 300), progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: startedAt ?? this.now(), updated_at: this.now() }
    const r = this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)').run(ev.agent_id, ev.task_id, ev.status, ev.current_activity, ev.progress, ev.started_at, ev.updated_at)
    const out = { id: Number(r.lastInsertRowid), ...ev }
    for (const l of this.listeners) l(out)
    return out
  }

  statusEvents({ sinceId = 0, limit = 200 } = {}) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, limit)
  }

  currentStatus() {
    return this.db.prepare('select * from status_events order by id desc limit 1').get() ?? { agent_id: AGENT_ID, task_id: null, status: 'disponible', current_activity: 'Sin actividad', progress: 0, started_at: null, updated_at: this.now() }
  }

  // ---------- persona responsable (cierres de mes, reaperturas y revisión de informes) ----------
  setAuthorizer(name, passphrase) {
    if (typeof name !== 'string' || !name.trim()) throw new TaskError(400, 'Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw new TaskError(400, 'La clave debe tener al menos 10 caracteres')
    const salt = crypto.randomBytes(16).toString('hex')
    const h = crypto.scryptSync(passphrase, salt, 32).toString('hex')
    this.db.prepare('insert into authorizer (id, name, salt, hash, created_at) values (1, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at').run(name.trim().slice(0, 80), salt, h, this.now())
    this.log(null, 'info', `Persona responsable configurada: ${name.trim()}`)
  }

  authorizer() {
    const a = this.db.prepare('select name, created_at from authorizer where id = 1').get()
    return { configured: Boolean(a), name: a?.name ?? null, since: a?.created_at ?? null }
  }

  verifyAuthorizer(passphrase) {
    const a = this.db.prepare('select * from authorizer where id = 1').get()
    if (!a) throw new TaskError(409, 'No hay persona responsable configurada (npm run autorizador en el servidor)')
    const since = new Date(Date.parse(this.now()) - LOCK_MS).toISOString()
    if (this.db.prepare('select count(*) n from auth_failures where at > ?').get(since).n >= LOCK_FAILS) throw new TaskError(429, 'Demasiados intentos fallidos. Espera 15 minutos.')
    const ok = typeof passphrase === 'string' && passphrase && crypto.timingSafeEqual(crypto.scryptSync(passphrase, a.salt, 32), Buffer.from(a.hash, 'hex'))
    if (!ok) {
      this.db.prepare('insert into auth_failures (at) values (?)').run(this.now())
      throw new TaskError(403, 'Clave incorrecta')
    }
    this.db.prepare('delete from auth_failures').run()
    return a.name
  }

  // ---------- clientes (solo datos del negocio) ----------
  createClient(body = {}, by = 'api', { source = 'manual', externalRef = null, example = false } = {}) {
    const name = str(body.name, 120)
    if (!name || name.length < 2) throw new TaskError(400, 'Falta el nombre del cliente')
    for (const f of ['name', 'notes', 'sector', 'location']) if (body[f] && PERSONAL.test(String(body[f]))) throw new TaskError(400, `${f}: no guardes datos personales (emails, teléfonos, DNI, IBAN). Solo datos del negocio.`)
    const id = uid('cli')
    const now = this.now()
    this.db.prepare('insert into clients (id, name, sector, location, notes, source, external_ref, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name, str(body.sector, 60), str(body.location, 80), str(body.notes, 500), source, externalRef, example ? 1 : 0, now, now)
    this.change('cliente', id, 'alta', null, { name, source }, by)
    return this.getClient(id)
  }

  requireClient(id) {
    const c = typeof id === 'string' ? this.db.prepare('select * from clients where id = ?').get(id) : null
    if (!c) throw new TaskError(404, 'Cliente no encontrado')
    return c
  }

  getClient(id) {
    const c = rowClient(this.requireClient(id))
    const ms = this.movements({ client: id })
    return { ...c, totals: totals(ms), projects: this.db.prepare('select id, name, status from projects where client_id = ?').all(id) }
  }

  listClients() {
    const all = this.movements()
    return this.db.prepare('select * from clients order by name').all().map((c) => {
      const t = totals(all.filter((m) => m.clientId === c.id))
      return { ...rowClient(c), cobrado: t.income.cobrado, pendiente: t.pendingCollection, resultCash: t.resultCash }
    })
  }

  // ---------- proyectos ----------
  createProject(body = {}, by = 'api', { source = 'manual', externalRef = null, pmRef = null, example = false } = {}) {
    const name = str(body.name, 160)
    if (!name || name.length < 2) throw new TaskError(400, 'Falta el nombre del proyecto')
    if (body.clientId) this.requireClient(body.clientId)
    for (const f of ['startDate', 'endDate']) if (body[f] && !validDate(body[f])) throw new TaskError(400, `${f}: usa AAAA-MM-DD`)
    const bi = optMoney(body.budgetIncome, 'budgetIncome (presupuesto de venta)')
    const bc = optMoney(body.budgetCost, 'budgetCost (presupuesto de coste)')
    const id = uid('prj')
    const now = this.now()
    this.db.prepare('insert into projects (id, name, client_id, status, budget_income_cents, budget_cost_cents, start_date, end_date, notes, source, external_ref, pm_ref_json, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name, body.clientId ?? null, 'abierto', bi, bc, body.startDate ?? null, body.endDate ?? null, str(body.notes, 1000), source, externalRef, pmRef ? JSON.stringify(pmRef) : null, example ? 1 : 0, now, now)
    this.change('proyecto', id, 'alta', null, { name, budgetIncomeCents: bi, budgetCostCents: bc, source }, by)
    return this.getProject(id)
  }

  requireProject(id) {
    const p = typeof id === 'string' ? this.db.prepare('select * from projects where id = ?').get(id) : null
    if (!p) throw new TaskError(404, 'Proyecto no encontrado')
    return p
  }

  updateProject(id, body = {}, by = 'api') {
    const p = this.requireProject(id)
    const before = rowProject(p)
    const set = {}
    if (body.name !== undefined) set.name = str(body.name, 160) ?? p.name
    if (body.status !== undefined) {
      if (!PROJECT_STATUS[body.status]) throw new TaskError(400, `status: ${Object.keys(PROJECT_STATUS).join(', ')}`)
      set.status = body.status
    }
    if (body.clientId !== undefined) {
      if (body.clientId) this.requireClient(body.clientId)
      set.client_id = body.clientId || null
    }
    if (body.budgetIncome !== undefined) set.budget_income_cents = optMoney(body.budgetIncome, 'budgetIncome')
    if (body.budgetCost !== undefined) set.budget_cost_cents = optMoney(body.budgetCost, 'budgetCost')
    for (const [f, col] of [['startDate', 'start_date'], ['endDate', 'end_date']]) {
      if (body[f] === undefined) continue
      if (body[f] && !validDate(body[f])) throw new TaskError(400, `${f}: usa AAAA-MM-DD`)
      set[col] = body[f] || null
    }
    if (body.notes !== undefined) set.notes = str(body.notes, 1000)
    if (!Object.keys(set).length) throw new TaskError(400, 'Nada que cambiar')
    if ((set.budget_income_cents !== undefined || set.budget_cost_cents !== undefined) && !str(body.reason, 300)) throw new TaskError(400, 'Cambiar un presupuesto exige un motivo (reason)')
    const cols = Object.keys(set)
    this.db.prepare(`update projects set ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? where id = ?`).run(...cols.map((c) => set[c]), this.now(), id)
    this.change('proyecto', id, 'cambio', before, rowProject(this.requireProject(id)), by, body.reason)
    return this.getProject(id)
  }

  projectFinance(p, all, ai) {
    const ms = all.filter((m) => m.projectId === p.id)
    const t = totals(ms, { aiEstimates: ai.filter((a) => a.projectId === p.id) })
    return { totals: t, budget: budgetVsActual(rowProject(p), t) }
  }

  getProject(id) {
    const p = this.requireProject(id)
    const all = this.movements()
    const ai = this.aiEstimates()
    const f = this.projectFinance(p, all, ai)
    const client = p.client_id ? this.db.prepare('select id, name from clients where id = ?').get(p.client_id) : null
    return {
      ...rowProject(p), client, ...f,
      movements: all.filter((m) => m.projectId === id),
      aiUsage: this.listAiUsage({ project: id }),
      alerts: this.alerts().filter((a) => a.ref === id || all.some((m) => m.projectId === id && m.id === a.ref)),
      history: this.changes({ entity: 'proyecto', entityId: id }),
    }
  }

  listProjects({ status } = {}) {
    const all = this.movements()
    const ai = this.aiEstimates()
    const clients = new Map(this.db.prepare('select id, name from clients').all().map((c) => [c.id, c.name]))
    return this.db.prepare('select * from projects order by status, updated_at desc').all()
      .filter((p) => !status || p.status === status)
      .map((p) => ({ ...rowProject(p), clientName: clients.get(p.client_id) ?? null, ...this.projectFinance(p, all, ai) }))
  }

  // ---------- movimientos ----------
  closedMonths() {
    return this.db.prepare('select * from closed_months order by month desc').all()
  }

  assertOpen(m, what = 'Ese movimiento') {
    const mo = monthOf(m)
    if (this.db.prepare('select 1 from closed_months where month = ?').get(mo)) throw new TaskError(409, `${what} pertenece a ${mo}, que está cerrado. Reabre el mes (con la clave) para cambiarlo.`)
  }

  validateMovement(b, base = null) {
    const kind = b.kind ?? base?.kind
    if (!KINDS[kind]) throw new TaskError(400, 'kind: ingreso o gasto')
    const status = b.status ?? base?.status ?? 'previsto'
    if (!STATUS[kind][status]) throw new TaskError(400, `status para ${kind}: ${Object.keys(STATUS[kind]).join(', ')}`)
    const amountCents = b.amount !== undefined ? money(b.amount, 'amount') : base?.amountCents
    if (!amountCents) throw new TaskError(400, 'amount: falta el importe (base imponible, sin IVA)')
    let vatPct = b.vatPct !== undefined ? (b.vatPct === null || b.vatPct === '' ? null : Number(b.vatPct)) : (base?.vatPct ?? null)
    if (vatPct !== null && !VAT_RATES.includes(vatPct)) throw new TaskError(400, `vatPct: ${VAT_RATES.join(', ')} o vacío`)
    const date = b.date ?? base?.date ?? this.today()
    if (!validDate(date)) throw new TaskError(400, 'date: usa AAAA-MM-DD')
    const dueDate = b.dueDate !== undefined ? b.dueDate || null : (base?.dueDate ?? null)
    if (dueDate && !validDate(dueDate)) throw new TaskError(400, 'dueDate: usa AAAA-MM-DD')
    let paidDate = b.paidDate !== undefined ? b.paidDate || null : (base?.paidDate ?? null)
    const settled = status === 'cobrado' || status === 'pagado'
    if (!settled) paidDate = null
    else if (!paidDate) paidDate = base ? this.today() : date // al marcarlo después como cobrado/pagado, la fecha es la de hoy, no la de la factura
    if (paidDate && !validDate(paidDate)) throw new TaskError(400, 'paidDate: usa AAAA-MM-DD')
    const defCat = kind === 'ingreso' ? 'servicio' : 'otros_gastos'
    const category = b.category ?? (base && base.kind === kind ? base.category : defCat)
    if (!CATEGORIES[kind][category]) throw new TaskError(400, `category para ${kind}: ${Object.keys(CATEGORIES[kind]).join(', ')}`)
    const concept = b.concept !== undefined ? str(b.concept, 200) : base?.concept
    if (!concept || concept.length < 3) throw new TaskError(400, 'concept: describe el movimiento (mín. 3 caracteres)')
    const counterparty = b.counterparty !== undefined ? str(b.counterparty, 120) : (base?.counterparty ?? null)
    const invoiceRef = b.invoiceRef !== undefined ? str(b.invoiceRef, 60) : (base?.invoiceRef ?? null)
    for (const [f, v] of [['concept', concept], ['counterparty', counterparty], ['invoiceRef', invoiceRef]]) if (v && PERSONAL.test(v)) throw new TaskError(400, `${f}: no guardes datos personales (emails, teléfonos, DNI, IBAN)`)
    const coversMonth = b.coversMonth !== undefined ? b.coversMonth || null : (base?.coversMonth ?? null)
    if (coversMonth && !MONTH.test(coversMonth)) throw new TaskError(400, 'coversMonth: usa AAAA-MM')
    const estimate = b.estimate !== undefined ? Boolean(b.estimate) : Boolean(base?.estimate)
    const estimateBasis = b.estimateBasis !== undefined ? str(b.estimateBasis, 300) : (base?.estimateBasis ?? null)
    if (estimate && status !== 'previsto') throw new TaskError(400, 'Un importe estimado solo puede estar «previsto». Cuando se pague o cobre, registra el importe real.')
    if (estimate && !estimateBasis) throw new TaskError(400, 'estimateBasis: explica en qué se basa la estimación')
    const projectId = b.projectId !== undefined ? b.projectId || null : (base?.projectId ?? null)
    let clientId = b.clientId !== undefined ? b.clientId || null : (base?.clientId ?? null)
    if (projectId) {
      const p = this.requireProject(projectId)
      if (!clientId && p.client_id) clientId = p.client_id
      if (clientId && p.client_id && clientId !== p.client_id) throw new TaskError(400, 'El cliente no coincide con el del proyecto')
    }
    if (clientId) this.requireClient(clientId)
    return { kind, status, amountCents, vatPct, date, dueDate, paidDate, category, concept, counterparty, invoiceRef, coversMonth, estimate: estimate && status === 'previsto', estimateBasis: estimate ? estimateBasis : null, projectId, clientId }
  }

  createMovement(body = {}, by = 'api', { source = 'manual', sourceRef = null, example = false, quiet = false } = {}) {
    const v = this.validateMovement(body)
    this.assertOpen(v, 'El movimiento')
    if (sourceRef && this.db.prepare('select 1 from movements where source_ref = ?').get(sourceRef)) throw new TaskError(409, `Ya se importó ese registro (${sourceRef}): no se cuenta dos veces`)
    const id = uid('mov')
    const now = this.now()
    this.db.prepare(`insert into movements (id, kind, status, amount_cents, vat_pct, date, due_date, paid_date, category, project_id, client_id, counterparty, concept, invoice_ref, covers_month, estimate, estimate_basis, source, source_ref, example, created_by, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, v.kind, v.status, v.amountCents, v.vatPct, v.date, v.dueDate, v.paidDate, v.category, v.projectId, v.clientId, v.counterparty, v.concept, v.invoiceRef, v.coversMonth, v.estimate ? 1 : 0, v.estimateBasis, source, sourceRef, example ? 1 : 0, String(by).slice(0, 80), now, now)
    const m = this.getMovementRow(id)
    this.change('movimiento', id, 'alta', null, snapshot(m), by)
    // En una importación (quiet) los duplicados se buscan una sola vez al final.
    const dups = quiet ? [] : findDuplicates(this.movements(), { dismissed: this.dismissedSet() }).filter((d) => d.a === id || d.b === id)
    if (!quiet) this.publish({ status: 'registrando', taskId: id, activity: `${KINDS[v.kind]} ${STATUS[v.kind][v.status].toLowerCase()}: ${v.concept} · ${fmt(v.amountCents)}${dups.length ? ' · posible duplicado' : ''}`, progress: 100 })
    return { ...m, possibleDuplicates: dups }
  }

  getMovementRow(id) {
    const r = this.db.prepare('select * from movements where id = ?').get(id)
    if (!r) throw new TaskError(404, 'Movimiento no encontrado')
    const m = rowMovement(r)
    m.month = monthOf(m)
    return m
  }

  getMovement(id) {
    return { ...this.getMovementRow(id), history: this.changes({ entity: 'movimiento', entityId: id }) }
  }

  updateMovement(id, body = {}, by = 'api') {
    const before = this.getMovementRow(id)
    if (before.voided) throw new TaskError(409, 'Movimiento anulado: no se modifica (crea uno nuevo)')
    if (body.version !== undefined && Number(body.version) !== before.version) throw new TaskError(409, `Versión desactualizada (actual: ${before.version}). Recarga antes de guardar.`)
    this.assertOpen(before)
    const v = this.validateMovement(body, before)
    this.assertOpen(v, 'La nueva fecha')
    const amountChanged = v.amountCents !== before.amountCents || v.kind !== before.kind
    if (amountChanged && !str(body.reason, 300)) throw new TaskError(400, 'Cambiar el importe o el tipo exige un motivo (reason)')
    this.db.prepare(`update movements set kind = ?, status = ?, amount_cents = ?, vat_pct = ?, date = ?, due_date = ?, paid_date = ?, category = ?, project_id = ?, client_id = ?, counterparty = ?, concept = ?, invoice_ref = ?, covers_month = ?, estimate = ?, estimate_basis = ?, version = version + 1, updated_at = ? where id = ?`)
      .run(v.kind, v.status, v.amountCents, v.vatPct, v.date, v.dueDate, v.paidDate, v.category, v.projectId, v.clientId, v.counterparty, v.concept, v.invoiceRef, v.coversMonth, v.estimate ? 1 : 0, v.estimateBasis, this.now(), id)
    const after = this.getMovementRow(id)
    this.change('movimiento', id, before.status !== after.status ? `estado: ${before.status} → ${after.status}` : 'cambio', snapshot(before), snapshot(after), by, body.reason)
    this.publish({ status: 'registrando', taskId: id, activity: `Movimiento actualizado: ${after.concept} · ${after.statusLabel} · ${fmt(after.amountCents)}`, progress: 100 })
    return this.getMovement(id)
  }

  // Anular (nunca borrar): queda en el historial y deja de contar.
  voidMovement(id, { reason } = {}, by = 'api') {
    const before = this.getMovementRow(id)
    if (before.voided) throw new TaskError(409, 'Ya está anulado')
    this.assertOpen(before)
    const why = str(reason, 300)
    if (!why) throw new TaskError(400, 'Anular exige un motivo (reason)')
    this.db.prepare('update movements set voided = 1, void_reason = ?, version = version + 1, updated_at = ? where id = ?').run(why, this.now(), id)
    this.change('movimiento', id, 'anulación', snapshot(before), snapshot(this.getMovementRow(id)), by, why)
    return this.getMovement(id)
  }

  // Copia un gasto o ingreso recurrente (cuota de herramienta, mantenimiento) como «previsto» del mes siguiente.
  repeatMovement(id, by = 'api') {
    const m = this.getMovementRow(id)
    const next = (d) => {
      if (!d) return null
      const [y, mo, day] = d.split('-').map(Number)
      const ny = mo === 12 ? y + 1 : y
      const nm = mo === 12 ? 1 : mo + 1
      const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
      return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`
    }
    return this.createMovement({ kind: m.kind, status: 'previsto', amount: m.amountCents / 100, vatPct: m.vatPct, date: next(m.date), dueDate: next(m.dueDate ?? m.date), category: m.category, projectId: m.projectId, clientId: m.clientId, counterparty: m.counterparty, concept: m.concept }, by, { source: `repetido:${m.id}` })
  }

  movements({ project, client, kind, status, category, from, to, q, includeVoided = true } = {}) {
    let rows = this.db.prepare('select * from movements order by date desc, created_at desc, rowid desc').all().map(rowMovement)
    for (const m of rows) m.month = monthOf(m)
    if (!includeVoided) rows = rows.filter((m) => !m.voided)
    if (project) rows = rows.filter((m) => (project === 'none' ? !m.projectId : m.projectId === project))
    if (client) rows = rows.filter((m) => m.clientId === client)
    if (kind) rows = rows.filter((m) => m.kind === kind)
    if (status) rows = rows.filter((m) => m.status === status)
    if (category) rows = rows.filter((m) => m.category === category)
    if (from) rows = rows.filter((m) => m.month >= from.slice(0, 7))
    if (to) rows = rows.filter((m) => m.month <= to.slice(0, 7))
    if (q) rows = rows.filter((m) => normName(`${m.concept} ${m.counterparty ?? ''} ${m.invoiceRef ?? ''}`).includes(normName(q)))
    return rows
  }

  // Importación CSV: fecha;tipo;estado;importe;iva;concepto;contraparte;categoria;factura;vencimiento;fecha_pago;proyecto;estimado;base_estimacion
  importMovementsCsv(text, by = 'api', { skipExact = true } = {}) {
    const job = this.startJob('importacion_csv', by)
    const rows = parseCsv(text)
    if (!rows.length) return this.failJob(job, 'CSV vacío o sin cabecera')
    if (rows.length > 5000) return this.failJob(job, 'Máximo 5000 filas por importación')
    const projects = this.db.prepare('select id, name from projects').all()
    const findProject = (v) => (v ? (projects.find((p) => p.id === v || normName(p.name) === normName(v))?.id ?? '__missing__') : null)
    const existing = new Set(this.movements({ includeVoided: false }).map(exactKey))
    const out = { rows: rows.length, created: 0, skippedExact: 0, errors: [], possibleDuplicates: 0, ids: [] }
    this.db.exec('begin')
    try {
      rows.forEach((r, i) => {
        const line = i + 2
        try {
          const kind = { ingreso: 'ingreso', gasto: 'gasto', i: 'ingreso', g: 'gasto' }[normName(r.tipo)]
          const projectId = findProject(r.proyecto)
          if (projectId === '__missing__') throw new TaskError(400, `proyecto «${r.proyecto}» no existe`)
          const body = { kind, status: normName(r.estado) || undefined, amount: r.importe, vatPct: r.iva === '' || r.iva === undefined ? null : Number(String(r.iva).replace('%', '').trim()), date: r.fecha, concept: r.concepto, counterparty: r.contraparte || null, category: r.categoria || undefined, invoiceRef: r.factura || null, dueDate: r.vencimiento || null, paidDate: r.fecha_pago || null, projectId, estimate: ['si', 'sí', '1', 'true', 'x'].includes(normName(r.estimado)), estimateBasis: r.base_estimacion || null }
          const v = this.validateMovement(body)
          if (skipExact && existing.has(exactKey(v))) {
            out.skippedExact++
            return
          }
          const m = this.createMovement(body, by, { source: `csv:${job.id}`, quiet: true })
          existing.add(exactKey(v))
          out.created++
          out.ids.push(m.id)
        } catch (e) {
          if (!(e instanceof TaskError)) throw e
          out.errors.push({ line, message: e.message })
        }
      })
      const order = new Map(out.ids.map((id, i) => [id, i]))
      const dup = new Set()
      for (const d of findDuplicates(this.movements(), { dismissed: this.dismissedSet() })) {
        const [a, b] = [order.get(d.a) ?? -1, order.get(d.b) ?? -1]
        if (a >= 0 || b >= 0) dup.add(Math.max(a, b)) // de cada pareja cuenta el que llegó después
      }
      out.possibleDuplicates = dup.size
      this.db.exec('commit')
    } catch (e) {
      this.db.exec('rollback')
      throw e
    }
    return this.finishJob(job, out, `CSV importado: ${out.created} movimientos nuevos, ${out.skippedExact} repetidos omitidos, ${out.errors.length} filas con errores`)
  }

  // ---------- trabajos (importaciones y sincronizaciones) con eventos ----------
  startJob(type, by) {
    const job = { id: uid('job'), type, startedAt: this.now() }
    this.db.prepare("insert into jobs (id, type, status, requested_by, started_at) values (?, ?, 'en_curso', ?, ?)").run(job.id, type, String(by).slice(0, 80), job.startedAt)
    this.publish({ status: 'importando', taskId: job.id, startedAt: job.startedAt, activity: `Iniciado: ${type.replace(/_/g, ' ')}`, progress: 5 })
    return job
  }

  finishJob(job, result, activity) {
    this.db.prepare("update jobs set status = 'completado', result_json = ?, finished_at = ? where id = ?").run(JSON.stringify(result), this.now(), job.id)
    this.log(job.id, 'info', activity)
    this.publish({ status: 'completado', taskId: job.id, startedAt: job.startedAt, activity, progress: 100 })
    return { jobId: job.id, ...result }
  }

  failJob(job, message, status = 400) {
    this.db.prepare("update jobs set status = 'error', error = ?, finished_at = ? where id = ?").run(message, this.now(), job.id)
    this.log(job.id, 'error', message)
    this.publish({ status: 'error', taskId: job.id, startedAt: job.startedAt, activity: message, progress: 100 })
    throw new TaskError(status, message)
  }

  // Al arrancar el servidor: importaciones o lecturas que se cortaron a mitad quedan en error (se pueden repetir sin duplicar).
  recoverInterrupted() {
    this.db.prepare("update jobs set status = 'error', error = 'Interrumpido por un reinicio del servicio', finished_at = ? where status = 'en_curso'").run(this.now())
  }

  jobs() {
    return this.db.prepare('select * from jobs order by started_at desc limit 100').all().map((j) => ({ ...j, result: J(j.result_json), result_json: undefined }))
  }

  // ---------- duplicados ----------
  dismissedSet() {
    return new Set(this.db.prepare('select pair from dismissed_duplicates').all().map((d) => d.pair))
  }

  duplicates() {
    const all = this.movements()
    const byId = new Map(all.map((m) => [m.id, m]))
    return findDuplicates(all, { dismissed: this.dismissedSet() }).map((d) => ({ ...d, movementA: byId.get(d.a), movementB: byId.get(d.b) }))
  }

  dismissDuplicate({ pair, reason } = {}, by = 'api') {
    const ids = String(pair ?? '').split('|')
    if (ids.length !== 2) throw new TaskError(400, 'pair: «idA|idB»')
    ids.forEach((i) => this.getMovementRow(i))
    const key = [...ids].sort().join('|')
    this.db.prepare('insert or ignore into dismissed_duplicates (pair, by, reason, at) values (?, ?, ?, ?)').run(key, String(by).slice(0, 80), str(reason, 300), this.now())
    this.change('duplicado', key, 'descartado', null, { pair: key }, by, reason)
    return { pair: key, dismissed: true }
  }

  // ---------- costes de modelos de IA (registros de consumo; siempre ESTIMACIONES) ----------
  // Entrada directa (JARVIS o un agente): {items:[{agent, model, date, costUsd, calls?, inputTokens?, outputTokens?, projectId?, ref}]}
  addAiUsage(items, by = 'api', { example = false } = {}) {
    if (!Array.isArray(items) || !items.length) throw new TaskError(400, 'items: lista de consumos')
    if (items.length > 2000) throw new TaskError(400, 'Máximo 2000 consumos por envío')
    const out = { created: 0, duplicates: 0, errors: [] }
    items.forEach((it, i) => {
      try {
        if (!it || typeof it !== 'object') throw new TaskError(400, 'cada consumo debe ser un objeto')
        const agent = str(it.agent, 40)
        const model = str(it.model, 80)
        const ref = str(it.ref, 200)
        if (!agent || !model) throw new TaskError(400, 'agent y model son obligatorios')
        if (!ref) throw new TaskError(400, 'ref: identificador único del registro (evita contarlo dos veces)')
        if (!validDate(it.date)) throw new TaskError(400, 'date: AAAA-MM-DD')
        let micros
        try {
          micros = usdToMicros(it.costUsd)
        } catch (e) {
          throw new TaskError(400, e.message)
        }
        if (it.projectId) this.requireProject(it.projectId)
        const fullRef = `${agent}:${ref}`
        if (this.db.prepare('select 1 from ai_usage where ref = ?').get(fullRef)) {
          out.duplicates++
          return
        }
        this.insertAi({ agent, model, date: it.date, calls: it.calls, inputTokens: it.inputTokens, outputTokens: it.outputTokens, micros, projectId: it.projectId ?? null, source: 'envio', ref: fullRef, example })
        out.created++
      } catch (e) {
        if (!(e instanceof TaskError)) throw e
        out.errors.push({ index: i, message: e.message })
      }
    })
    if (out.created) this.change('consumo_ia', 'envio', 'alta', null, { created: out.created }, by)
    return out
  }

  insertAi({ agent, model, date, calls, inputTokens, outputTokens, micros, projectId, source, ref, baseline = false, example = false }) {
    const int = (v) => (Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null)
    this.db.prepare('insert into ai_usage (id, agent, model, provider, date, calls, input_tokens, output_tokens, micros, project_id, source, ref, baseline, example, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(uid('aiu'), agent, model, providerOf(model), date, int(calls), int(inputTokens), int(outputTokens), micros, projectId, source, ref, baseline ? 1 : 0, example ? 1 : 0, this.now())
  }

  // Lee GET /v1/models de cada agente configurado y registra solo la DIFERENCIA con la última lectura
  // (los agentes dan acumulados). La primera lectura se marca «acumulado inicial» porque no tiene fecha exacta.
  async syncModelUsage(by = 'api') {
    const sources = this.config.usageSources
    if (!sources.length) throw new TaskError(409, 'No hay fuentes de consumo configuradas (MODEL_USAGE_SOURCES)')
    const job = this.startJob('sincronizar_consumo_ia', by)
    const out = { sources: [], created: 0 }
    for (const [i, s] of sources.entries()) {
      const res = { id: s.id, ok: false, created: 0 }
      try {
        const st = await this.integrations.modelUsage(s)
        for (const u of st?.usage ?? []) {
          const role = String(u.role ?? 'general').slice(0, 40)
          const model = String(u.model_id ?? 'desconocido').slice(0, 80)
          const micros = usdToMicros(u.cost_usd ?? 0)
          const calls = Number(u.calls) || 0
          const snap = this.db.prepare('select * from ai_snapshots where agent = ? and model = ? and role = ?').get(s.id, model, role)
          if (!snap) {
            // Primera lectura: el acumulado histórico, sin fecha exacta → «acumulado inicial».
            if (micros > 0 || calls > 0) {
              this.insertAi({ agent: s.id, model, date: this.today(), calls, micros, projectId: null, source: `sync:${s.id}`, ref: `${s.id}:${model}:${role}:${micros}:${calls}`, baseline: true })
              res.created++
            }
          } else if (micros > snap.micros) {
            this.insertAi({ agent: s.id, model, date: this.today(), calls: Math.max(0, calls - snap.calls), micros: micros - snap.micros, projectId: null, source: `sync:${s.id}`, ref: `${s.id}:${model}:${role}:${micros}:${calls}:${job.id}` })
            res.created++
          } else if (micros < snap.micros) {
            this.log(job.id, 'warn', `${s.id}/${model}: el contador bajó (¿base de datos reiniciada?). Se toma como nueva referencia sin restar nada.`)
          }
          this.db.prepare('insert into ai_snapshots (agent, model, role, micros, calls, updated_at) values (?, ?, ?, ?, ?, ?) on conflict(agent, model, role) do update set micros = excluded.micros, calls = excluded.calls, updated_at = excluded.updated_at').run(s.id, model, role, micros, calls, this.now())
        }
        res.ok = true
      } catch (e) {
        res.error = e.message
        this.log(job.id, 'error', `Consumo de ${s.id}: ${e.message}`)
      }
      out.created += res.created
      out.sources.push(res)
      this.publish({ status: 'importando', taskId: job.id, startedAt: job.startedAt, activity: `Consumo de modelos: ${s.id} ${res.ok ? 'leído' : 'no disponible'}`, progress: 5 + ((i + 1) / sources.length) * 90 })
    }
    return this.finishJob(job, out, `Consumo de modelos sincronizado: ${out.created} registros nuevos de ${out.sources.filter((x) => x.ok).length}/${sources.length} fuentes`)
  }

  listAiUsage({ month: mo, project, agent } = {}) {
    return this.db.prepare('select * from ai_usage order by date desc, created_at desc, rowid desc limit 5000').all()
      .filter((a) => (!mo || a.date.startsWith(mo)) && (!project || a.project_id === project) && (!agent || a.agent === agent))
      .map((a) => ({ id: a.id, agent: a.agent, model: a.model, provider: a.provider, date: a.date, calls: a.calls, inputTokens: a.input_tokens, outputTokens: a.output_tokens, usd: a.micros / 1_000_000, micros: a.micros, projectId: a.project_id, source: a.source, baseline: Boolean(a.baseline), example: Boolean(a.example), type: 'estimación' }))
  }

  // Estimaciones agregadas por proveedor, mes y proyecto; convertidas a € solo si hay tipo de cambio.
  aiEstimates(movements = null) {
    const agg = new Map()
    for (const a of this.db.prepare('select provider, substr(date, 1, 7) month, project_id, sum(micros) micros from ai_usage group by provider, month, project_id').all()) {
      agg.set(`${a.provider}|${a.month}|${a.project_id ?? ''}`, { provider: a.provider, month: a.month, projectId: a.project_id, micros: a.micros, eurCents: microsToEurCents(a.micros, this.config.usdEurRate4) })
    }
    return markSupersededAi([...agg.values()], movements ?? this.movements())
  }

  aiSummary({ month: mo } = {}) {
    const est = this.aiEstimates().filter((a) => !mo || a.month === mo)
    const real = this.movements({ includeVoided: false }).filter((m) => m.kind === 'gasto' && ['ia', 'herramientas', 'hosting'].includes(m.category) && (!mo || m.month === mo))
    const byAgent = this.db.prepare('select agent, model, provider, substr(date, 1, 7) month, sum(micros) micros, sum(calls) calls from ai_usage group by agent, model, month order by month desc, micros desc').all().filter((r) => !mo || r.month === mo)
    return {
      rate: this.config.usdEurRate4 ? { usdEur: this.config.usdEurRate4 / 10000, source: 'USD_EUR_RATE (fijado por la persona en la configuración)' } : null,
      estimates: est.map((e) => ({ ...e, usd: e.micros / 1_000_000 })),
      byAgent: byAgent.map((r) => ({ ...r, usd: r.micros / 1_000_000 })),
      estimatedUsdMicros: est.length ? sum(est.filter((e) => !e.superseded).map((e) => e.micros)) : null,
      supersededUsdMicros: est.length ? sum(est.filter((e) => e.superseded).map((e) => e.micros)) : null,
      realByCategory: Object.fromEntries(['ia', 'herramientas', 'hosting'].map((c) => {
        const ms = real.filter((m) => m.category === c)
        return [c, { pagado: ms.filter((m) => m.status === 'pagado').length ? sum(ms.filter((m) => m.status === 'pagado').map((m) => m.amountCents)) : null, previsto: ms.filter((m) => m.status === 'previsto').length ? sum(ms.filter((m) => m.status === 'previsto').map((m) => m.amountCents)) : null }]
      })),
      realByProvider: Object.values(real.filter((m) => m.status === 'pagado').reduce((acc, m) => {
        const k = normName(m.counterparty) || 'sin proveedor'
        acc[k] ??= { provider: m.counterparty ?? 'sin proveedor', category: m.category, cents: 0, count: 0 }
        acc[k].cents += m.amountCents
        acc[k].count++
        return acc
      }, {})).sort((a, b) => b.cents - a.cents),
      note: 'Los costes de los registros de consumo son ESTIMACIONES (tokens × precio configurado en cada agente). La factura real del proveedor se registra como gasto «ia»; cuando existe para ese proveedor y mes, la estimación queda sustituida y no se suma.',
    }
  }

  // ---------- presupuestos por categoría y mes ----------
  setBudget(body = {}, by = 'api', { example = false } = {}) {
    const ref = String(body.category ?? '')
    if (!CATEGORIES.gasto[ref]) throw new TaskError(400, `category: ${Object.keys(CATEGORIES.gasto).join(', ')}`)
    if (!MONTH.test(body.month ?? '')) throw new TaskError(400, 'month: AAAA-MM')
    const cents = money(body.amount, 'amount')
    const prev = this.db.prepare("select * from budgets where scope = 'categoria' and ref = ? and month = ?").get(ref, body.month)
    if (prev) this.db.prepare('update budgets set amount_cents = ? where id = ?').run(cents, prev.id)
    else this.db.prepare("insert into budgets (id, scope, ref, month, amount_cents, example, created_at) values (?, 'categoria', ?, ?, ?, ?, ?)").run(uid('bud'), ref, body.month, cents, example ? 1 : 0, this.now())
    this.change('presupuesto', `${ref}:${body.month}`, prev ? 'cambio' : 'alta', prev ? { amountCents: prev.amount_cents } : null, { amountCents: cents }, by, body.reason)
    return this.listBudgets()
  }

  deleteBudget(id, by = 'api') {
    const b = this.db.prepare('select * from budgets where id = ?').get(id)
    if (!b) throw new TaskError(404, 'Presupuesto no encontrado')
    this.db.prepare('delete from budgets where id = ?').run(id)
    this.change('presupuesto', `${b.ref}:${b.month}`, 'baja', { amountCents: b.amount_cents }, null, by)
    return this.listBudgets()
  }

  budgetRows() {
    return this.db.prepare('select * from budgets order by month desc, ref').all().map((b) => ({ id: b.id, scope: b.scope, ref: b.ref, label: CATEGORIES.gasto[b.ref] ?? b.ref, month: b.month, amountCents: b.amount_cents, example: Boolean(b.example) }))
  }

  listBudgets() {
    const live = this.movements({ includeVoided: false })
    const ai = this.aiEstimates()
    const projects = this.listProjects().filter((p) => p.budgetCostCents || p.budgetIncomeCents).map((p) => ({ id: p.id, name: p.name, status: p.status, ...p.budget, example: p.example }))
    const categories = this.budgetRows().map((b) => {
      const ms = live.filter((m) => m.kind === 'gasto' && m.category === b.ref && m.month === b.month)
      const paid = ms.filter((m) => m.status === 'pagado')
      const pending = ms.filter((m) => m.status === 'previsto')
      const aiEur = b.ref === 'ia' ? ai.filter((a) => a.month === b.month && !a.superseded && a.eurCents !== null) : []
      const paidC = paid.length ? sum(paid.map((m) => m.amountCents)) : null
      const fcC = ms.length || aiEur.length ? sum(ms.map((m) => m.amountCents)) + sum(aiEur.map((a) => a.eurCents)) : null
      return { ...b, paid: paidC, forecast: fcC, pending: pending.length ? sum(pending.map((m) => m.amountCents)) : null, usedPct: paidC === null ? null : Math.round((paidC / b.amountCents) * 1000) / 10, deviation: fcC === null ? null : fcC - b.amountCents }
    })
    return { projects, categories }
  }

  // ---------- análisis ----------
  alerts() {
    const ms = this.movements()
    return alerts({ movements: ms, projects: this.db.prepare('select * from projects').all().map(rowProject), budgets: this.budgetRows(), aiRows: this.aiEstimates(ms), today: this.today(), fmt })
  }

  monthly({ from, to } = {}) {
    const t = this.today().slice(0, 7)
    const [y, m] = t.split('-').map(Number)
    const defFrom = m >= 6 ? `${y}-${String(m - 5).padStart(2, '0')}` : `${y - 1}-${String(m + 7).padStart(2, '0')}`
    const f = from && MONTH.test(from) ? from : defFrom
    const tt = to && MONTH.test(to) ? to : t
    if (f > tt) throw new TaskError(400, 'from debe ser anterior a to')
    const span = (Number(tt.slice(0, 4)) - Number(f.slice(0, 4))) * 12 + Number(tt.slice(5)) - Number(f.slice(5))
    if (span > 60) throw new TaskError(400, 'Máximo 60 meses')
    const ms = this.movements()
    return { from: f, to: tt, rows: monthly(ms, this.aiEstimates(ms), { from: f, to: tt }) }
  }

  summary() {
    const ms = this.movements()
    const ai = this.aiEstimates(ms)
    const thisMonth = this.today().slice(0, 7)
    const all = totals(ms, { aiEstimates: ai })
    const cur = totals(ms.filter((m) => m.month === thisMonth), { aiEstimates: ai.filter((a) => a.month === thisMonth) })
    const al = this.alerts()
    return {
      today: this.today(), month: thisMonth, total: all, current: cur,
      aiMonth: { usdMicros: ai.filter((a) => a.month === thisMonth && !a.superseded).reduce((s, a) => s + a.micros, 0) || null, eurCents: cur.expense.iaEstimada, iaPagada: (() => {
        const x = ms.filter((m) => !m.voided && m.kind === 'gasto' && m.category === 'ia' && m.status === 'pagado' && m.month === thisMonth)
        return x.length ? sum(x.map((m) => m.amountCents)) : null
      })() },
      counts: { clients: this.db.prepare('select count(*) n from clients').get().n, projects: this.db.prepare("select count(*) n from projects where status = 'abierto'").get().n, movements: all.counts.movements, duplicates: this.duplicates().length, reportsPending: this.db.prepare("select count(*) n from reports where status = 'pendiente_revision'").get().n },
      alerts: al, monthly: this.monthly().rows, closedMonths: this.closedMonths().map((c) => c.month),
      rateConfigured: Boolean(this.config.usdEurRate4),
    }
  }

  // ---------- cierre de mes (con clave): bloquea cambios en ese periodo ----------
  closeMonth({ month: mo, passphrase } = {}) {
    if (!MONTH.test(mo ?? '')) throw new TaskError(400, 'month: AAAA-MM')
    if (mo >= this.today().slice(0, 7)) throw new TaskError(409, 'Solo se pueden cerrar meses ya terminados')
    if (this.db.prepare('select 1 from closed_months where month = ?').get(mo)) throw new TaskError(409, 'Ese mes ya está cerrado')
    const by = this.verifyAuthorizer(passphrase)
    this.db.prepare('insert into closed_months (month, by, at) values (?, ?, ?)').run(mo, by, this.now())
    this.change('cierre', mo, 'cierre de mes', null, { month: mo }, by)
    this.publish({ status: 'completado', taskId: `cierre:${mo}`, activity: `Mes ${mo} cerrado por ${by}`, progress: 100 })
    return { month: mo, closedBy: by }
  }

  reopenMonth({ month: mo, passphrase, reason } = {}) {
    if (!MONTH.test(mo ?? '')) throw new TaskError(400, 'month: AAAA-MM')
    if (!this.db.prepare('select 1 from closed_months where month = ?').get(mo)) throw new TaskError(404, 'Ese mes no está cerrado')
    if (!str(reason, 300)) throw new TaskError(400, 'Reabrir exige un motivo (reason)')
    const by = this.verifyAuthorizer(passphrase)
    this.db.prepare('delete from closed_months where month = ?').run(mo)
    this.change('cierre', mo, 'reapertura', { month: mo }, null, by, reason)
    return { month: mo, reopenedBy: by }
  }

  // ---------- informes para revisión humana ----------
  buildReport({ period = null, projectId = null } = {}) {
    if (period && !MONTH.test(period) && !/^\d{4}$/.test(period)) throw new TaskError(400, 'period: AAAA-MM, AAAA o vacío (todo)')
    const project = projectId ? rowProject(this.requireProject(projectId)) : null
    let ms = this.movements({ includeVoided: false })
    let ai = this.aiEstimates()
    if (period) {
      ms = ms.filter((m) => m.month.startsWith(period))
      ai = ai.filter((a) => a.month.startsWith(period))
    }
    if (projectId) {
      ms = ms.filter((m) => m.projectId === projectId)
      ai = ai.filter((a) => a.projectId === projectId)
    }
    const t = totals(ms, { aiEstimates: ai })
    const ids = (pred) => ms.filter(pred).map((m) => m.id)
    const al = this.alerts().filter((a) => !projectId || a.ref === projectId || ms.some((m) => m.id === a.ref))
    const missing = []
    const noProject = ms.filter((m) => !m.projectId)
    if (noProject.length && !projectId) missing.push(`${noProject.length} movimiento(s) sin proyecto asignado`)
    const noInvoice = ms.filter((m) => m.kind === 'ingreso' && m.status !== 'previsto' && !m.invoiceRef)
    if (noInvoice.length) missing.push(`${noInvoice.length} ingreso(s) facturados o cobrados sin número de factura`)
    const projs = projectId ? [project] : this.db.prepare('select * from projects').all().map(rowProject)
    const noBudget = projs.filter((p) => p.status !== 'cancelado' && !p.budgetCostCents)
    if (noBudget.length) missing.push(`${noBudget.length} proyecto(s) sin presupuesto de coste: no se puede medir la desviación`)
    if (ai.length && !this.config.usdEurRate4) missing.push('Sin tipo de cambio USD→EUR (USD_EUR_RATE): los costes estimados de IA no se suman en euros')
    if (!ms.length) missing.push('No hay movimientos en este periodo: el informe no tiene importes')
    const dups = this.duplicates().filter((d) => ms.some((m) => m.id === d.a || m.id === d.b))
    const example = ms.some((m) => m.example) || Boolean(project?.example)
    return {
      agent_id: AGENT_ID, scope: projectId ? 'proyecto' : 'general', period, project: project ? { id: project.id, name: project.name, status: project.status } : null, generatedAt: this.now(),
      example, exampleNote: example ? 'Contiene datos FICTICIOS de demostración ([DEMO]).' : null,
      facts: {
        label: 'HECHOS: movimientos cobrados y pagados registrados',
        cobrado: t.income.cobrado, pagado: t.expense.pagado, resultCash: t.resultCash, marginCashPct: t.marginCashPct, pendingCollection: t.pendingCollection,
      },
      forecasts: { label: 'PREVISIONES: lo previsto (aún no cobrado ni pagado)', ingresoPrevisto: t.income.previsto, gastoPrevisto: t.expense.previsto, resultForecast: t.resultForecast, marginForecastPct: t.marginForecastPct },
      estimates: { label: 'ESTIMACIONES: importes no confirmados', gastoEstimado: t.expense.estimado, items: ms.filter((m) => m.estimate).map((m) => ({ id: m.id, concept: m.concept, amountCents: m.amountCents, basis: m.estimateBasis })), aiUsd: ai.length ? sum(ai.filter((a) => !a.superseded).map((a) => a.micros)) / 1_000_000 : null, aiEurCents: t.expense.iaEstimada, aiSupersededUsd: ai.some((a) => a.superseded) ? sum(ai.filter((a) => a.superseded).map((a) => a.micros)) / 1_000_000 : null },
      budget: project ? budgetVsActual(project, t) : null,
      projects: projectId ? null : this.listProjects().filter((p) => !period || ms.some((m) => m.projectId === p.id)).map((p) => {
        const pt = totals(ms.filter((m) => m.projectId === p.id), { aiEstimates: ai.filter((a) => a.projectId === p.id) })
        return { id: p.id, name: p.name, status: p.status, cobrado: pt.income.cobrado, pagado: pt.expense.pagado, resultCash: pt.resultCash, resultForecast: pt.resultForecast, budgetCost: p.budgetCostCents, costUsedPct: budgetVsActual(p, pt).costUsedPct, example: p.example }
      }),
      alerts: al,
      duplicates: dups.map((d) => ({ a: d.a, b: d.b, conceptA: d.movementA.concept, conceptB: d.movementB.concept, dateA: d.movementA.date, dateB: d.movementB.date, reason: d.reason, amountCents: d.amountCents })),
      missing,
      calculation: {
        method: 'Importes en céntimos enteros; IVA aparte (no entra en el resultado). Resultado en caja = cobrado − pagado. Devengado = facturado + cobrado − pagado. Previsión = (previsto + facturado + cobrado) − (previsto + estimado + IA estimada + pagado). Los movimientos anulados no cuentan.',
        trace: { cobrado: ids((m) => m.kind === 'ingreso' && m.status === 'cobrado'), facturado: ids((m) => m.kind === 'ingreso' && m.status === 'facturado'), ingresoPrevisto: ids((m) => m.kind === 'ingreso' && m.status === 'previsto'), pagado: ids((m) => m.kind === 'gasto' && m.status === 'pagado'), gastoPrevisto: ids((m) => m.kind === 'gasto' && m.status === 'previsto' && !m.estimate), estimado: ids((m) => m.estimate) },
      },
      disclaimer: 'Informe interno de control para revisión humana. No es contabilidad oficial, ni una liquidación de impuestos, ni asesoramiento fiscal. El IVA se muestra a título informativo.',
    }
  }

  generateReport(body = {}, by = 'api') {
    const startedAt = this.now()
    const id = uid('rep')
    this.publish({ status: 'analizando', taskId: id, startedAt, activity: `Generando informe ${body.projectId ? 'de proyecto' : 'general'}${body.period ? ` · ${body.period}` : ''}`, progress: 30 })
    const content = this.buildReport(body)
    const h = hash(content)
    this.db.prepare("insert into reports (id, scope, period, project_id, content_json, hash, status, example, created_by, created_at) values (?, ?, ?, ?, ?, ?, 'pendiente_revision', ?, ?, ?)")
      .run(id, content.scope, content.period, body.projectId ?? null, JSON.stringify(content), h, content.example ? 1 : 0, String(by).slice(0, 80), this.now())
    this.change('informe', id, 'generado', null, { hash: h }, by)
    this.publish({ status: 'esperando_revision', taskId: id, startedAt, activity: `Informe listo para revisión humana${content.alerts.filter((a) => a.severity === 'alta').length ? ` · ${content.alerts.filter((a) => a.severity === 'alta').length} avisos de gravedad alta` : ''}`, progress: 90 })
    this.notify({ agent_id: AGENT_ID, type: 'finance_report', task_id: id, status: 'pendiente_revision', summary: { resultCash: content.facts.resultCash, alertsHigh: content.alerts.filter((a) => a.severity === 'alta').length }, example: content.example })
    return this.getReport(id)
  }

  getReport(id) {
    const r = this.db.prepare('select * from reports where id = ?').get(id)
    if (!r) throw new TaskError(404, 'Informe no encontrado')
    const content = J(r.content_json)
    return { id: r.id, scope: r.scope, period: r.period, projectId: r.project_id, status: r.status, statusLabel: REPORT_STATUS[r.status], hash: r.hash, intact: hash(content) === r.hash, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, reviewNote: r.review_note, example: Boolean(r.example), createdBy: r.created_by, createdAt: r.created_at, content }
  }

  listReports() {
    return this.db.prepare('select id from reports order by created_at desc limit 200').all().map((r) => {
      const x = this.getReport(r.id)
      return { ...x, content: undefined, resultCash: x.content.facts.resultCash, alerts: x.content.alerts.length, projectName: x.content.project?.name ?? null }
    })
  }

  // La revisión la hace una persona con su clave: deja constancia de quién la revisó y de que el contenido no cambió.
  reviewReport(id, { passphrase, approve = true, note } = {}) {
    const r = this.getReport(id)
    if (r.status !== 'pendiente_revision') throw new TaskError(409, `El informe ya está ${REPORT_STATUS[r.status].toLowerCase()}`)
    if (!r.intact) throw new TaskError(409, 'El contenido del informe no coincide con su huella: genera uno nuevo')
    if (!approve && !str(note, 1000)) throw new TaskError(400, 'Para rechazarlo indica qué hay que corregir (note)')
    const by = this.verifyAuthorizer(passphrase)
    const status = approve ? 'revisado' : 'rechazado'
    this.db.prepare('update reports set status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? where id = ?').run(status, by, this.now(), str(note, 1000), id)
    this.change('informe', id, status, { status: r.status }, { status }, by, note)
    this.publish({ status: 'completado', taskId: id, startedAt: r.createdAt, activity: `Informe ${REPORT_STATUS[status].toLowerCase()} (${by})`, progress: 100 })
    return this.getReport(id)
  }

  reportText(id) {
    const r = this.getReport(id)
    const c = r.content
    const L = []
    const line = (k, v) => L.push(`  ${k.padEnd(28)} ${typeof v === 'number' || v === null ? fmt(v) : v}`)
    L.push(`INFORME FINANCIERO · PF FINANCE · ${c.project ? `Proyecto: ${c.project.name}` : 'General'}${c.period ? ` · ${c.period}` : ' · todo el periodo'}`)
    L.push(`Generado: ${c.generatedAt} · Estado: ${r.statusLabel}${r.reviewedBy ? ` por ${r.reviewedBy} (${r.reviewedAt})` : ''} · Huella SHA-256: ${r.hash.slice(0, 16)}…`)
    if (c.exampleNote) L.push(`⚠ ${c.exampleNote}`)
    L.push('', c.facts.label)
    line('Cobrado', c.facts.cobrado)
    line('Pagado', c.facts.pagado)
    line('Resultado en caja', c.facts.resultCash)
    line('Margen en caja', fmtPct(c.facts.marginCashPct))
    line('Facturado pendiente de cobro', c.facts.pendingCollection)
    L.push('', c.forecasts.label)
    line('Ingreso previsto', c.forecasts.ingresoPrevisto)
    line('Gasto previsto', c.forecasts.gastoPrevisto)
    line('Resultado previsto (estim.)', c.forecasts.resultForecast)
    L.push('', c.estimates.label)
    line('Gastos estimados', c.estimates.gastoEstimado)
    for (const e of c.estimates.items) L.push(`    · ${e.concept}: ${fmt(e.amountCents)} (base: ${e.basis})`)
    line('IA estimada (USD)', c.estimates.aiUsd === null ? 'sin datos' : `${c.estimates.aiUsd.toFixed(2).replace('.', ',')} USD`)
    line('IA estimada (EUR)', c.estimates.aiEurCents)
    if (c.estimates.aiSupersededUsd) L.push(`    · ${c.estimates.aiSupersededUsd.toFixed(2).replace('.', ',')} USD sustituidos por facturas reales (no se suman)`)
    if (c.budget) {
      L.push('', 'PRESUPUESTO FRENTE A REAL')
      line('Presupuesto de coste', c.budget.budgetCost)
      line('Coste pagado', c.budget.realCost)
      line('Coste con previsiones', c.budget.forecastCost)
      line('Desviación (previsión)', c.budget.costDeviation)
      line('Por facturar', c.budget.toInvoice)
    }
    if (c.projects?.length) {
      L.push('', 'PROYECTOS')
      for (const p of c.projects) L.push(`  · ${p.name}${p.example ? ' [DEMO]' : ''}: cobrado ${fmt(p.cobrado)} · pagado ${fmt(p.pagado)} · caja ${fmt(p.resultCash)}${p.costUsedPct !== null ? ` · ${fmtPct(p.costUsedPct)} del presupuesto de coste` : ''}`)
    }
    L.push('', `AVISOS (${c.alerts.length})`)
    for (const a of c.alerts) L.push(`  [${a.severity.toUpperCase()}] ${a.text}`)
    if (c.duplicates.length) {
      L.push('', `POSIBLES DUPLICADOS (${c.duplicates.length})`)
      for (const d of c.duplicates) L.push(`  · «${d.conceptA}» (${d.dateA}) y «${d.conceptB}» (${d.dateB}): ${d.reason} · ${fmt(d.amountCents)}`)
    }
    if (c.missing.length) {
      L.push('', 'DATOS QUE FALTAN')
      for (const m of c.missing) L.push(`  · ${m}`)
    }
    L.push('', 'CÓMO SE CALCULA', `  ${c.calculation.method}`, '', c.disclaimer)
    return L.join('\n') + '\n'
  }

  // ---------- adaptadores (lectura) ----------
  async importFromPm(by = 'api') {
    if (!this.integrations?.configured('pf-project-manager')) throw new TaskError(409, 'PF PROJECT MANAGER no está configurado (PM_URL)')
    const job = this.startJob('importar_proyectos_pm', by)
    let items
    try {
      items = await this.integrations.pmProjects()
    } catch (e) {
      return this.failJob(job, e.message, 502)
    }
    const out = { read: items.length, created: 0, updated: 0 }
    for (const it of items) {
      if (!it?.id || !it?.title) continue
      const pmRef = { estimatedCostEur: it.costs?.estimatedEur ?? null, actualCostEur: it.costs?.actualEur ?? null, status: it.status ?? null, note: 'Referencia de PF PROJECT MANAGER: no se suma (evita contar dos veces lo registrado aquí)' }
      const prev = this.db.prepare("select * from projects where source = 'pf-project-manager' and external_ref = ?").get(it.id)
      if (prev) {
        this.db.prepare('update projects set pm_ref_json = ?, updated_at = ? where id = ?').run(JSON.stringify(pmRef), this.now(), prev.id)
        out.updated++
        continue
      }
      let clientId = null
      if (it.client) clientId = (this.db.prepare('select id from clients where lower(name) = lower(?)').get(String(it.client).slice(0, 120)) ?? this.createClient({ name: it.client }, 'pf-project-manager', { source: 'pf-project-manager', example: Boolean(it.example) })).id
      const budget = typeof it.budgetEur === 'number' && it.budgetEur > 0 ? Math.round(it.budgetEur * 100) / 100 : null
      this.createProject({ name: it.title, clientId, budgetCost: budget, startDate: it.startDate ?? undefined, endDate: it.deadline ?? undefined }, 'pf-project-manager', { source: 'pf-project-manager', externalRef: it.id, pmRef, example: Boolean(it.example) })
      out.created++
    }
    return this.finishJob(job, out, `Proyectos de PF PROJECT MANAGER: ${out.created} nuevos, ${out.updated} actualizados`)
  }

  async importFromCommerce(by = 'api') {
    if (!this.integrations?.configured('pf-commerce')) throw new TaskError(409, 'PF COMMERCE no está configurado (COMMERCE_URL)')
    const job = this.startJob('importar_clientes_commerce', by)
    let items
    try {
      items = await this.integrations.commerceWon()
    } catch (e) {
      return this.failJob(job, e.message, 502)
    }
    const out = { read: items.length, created: 0, existing: 0 }
    for (const it of items) {
      if (!it?.id || !it?.name) continue
      if (this.db.prepare("select 1 from clients where source = 'pf-commerce' and external_ref = ?").get(it.id)) {
        out.existing++
        continue
      }
      this.createClient({ name: it.name, sector: it.sector ?? null, location: it.municipality ?? null }, 'pf-commerce', { source: 'pf-commerce', externalRef: it.id, example: Boolean(it.example) })
      out.created++
    }
    return this.finishJob(job, out, `Clientes ganados en PF COMMERCE: ${out.created} nuevos, ${out.existing} ya estaban`)
  }

  notify(body) {
    if (!this.integrations?.configured('jarvis')) return
    const p = this.integrations.notifyJarvis(body).catch((e) => this.log(body.task_id ?? null, 'error', `No se pudo avisar a JARVIS: ${e.message}`))
    this.background.add(p)
    p.finally(() => this.background.delete(p))
  }

  async idle() {
    await Promise.all([...this.background])
  }

  // ---------- exportación ----------
  exportAll() {
    return {
      agent: AGENT_ID, version: AGENT_VERSION, exportedAt: this.now(), currency: 'EUR', amountsIn: 'céntimos (amountCents) y euros (amountEur)',
      clients: this.db.prepare('select * from clients').all().map(rowClient),
      projects: this.db.prepare('select * from projects').all().map(rowProject),
      movements: this.movements(),
      budgets: this.budgetRows(),
      aiUsage: this.listAiUsage(),
      closedMonths: this.closedMonths(),
      reports: this.listReports(),
      changes: this.changes({ limit: 100000 }),
    }
  }

  stats() {
    return { movements: this.db.prepare('select count(*) n from movements where voided = 0').get().n, voided: this.db.prepare('select count(*) n from movements where voided = 1').get().n, projects: this.db.prepare('select count(*) n from projects').get().n, clients: this.db.prepare('select count(*) n from clients').get().n, aiUsage: this.db.prepare('select count(*) n from ai_usage').get().n, reportsPending: this.db.prepare("select count(*) n from reports where status = 'pendiente_revision'").get().n, duplicates: this.duplicates().length, alerts: this.alerts().length }
  }

  // ---------- datos FICTICIOS de demostración ----------
  loadDemo(fn) {
    if (this.db.prepare('select 1 from clients where example = 1 limit 1').get()) return { loaded: false, note: 'Los datos de ejemplo ya estaban cargados' }
    this.db.exec('begin')
    try {
      const out = fn(this)
      this.db.exec('commit')
      this.publish({ status: 'completado', taskId: 'demo', activity: 'Datos FICTICIOS de demostración cargados ([DEMO])', progress: 100 })
      return { loaded: true, ...out }
    } catch (e) {
      this.db.exec('rollback')
      throw e
    }
  }
}

const SNAP_FIELDS = ['kind', 'status', 'amountCents', 'vatPct', 'date', 'dueDate', 'paidDate', 'category', 'projectId', 'clientId', 'counterparty', 'concept', 'invoiceRef', 'coversMonth', 'estimate', 'estimateBasis', 'voided', 'voidReason', 'version']
const fmtPct = (v) => (v === null || v === undefined ? 'sin datos' : `${String(v).replace('.', ',')} %`)
function snapshot(m) {
  return Object.fromEntries(SNAP_FIELDS.map((f) => [f, m[f] ?? null]))
}
function diff(a, b) {
  if (!a || !b) return null
  return Object.keys({ ...a, ...b }).filter((k) => k !== 'version' && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => ({ field: k, from: a[k] ?? null, to: b[k] ?? null }))
}
function exactKey(m) {
  return [m.kind, m.status, m.amountCents, m.date, normName(m.counterparty), normName(m.concept), m.invoiceRef ?? ''].join('|')
}
