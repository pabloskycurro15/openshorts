// Núcleo de PF COMMERCE: oportunidades, encargos (tareas), propuestas, seguimiento, autorizaciones
// y eventos de estado para JARVIS HQ.
// Principios: no inventa negocios ni contactos; distingue hechos, estimaciones e hipótesis;
// no contacta con nadie: las acciones externas esperan la autorización de una persona.
import crypto from 'node:crypto'
import { dedupeKeys, parseInput } from './business.js'
import { SERVICES, estimateBudget } from './catalog.js'
import { tx } from './db.js'
import { IntegrationError } from './integrations/http.js'
import { Proposals } from './pfproposals.js'
import { buildProposal } from './proposals.js'
import { normalizeRequest, parseRequest } from './request.js'
import { scoreBusiness } from './scoring.js'

export const AGENT_ID = 'pf-commerce'
export const AGENT_VERSION = '0.2.0'
export const OPP_STATUS = ['nuevo', 'investigado', 'cualificado', 'pendiente_contacto', 'contactado', 'interesado', 'propuesta_enviada', 'ganado', 'descartado']
export const OPP_LABEL = { nuevo: 'Nuevo', investigado: 'Investigado', cualificado: 'Cualificado', pendiente_contacto: 'Pendiente de contacto', contactado: 'Contactado', interesado: 'Interesado', propuesta_enviada: 'Propuesta enviada', ganado: 'Ganado', descartado: 'Descartado' }
export const AGENT_STATUS = ['disponible', 'trabajando', 'esperando', 'completado', 'error']
export const ACTION_TYPES = { llamada: 'Llamada comercial', email: 'Correo comercial (lo redacta PF EMAIL WRITER)', propuesta: 'Enviar la propuesta por correo (vía PF EMAIL WRITER)', automatizacion: 'Encargo al Agente de Automatización' }
export const STEPS = [
  ['recibir', 'Recibir el encargo', 5],
  ['investigar', 'Solicitar la investigación', 40],
  ['analizar', 'Analizar los resultados', 10],
  ['deduplicar', 'Eliminar duplicados', 5],
  ['calificar', 'Calificar oportunidades', 15],
  ['recomendar', 'Recomendar servicio', 5],
  ['propuestas', 'Preparar propuestas', 15],
  ['informe', 'Entregar el informe', 5],
]
const QUALIFY_MIN = 45
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000

