// PF CLIENT SUPPORT: atención al cliente de PF Digital. Registra consultas e incidencias, las clasifica, consulta la
// documentación AUTORIZADA, prepara borradores de respuesta y coordina a los responsables.
// NO envía nada: cada respuesta la aprueba una persona con su clave y la envía ella misma.
// No inventa soluciones, plazos ni compromisos. Los datos de cada cliente se leen siempre filtrados por su client_id.
import crypto from 'node:crypto'
import { checkDraft, modelPrompt, templateDraft } from './compose.js'
import { tx } from './db.js'
import { ASSIGNABLE_AGENTS } from './integrations/agents.js'
import { CATEGORIES, CHANNELS, PRIORITIES, PRIORITY_ORDER, SECRET, STATUSES, classify, hasPersonal, hoursBetween, jaccard, maskPersonal, mean, median, missingInfo, norm, searchDocs, tokens } from './rules.js'

export const AGENT_ID = 'pf-client-support'
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', registrando: 'Registrando consultas', clasificando: 'Clasificando', redactando: 'Preparando borrador', esperando_aprobacion: 'Esperando aprobación humana', completado: 'Completado', error: 'Error' }
export const DRAFT_STATUS = { borrador: 'Borrador', pendiente_aprobacion: 'Pendiente de aprobación', aprobada: 'Aprobada (la envía una persona)', enviada: 'Enviada por una persona', rechazada: 'Rechazada', descartada: 'Descartada', sustituida: 'Sustituida por otra versión' }
export const PROJECT_STATUS = { activo: 'Activo', cerrado: 'Cerrado' }
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000
const SIMILAR_DAYS = 30
const SIMILAR_MIN = 0.45
const CLUSTER_MIN = 0.4

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const uid = (p) => `${p}_${crypto.randomUUID()}`
const J = (s, d = null) => (s ? JSON.parse(s) : d)
const str = (v, max) => (v === undefined || v === null || typeof v === 'object' ? null : String(v).trim().slice(0, max) || null)
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')
const oneOf = (v, map, field) => {
  if (v === undefined || v === null || v === '') return null
  if (!Object.hasOwn(map, v)) throw new TaskError(400, `${field} debe ser uno de: ${Object.keys(map).join(', ')}`)
  return v
}

const rowClient = (c) => ({ id: c.id, name: c.name, sector: c.sector, contactName: c.contact_name, notes: c.notes, source: c.source, externalRef: c.external_ref, example: Boolean(c.example), createdAt: c.created_at })
const rowProject = (p) => ({ id: p.id, clientId: p.client_id, name: p.name, responsibleType: p.responsible_type, responsible: p.responsible, responsibleLabel: responsibleLabel(p.responsible_type, p.responsible), status: p.status, source: p.source, externalRef: p.external_ref, example: Boolean(p.example), createdAt: p.created_at })
const rowDoc = (d) => ({ id: d.id, clientId: d.client_id, projectId: d.project_id, scope: d.project_id ? 'proyecto' : d.client_id ? 'cliente' : 'general', title: d.title, body: d.body, authorized: Boolean(d.authorized), authorizedBy: d.authorized_by, authorizedAt: d.authorized_at, version: d.version, source: d.source, example: Boolean(d.example), updatedAt: d.updated_at })
export function responsibleLabel(type, id) {
  if (!id) return null
  return type === 'agente' ? (ASSIGNABLE_AGENTS[id]?.name ?? id) : id
}

export class Agent {
  constructor({ db, config, integrations, models = null, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, integrations, models, now })
    this.listeners = new Set()
    this.background = new Set()
  }

  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 1000))
  }

  logs(limit = 300) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(limit)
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

  // ---------- persona responsable (autoriza documentación y aprueba respuestas) ----------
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

  // ---------- historial por consulta ----------
  history(ticketId, clientId, action, detail, actor) {
    this.db.prepare('insert into history (ticket_id, client_id, action, detail, actor, at) values (?, ?, ?, ?, ?, ?)').run(ticketId, clientId, action, detail ? String(detail).slice(0, 5000) : null, String(actor).slice(0, 80), this.now())
  }

  // ---------- clientes (solo lo necesario: nombre del negocio y, opcional, el nombre de pila del contacto) ----------
  createClient(body = {}, by = 'api', { source = 'manual', externalRef = null, example = false } = {}) {
    const name = str(body.name, 120)
    if (!name || name.length < 2) throw new TaskError(400, 'Falta el nombre del cliente')
    for (const f of ['name', 'sector', 'contactName', 'notes']) if (body[f] && hasPersonal(body[f])) throw new TaskError(400, `${f}: no guardes emails, teléfonos, documentos ni números de cuenta. Solo lo necesario para atender.`)
    const contact = str(body.contactName, 40)
    if (contact && contact.split(/\s+/).length > 3) throw new TaskError(400, 'contactName: basta con el nombre de pila (sin apellidos ni cargos)')
    const id = uid('cli')
    const now = this.now()
    this.db.prepare('insert into clients (id, name, sector, contact_name, notes, source, external_ref, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name, str(body.sector, 60), contact, str(body.notes, 500), source, externalRef, example ? 1 : 0, now, now)
    this.log(null, 'info', `Cliente creado: ${name} (${by})`)
    return this.getClient(id)
  }

  requireClient(id) {
    const c = this.db.prepare('select * from clients where id = ?').get(String(id ?? ''))
    if (!c) throw new TaskError(404, 'Cliente no encontrado')
    return c
  }

  getClient(id) {
    const c = this.requireClient(id)
    return { ...rowClient(c), projects: this.listProjects({ client: c.id }), counts: this.clientCounts(c.id) }
  }

  clientCounts(clientId) {
    const rows = this.db.prepare('select status, priority from tickets where client_id = ?').all(clientId)
    const open = rows.filter((r) => r.status !== 'resuelta')
    return { total: rows.length, open: open.length, urgentOpen: open.filter((r) => ['urgente', 'alta'].includes(r.priority)).length, resolved: rows.length - open.length }
  }

  listClients() {
    return this.db.prepare('select * from clients order by name').all().map((c) => ({ ...rowClient(c), counts: this.clientCounts(c.id), lastActivity: this.db.prepare('select max(updated_at) t from tickets where client_id = ?').get(c.id).t }))
  }

  updateClient(id, body = {}, by = 'api') {
    const c = this.requireClient(id)
    for (const f of ['name', 'sector', 'contactName', 'notes']) if (body[f] && hasPersonal(body[f])) throw new TaskError(400, `${f}: no guardes emails, teléfonos, documentos ni números de cuenta.`)
    const contact = body.contactName === undefined ? c.contact_name : str(body.contactName, 40)
    if (contact && contact.split(/\s+/).length > 3) throw new TaskError(400, 'contactName: basta con el nombre de pila')
    this.db.prepare('update clients set name = ?, sector = ?, contact_name = ?, notes = ?, updated_at = ? where id = ?')
      .run(str(body.name, 120) ?? c.name, body.sector === undefined ? c.sector : str(body.sector, 60), contact, body.notes === undefined ? c.notes : str(body.notes, 500), this.now(), id)
    this.log(null, 'info', `Cliente actualizado: ${c.name} (${by})`)
    return this.getClient(id)
  }

  // ---------- proyectos ----------
  createProject(body = {}, by = 'api', { source = 'manual', externalRef = null, example = false } = {}) {
    const client = this.requireClient(body.clientId)
    const name = str(body.name, 120)
    if (!name || name.length < 2) throw new TaskError(400, 'Falta el nombre del proyecto')
    const { type, id: resp } = this.validResponsible(body.responsibleType, body.responsible)
    const id = uid('prj')
    const now = this.now()
    this.db.prepare('insert into projects (id, client_id, name, responsible_type, responsible, status, source, external_ref, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, client.id, name, type, resp, 'activo', source, externalRef, example ? 1 : 0, now, now)
    this.log(null, 'info', `Proyecto creado: ${name} · ${client.name} (${by})`)
    return rowProject(this.requireProject(id))
  }

  validResponsible(type, id) {
    const t = type ?? (id && ASSIGNABLE_AGENTS[id] ? 'agente' : 'persona')
    if (!['agente', 'persona'].includes(t)) throw new TaskError(400, 'responsibleType debe ser agente o persona')
    const v = str(id, 60)
    if (v && t === 'agente' && !ASSIGNABLE_AGENTS[v]) throw new TaskError(400, `Agente desconocido. Usa uno de: ${Object.keys(ASSIGNABLE_AGENTS).join(', ')}`)
    if (v && t === 'persona' && hasPersonal(v)) throw new TaskError(400, 'responsable: usa un nombre o un rol, no un email ni un teléfono')
    return { type: t, id: v }
  }

  requireProject(id) {
    const p = this.db.prepare('select * from projects where id = ?').get(String(id ?? ''))
    if (!p) throw new TaskError(404, 'Proyecto no encontrado')
    return p
  }

  updateProject(id, body = {}, by = 'api') {
    const p = this.requireProject(id)
    const r = body.responsible !== undefined || body.responsibleType !== undefined ? this.validResponsible(body.responsibleType ?? p.responsible_type, body.responsible === undefined ? p.responsible : body.responsible) : { type: p.responsible_type, id: p.responsible }
    const status = oneOf(body.status, PROJECT_STATUS, 'status') ?? p.status
    this.db.prepare('update projects set name = ?, responsible_type = ?, responsible = ?, status = ?, updated_at = ? where id = ?').run(str(body.name, 120) ?? p.name, r.type, r.id, status, this.now(), id)
    this.log(null, 'info', `Proyecto actualizado: ${p.name} (${by})`)
    return rowProject(this.requireProject(id))
  }

  listProjects({ client } = {}) {
    const rows = client ? this.db.prepare('select * from projects where client_id = ? order by name').all(client) : this.db.prepare('select * from projects order by name').all()
    const names = new Map(this.db.prepare('select id, name from clients').all().map((c) => [c.id, c.name]))
    return rows.map((p) => ({ ...rowProject(p), clientName: names.get(p.client_id), openTickets: this.db.prepare("select count(*) n from tickets where project_id = ? and status != 'resuelta'").get(p.id).n }))
  }

  // ---------- documentación (solo la AUTORIZADA se consulta para responder) ----------
  createDoc(body = {}, by = 'api', { source = 'manual', example = false } = {}) {
    let clientId = body.clientId ? this.requireClient(body.clientId).id : null
    let projectId = null
    if (body.projectId) {
      const p = this.requireProject(body.projectId)
      if (clientId && p.client_id !== clientId) throw new TaskError(400, 'El proyecto no pertenece a ese cliente')
      projectId = p.id
      clientId = p.client_id
    }
    const title = str(body.title, 160)
    const text = str(body.body, 20000)
    if (!title || !text || text.length < 20) throw new TaskError(400, 'Faltan el título o el contenido (mínimo 20 caracteres)')
    if (SECRET.test(text) || SECRET.test(title)) throw new TaskError(400, 'La documentación no puede contener contraseñas, claves ni tokens')
    const id = uid('doc')
    const now = this.now()
    this.db.prepare('insert into docs (id, client_id, project_id, title, body, authorized, version, source, example, created_at, updated_at) values (?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?)').run(id, clientId, projectId, title, text, source, example ? 1 : 0, now, now)
    this.log(null, 'info', `Documento añadido (sin autorizar): ${title} (${by})`)
    return this.getDoc(id)
  }

  requireDoc(id) {
    const d = this.db.prepare('select * from docs where id = ?').get(String(id ?? ''))
    if (!d) throw new TaskError(404, 'Documento no encontrado')
    return d
  }

  getDoc(id) {
    return rowDoc(this.requireDoc(id))
  }

  updateDoc(id, body = {}, by = 'api') {
    const d = this.requireDoc(id)
    const title = str(body.title, 160) ?? d.title
    const text = str(body.body, 20000) ?? d.body
    if (SECRET.test(text) || SECRET.test(title)) throw new TaskError(400, 'La documentación no puede contener contraseñas, claves ni tokens')
    // Un cambio retira la autorización: hay que volver a autorizarlo antes de usarlo en respuestas.
    this.db.prepare('update docs set title = ?, body = ?, version = version + 1, authorized = 0, authorized_by = null, authorized_at = null, updated_at = ? where id = ?').run(title, text, this.now(), id)
    this.log(null, 'info', `Documento cambiado (v${d.version + 1}, pendiente de autorizar): ${title} (${by})`)
    return this.getDoc(id)
  }

  authorizeDoc(id, { passphrase, authorize = true } = {}) {
    const d = this.requireDoc(id)
    const who = this.verifyAuthorizer(passphrase)
    if (authorize) this.db.prepare('update docs set authorized = 1, authorized_by = ?, authorized_at = ? where id = ?').run(who, this.now(), id)
    else this.db.prepare('update docs set authorized = 0, authorized_by = null, authorized_at = null where id = ?').run(id)
    this.log(null, 'info', `Documento ${authorize ? 'autorizado' : 'retirado'}: ${d.title} (${who})`)
    return this.getDoc(id)
  }

  listDocs({ client, project, authorized } = {}) {
    let rows = this.db.prepare('select * from docs order by updated_at desc').all()
    if (client) rows = rows.filter((d) => d.client_id === client || d.client_id === null)
    if (project) rows = rows.filter((d) => d.project_id === project || d.project_id === null)
    if (authorized !== undefined) rows = rows.filter((d) => Boolean(d.authorized) === authorized)
    return rows.map(rowDoc)
  }

  // Documentos que se pueden usar para una consulta: generales + del cliente + del proyecto. Nunca de otro cliente.
  docsFor(ticket) {
    return this.db.prepare('select * from docs where authorized = 1 and (client_id is null or (client_id = ? and (project_id is null or project_id = ?)))').all(ticket.client_id, ticket.project_id ?? '')
  }

  // ---------- consultas e incidencias ----------
  createTicket(body = {}, by = 'api', { example = false, at = null } = {}) {
    const client = this.requireClient(body.clientId)
    let projectId = null
    if (body.projectId) {
      const p = this.requireProject(body.projectId)
      if (p.client_id !== client.id) throw new TaskError(400, 'El proyecto no pertenece a este cliente (los datos de cada cliente se mantienen separados)')
      projectId = p.id
    } else {
      // Si el cliente tiene un único proyecto, la consulta es de ese proyecto.
      const only = this.db.prepare('select id from projects where client_id = ?').all(client.id)
      if (only.length === 1) projectId = only[0].id
    }
    const subject = str(body.subject, 160)
    const raw = str(body.message, 10000)
    if (!subject || subject.length < 3) throw new TaskError(400, 'Falta el asunto')
    if (!raw || raw.length < 5) throw new TaskError(400, 'Falta el mensaje del cliente')
    const channel = oneOf(body.channel ?? 'email', CHANNELS, 'channel')
    const m = maskPersonal(raw)
    const s = maskPersonal(subject)
    const auto = classify(s.text, m.text)
    const category = oneOf(body.category, CATEGORIES, 'category') ?? auto.category
    const priority = oneOf(body.priority, PRIORITIES, 'priority') ?? auto.priority
    const id = uid('tkt')
    const now = at ?? this.now()
    const started = this.now()
    this.publish({ status: 'registrando', taskId: id, startedAt: started, activity: `Registrando consulta de ${client.name}: ${s.text}`, progress: 20 })
    const projects = this.db.prepare("select id, responsible_type, responsible from projects where client_id = ? and status = 'activo'").all(client.id)
    const proj = projectId ? this.requireProject(projectId) : projects.length === 1 ? null : null
    const missing = missingInfo(category, `${s.text} ${m.text}`, { needsProject: !projectId && projects.length > 1 })
    const similar = this.findSimilar(client.id, `${s.text} ${m.text}`, null, now)
    const assignee = body.assignee ? this.validResponsible(body.assigneeType, body.assignee) : proj?.responsible ? { type: proj.responsible_type, id: proj.responsible } : { type: null, id: null }
    tx(this.db, () => {
      this.db.prepare(`insert into tickets (id, client_id, project_id, subject, channel, category, category_auto, priority, priority_auto, status, assignee_type, assignee, missing_json, similar_to, masked, example, created_by, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'nueva', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, client.id, projectId, s.text, channel, category, auto.category, priority, auto.priority, assignee.type, assignee.id, JSON.stringify(missing), similar?.id ?? null, m.masked + s.masked, example ? 1 : 0, String(by).slice(0, 80), now, now)
      this.db.prepare('insert into messages (ticket_id, client_id, direction, body, actor, at) values (?, ?, ?, ?, ?, ?)').run(id, client.id, 'entrada', m.text, 'cliente', now)
      this.history(id, client.id, 'alta', `Canal: ${CHANNELS[channel]}. ${auto.reasons.join('; ')}${body.category || body.priority ? ' (clasificación ajustada a mano)' : ''}${m.masked + s.masked ? `. Se ocultaron ${m.masked + s.masked} dato(s) personal(es) del mensaje` : ''}`, by)
      if (similar) this.history(id, client.id, 'repetida', `Parecida a ${similar.id} («${similar.subject}», ${Math.round(similar.score * 100)} % de coincidencia)`, 'sistema')
      if (assignee.id) this.history(id, client.id, 'asignada', `${responsibleLabel(assignee.type, assignee.id)} (responsable del proyecto)`, 'sistema')
    })
    this.publish({ status: 'completado', taskId: id, startedAt: started, activity: `Consulta registrada: ${CATEGORIES[category]} · prioridad ${PRIORITIES[priority].toLowerCase()}${missing.length ? ` · faltan ${missing.length} dato(s)` : ''}`, progress: 100 })
    return this.getTicket(id)
  }

  findSimilar(clientId, text, excludeId, at) {
    const t = tokens(text)
    const since = new Date(Date.parse(at ?? this.now()) - SIMILAR_DAYS * 86_400_000).toISOString()
    let best = null
    for (const o of this.db.prepare('select t.id, t.subject, (select body from messages m where m.ticket_id = t.id order by id limit 1) body from tickets t where client_id = ? and created_at >= ?').all(clientId, since)) {
      if (o.id === excludeId) continue
      const score = jaccard(t, tokens(`${o.subject} ${o.body}`))
      if (score >= SIMILAR_MIN && (!best || score > best.score)) best = { id: o.id, subject: o.subject, score }
    }
    return best
  }

  requireTicket(id) {
    const t = this.db.prepare('select * from tickets where id = ?').get(String(id ?? ''))
    if (!t) throw new TaskError(404, 'Consulta no encontrada')
    return t
  }

  ticketView(t, names) {
    const age = hoursBetween(t.created_at, t.resolved_at ?? this.now())
    const target = this.config.targets?.[t.priority] ?? null
    return {
      id: t.id, clientId: t.client_id, clientName: names?.c.get(t.client_id), projectId: t.project_id, projectName: t.project_id ? names?.p.get(t.project_id) : null,
      subject: t.subject, channel: t.channel, channelLabel: CHANNELS[t.channel], category: t.category, categoryLabel: CATEGORIES[t.category], categoryAuto: t.category_auto,
      priority: t.priority, priorityLabel: PRIORITIES[t.priority], priorityAuto: t.priority_auto, status: t.status, statusLabel: STATUSES[t.status],
      assigneeType: t.assignee_type, assignee: t.assignee, assigneeLabel: responsibleLabel(t.assignee_type, t.assignee), missing: J(t.missing_json, []), similarTo: t.similar_to,
      maskedData: t.masked, version: t.version, example: Boolean(t.example), createdBy: t.created_by, createdAt: t.created_at, updatedAt: t.updated_at,
      firstResponseAt: t.first_response_at, resolvedAt: t.resolved_at, resolution: t.resolution, ageHours: age,
      firstResponseHours: hoursBetween(t.created_at, t.first_response_at), resolutionHours: hoursBetween(t.created_at, t.resolved_at),
      internalTargetHours: target, overTarget: Boolean(target && !t.first_response_at && t.status !== 'resuelta' && age > target),
      pendingDrafts: this.db.prepare("select count(*) n from drafts where ticket_id = ? and status in ('borrador', 'pendiente_aprobacion', 'aprobada')").get(t.id).n,
    }
  }

  names() {
    return { c: new Map(this.db.prepare('select id, name from clients').all().map((x) => [x.id, x.name])), p: new Map(this.db.prepare('select id, name from projects').all().map((x) => [x.id, x.name])) }
  }

  getTicket(id) {
    const t = this.requireTicket(id)
    const client = this.requireClient(t.client_id)
    const messages = this.db.prepare('select * from messages where ticket_id = ? order by id').all(t.id)
    const text = messages.filter((m) => m.direction === 'entrada').map((m) => m.body).join('\n')
    return {
      ...this.ticketView(t, this.names()),
      client: rowClient(client),
      project: t.project_id ? rowProject(this.requireProject(t.project_id)) : null,
      messages: messages.map((m) => ({ id: m.id, direction: m.direction, body: m.body, draftId: m.draft_id, actor: m.actor, at: m.at })),
      updates: this.updatesOf(t.id),
      drafts: this.db.prepare('select * from drafts where ticket_id = ? order by created_at desc').all(t.id).map((d) => this.draftView(d)),
      history: this.db.prepare('select * from history where ticket_id = ? order by id desc').all(t.id),
      docMatches: searchDocs(`${t.subject} ${text}`, this.docsFor(t), { focus: t.subject }),
    }
  }

  listTickets({ client, status, priority, category, assignee, q, open } = {}) {
    let rows = client ? this.db.prepare('select * from tickets where client_id = ?').all(client) : this.db.prepare('select * from tickets').all()
    if (status) rows = rows.filter((t) => t.status === status)
    if (open) rows = rows.filter((t) => t.status !== 'resuelta')
    if (priority) rows = rows.filter((t) => t.priority === priority)
    if (category) rows = rows.filter((t) => t.category === category)
    if (assignee) rows = rows.filter((t) => (assignee === 'none' ? !t.assignee : t.assignee === assignee))
    if (q) {
      const n = norm(q)
      rows = rows.filter((t) => norm(t.subject).includes(n))
    }
    const names = this.names()
    return rows.sort((a, b) => (a.status === 'resuelta') - (b.status === 'resuelta') || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.created_at.localeCompare(b.created_at)).map((t) => this.ticketView(t, names))
  }

  checkVersion(t, version) {
    if (version !== undefined && version !== null && Number(version) !== t.version) throw new TaskError(409, `Versión ${version} desactualizada: la consulta ya va por la ${t.version}. Recarga antes de cambiarla.`)
  }

  updateTicket(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    this.checkVersion(t, body.version)
    const changes = []
    const set = {}
    if (body.category !== undefined && body.category !== t.category) {
      set.category = oneOf(body.category, CATEGORIES, 'category')
      changes.push(`categoría: ${CATEGORIES[t.category]} → ${CATEGORIES[set.category]}`)
    }
    if (body.priority !== undefined && body.priority !== t.priority) {
      set.priority = oneOf(body.priority, PRIORITIES, 'priority')
      changes.push(`prioridad: ${PRIORITIES[t.priority]} → ${PRIORITIES[set.priority]}`)
    }
    if (body.projectId !== undefined && (body.projectId || null) !== t.project_id) {
      if (body.projectId) {
        const p = this.requireProject(body.projectId)
        if (p.client_id !== t.client_id) throw new TaskError(400, 'El proyecto no pertenece a este cliente (los datos de cada cliente se mantienen separados)')
      }
      set.project_id = body.projectId || null
      changes.push(`proyecto: ${t.project_id ?? '—'} → ${set.project_id ?? '—'}`)
    }
    if (body.subject !== undefined) {
      const s = maskPersonal(str(body.subject, 160) ?? '').text
      if (s.length < 3) throw new TaskError(400, 'Asunto demasiado corto')
      if (s !== t.subject) {
        set.subject = s
        changes.push(`asunto: «${t.subject}» → «${s}»`)
      }
    }
    if (!changes.length) return this.getTicket(id)
    const next = { ...t, ...set }
    const text = this.db.prepare("select group_concat(body, ' ') b from messages where ticket_id = ? and direction = 'entrada'").get(id).b
    const projects = this.db.prepare("select count(*) n from projects where client_id = ? and status = 'activo'").get(t.client_id).n
    const missing = missingInfo(next.category, `${next.subject} ${text}`, { needsProject: !next.project_id && projects > 1 })
    this.db.prepare('update tickets set category = ?, priority = ?, project_id = ?, subject = ?, missing_json = ?, version = version + 1, updated_at = ? where id = ?')
      .run(next.category, next.priority, next.project_id, next.subject, JSON.stringify(missing), this.now(), id)
    this.history(id, t.client_id, 'cambio', changes.join('; '), by)
    return this.getTicket(id)
  }

  setStatus(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    this.checkVersion(t, body.version)
    const status = oneOf(body.status, STATUSES, 'status')
    if (!status) throw new TaskError(400, 'Falta status')
    if (status === t.status) return this.getTicket(id)
    const now = this.now()
    if (status === 'resuelta') {
      const resolution = str(body.resolution, 1000)
      if (!resolution) throw new TaskError(400, 'Para resolverla, indica cómo se resolvió (resolution)')
      this.db.prepare("update tickets set status = 'resuelta', resolved_at = ?, resolution = ?, version = version + 1, updated_at = ? where id = ?").run(now, maskPersonal(resolution).text, now, id)
      this.history(id, t.client_id, 'resuelta', resolution, by)
      this.publish({ status: 'completado', taskId: id, activity: `Consulta resuelta: ${t.subject}`, progress: 100 })
    } else {
      if (t.status === 'resuelta' && !str(body.reason, 500)) throw new TaskError(400, 'Para reabrir una consulta resuelta, indica el motivo (reason)')
      this.db.prepare('update tickets set status = ?, resolved_at = null, version = version + 1, updated_at = ? where id = ?').run(status, now, id)
      this.history(id, t.client_id, t.status === 'resuelta' ? 'reabierta' : 'estado', `${STATUSES[t.status]} → ${STATUSES[status]}${body.reason ? ` · ${String(body.reason).slice(0, 300)}` : ''}`, by)
    }
    return this.getTicket(id)
  }

  assign(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    const r = body.assignee ? this.validResponsible(body.assigneeType, body.assignee) : { type: null, id: null }
    this.db.prepare(`update tickets set assignee_type = ?, assignee = ?, status = case when status = 'nueva' and ? is not null then 'pendiente' else status end, version = version + 1, updated_at = ? where id = ?`).run(r.type, r.id, r.id, this.now(), id)
    const label = responsibleLabel(r.type, r.id)
    this.history(id, t.client_id, r.id ? 'asignada' : 'sin_asignar', r.id ? `${label}${r.type === 'agente' && !ASSIGNABLE_AGENTS[r.id].exists ? ' (este agente aún no existe: lo atenderá una persona)' : ''}${body.note ? ` · ${String(body.note).slice(0, 300)}` : ''}` : 'Sin responsable', by)
    if (r.id) this.publish({ status: 'completado', taskId: id, activity: `Consulta asignada a ${label}: ${t.subject}`, progress: 100 })
    return this.getTicket(id)
  }

  // El cliente responde (o una persona añade lo que contestó por teléfono, etc.).
  addClientMessage(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    const raw = str(body.message, 10000)
    if (!raw || raw.length < 2) throw new TaskError(400, 'Falta el mensaje')
    const m = maskPersonal(raw)
    const now = this.now()
    this.db.prepare('insert into messages (ticket_id, client_id, direction, body, actor, at) values (?, ?, ?, ?, ?, ?)').run(id, t.client_id, 'entrada', m.text, 'cliente', now)
    const text = this.db.prepare("select group_concat(body, ' ') b from messages where ticket_id = ? and direction = 'entrada'").get(id).b
    const projects = this.db.prepare("select count(*) n from projects where client_id = ? and status = 'activo'").get(t.client_id).n
    const missing = missingInfo(t.category, `${t.subject} ${text}`, { needsProject: !t.project_id && projects > 1 })
    const status = ['esperando_respuesta', 'resuelta'].includes(t.status) ? 'pendiente' : t.status
    this.db.prepare('update tickets set status = ?, missing_json = ?, masked = masked + ?, resolved_at = case when ? = \'pendiente\' and status = \'resuelta\' then null else resolved_at end, version = version + 1, updated_at = ? where id = ?').run(status, JSON.stringify(missing), m.masked, status, now, id)
    this.history(id, t.client_id, 'respuesta_cliente', `${t.status !== status ? `${STATUSES[t.status]} → ${STATUSES[status]}. ` : ''}${missing.length ? `Siguen faltando ${missing.length} dato(s)` : 'Ya no falta información'}${m.masked ? `. Se ocultaron ${m.masked} dato(s) personal(es)` : ''}`, by)
    return this.getTicket(id)
  }

  addNote(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    const note = str(body.note, 2000)
    if (!note) throw new TaskError(400, 'Falta la nota')
    this.history(id, t.client_id, 'nota', maskPersonal(note).text, by)
    return this.getTicket(id)
  }

  // Lo que confirma el agente o la persona responsable. Es la única fuente válida para soluciones y plazos.
  addUpdate(id, body = {}, by = 'api') {
    const t = this.requireTicket(id)
    const text = str(body.text, 2000)
    if (!text) throw new TaskError(400, 'Falta text')
    const author = str(body.author ?? by, 80)
    const shareable = body.shareable !== false
    this.history(id, t.client_id, shareable ? 'confirmado_responsable' : 'informe_interno', JSON.stringify({ text: maskPersonal(text).text.slice(0, 2000), author }), author)
    if (t.status === 'nueva' || t.status === 'pendiente') this.db.prepare("update tickets set status = 'en_curso', version = version + 1, updated_at = ? where id = ?").run(this.now(), id)
    this.publish({ status: 'completado', taskId: id, activity: `${author} informó sobre «${t.subject}»`, progress: 100 })
    return this.getTicket(id)
  }

  updatesOf(ticketId) {
    return this.db.prepare("select * from history where ticket_id = ? and action in ('confirmado_responsable', 'informe_interno') order by id").all(ticketId).map((h) => ({ ...J(h.detail), shareable: h.action === 'confirmado_responsable', at: h.at }))
  }

  // Lo que JARVIS reparte a los agentes responsables (o muestra a las personas).
  assignments({ assignee } = {}) {
    const names = this.names()
    return this.db.prepare("select * from tickets where assignee is not null and status in ('nueva', 'pendiente', 'en_curso')").all()
      .filter((t) => !assignee || t.assignee === assignee)
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.created_at.localeCompare(b.created_at))
      .map((t) => ({
        ticketId: t.id, assigneeType: t.assignee_type, assignee: t.assignee, assigneeLabel: responsibleLabel(t.assignee_type, t.assignee), agentExists: t.assignee_type === 'agente' ? ASSIGNABLE_AGENTS[t.assignee]?.exists ?? false : null,
        client: names.c.get(t.client_id), project: t.project_id ? names.p.get(t.project_id) : null, subject: t.subject, category: t.category, priority: t.priority, status: t.status,
        message: this.db.prepare("select body from messages where ticket_id = ? and direction = 'entrada' order by id desc limit 1").get(t.id)?.body ?? '',
        instructions: 'Revisa la incidencia y confirma lo que sepas con POST /v1/tickets/{id}/updates {text, author, shareable}. Indica solo hechos comprobados: soluciones, causas o plazos se comunicarán al cliente tal cual, tras aprobación humana.',
        reportTo: `POST /v1/tickets/${t.id}/updates`, example: Boolean(t.example),
      }))
  }

  // ---------- borradores ----------
  draftView(d) {
    return {
      id: d.id, ticketId: d.ticket_id, clientId: d.client_id, version: d.version, body: d.body, generator: d.generator, sources: J(d.sources_json, []), missing: J(d.missing_json, []),
      warnings: J(d.warnings_json, []), status: d.status, statusLabel: DRAFT_STATUS[d.status], hash: d.hash, quality: J(d.quality_json), approvedBy: d.approved_by, approvedAt: d.approved_at,
      decisionNote: d.decision_note, sentBy: d.sent_by, sentAt: d.sent_at, createdBy: d.created_by, createdAt: d.created_at, updatedAt: d.updated_at,
      emailSubject: d.email_subject ?? null, writer: J(d.writer_json),
      intact: d.status === 'aprobada' || d.status === 'enviada' ? d.approved_hash === sha(d.body) : null,
    }
  }

  requireDraft(id) {
    const d = this.db.prepare('select * from drafts where id = ?').get(String(id ?? ''))
    if (!d) throw new TaskError(404, 'Borrador no encontrado')
    return d
  }

  getDraft(id) {
    const d = this.requireDraft(id)
    return { ...this.draftView(d), versions: this.db.prepare('select * from draft_versions where draft_id = ? order by version desc').all(d.id) }
  }

  draftContext(t) {
    const client = this.requireClient(t.client_id)
    const messages = this.db.prepare('select * from messages where ticket_id = ? order by id').all(t.id)
    const text = messages.filter((m) => m.direction === 'entrada').map((m) => m.body).join('\n')
    const matches = searchDocs(`${t.subject} ${text}`, this.docsFor(t), { focus: t.subject })
    const confirmed = this.updatesOf(t.id).filter((u) => u.shareable)
    const missing = J(t.missing_json, [])
    const sourcesText = [...matches.map((m) => m.excerpt), ...confirmed.map((c) => c.text)].join('\n')
    const otherClientNames = this.db.prepare('select name from clients where id != ?').all(t.client_id).map((c) => c.name)
    return { client, messages, matches, confirmed, missing, sourcesText, otherClientNames }
  }

  async prepareDraft(ticketId, { useModel, by = 'api' } = {}) {
    const t = this.requireTicket(ticketId)
    if (t.status === 'resuelta') throw new TaskError(409, 'La consulta está resuelta: reábrela antes de preparar otra respuesta')
    const started = this.now()
    this.publish({ status: 'redactando', taskId: t.id, startedAt: started, activity: `Preparando borrador para «${t.subject}»`, progress: 30 })
    const ctx = this.draftContext(t)
    const base = { ticket: t, client: ctx.client, contactName: ctx.client.contact_name, matches: ctx.matches, confirmed: ctx.confirmed, missing: ctx.missing, signature: this.config.signature }
    let body = templateDraft(base)
    let generator = 'plantilla'
    const notes = []
    const wantModel = useModel ?? this.config.models?.useModels
    if (wantModel && this.models) {
      const { system, prompt } = modelPrompt({ ...base, messages: ctx.messages })
      const out = await this.models.run({ role: 'respuesta', system, prompt, maxTokens: 700, taskId: t.id })
      if (out.text) {
        const w = checkDraft(out.text, { sourcesText: ctx.sourcesText, otherClientNames: ctx.otherClientNames, quoted: t.subject })
        if (w.some((x) => x.blocking)) notes.push(`El texto de ${out.modelId} se descartó (${w.map((x) => `${x.label}: «${x.text}»`).join('; ')}); se usa la plantilla`)
        else {
          body = out.text.trim()
          generator = out.modelId
        }
      } else notes.push(`Sin modelo disponible (${out.tried.map((x) => `${x.id}: ${x.skipped ?? x.error}`).join('; ') || 'ninguno configurado'}); se usa la plantilla`)
    }
    const warnings = checkDraft(body, { sourcesText: ctx.sourcesText, otherClientNames: ctx.otherClientNames, quoted: t.subject })
    const id = uid('drf')
    const now = this.now()
    tx(this.db, () => {
      this.db.prepare("update drafts set status = 'sustituida', updated_at = ? where ticket_id = ? and status in ('borrador', 'pendiente_aprobacion')").run(now, t.id)
      this.db.prepare('insert into drafts (id, ticket_id, client_id, version, body, generator, sources_json, missing_json, warnings_json, status, hash, created_by, created_at, updated_at) values (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, t.id, t.client_id, body, generator, JSON.stringify([...ctx.matches.map((m) => ({ type: 'documento', docId: m.docId, title: m.title, version: m.version, excerpt: m.excerpt })), ...ctx.confirmed.map((c) => ({ type: 'responsable', author: c.author, text: c.text, at: c.at }))]), JSON.stringify(ctx.missing), JSON.stringify(warnings), 'borrador', sha(body), String(by).slice(0, 80), now, now)
      this.db.prepare('insert into draft_versions (draft_id, version, body, actor, reason, at) values (?, 1, ?, ?, ?, ?)').run(id, body, String(by).slice(0, 80), generator === 'plantilla' ? 'plantilla' : `modelo ${generator}`, now)
      this.history(t.id, t.client_id, 'borrador', `Borrador preparado (${generator}) con ${ctx.matches.length} documento(s) autorizado(s), ${ctx.confirmed.length} confirmación(es) del responsable y ${ctx.missing.length} pregunta(s)${notes.length ? `. ${notes.join('. ')}` : ''}`, by)
      if (t.status === 'nueva') this.db.prepare("update tickets set status = 'pendiente', version = version + 1, updated_at = ? where id = ?").run(now, t.id)
    })
    if (!ctx.matches.length && !ctx.confirmed.length) this.log(t.id, 'info', 'Borrador sin documentación aplicable ni confirmación del responsable: solo acuse y preguntas')
    this.publish({ status: 'completado', taskId: id, startedAt: started, activity: `Borrador listo para revisar: «${t.subject}»`, progress: 100 })
    return { ...this.getDraft(id), notes }
  }

  editDraft(id, body = {}, by = 'api') {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_aprobacion', 'aprobada', 'rechazada'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    if (body.version !== undefined && Number(body.version) !== d.version) throw new TaskError(409, `Versión ${body.version} desactualizada (va por la ${d.version})`)
    const text = str(body.body, 8000)
    if (!text) throw new TaskError(400, 'Falta el texto')
    const t = this.requireTicket(d.ticket_id)
    const ctx = this.draftContext(t)
    const warnings = checkDraft(text, { sourcesText: ctx.sourcesText, otherClientNames: ctx.otherClientNames, quoted: t.subject })
    const now = this.now()
    tx(this.db, () => {
      this.db.prepare("update drafts set body = ?, version = version + 1, warnings_json = ?, status = 'borrador', hash = ?, approved_by = null, approved_at = null, approved_hash = null, quality_json = null, updated_at = ? where id = ?").run(text, JSON.stringify(warnings), sha(text), now, id)
      this.db.prepare('insert into draft_versions (draft_id, version, body, actor, reason, at) values (?, ?, ?, ?, ?, ?)').run(id, d.version + 1, text, String(by).slice(0, 80), str(body.reason, 300), now)
      this.history(t.id, t.client_id, 'borrador_editado', `v${d.version + 1}${d.status === 'aprobada' ? ' (la aprobación anterior queda anulada)' : ''}${warnings.length ? ` · avisos: ${warnings.map((w) => w.label).join(', ')}` : ''}`, by)
    })
    return this.getDraft(id)
  }

  requestApproval(id, by = 'api') {
    const d = this.requireDraft(id)
    if (d.status !== 'borrador') throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    const t = this.requireTicket(d.ticket_id)
    this.db.prepare("update drafts set status = 'pendiente_aprobacion', updated_at = ? where id = ?").run(this.now(), id)
    this.history(t.id, t.client_id, 'aprobacion_solicitada', `Borrador v${d.version}`, by)
    this.publish({ status: 'esperando_aprobacion', taskId: id, activity: `Respuesta para «${t.subject}» pendiente de aprobación humana`, progress: 90 })
    this.background.add(this.notify({ type: 'support_draft_pending_approval', ticketId: t.id, draftId: id, subject: t.subject, priority: t.priority, warnings: J(d.warnings_json, []).length }))
    return this.getDraft(id)
  }

  // Aprobación humana con clave. Aprobar NO envía: la respuesta la envía una persona desde su canal habitual.
  approveDraft(id, { passphrase, hash, confirmCommitments = false, note } = {}) {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_aprobacion'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    if (hash && hash !== d.hash) throw new TaskError(409, 'El borrador cambió desde que lo leíste: revisa la versión actual')
    const warnings = J(d.warnings_json, [])
    const blocking = warnings.filter((w) => w.blocking)
    const onlyCommitments = blocking.every((w) => w.code.startsWith('compromiso_'))
    if (blocking.length && !(confirmCommitments && onlyCommitments)) {
      throw new TaskError(409, onlyCommitments
        ? `El texto incluye compromisos que no están en la documentación autorizada ni confirmados por el responsable (${blocking.map((w) => `«${w.text}»`).join(', ')}). Corrígelo o confirma expresamente que los asumes (confirmCommitments).`
        : `No se puede aprobar: ${blocking.map((w) => w.label.toLowerCase()).join(', ')}`)
    }
    const who = this.verifyAuthorizer(passphrase)
    const t = this.requireTicket(d.ticket_id)
    const now = this.now()
    // Solo una respuesta aprobada por consulta: la anterior sin enviar queda sustituida (evita mandar dos).
    const replaced = this.db.prepare("update drafts set status = 'sustituida', updated_at = ? where ticket_id = ? and status = 'aprobada' and id != ?").run(now, t.id, id).changes
    if (replaced) this.history(t.id, t.client_id, 'sustituida', 'La respuesta aprobada anterior (sin enviar) queda sustituida por esta', who)
    this.db.prepare("update drafts set status = 'aprobada', approved_by = ?, approved_at = ?, approved_hash = ?, decision_note = ?, updated_at = ? where id = ?").run(who, now, d.hash, str(note, 500), now, id)
    this.history(t.id, t.client_id, 'aprobada', `Borrador v${d.version} aprobado por ${who}${blocking.length ? ` asumiendo: ${blocking.map((w) => `«${w.text}»`).join(', ')}` : ''}. PF CLIENT SUPPORT no lo envía: lo envía una persona.`, who)
    this.publish({ status: 'completado', taskId: id, activity: `Respuesta aprobada por ${who}: lista para que una persona la envíe`, progress: 100 })
    return this.getDraft(id)
  }

  rejectDraft(id, { passphrase, note } = {}) {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_aprobacion', 'aprobada'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    const why = str(note, 500)
    if (!why) throw new TaskError(400, 'Indica qué hay que corregir (note)')
    const who = this.verifyAuthorizer(passphrase)
    const t = this.requireTicket(d.ticket_id)
    this.db.prepare("update drafts set status = 'rechazada', decision_note = ?, approved_by = null, approved_at = null, approved_hash = null, updated_at = ? where id = ?").run(why, this.now(), id)
    this.history(t.id, t.client_id, 'rechazada', `Borrador v${d.version} rechazado por ${who}: ${why}`, who)
    return this.getDraft(id)
  }

  discardDraft(id, by = 'api') {
    const d = this.requireDraft(id)
    if (['enviada', 'descartada'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    this.db.prepare("update drafts set status = 'descartada', updated_at = ? where id = ?").run(this.now(), id)
    this.history(d.ticket_id, d.client_id, 'borrador_descartado', `v${d.version}`, by)
    return this.getDraft(id)
  }

  // Registro de que UNA PERSONA ha enviado la respuesta aprobada (PF CLIENT SUPPORT no envía nada).
  markSent(id, body = {}, by = 'api') {
    const d = this.requireDraft(id)
    if (d.status !== 'aprobada') throw new TaskError(409, 'Solo se puede registrar el envío de una respuesta aprobada')
    if (d.approved_hash !== sha(d.body)) throw new TaskError(409, 'El texto no coincide con el aprobado: vuelve a aprobarlo')
    const who = str(body.sentBy ?? by, 80)
    const t = this.requireTicket(d.ticket_id)
    const now = this.now()
    const asks = J(d.missing_json, []).length > 0
    tx(this.db, () => {
      this.db.prepare("update drafts set status = 'enviada', sent_by = ?, sent_at = ?, updated_at = ? where id = ?").run(who, now, now, id)
      this.db.prepare('insert into messages (ticket_id, client_id, direction, body, draft_id, actor, at) values (?, ?, ?, ?, ?, ?, ?)').run(t.id, t.client_id, 'salida', d.body, id, who, now)
      const status = t.status === 'resuelta' ? 'resuelta' : asks ? 'esperando_respuesta' : t.status === 'nueva' || t.status === 'pendiente' ? 'en_curso' : t.status
      this.db.prepare('update tickets set first_response_at = coalesce(first_response_at, ?), status = ?, version = version + 1, updated_at = ? where id = ?').run(now, status, now, t.id)
      this.history(t.id, t.client_id, 'respuesta_enviada', `${who} registró que envió la respuesta v${d.version}${body.channel ? ` por ${String(body.channel).slice(0, 40)}` : ''}${asks ? '. Se espera la respuesta del cliente.' : ''}`, who)
    })
    return this.getDraft(id)
  }

  outbox() {
    const names = this.names()
    return this.db.prepare("select * from drafts where status = 'aprobada' order by approved_at").all().map((d) => {
      const t = this.requireTicket(d.ticket_id)
      return { ...this.draftView(d), subject: t.subject, clientName: names.c.get(d.client_id), channel: t.channel, channelLabel: CHANNELS[t.channel], note: 'Aprobada: la envía una persona desde su correo o canal habitual y después registra el envío.' }
    })
  }

  listDrafts({ status, client } = {}) {
    let rows = this.db.prepare('select * from drafts order by updated_at desc limit 1000').all()
    if (status) rows = rows.filter((d) => d.status === status)
    if (client) rows = rows.filter((d) => d.client_id === client)
    const names = this.names()
    return rows.map((d) => {
      const t = this.requireTicket(d.ticket_id)
      return { ...this.draftView(d), subject: t.subject, priority: t.priority, clientName: names.c.get(d.client_id), example: Boolean(t.example) }
    })
  }

  // ---------- PF QUALITY (opcional; no sustituye la aprobación humana) ----------
  // PF EMAIL WRITER (modo soporte) da forma de correo al borrador: asunto «Re: …» y firma de la agencia.
  // El resultado entra como una versión nueva del borrador y pasa por los mismos controles; la aprobación sigue aquí.
  async emailWithWriter(id, { useModel = false, by = 'api' } = {}) {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_aprobacion', 'rechazada'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    if (!this.integrations?.configured('pf-email-writer')) throw new TaskError(409, 'PF EMAIL WRITER no está conectado (WRITER_URL)')
    const t = this.requireTicket(d.ticket_id)
    const ctx = this.draftContext(t)
    const payload = {
      sourceAgent: AGENT_ID, ref: d.id, language: 'es', ticketSubject: t.subject, reply: d.body,
      client: { name: ctx.client.name, contactName: ctx.client.contact_name ?? undefined },
      sources: [...ctx.matches.map((m) => ({ type: 'documento', title: m.title, text: m.excerpt })), ...ctx.confirmed.map((c) => ({ type: 'confirmacion', title: c.author, text: c.text }))],
      otherClientNames: ctx.otherClientNames, generator: useModel ? 'modelo' : 'plantilla', example: Boolean(t.example),
    }
    let r
    try {
      r = await this.integrations.writerSupportEmail(payload)
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    if (typeof r?.body !== 'string' || typeof r?.subject !== 'string') throw new TaskError(502, 'PF EMAIL WRITER no devolvió asunto y texto')
    const out = this.editDraft(id, { body: r.body, version: d.version, reason: `Correo preparado por PF EMAIL WRITER (${r.generator ?? 'plantilla'})` }, by)
    const writer = { id: r.id ?? null, generator: r.generator ?? null, checks: Array.isArray(r.checks) ? r.checks : [], notes: Array.isArray(r.notes) ? r.notes : [], version: out.version, at: this.now() }
    // Lo que el Writer bloquea también bloquea aquí la aprobación, hasta que una persona corrija el texto.
    const writerBlocks = writer.checks.filter((c) => c.level === 'bloqueo').map((c) => ({ code: `writer_${c.code}`, label: `PF EMAIL WRITER: ${c.message}`, text: '', blocking: true }))
    const warnings = [...out.warnings, ...writerBlocks.filter((w) => !out.warnings.some((x) => x.code === w.code.replace('writer_', '')))]
    this.db.prepare('update drafts set email_subject = ?, writer_json = ?, generator = ?, warnings_json = ? where id = ?').run(str(r.subject, 200), JSON.stringify(writer), `pf-email-writer${String(r.generator ?? '').startsWith('modelo') ? ' (IA)' : ''}`, JSON.stringify(warnings), id)
    this.history(t.id, t.client_id, 'correo_writer', `PF EMAIL WRITER preparó el correo «${str(r.subject, 120)}»${writer.checks.length ? ` · ${writer.checks.length} aviso(s) del Writer` : ''}`, by)
    return this.getDraft(id)
  }

  async submitQuality(id, by = 'api') {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_aprobacion'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    if (!this.integrations?.configured('pf-quality')) throw new TaskError(409, 'PF QUALITY no está conectado (QUALITY_URL)')
    const t = this.requireTicket(d.ticket_id)
    const client = this.requireClient(t.client_id)
    const first = this.db.prepare("select body from messages where ticket_id = ? and direction = 'entrada' order by id").all(t.id).map((m) => m.body).join('\n')
    const body = {
      sourceAgent: AGENT_ID, workType: 'email', project: t.project_id ? this.requireProject(t.project_id).name : client.name, title: `Respuesta de soporte · ${t.subject}`,
      request: { text: `Responder a esta consulta de un cliente de PF Digital:\n${first}`, requirements: [{ text: 'No inventar soluciones, plazos ni compromisos que no estén en las fuentes', essential: true }, { text: 'No pedir contraseñas', essential: true }, { text: 'Tono claro, cercano y profesional' }, { text: 'Pedir la información que falte' }], demo: Boolean(t.example) },
      result: { subject: d.email_subject ?? `Re: ${t.subject}`, body: d.body, sources: J(d.sources_json, []) }, meta: { businessName: client.name, purpose: 'soporte' }, example: Boolean(t.example),
    }
    let r
    try {
      r = await this.integrations.submitReview(body)
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    this.db.prepare('update drafts set quality_json = ?, updated_at = ? where id = ?').run(JSON.stringify({ reviewId: r.id, chainId: r.chainId ?? null, status: 'en_revision', version: d.version, sentAt: this.now() }), this.now(), id)
    this.history(t.id, t.client_id, 'revision_calidad', `Enviado a PF QUALITY (${r.id})`, by)
    return this.getDraft(id)
  }

  async tick() {
    if (!this.integrations?.configured('pf-quality')) return
    for (const d of this.db.prepare("select * from drafts where quality_json like '%\"status\":\"en_revision\"%'").all()) {
      const q = J(d.quality_json)
      try {
        const s = await this.integrations.reviewState(q.reviewId)
        if (!s.done) continue
        this.db.prepare('update drafts set quality_json = ? where id = ?').run(JSON.stringify({ ...q, status: 'completada', decision: s.decision, score: s.score, issues: s.issues, version: q.version }), d.id)
        this.history(d.ticket_id, d.client_id, 'revision_calidad', `PF QUALITY: ${s.decision}${s.score !== null ? ` (${s.score})` : ''}${s.issues.length ? ` · ${s.issues.length} observación(es)` : ''}`, 'pf-quality')
      } catch (e) {
        this.log(d.ticket_id, 'error', `PF QUALITY: ${e.message}`)
      }
    }
  }

  // ---------- PF PROJECT MANAGER ----------
  async importFromPm(by = 'api') {
    if (!this.integrations?.configured('pf-project-manager')) throw new TaskError(409, 'PF PROJECT MANAGER no está configurado (PM_URL)')
    let items
    try {
      items = await this.integrations.pmProjects()
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    const out = { read: items.length, created: 0, existing: 0, skipped: 0 }
    tx(this.db, () => {
      for (const it of items) {
        if (!it?.id || !it?.title || !it?.client) {
          out.skipped++
          continue
        }
        if (this.db.prepare("select 1 from projects where source = 'pf-project-manager' and external_ref = ?").get(it.id)) {
          out.existing++
          continue
        }
        const name = String(it.client).slice(0, 120)
        const client = this.db.prepare('select * from clients where lower(name) = lower(?)').get(name) ?? this.requireClient(this.createClient({ name }, by, { source: 'pf-project-manager', example: Boolean(it.example) }).id)
        // PF PROJECT MANAGER coordina el proyecto: es el responsable por defecto hasta que una persona lo cambie.
        this.createProject({ clientId: client.id, name: it.title, responsibleType: 'agente', responsible: 'pf-project-manager' }, by, { source: 'pf-project-manager', externalRef: it.id, example: Boolean(it.example) })
        out.created++
      }
    })
    this.publish({ status: 'completado', activity: `Proyectos de PF PROJECT MANAGER: ${out.created} nuevos, ${out.existing} ya estaban`, progress: 100 })
    return out
  }

  async notify(body) {
    try {
      await this.integrations?.notifyJarvis({ agent_id: AGENT_ID, ...body, at: this.now() })
    } catch (e) {
      this.log(body.ticketId ?? null, 'error', `Aviso a JARVIS: ${e.message}`)
    }
  }

  async idle() {
    while (this.background.size) {
      const all = [...this.background]
      this.background.clear()
      await Promise.allSettled(all)
    }
  }

  // ---------- análisis ----------
  // Temas que se repiten entre consultas (de cualquier cliente): solo palabras clave y recuentos, sin datos de clientes.
  docSuggestions({ days = 90 } = {}) {
    const since = new Date(Date.parse(this.now()) - days * 86_400_000).toISOString()
    const rows = this.db.prepare("select t.id, t.client_id, t.category, t.subject, (select group_concat(body, ' ') from messages m where m.ticket_id = t.id and m.direction = 'entrada') body from tickets t where t.created_at >= ?").all(since)
    const tk = rows.map((r) => tokens(`${r.subject} ${r.body}`))
    const parent = rows.map((_, i) => i)
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) if (jaccard(tk[i], tk[j]) >= CLUSTER_MIN) parent[find(i)] = find(j)
    const groups = new Map()
    rows.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]))
    // Para un tema de varios clientes solo se mira la documentación general: nunca se cita un documento de un cliente.
    const authorized = this.db.prepare('select * from docs where authorized = 1').all()
    const out = []
    for (const idx of groups.values()) {
      if (idx.length < 3) continue
      const count = new Map()
      for (const i of idx) for (const w of tk[i]) count.set(w, (count.get(w) ?? 0) + 1)
      const keywords = [...count.entries()].filter(([, n]) => n >= Math.ceil(idx.length / 2)).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w)
      const cats = [...new Set(idx.map((i) => rows[i].category))]
      const clientIds = new Set(idx.map((i) => rows[i].client_id))
      const visible = authorized.filter((d) => !d.client_id || (clientIds.size === 1 && clientIds.has(d.client_id)))
      const docs = searchDocs(keywords.join(' '), visible, { limit: 1, focus: keywords.join(' ') })
      out.push({
        keywords, tickets: idx.length, clients: clientIds.size, categories: cats.map((c) => CATEGORIES[c]),
        doc: docs[0] ? { id: docs[0].docId, title: docs[0].title } : null,
        suggestion: docs[0]
          ? `Existe «${docs[0].title}», pero el tema se sigue consultando (${idx.length} veces): revisa si es claro o envíalo de forma preventiva a los clientes.`
          : `Tema consultado ${idx.length} veces sin documentación ${clientIds.size > 1 ? 'general ' : ''}autorizada aplicable: conviene redactar una guía${clientIds.size > 1 ? ' general' : ''} («${keywords.slice(0, 3).join(', ')}») y autorizarla.`,
      })
    }
    return out.sort((a, b) => b.tickets - a.tickets)
  }

  stats() {
    const all = this.db.prepare('select * from tickets').all()
    const open = all.filter((t) => t.status !== 'resuelta')
    const resolved = all.filter((t) => t.resolved_at)
    const by = (rows, key) => Object.fromEntries(Object.keys(key === 'priority' ? PRIORITIES : key === 'status' ? STATUSES : CATEGORIES).map((k) => [k, rows.filter((t) => t[key] === k).length]))
    const times = (rows) => ({ count: rows.length, firstResponseMedianH: median(rows.map((t) => hoursBetween(t.created_at, t.first_response_at))), firstResponseAvgH: mean(rows.map((t) => hoursBetween(t.created_at, t.first_response_at))), resolutionMedianH: median(rows.map((t) => hoursBetween(t.created_at, t.resolved_at))), resolutionAvgH: mean(rows.map((t) => hoursBetween(t.created_at, t.resolved_at))) })
    const views = open.map((t) => this.ticketView(t))
    return {
      total: all.length, open: open.length, resolved: resolved.length,
      openByPriority: by(open, 'priority'), openByStatus: by(open, 'status'), byCategory: by(all, 'category'),
      unassigned: open.filter((t) => !t.assignee).length, missingInfo: open.filter((t) => J(t.missing_json, []).length).length, repeated: all.filter((t) => t.similar_to).length,
      overTarget: views.filter((v) => v.overTarget).length, targetsConfigured: Object.values(this.config.targets ?? {}).some(Boolean),
      oldestOpenHours: views.length ? Math.max(...views.map((v) => v.ageHours)) : null,
      times: { all: times(all.filter((t) => t.first_response_at || t.resolved_at)), byPriority: Object.fromEntries(Object.keys(PRIORITIES).map((p) => [p, times(all.filter((t) => t.priority === p && (t.first_response_at || t.resolved_at)))])) },
      drafts: { pendingApproval: this.db.prepare("select count(*) n from drafts where status = 'pendiente_aprobacion'").get().n, toSend: this.db.prepare("select count(*) n from drafts where status = 'aprobada'").get().n, drafts: this.db.prepare("select count(*) n from drafts where status = 'borrador'").get().n },
      docs: { authorized: this.db.prepare('select count(*) n from docs where authorized = 1').get().n, pending: this.db.prepare('select count(*) n from docs where authorized = 0').get().n },
      clients: this.db.prepare('select count(*) n from clients').get().n,
    }
  }

  // Resumen en texto para la persona (o para que JARVIS lo lea por WhatsApp). Solo hechos registrados.
  summaryText() {
    const s = this.stats()
    const open = this.listTickets({ open: true })
    const h = (v) => (v === null ? 'sin datos' : `${String(v).replace('.', ',')} h`)
    const lines = [`RESUMEN DE ATENCIÓN AL CLIENTE · PF CLIENT SUPPORT · ${this.now().slice(0, 16).replace('T', ' ')} UTC`, '']
    if (!s.total) return [...lines, 'No hay consultas registradas.'].join('\n')
    lines.push(`Abiertas: ${s.open} (urgentes ${s.openByPriority.urgente}, altas ${s.openByPriority.alta}, medias ${s.openByPriority.media}, bajas ${s.openByPriority.baja}) · resueltas: ${s.resolved}`)
    lines.push(`Nuevas sin revisar: ${s.openByStatus.nueva} · esperando al cliente: ${s.openByStatus.esperando_respuesta} · sin responsable: ${s.unassigned} · con datos que faltan: ${s.missingInfo}`)
    lines.push(`Respuestas pendientes de tu aprobación: ${s.drafts.pendingApproval} · aprobadas sin enviar: ${s.drafts.toSend}`)
    if (s.targetsConfigured) lines.push(`Fuera del objetivo interno de primera respuesta: ${s.overTarget}`)
    lines.push(`Primera respuesta (mediana): ${h(s.times.all.firstResponseMedianH)} · resolución (mediana): ${h(s.times.all.resolutionMedianH)}`)
    const top = open.filter((t) => ['urgente', 'alta'].includes(t.priority))
    if (top.length) {
      lines.push('', 'PRIORITARIAS')
      for (const t of top.slice(0, 10)) lines.push(`  [${t.priorityLabel.toUpperCase()}] ${t.clientName} · ${t.subject} · ${t.statusLabel} · ${h(t.ageHours)} · ${t.assigneeLabel ?? 'sin responsable'}${t.missing.length ? ` · faltan ${t.missing.length} dato(s)` : ''}`)
    }
    const rep = open.filter((t) => t.similarTo)
    if (rep.length) {
      lines.push('', 'CONSULTAS REPETIDAS (mismo cliente)')
      for (const t of rep.slice(0, 5)) lines.push(`  · ${t.clientName}: «${t.subject}» se parece a otra consulta reciente`)
    }
    const sug = this.docSuggestions()
    if (sug.length) {
      lines.push('', 'MEJORAS DE DOCUMENTACIÓN')
      for (const x of sug.slice(0, 5)) lines.push(`  · ${x.suggestion}`)
    }
    if (open.some((t) => t.example)) lines.push('', '⚠ Incluye consultas FICTICIAS de demostración ([DEMO]).')
    lines.push('', 'PF CLIENT SUPPORT no envía respuestas: cada una la aprueba y la envía una persona.')
    return lines.join('\n')
  }

  // ---------- exportación ----------
  exportClient(id) {
    const c = this.requireClient(id)
    const tickets = this.db.prepare('select id from tickets where client_id = ?').all(c.id).map((t) => this.getTicket(t.id))
    return { agent: AGENT_ID, exportedAt: this.now(), scope: 'cliente', client: rowClient(c), projects: this.listProjects({ client: c.id }), docs: this.db.prepare('select * from docs where client_id = ?').all(c.id).map(rowDoc), tickets }
  }

  exportAll() {
    return {
      agent: AGENT_ID, version: AGENT_VERSION, exportedAt: this.now(), clients: this.listClients(), projects: this.listProjects(), docs: this.listDocs(),
      tickets: this.db.prepare('select id from tickets order by created_at').all().map((t) => this.getTicket(t.id)), stats: this.stats(),
    }
  }

  loadDemo(fn) {
    if (this.db.prepare('select 1 from clients where example = 1 limit 1').get()) return { loaded: false, note: 'Los datos FICTICIOS ya estaban cargados' }
    const out = tx(this.db, () => fn(this))
    this.publish({ status: 'completado', activity: 'Datos FICTICIOS de demostración cargados ([DEMO])', progress: 100 })
    return { loaded: true, ...out }
  }
}