export class TaskError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export class Agent {
  constructor({ db, config, research, integrations, models, pricing = null, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, research, integrations, models, pricing, now })
    this.TaskError = TaskError
    // PF PROPOSALS: propuestas formales (módulo de PF COMMERCE).
    this.proposals = new Proposals(this)
    this.listeners = new Set()
    this.running = null
    this.queue = Promise.resolve()
  }

  // Solo al arrancar el servidor (no al configurar la clave desde la consola, que se puede hacer con el servicio en marcha):
  // las tareas que quedaron a medias se marcan como error y se pueden reintentar.
  recoverInterrupted() {
    this.db.prepare("update tasks set status = 'error', error = 'El agente se reinició durante la tarea', updated_at = ? where status in ('pendiente','en_curso')").run(this.now())
  }

  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 1000))
  }

  // ---------- estado del agente y eventos para JARVIS HQ ----------
  agentStatus() {
    if (this.running) return 'trabajando'
    const last = this.db.prepare('select status from tasks order by created_at desc limit 1').get()
    if (this.db.prepare("select 1 from actions where status = 'pendiente_autorizacion' limit 1").get()) return 'esperando'
    if (this.db.prepare("select 1 from proposal_state where status = 'pendiente_aprobacion' limit 1").get()) return 'esperando'
    if (!last) return 'disponible'
    if (last.status === 'error') return 'error'
    if (last.status === 'completado') return 'completado'
    return 'disponible'
  }

  publish({ taskId = null, activity, progress = 0, startedAt = null }) {
    const ev = { agent_id: AGENT_ID, task_id: taskId, status: this.agentStatus(), current_activity: String(activity).slice(0, 300), progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: startedAt, updated_at: this.now() }
    this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)')
      .run(ev.agent_id, ev.task_id, ev.status, ev.current_activity, ev.progress, ev.started_at, ev.updated_at)
    for (const fn of this.listeners) {
      try {
        fn(ev)
      } catch {}
    }
    return ev
  }

  statusEvents({ sinceId = 0, limit = 200 } = {}) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, Math.min(limit, 1000))
  }

  currentStatus() {
    const last = this.db.prepare('select * from status_events order by id desc limit 1').get()
    const status = this.agentStatus()
    if (last && last.status === status) return last
    return { agent_id: AGENT_ID, task_id: last?.task_id ?? null, status, current_activity: { disponible: 'Sin encargos en curso', esperando: 'Esperando autorización de una persona', completado: 'Último encargo completado', error: 'El último encargo terminó con error', trabajando: 'Trabajando' }[status], progress: status === 'completado' ? 100 : 0, started_at: last?.started_at ?? null, updated_at: this.now() }
  }

  // ---------- autorizador (solo desde la consola: npm run autorizador) ----------
  setAuthorizer(name, passphrase) {
    if (typeof name !== 'string' || !name.trim()) throw new TaskError(400, 'Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw new TaskError(400, 'La clave debe tener al menos 10 caracteres')
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.scryptSync(passphrase, salt, 32).toString('hex')
    this.db.prepare('insert into authorizer (id, name, salt, hash, created_at) values (1, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at').run(name.trim().slice(0, 80), salt, hash, this.now())
    this.log(null, 'info', `Autorizador configurado: ${name.trim()}`)
  }

  authorizer() {
    const a = this.db.prepare('select name, created_at from authorizer where id = 1').get()
    return { configured: Boolean(a), name: a?.name ?? null, since: a?.created_at ?? null }
  }

  verifyAuthorizer(passphrase) {
    const a = this.db.prepare('select * from authorizer where id = 1').get()
    if (!a) throw new TaskError(409, 'No hay autorizador configurado (npm run autorizador en el servidor)')
    const since = new Date(Date.parse(this.now()) - LOCK_MS).toISOString()
    if (this.db.prepare('select count(*) n from auth_failures where at > ?').get(since).n >= LOCK_FAILS) throw new TaskError(429, 'Demasiados intentos fallidos. Espera 15 minutos.')
    const ok = typeof passphrase === 'string' && passphrase && crypto.timingSafeEqual(crypto.scryptSync(passphrase, a.salt, 32), Buffer.from(a.hash, 'hex'))
    if (!ok) {
      this.db.prepare('insert into auth_failures (at) values (?)').run(this.now())
      throw new TaskError(403, 'Clave de autorización incorrecta')
    }
    this.db.prepare('delete from auth_failures').run()
    return a.name
  }

  // ---------- oportunidades ----------
  findDuplicate(keys) {
    for (const k of keys) {
      const r = this.db.prepare('select opportunity_id from opportunity_keys where key = ?').get(k)
      if (r) return r.opportunity_id
    }
    return null
  }

  // Guarda un negocio. Si ya existía (por nombre+municipio, web, teléfono, correo o referencia), no lo duplica.
  upsertBusiness(b, { taskId = null, raw = null } = {}) {
    const keys = dedupeKeys(b)
    const existing = this.findDuplicate(keys)
    const now = this.now()
    const business = { ...b, raw: raw && JSON.stringify(raw).length < 50_000 ? raw : null }
    if (existing) {
      const cur = this.db.prepare('select business_json from opportunities where id = ?').get(existing)
      const old = JSON.parse(cur.business_json)
      // Se actualiza solo si llegan datos investigados más recientes.
      if (b.researchedAt && (!old.researchedAt || b.researchedAt > old.researchedAt)) {
        this.db.prepare('update opportunities set business_json = ?, updated_at = ? where id = ?').run(JSON.stringify(business), now, existing)
        if (this.db.prepare('select status from opportunities where id = ?').get(existing).status === 'nuevo') this.setStatus(existing, 'investigado', 'sistema', 'Llegaron datos investigados')
        this.scoreOpportunity(existing) // la puntuación tiene que salir de los datos nuevos
      }
      for (const k of keys) this.db.prepare('insert into opportunity_keys (key, opportunity_id) values (?, ?) on conflict(key) do nothing').run(k, existing)
      return { id: existing, duplicate: true }
    }
    const id = `opp_${crypto.randomUUID()}`
    const status = b.researchedAt ? 'investigado' : 'nuevo'
    tx(this.db, () => {
      this.db.prepare(`insert into opportunities (id, dedupe_key, name, municipality, sector, example, source, source_ref, business_json, status, task_id, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, keys[0], b.name, b.municipality, b.sector, b.example ? 1 : 0, b.source, b.sourceRef, JSON.stringify(business), status, taskId, now, now)
      for (const k of keys) this.db.prepare('insert into opportunity_keys (key, opportunity_id) values (?, ?) on conflict(key) do nothing').run(k, id)
      this.db.prepare('insert into status_history (opportunity_id, at, from_status, to_status, actor, reason) values (?, ?, null, ?, ?, ?)').run(id, now, status, 'sistema', taskId ? `Encargo ${taskId}` : 'Alta')
    })
    return { id, duplicate: false }
  }

  importBusinesses(items, actor = 'interfaz') {
    const { ok, indices, errors } = parseInput(items)
    const results = ok.map((b, i) => ({ name: b.name, ...this.upsertBusiness(b, { raw: items[indices[i]]?.fields ? items[indices[i]] : null }) }))
    for (const r of results) if (!r.duplicate) this.scoreOpportunity(r.id)
    this.log(null, 'info', `Importados ${results.filter((r) => !r.duplicate).length} negocio(s) (${results.filter((r) => r.duplicate).length} duplicados) por ${actor}`)
    return { results, errors }
  }

  requireOpp(id) {
    const o = this.db.prepare('select * from opportunities where id = ?').get(id)
    if (!o) throw new TaskError(404, 'Oportunidad no encontrada')
    return o
  }

  scoreOpportunity(id, requestedService = null) {
    const o = this.requireOpp(id)
    const b = JSON.parse(o.business_json)
    const s = scoreBusiness(b, requestedService ?? (o.service_json ? JSON.parse(o.service_json).requested : null))
    this.db.prepare('update opportunities set score = ?, score_json = ?, service = ?, service_json = ?, updated_at = ? where id = ?').run(s.score, JSON.stringify(s), s.service.id, JSON.stringify(s.service), this.now(), id)
    if (['nuevo', 'investigado'].includes(o.status) && s.score >= QUALIFY_MIN && b.researchedAt) this.setStatus(id, 'cualificado', 'sistema', `Puntuación ${s.score}`)
    return s
  }

  oppLabel(status) {
    return OPP_LABEL[status] ?? status
  }

  scoringOf(id) {
    return this.requireOpp(id).score_json
  }

  setStatus(id, status, actor = 'interfaz', reason = null) {
    if (!OPP_STATUS.includes(status)) throw new TaskError(400, `Estado no válido. Usa: ${OPP_STATUS.join(', ')}`)
    const o = this.requireOpp(id)
    if (status === 'descartado' && !reason) throw new TaskError(400, 'Indica el motivo del descarte')
    if (o.status === status) return this.getOpportunity(id)
    const now = this.now()
    this.db.prepare('update opportunities set status = ?, discard_reason = ?, updated_at = ? where id = ?').run(status, status === 'descartado' ? String(reason).slice(0, 300) : null, now, id)
    this.db.prepare('insert into status_history (opportunity_id, at, from_status, to_status, actor, reason) values (?, ?, ?, ?, ?, ?)').run(id, now, o.status, status, String(actor).slice(0, 80), reason ? String(reason).slice(0, 300) : null)
    return this.getOpportunity(id)
  }

  addNote(id, text, author = 'interfaz') {
    this.requireOpp(id)
    if (typeof text !== 'string' || !text.trim()) throw new TaskError(400, 'La nota está vacía')
    this.db.prepare('insert into notes (opportunity_id, at, author, text) values (?, ?, ?, ?)').run(id, this.now(), String(author).slice(0, 80), text.trim().slice(0, 2000))
    this.db.prepare('update opportunities set updated_at = ? where id = ?').run(this.now(), id)
    return this.getOpportunity(id)
  }

  setNextStep(id, { text, dueAt }) {
    this.requireOpp(id)
    if (dueAt && Number.isNaN(Date.parse(dueAt))) throw new TaskError(400, 'Fecha no válida')
    this.db.prepare('update opportunities set next_step = ?, next_step_at = ?, updated_at = ? where id = ?').run(text ? String(text).slice(0, 300) : null, dueAt ? new Date(dueAt).toISOString() : null, this.now(), id)
    return this.getOpportunity(id)
  }

  // Borra todo lo guardado de un negocio (supresión).
  forget(id) {
    this.requireOpp(id)
    tx(this.db, () => {
      for (const t of ['opportunity_keys', 'notes', 'status_history', 'proposals', 'actions', 'needs', 'proposal_state', 'proposal_history']) this.db.prepare(`delete from ${t} where opportunity_id = ?`).run(id)
      this.db.prepare('delete from opportunities where id = ?').run(id)
    })
    this.log(null, 'info', `Oportunidad ${id} borrada`)
    return { deleted: true }
  }

  getOpportunity(id) {
    const o = this.requireOpp(id)
    const b = JSON.parse(o.business_json)
    delete b.raw
    const proposals = this.db.prepare('select * from proposals where opportunity_id = ? and doc_json is null order by version desc').all(id).map(rowProposal)
    return {
      id: o.id, agent: AGENT_ID, name: o.name, municipality: o.municipality, sector: o.sector, example: Boolean(o.example), source: o.source, sourceRef: o.source_ref,
      status: o.status, statusLabel: OPP_LABEL[o.status], score: o.score, scoring: o.score_json ? JSON.parse(o.score_json) : null,
      service: o.service, serviceRecommendation: o.service_json ? JSON.parse(o.service_json) : null,
      business: b, nextStep: o.next_step, nextStepAt: o.next_step_at, discardReason: o.discard_reason, taskId: o.task_id,
      notes: this.db.prepare('select at, author, text from notes where opportunity_id = ? order by id desc').all(id),
      history: this.db.prepare('select at, from_status, to_status, actor, reason from status_history where opportunity_id = ? order by id desc').all(id),
      proposal: proposals[0] ?? null, proposalVersions: proposals.length,
      actions: this.db.prepare('select * from actions where opportunity_id = ? order by created_at desc').all(id).map(rowAction),
      createdAt: o.created_at, updatedAt: o.updated_at,
    }
  }

  listOpportunities({ status, service, minScore, q, limit = 500 } = {}) {
    const where = []
    const args = []
    if (status) {
      const list = String(status).split(',').filter((s) => OPP_STATUS.includes(s))
      if (list.length) where.push(`status in (${list.map(() => '?').join(',')})`), args.push(...list)
    }
    if (service) where.push('service = ?'), args.push(service)
    if (minScore) where.push('score >= ?'), args.push(Number(minScore))
    if (q) where.push('(name like ? or municipality like ? or sector like ?)'), args.push(...Array(3).fill(`%${String(q).slice(0, 60)}%`))
    return this.db.prepare(`select * from opportunities ${where.length ? `where ${where.join(' and ')}` : ''} order by coalesce(score, -1) desc, updated_at desc limit ?`).all(...args, Math.min(limit, 5000)).map((o) => {
      const b = JSON.parse(o.business_json)
      const s = o.score_json ? JSON.parse(o.score_json) : null
      return {
        id: o.id, name: o.name, municipality: o.municipality, sector: o.sector, example: Boolean(o.example), status: o.status, statusLabel: OPP_LABEL[o.status],
        score: o.score, band: s?.band ?? null, service: o.service, serviceName: SERVICES[o.service]?.name ?? null,
        contacts: { web: b.contacts.web.status, email: b.contacts.email.status, phone: b.contacts.phone.status },
        hasProposal: Boolean(this.db.prepare('select 1 from proposals where opportunity_id = ? and doc_json is null').get(o.id)),
        nextStep: o.next_step, nextStepAt: o.next_step_at, updatedAt: o.updated_at,
      }
    })
  }

  // ---------- propuestas ----------
  async createProposal(id, { useModel = this.config.models.useForProposals, taskId = null } = {}) {
    const o = this.getOpportunity(id)
    if (!o.scoring) this.scoreOpportunity(id)
    const opp = this.getOpportunity(id)
    const content = buildProposal({ business: opp.business, scoring: opp.scoring }, { pricing: this.pricing, agencyName: this.config.agencyName })
    let generator = 'plantilla'
    if (useModel && this.models) {
      const r = await this.models.run({
        role: 'propuestas', taskId, maxTokens: 900,
        system: 'Eres el redactor comercial de PF Digital. Mejoras la redacción de propuestas en español, cercanas y breves. Reglas: no inventes datos, cifras, clientes ni resultados; usa solo los hechos que se te dan; no prometas plazos; mantén el presupuesto tal cual.',
        prompt: `Hechos verificados y estimaciones (no añadas otros):\n${content.diagnosis.join('\n')}\n\nPropuesta actual:\n${content.proposalText}\n\nDevuelve solo el texto mejorado de la propuesta.`,
      })
      if (r.text) {
        content.proposalText = r.text.trim().slice(0, 6000)
        content.warnings.push(`Texto mejorado por ${r.modelId}: revísalo antes de usarlo`)
        generator = r.modelId
      } else if (r.tried.length) content.warnings.push(`Sin modelo disponible (${r.tried.map((t) => `${t.id}: ${t.skipped ?? t.error}`).join('; ')}): se usó la plantilla`)
    }
    const version = (this.db.prepare('select max(version) v from proposals where opportunity_id = ? and doc_json is null').get(id).v ?? 0) + 1
    const pid = `prop_${crypto.randomUUID()}`
    this.db.prepare('insert into proposals (id, opportunity_id, version, service, content_json, generator, created_at) values (?, ?, ?, ?, ?, ?, ?)').run(pid, id, version, content.service, JSON.stringify(content), generator, this.now())
    return rowProposal(this.db.prepare('select * from proposals where id = ?').get(pid))
  }

  listProposals() {
    return this.db.prepare(`select p.*, o.name, o.status opp_status, o.score from proposals p join opportunities o on o.id = p.opportunity_id
      where p.doc_json is null and p.version = (select max(version) from proposals p2 where p2.opportunity_id = p.opportunity_id and p2.doc_json is null) order by p.created_at desc limit 500`).all()
      .map((p) => ({ ...rowProposal(p), opportunityName: p.name, opportunityStatus: p.opp_status, score: p.score }))
  }

  // ---------- acciones externas (siempre con autorización humana) ----------
  requestAction(oppId, { type, detail }, requestedBy = 'interfaz') {
    if (!ACTION_TYPES[type]) throw new TaskError(400, `type debe ser ${Object.keys(ACTION_TYPES).join(', ')}`)
    const o = this.requireOpp(oppId)
    if (o.status === 'descartado') throw new TaskError(409, 'La oportunidad está descartada')
    // Enviar la propuesta exige una propuesta formal (PF PROPOSALS) aprobada por una persona.
    if (type === 'propuesta') {
      const ps = this.db.prepare('select status, approved_version, approved_hash from proposal_state where opportunity_id = ?').get(oppId)
      if (!ps) throw new TaskError(409, 'Prepara primero la propuesta formal (PF PROPOSALS) y apruébala')
      if (ps.status !== 'aprobada') throw new TaskError(409, `La propuesta formal está «${ps.status}»: solo se pide el envío de una propuesta aprobada`)
      detail = `Propuesta formal v${ps.approved_version} aprobada (${ps.approved_hash.slice(0, 12)})${detail ? ` · ${detail}` : ''}`
    }
    const id = `act_${crypto.randomUUID()}`
    this.db.prepare("insert into actions (id, opportunity_id, type, detail, status, requested_by, created_at, updated_at) values (?, ?, ?, ?, 'pendiente_autorizacion', ?, ?, ?)")
      .run(id, oppId, type, detail ? String(detail).slice(0, 500) : null, String(requestedBy).slice(0, 80), this.now(), this.now())
    this.log(null, 'info', `Acción ${ACTION_TYPES[type]} para ${o.name} pendiente de autorización (pedida por ${requestedBy})`)
    this.publish({ activity: `Esperando autorización: ${ACTION_TYPES[type]} · ${o.name}`, progress: 0 })
    return this.getAction(id)
  }

  getAction(id) {
    const a = this.db.prepare('select * from actions where id = ?').get(id)
    if (!a) throw new TaskError(404, 'Acción no encontrada')
    return rowAction(a)
  }

  listActions({ status } = {}) {
    const rows = status ? this.db.prepare('select * from actions where status = ? order by created_at desc limit 500').all(status) : this.db.prepare('select * from actions order by created_at desc limit 500').all()
    return rows.map((a) => ({ ...rowAction(a), opportunityName: this.db.prepare('select name from opportunities where id = ?').get(a.opportunity_id)?.name ?? null }))
  }

  rejectAction(id, actor = 'interfaz') {
    const a = this.getAction(id)
    if (a.status !== 'pendiente_autorizacion') throw new TaskError(409, `La acción ya está en estado «${a.status}»`)
    this.db.prepare("update actions set status = 'rechazada', updated_at = ? where id = ?").run(this.now(), id)
    this.log(null, 'info', `Acción ${id} rechazada por ${actor}`)
    return this.getAction(id)
  }

  // Autorizar exige la clave personal del autorizador (el token de la API no basta).
  // Este agente NUNCA llama ni envía correos: entrega la acción a una persona o al agente que corresponda.
  async authorizeAction(id, passphrase) {
    const a = this.getAction(id)
    if (a.status !== 'pendiente_autorizacion') throw new TaskError(409, `La acción ya está en estado «${a.status}»`)
    if (a.type === 'propuesta') {
      const ps = this.db.prepare('select status, approved_hash from proposal_state where opportunity_id = ?').get(a.opportunityId)
      if (ps?.status !== 'aprobada' || !String(a.detail ?? '').includes(ps.approved_hash.slice(0, 12))) throw new TaskError(409, 'La propuesta cambió desde que se pidió este envío: rechaza esta acción y vuelve a pedirla con la versión aprobada')
    }
    const name = this.verifyAuthorizer(passphrase)
    const claimed = this.db.prepare("update actions set status = 'autorizada', authorized_by = ?, authorized_at = ?, updated_at = ? where id = ? and status = 'pendiente_autorizacion'").run(name, this.now(), this.now(), id).changes
    if (!claimed) throw new TaskError(409, 'La acción ya se está procesando')
    const opp = this.db.prepare('select * from opportunities where id = ?').get(a.opportunityId)
    const b = JSON.parse(opp.business_json)
    let status = 'autorizada'
    let result
    try {
      if (a.type === 'llamada') {
        result = { handedTo: 'persona', message: 'Autorizada. La llamada la hace una persona; anota el resultado en la ficha. PF COMMERCE no realiza llamadas.' }
      } else if (a.type === 'email' || a.type === 'propuesta') {
        const w = this.integrations.writer
        if (!b.raw) result = { handedTo: null, message: 'Este negocio no tiene ficha del Contact Researcher: el Writer necesita una ficha investigada. Prepara el correo a mano o investígalo antes.' }
        else if (!w.configured()) result = { handedTo: null, message: 'PF EMAIL WRITER no está conectado (WRITER_URL). Exporta la ficha y llévala al Writer.' }
        else {
          const t = await w.requestDrafts({ fichas: [b.raw], serviceId: opp.service })
          status = 'entregada'
          result = { handedTo: 'pf-email-writer', writerTaskId: t?.id ?? null, message: 'Entregado a PF EMAIL WRITER para redactar un BORRADOR. No se ha enviado nada: el borrador necesita aprobación en el Writer y, para salir, la doble aprobación de PF EMAIL SENDER.' }
        }
      } else if (a.type === 'automatizacion') {
        const au = this.integrations.automation
        if (!au.configured()) result = { handedTo: null, message: 'El Agente de Automatización no está conectado todavía (AUTOMATION_AGENT_URL). No se ha ejecutado nada.' }
        else {
          const t = await au.submitTask({ type: 'tarea_autorizada', opportunityId: a.opportunityId, detail: a.detail, authorizedBy: name })
          status = 'entregada'
          result = { handedTo: 'automatizacion', taskId: t?.id ?? null, message: 'Entregado al Agente de Automatización' }
        }
      }
    } catch (e) {
      status = 'error'
      result = { handedTo: null, message: e instanceof IntegrationError ? e.message : 'Error inesperado al entregar la acción' }
    }
    this.db.prepare('update actions set status = ?, result_json = ?, updated_at = ? where id = ?').run(status, JSON.stringify(result), this.now(), id)
    this.log(null, status === 'error' ? 'error' : 'info', `Acción ${id} autorizada por ${name}: ${result.message}`)
    this.publish({ activity: `Acción autorizada: ${ACTION_TYPES[a.type]} · ${opp.name}`, progress: 100 })
    return this.getAction(id)
  }

  // ---------- encargos ----------
  async interpret(input, taskId) {
    const req = parseRequest(input)
    if (req.complete || typeof input !== 'string' || !this.models) return req
    const r = await this.models.run({
      role: 'clasificacion', taskId, maxTokens: 200,
      system: 'Extraes datos de encargos comerciales. Responde solo con JSON: {"count": número, "category": tipo de negocio, "municipality": municipio, "service": uno de web|reservas|app|automatizacion|asistente|digitalizacion|null}. Si un dato no aparece, pon null. No inventes municipios.',
      prompt: input,
    })
    if (!r.text) return req
    try {
      const j = JSON.parse(r.text.match(/\{[\s\S]*\}/)?.[0] ?? '')
      const out = normalizeRequest({ text: req.text, count: j.count ?? req.count, category: j.category ?? req.category, municipality: j.municipality ?? req.municipality, service: j.service ?? req.service })
      // El municipio debe aparecer literalmente en el encargo (no se aceptan invenciones del modelo).
      if (out.municipality && !req.text.toLowerCase().includes(out.municipality.toLowerCase())) out.municipality = null
      out.complete = Boolean(out.category && out.municipality)
      out.interpretedBy = r.modelId
      return out
    } catch {
      return req
    }
  }

  createTask({ request, fichas, requestedBy = 'api' }) {
    if (!request && !Array.isArray(fichas)) throw new TaskError(400, 'Envía request (texto o {count, category, municipality, service}) y/o fichas')
    if (request && typeof request !== 'string' && (typeof request !== 'object' || Array.isArray(request))) throw new TaskError(400, 'request debe ser un texto o {count, category, municipality, service}')
    if (Array.isArray(fichas) && fichas.length > 500) throw new TaskError(400, 'Máximo 500 fichas por encargo')
    const id = `task_${crypto.randomUUID()}`
    const steps = STEPS.map(([key, label, weight]) => ({ key, label, weight, status: 'pendiente', fraction: 0, detail: null, startedAt: null, finishedAt: null }))
    const now = this.now()
    this.db.prepare("insert into tasks (id, type, status, request_json, steps_json, progress, requested_by, created_at, updated_at) values (?, 'encargo_comercial', 'pendiente', ?, ?, 0, ?, ?, ?)")
      .run(id, JSON.stringify({ input: request ?? null, fichas: Array.isArray(fichas) ? fichas : null }), JSON.stringify(steps), String(requestedBy).slice(0, 80), now, now)
    this.log(id, 'info', `Encargo recibido de ${requestedBy}`)
    this.queue = this.queue.then(() => this.runTask(id)).catch(() => {})
    return this.getTask(id)
  }

  retryTask(id) {
    const t = this.requireTask(id)
    if (t.status !== 'error') throw new TaskError(409, 'Solo se reintentan encargos con error')
    if (t.type === 'preparar_propuesta') {
      const r = JSON.parse(t.request_json).proposal
      return this.proposals.createTask({ ...r, taskId: t.external_ref, requestedBy: t.requested_by })
    }
    if (t.attempts >= 1 + this.config.retries) throw new TaskError(409, `Se alcanzó el máximo de ${1 + this.config.retries} intentos`)
    const steps = STEPS.map(([key, label, weight]) => ({ key, label, weight, status: 'pendiente', fraction: 0, detail: null, startedAt: null, finishedAt: null }))
    this.db.prepare("update tasks set status = 'pendiente', steps_json = ?, progress = 0, error = null, report_json = null, finished_at = null, updated_at = ? where id = ?").run(JSON.stringify(steps), this.now(), id)
    this.log(id, 'info', 'Reintento del encargo')
    this.queue = this.queue.then(() => this.runTask(id)).catch(() => {})
    return this.getTask(id)
  }

  requireTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) throw new TaskError(404, 'Encargo no encontrado')
    return t
  }

  idle() {
    return this.queue
  }

  async runTask(id) {
    const t = this.requireTask(id)
    const steps = JSON.parse(t.steps_json)
    const startedAt = this.now()
    this.running = id
    this.db.prepare("update tasks set status = 'en_curso', started_at = ?, attempts = attempts + 1, updated_at = ? where id = ?").run(startedAt, this.now(), id)
    const save = (activity) => {
      const progress = Math.round(steps.reduce((a, s) => a + s.weight * (s.status === 'completado' || s.status === 'omitido' ? 1 : s.fraction), 0))
      this.db.prepare('update tasks set steps_json = ?, current = ?, progress = ?, updated_at = ? where id = ?').run(JSON.stringify(steps), activity, progress, this.now(), id)
      this.publish({ taskId: id, activity, progress, startedAt })
    }
    const step = (key) => steps.find((s) => s.key === key)
    const begin = (key, detail) => {
      Object.assign(step(key), { status: 'en_curso', startedAt: this.now(), detail: detail ?? null })
      save(`${step(key).label}${detail ? `: ${detail}` : ''}`)
    }
    const end = (key, detail, status = 'completado') => {
      Object.assign(step(key), { status, fraction: 1, finishedAt: this.now(), detail: detail ?? step(key).detail })
      save(`${step(key).label}: ${step(key).detail ?? 'hecho'}`)
    }
    const { input, fichas } = JSON.parse(t.request_json)
    const warnings = []
    try {
      // 1. Recibir
      begin('recibir')
      const req = input ? await this.interpret(input, id) : normalizeRequest({ count: fichas?.length ?? 20 })
      if (input && !req.complete && !fichas) throw new TaskError(400, 'No entiendo el encargo: indica cuántos negocios, de qué tipo y en qué municipio (p. ej. «Busca 20 peluquerías de Nerja que puedan necesitar una web»)')
      end('recibir', req.complete ? `${req.count} ${req.category} en ${req.municipality}${req.service ? ` · servicio: ${SERVICES[req.service].name}` : ''}` : `${fichas.length} ficha(s) recibidas`)

      // 2. Investigar (fichas incluidas en el encargo o la fuente configurada)
      let raw = []
      let source = 'encargo'
      let note = null
      if (Array.isArray(fichas)) {
        raw = fichas
        end('investigar', `${fichas.length} ficha(s) incluidas en el encargo`)
      } else {
        source = this.research.id
        begin('investigar', this.research.label)
        const r = await this.research.search(req, (fraction, text, ref) => {
          step('investigar').fraction = Math.max(0, Math.min(0.99, fraction))
          step('investigar').detail = text
          if (ref) this.db.prepare('update tasks set external_ref = ? where id = ?').run(ref, id)
          save(`Investigando: ${text}`)
        })
        raw = r.fichas
        note = r.note
        if (note) warnings.push(note)
        end('investigar', `${raw.length} ficha(s) recibidas de ${this.research.label}`)
      }

      // 3. Analizar
      begin('analizar')
      const parsed = parseInput(raw)
      for (const e of parsed.errors) warnings.push(`Ficha ${e.index + 1} descartada: ${e.error}`)
      end('analizar', `${parsed.ok.length} negocio(s) válidos${parsed.errors.length ? `, ${parsed.errors.length} con errores` : ''}`)

      // 4. Deduplicar (dentro del lote y contra lo ya conocido)
      begin('deduplicar')
      const seen = new Set()
      const fresh = []
      let inBatch = 0
      let known = 0
      for (const [i, b] of parsed.ok.entries()) {
        const keys = dedupeKeys(b)
        if (keys.some((k) => seen.has(k))) {
          inBatch++
          continue
        }
        keys.forEach((k) => seen.add(k))
        const r = this.upsertBusiness(b, { taskId: id, raw: raw[parsed.indices[i]]?.fields ? raw[parsed.indices[i]] : null })
        if (r.duplicate) known++
        fresh.push({ ...r, name: b.name })
      }
      end('deduplicar', `${inBatch} duplicado(s) en el lote · ${known} ya conocidos · ${fresh.length - known} nuevos`)

      // 5–6. Calificar y recomendar
      begin('calificar')
      const scored = []
      for (const [i, f] of fresh.entries()) {
        const s = this.scoreOpportunity(f.id, req.service)
        scored.push({ ...f, score: s.score, band: s.band, service: s.service.id })
        step('calificar').fraction = (i + 1) / fresh.length
        if (i % 5 === 4) save(`Calificando: ${i + 1} de ${fresh.length}`)
      }
      scored.sort((a, b) => b.score - a.score)
      end('calificar', `${scored.length} puntuada(s) · ${scored.filter((s) => s.band === 'alta').length} de prioridad alta`)
      begin('recomendar')
      const byService = {}
      for (const s of scored) byService[s.service] = (byService[s.service] ?? 0) + 1
      end('recomendar', Object.entries(byService).map(([k, n]) => `${SERVICES[k].name}: ${n}`).join(' · ') || 'sin oportunidades')

      // 7. Propuestas para las mejores oportunidades
      begin('propuestas')
      const top = scored.filter((s) => s.score >= QUALIFY_MIN).slice(0, this.config.proposalsTop)
      for (const [i, s] of top.entries()) {
        const p = await this.createProposal(s.id, { taskId: id })
        s.proposalId = p.id
        const o = this.requireOpp(s.id)
        if (['nuevo', 'investigado', 'cualificado'].includes(o.status)) this.setStatus(s.id, 'pendiente_contacto', 'sistema', 'Propuesta preparada: pendiente de que una persona autorice el contacto')
        step('propuestas').fraction = (i + 1) / top.length
        save(`Propuestas: ${i + 1} de ${top.length}`)
      }
      end('propuestas', top.length ? `${top.length} propuesta(s) preparadas` : 'Ninguna oportunidad llega al mínimo para preparar propuesta', top.length ? 'completado' : 'omitido')

      // 8. Informe
      begin('informe')
      if (!scored.length) warnings.push('No se obtuvo ninguna oportunidad. Que no haya datos no significa que no existan negocios.')
      const report = {
        agent: AGENT_ID, taskId: id, generatedAt: this.now(), request: req, source, example: scored.length > 0 && scored.every((s) => this.requireOpp(s.id).example),
        counts: { received: raw.length, valid: parsed.ok.length, duplicatesInBatch: inBatch, alreadyKnown: known, new: fresh.length - known, scored: scored.length, proposals: top.length },
        opportunities: scored.map((s) => {
          const o = this.getOpportunity(s.id)
          return { id: s.id, name: o.name, municipality: o.municipality, score: o.score, band: o.scoring?.band, service: o.service, serviceName: SERVICES[o.service]?.name, status: o.status, proposalId: s.proposalId ?? null, alreadyKnown: s.duplicate, example: o.example, mainReasons: o.scoring.components.map((c) => `${c.label}: ${c.points}/${c.max}`) }
        }),
        warnings,
        externalActions: 'Ninguna. Contactar con un negocio requiere pedir la acción y que una persona la autorice con su clave.',
      }
      this.db.prepare("update tasks set report_json = ?, status = 'completado', finished_at = ?, updated_at = ? where id = ?").run(JSON.stringify(report), this.now(), this.now(), id)
      end('informe', `${scored.length} oportunidad(es)`)
      this.running = null
      this.publish({ taskId: id, activity: `Encargo completado: ${scored.length} oportunidad(es)`, progress: 100, startedAt })
      this.log(id, 'info', `Encargo completado: ${scored.length} oportunidades, ${top.length} propuestas`)
      this.notifyJarvis(id, report)
    } catch (e) {
      const cur = steps.find((s) => s.status === 'en_curso')
      if (cur) Object.assign(cur, { status: 'error', finishedAt: this.now() })
      const message = e instanceof TaskError || e instanceof IntegrationError ? e.message : 'Error inesperado'
      if (!(e instanceof TaskError || e instanceof IntegrationError)) console.error(e)
      this.db.prepare("update tasks set status = 'error', error = ?, steps_json = ?, finished_at = ?, updated_at = ? where id = ?").run(message, JSON.stringify(steps), this.now(), this.now(), id)
      this.running = null
      this.log(id, 'error', message)
      this.publish({ taskId: id, activity: `Error: ${message}`, progress: this.requireTask(id).progress, startedAt })
    } finally {
      this.running = null
    }
  }

  // Si JARVIS está configurado, se le avisa del resultado (sin bloquear el encargo si no responde).
  notifyJarvis(taskId, report) {
    const j = this.integrations?.jarvis
    if (!j?.configured()) return
    j.req('/v1/agent-results', { method: 'POST', body: { agent_id: AGENT_ID, task_id: taskId, report }, retries: 1 }).catch((e) => this.log(taskId, 'aviso', `No se pudo avisar a JARVIS: ${e.message}`))
  }

  getTask(id) {
    const t = this.requireTask(id)
    return {
      id: t.id, agent: AGENT_ID, type: t.type, status: t.status, progress: t.progress, current: t.current, steps: JSON.parse(t.steps_json),
      request: JSON.parse(t.request_json).input, fichasIncluded: JSON.parse(t.request_json).fichas?.length ?? 0,
      report: t.report_json ? JSON.parse(t.report_json) : null, error: t.error, requestedBy: t.requested_by, externalRef: t.external_ref, attempts: t.attempts,
      cost: this.db.prepare('select coalesce(sum(cost_usd),0) c, count(*) n from model_usage where task_id = ?').get(id),
      startedAt: t.started_at, finishedAt: t.finished_at, createdAt: t.created_at, updatedAt: t.updated_at,
      logs: this.db.prepare('select at, level, message from logs where task_id = ? order by id').all(id),
    }
  }

  listTasks(limit = 100) {
    return this.db.prepare('select id from tasks order by created_at desc limit ?').all(Math.min(limit, 1000)).map((r) => {
      const t = this.getTask(r.id)
      return { ...t, report: t.report ? (t.report.module === 'pf-proposals' ? { module: t.report.module, opportunityId: t.report.opportunityId, version: t.report.version, status: t.report.status, budget: t.report.budget, example: t.report.example } : { counts: t.report.counts, source: t.report.source, example: t.report.example }) : null, logs: undefined }
    })
  }

  // ---------- resumen diario, estadísticas y exportaciones ----------
  dailySummary(date = this.now().slice(0, 10)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new TaskError(400, 'Fecha AAAA-MM-DD')
    const from = `${date}T00:00:00.000Z`
    const to = `${date}T23:59:59.999Z`
    const created = this.db.prepare('select count(*) n from opportunities where created_at between ? and ?').get(from, to).n
    const changes = this.db.prepare('select h.*, o.name from status_history h join opportunities o on o.id = h.opportunity_id where h.at between ? and ? and h.from_status is not null order by h.at').all(from, to)
    const due = this.db.prepare("select id, name, next_step, next_step_at from opportunities where next_step is not null and (next_step_at is null or next_step_at <= ?) and status not in ('ganado','descartado') order by next_step_at limit 50").all(to)
    const top = this.listOpportunities({ status: 'pendiente_contacto,cualificado' }).slice(0, 10)
    const pending = this.listActions({ status: 'pendiente_autorizacion' })
    const tasks = this.db.prepare('select status, count(*) n from tasks where created_at between ? and ? group by status').all(from, to)
    const cost = this.db.prepare('select coalesce(sum(cost_usd),0) c from model_usage where at between ? and ?').get(from, to).c
    const lines = [
      `Resumen comercial del ${date}`,
      `Oportunidades nuevas: ${created}`,
      `Cambios de estado: ${changes.length}${changes.length ? ` (${changes.slice(0, 5).map((c) => `${c.name}: ${OPP_LABEL[c.to_status]}`).join('; ')}${changes.length > 5 ? '…' : ''})` : ''}`,
      `Mejores oportunidades por contactar: ${top.length ? top.slice(0, 5).map((o) => `${o.name} (${o.score})`).join(', ') : 'ninguna'}`,
      `Próximos pasos para hoy o atrasados: ${due.length}`,
      `Acciones esperando tu autorización: ${pending.length}`,
      `Encargos de hoy: ${tasks.map((t) => `${t.n} ${t.status}`).join(', ') || 'ninguno'}`,
      `Gasto en modelos de IA hoy: ${cost.toFixed(4)} USD`,
    ]
    return { agent: AGENT_ID, date, created, statusChanges: changes.map((c) => ({ at: c.at, opportunityId: c.opportunity_id, name: c.name, from: c.from_status, to: c.to_status, actor: c.actor })), topToContact: top, nextStepsDue: due, actionsPendingAuthorization: pending, tasks, modelCostUsd: cost, text: lines.join('\n') }
  }

  stats() {
    const byStatus = Object.fromEntries(OPP_STATUS.map((s) => [s, 0]))
    for (const r of this.db.prepare('select status, count(*) n from opportunities group by status').all()) byStatus[r.status] = r.n
    const byService = Object.fromEntries(this.db.prepare('select service, count(*) n from opportunities where service is not null group by service').all().map((r) => [r.service, r.n]))
    const bands = { alta: 0, media: 0, baja: 0 }
    for (const r of this.db.prepare('select score from opportunities where score is not null').all()) bands[r.score >= 70 ? 'alta' : r.score >= 45 ? 'media' : 'baja']++
    const byMunicipality = this.db.prepare("select coalesce(municipality,'(sin municipio)') m, count(*) n, round(avg(score)) avg from opportunities group by m order by n desc limit 20").all()
    const closed = byStatus.ganado + byStatus.descartado
    return {
      total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus, byService, scoreBands: bands, byMunicipality,
      winRate: closed ? Math.round((byStatus.ganado * 100) / closed) : null,
      avgScore: this.db.prepare('select round(avg(score)) a from opportunities where score is not null').get().a,
      examples: this.db.prepare('select count(*) n from opportunities where example = 1').get().n,
      tasks: Object.fromEntries(this.db.prepare('select status, count(*) n from tasks group by status').all().map((r) => [r.status, r.n])),
      proposals: this.db.prepare('select count(distinct opportunity_id) n from proposals where doc_json is null').get().n,
      actionsPending: this.db.prepare("select count(*) n from actions where status = 'pendiente_autorizacion'").get().n,
      formalProposals: this.proposals.stats(),
      modelCostUsd: this.db.prepare('select coalesce(sum(cost_usd),0) c from model_usage').get().c,
    }
  }

  exportRows() {
    return this.listOpportunities().map((o) => {
      const full = this.getOpportunity(o.id)
      return {
        id: o.id, name: o.name, municipality: o.municipality, sector: o.sector, example: o.example, status: o.status, score: o.score, band: o.band,
        service: o.service, serviceName: o.serviceName,
        web: full.business.contacts.web.value, webStatus: full.business.contacts.web.status,
        email: full.business.contacts.email.value, emailStatus: full.business.contacts.email.status,
        phone: full.business.contacts.phone.value, phoneStatus: full.business.contacts.phone.status,
        scoreReasons: full.scoring ? full.scoring.components.map((c) => `${c.label} ${c.points}/${c.max}: ${c.reasons.map((r) => `[${r.nature}] ${r.text}`).join(' | ')}`) : [],
        budget: full.proposal?.content.budget.text ?? (o.service ? estimateBudget(this.pricing, o.service).text : null),
        nextStep: o.nextStep, nextStepAt: o.nextStepAt, notes: full.notes.length, source: full.source, createdAt: full.createdAt, updatedAt: o.updatedAt,
      }
    })
  }

  logs(limit = 300) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(Math.min(limit, 5000))
  }
}

function rowProposal(p) {
  return { id: p.id, opportunityId: p.opportunity_id, version: p.version, service: p.service, generator: p.generator, createdAt: p.created_at, content: JSON.parse(p.content_json) }
}
function rowAction(a) {
  return { id: a.id, opportunityId: a.opportunity_id, type: a.type, typeLabel: ACTION_TYPES[a.type], detail: a.detail, status: a.status, requestedBy: a.requested_by, authorizedBy: a.authorized_by, authorizedAt: a.authorized_at, result: a.result_json ? JSON.parse(a.result_json) : null, createdAt: a.created_at, updatedAt: a.updated_at }
}
