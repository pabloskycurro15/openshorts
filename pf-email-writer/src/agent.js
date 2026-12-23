// Núcleo del agente: negocios recibidos, borradores con versiones, aprobaciones, tareas e historial.
// Este agente NUNCA envía correos: solo deja borradores aprobados listos para PF EMAIL SENDER.
import crypto from 'node:crypto'
import { tx } from './db.js'
import { normEmail, isEmail } from './business.js'
import { fromTemplate, manualSkeleton, finish, serviceText, TEMPLATE_LANGS } from './compose.js'
import { checkVersion, blocking } from './checks.js'
import { HttpModel, ModelError, MODEL_RULES } from './models.js'

export const AGENT_ID = 'pf-email-writer'
export const AGENT_VERSION = '0.1.0'
export const DRAFT_STATUS = ['borrador', 'pendiente_revision', 'aprobado', 'descartado']
export const TASK_STATUS = ['pendiente', 'en_curso', 'completado', 'parcial', 'error']
const MAX_TASK = 500

export class TaskError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export const contentHash = ({ recipient, subject, body }) => crypto.createHash('sha256').update(JSON.stringify({ recipient, subject, body })).digest('hex')

export class Agent {
  // agency: () => { agency, error }  (se relee en cada uso: editar agencia.json no exige reiniciar)
  constructor({ db, config, agency, exampleAgency, fetchImpl = globalThis.fetch, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, agencySource: agency, exampleAgency, fetchImpl, now })
    this.inFlight = new Set()
    this.running = false
    this.idleWaiters = []
  }

  event(draftId, taskId, action, detail, actor = 'sistema') {
    this.db.prepare('insert into events (at, draft_id, task_id, action, detail, actor) values (?, ?, ?, ?, ?, ?)').run(this.now(), draftId, taskId, action, String(detail).slice(0, 500), String(actor).slice(0, 80))
  }

  // Los negocios ficticios usan siempre la agencia ficticia: los datos reales no se mezclan con ejemplos.
  agencyFor(business) {
    if (business.example) return this.exampleAgency
    const { agency, error } = this.agencySource()
    if (!agency) throw new TaskError(409, `Falta configurar PF Digital: ${error}`)
    return agency
  }

  // ---------- negocios ----------
  importBusinesses(list) {
    const now = this.now()
    const up = this.db.prepare(`insert into businesses (id, example, data_json, imported_at, updated_at) values (?, ?, ?, ?, ?)
      on conflict(id) do update set example = excluded.example, data_json = excluded.data_json, updated_at = excluded.updated_at`)
    tx(this.db, () => list.forEach((b) => up.run(b.id, b.example ? 1 : 0, JSON.stringify(b), now, now)))
    return list.map((b) => b.id)
  }

  getBusiness(id) {
    const r = this.db.prepare('select data_json from businesses where id = ?').get(id)
    return r ? JSON.parse(r.data_json) : null
  }

  listBusinesses() {
    const drafts = this.db.prepare("select business_id, service_id, status, id from drafts where status != 'descartado'").all()
    return this.db.prepare('select data_json, imported_at from businesses order by imported_at desc, id').all().map((r) => {
      const b = JSON.parse(r.data_json)
      return { ...b, importedAt: r.imported_at, drafts: drafts.filter((d) => d.business_id === b.id).map((d) => ({ id: d.id, serviceId: d.service_id, status: d.status })) }
    })
  }

  // Evidencias de la oportunidad. Solo se marcan como verificadas si alguien lo ha comprobado.
  setEvidences(id, list, actor = 'interfaz') {
    const b = this.getBusiness(id)
    if (!b) throw new TaskError(404, 'Negocio no encontrado')
    if (!Array.isArray(list) || list.length > 10) throw new TaskError(400, 'evidences debe ser una lista (máx. 10)')
    b.evidences = list
      .map((e) => ({ text: typeof e?.text === 'string' ? e.text.trim().slice(0, 300) : '', verified: e?.verified === true, source: typeof e?.source === 'string' ? e.source.trim().slice(0, 300) || null : null }))
      .filter((e) => e.text)
    if (b.evidences.some((e) => e.verified && !e.source)) throw new TaskError(400, 'Una evidencia verificada necesita la fuente (dónde se ha comprobado)')
    this.db.prepare('update businesses set data_json = ?, updated_at = ? where id = ?').run(JSON.stringify(b), this.now(), id)
    this.event(null, null, 'evidencias', `${b.name}: ${b.evidences.length} evidencia(s), ${b.evidences.filter((e) => e.verified).length} verificada(s)`, actor)
    return b
  }

  // Borra el negocio y todos sus borradores (por ejemplo, si pide que no se le escriba).
  forgetBusiness(id) {
    if (!this.getBusiness(id)) throw new TaskError(404, 'Negocio no encontrado')
    const drafts = this.db.prepare('select id from drafts where business_id = ?').all(id).map((d) => d.id)
    tx(this.db, () => {
      for (const d of drafts) for (const t of ['draft_versions', 'approvals', 'events']) this.db.prepare(`delete from ${t} where draft_id = ?`).run(d)
      this.db.prepare('delete from drafts where business_id = ?').run(id)
      this.db.prepare("update task_items set business_id = '(borrado)', draft_id = null where business_id = ?").run(id)
      this.db.prepare('delete from businesses where id = ?').run(id)
    })
    this.event(null, null, 'negocio_borrado', `Negocio y ${drafts.length} borrador(es) eliminados`)
    return { deleted: true, drafts: drafts.length }
  }

  // ---------- modelos de IA ----------
  listModels() {
    const out = []
    if (this.config.model.endpoint) out.push({ id: 'principal', label: 'Modelo de .env (MODEL_ENDPOINT)', endpoint: this.config.model.endpoint, tokenEnv: 'MODEL_TOKEN', fromEnv: true })
    for (const m of this.db.prepare('select * from models order by created_at').all()) out.push({ id: m.id, label: m.label, endpoint: m.endpoint, tokenEnv: m.token_env, fromEnv: false })
    const def = this.defaultModelId()
    return out.map((m) => ({ ...m, default: m.id === def, tokenConfigured: Boolean(m.tokenEnv && this.config.env[m.tokenEnv]) }))
  }

  defaultModelId() {
    const v = this.db.prepare("select value from settings where key = 'default_model'").get()?.value
    if (v === '') return null
    return v ?? (this.config.model.endpoint ? 'principal' : null)
  }

  // Para que JARVIS asigne modelos: se guarda la URL y el NOMBRE de la variable con el token, nunca el token.
  registerModel({ id, label, endpoint, tokenEnv }) {
    if (!/^[\w-]{1,40}$/.test(id ?? '') || id === 'principal') throw new TaskError(400, 'id de modelo no válido (letras, números, - o _; «principal» está reservado)')
    if (!/^https?:\/\/[^\s]+$/i.test(endpoint ?? '')) throw new TaskError(400, 'endpoint debe ser una URL http(s)')
    if (tokenEnv && !/^[A-Z][A-Z0-9_]{1,60}$/.test(tokenEnv)) throw new TaskError(400, 'tokenEnv debe ser el NOMBRE de una variable de entorno (p. ej. MODEL_TOKEN_JARVIS), no el token')
    this.db.prepare(`insert into models (id, label, endpoint, token_env, created_at) values (?, ?, ?, ?, ?)
      on conflict(id) do update set label = excluded.label, endpoint = excluded.endpoint, token_env = excluded.token_env`).run(id, String(label || id).slice(0, 80), endpoint, tokenEnv || null, this.now())
    this.event(null, null, 'modelo_registrado', `Modelo «${id}» → ${new URL(endpoint).host}`)
    return this.listModels().find((m) => m.id === id)
  }

  removeModel(id) {
    const n = this.db.prepare('delete from models where id = ?').run(id).changes
    if (!n) throw new TaskError(404, 'Modelo no encontrado')
    if (this.defaultModelId() === id) this.setDefaultModel(null)
    return { removed: true }
  }

  setDefaultModel(id) {
    if (id && !this.listModels().some((m) => m.id === id)) throw new TaskError(404, 'Modelo no encontrado')
    this.db.prepare("insert into settings (key, value) values ('default_model', ?) on conflict(key) do update set value = excluded.value").run(id ?? '')
    return { default: id ?? null }
  }

  model(id) {
    const m = this.listModels().find((x) => x.id === id)
    if (!m) throw new TaskError(404, `Modelo «${id}» no registrado`)
    return new HttpModel({ id: m.id, label: m.label, endpoint: m.endpoint, token: m.tokenEnv ? this.config.env[m.tokenEnv] : '', fetchImpl: this.fetchImpl })
  }

  // ---------- borradores ----------
  ctx(draftRow) {
    const business = this.getBusiness(draftRow.business_id)
    const agency = this.agencyFor(business)
    const service = agency.services.find((s) => s.id === draftRow.service_id)
    if (!service) throw new TaskError(409, `El servicio «${draftRow.service_id}» ya no está en el catálogo`)
    return { business, agency, service, language: draftRow.language }
  }

  requireDraft(id) {
    const d = this.db.prepare('select * from drafts where id = ?').get(id)
    if (!d) throw new TaskError(404, 'Borrador no encontrado')
    return d
  }

  // Crea una versión nueva. Si el borrador estaba aprobado, la aprobación deja de valer.
  addVersion(draft, { recipient, subject, body, generator, author }, ctx = this.ctx(draft)) {
    const content = { recipient: recipient ? normEmail(recipient) : '', subject: subject.trim(), body: body.replace(/\r\n/g, '\n').trim() }
    const checks = checkVersion(content, ctx)
    const version = draft.current_version + 1
    const now = this.now()
    let status = draft.status
    tx(this.db, () => {
      this.db.prepare('insert into draft_versions (draft_id, version, recipient, subject, body, hash, generator, checks_json, author, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(draft.id, version, content.recipient, content.subject, content.body, contentHash(content), generator, JSON.stringify(checks), String(author).slice(0, 80), now)
      if (draft.status === 'aprobado') {
        this.db.prepare('update approvals set revoked_at = ? where draft_id = ? and revoked_at is null').run(now, draft.id)
        status = 'pendiente_revision'
      }
      this.db.prepare('update drafts set current_version = ?, status = ?, updated_at = ? where id = ?').run(version, status, now, draft.id)
    })
    if (draft.status === 'aprobado') this.event(draft.id, null, 'aprobacion_anulada', `La versión ${draft.current_version} estaba aprobada; la ${version} tiene que revisarse otra vez`, author)
    return version
  }

  async writeContent({ business, service, agency, language, generator, modelId }) {
    let mode = generator ?? 'auto'
    let model = modelId
    if (mode === 'auto') {
      model = model ?? this.defaultModelId()
      if (model) mode = 'modelo'
      else if (TEMPLATE_LANGS.includes(language)) mode = 'plantilla'
      else throw new TaskError(400, `No hay modelo de IA conectado ni plantilla en «${language}». Redáctalo a mano.`)
    }
    if (mode === 'manual') return { ...manualSkeleton({ business, agency, language }), generator: 'manual' }
    if (mode === 'plantilla') {
      if (!TEMPLATE_LANGS.includes(language)) throw new TaskError(400, `No hay plantilla en «${language}» (solo ${TEMPLATE_LANGS.join(', ')}). Usa un modelo o redáctalo a mano.`)
      return { ...fromTemplate({ business, service, agency, language }), generator: 'plantilla' }
    }
    if (mode !== 'modelo') throw new TaskError(400, 'generator debe ser auto, plantilla, modelo o manual')
    model = model ?? this.defaultModelId()
    if (!model) throw new TaskError(400, 'No hay ningún modelo de IA conectado')
    const s = serviceText(service, language)
    const input = {
      language,
      business: {
        name: business.name, sector: business.sector, city: business.city,
        web: business.web?.verified ? business.web.url : null, socials: business.socials,
        verifiedEvidence: business.evidences.filter((e) => e.verified).map((e) => e.text),
        hypotheses: [business.need?.label, ...business.evidences.filter((e) => !e.verified).map((e) => e.text)].filter(Boolean),
      },
      service: { name: s.name, description: s.description, price: service.price, nextStep: s.nextStep || null },
      agency: { name: agency.name, senderName: agency.senderName },
      rules: MODEL_RULES,
    }
    try {
      const out = await this.model(model).writeEmail(input)
      return { ...finish(agency, language, out.subject, out.body), generator: `modelo:${model}` }
    } catch (e) {
      if (e instanceof ModelError) throw new TaskError(502, e.message)
      throw e
    }
  }

  // Redacta un borrador para un negocio y un servicio. Si ya hay uno activo, no lo duplica (salvo force,
  // que añade una versión nueva al mismo borrador).
  async generate({ businessId, serviceId, language, generator, modelId, force = false, taskId = null, actor = 'interfaz' }) {
    const business = this.getBusiness(businessId)
    if (!business) throw new TaskError(404, `Negocio no recibido: ${businessId}`)
    const agency = this.agencyFor(business)
    const service = agency.services.find((s) => s.id === serviceId)
    if (!service) throw new TaskError(400, `Servicio desconocido: ${serviceId}. Disponibles: ${agency.services.map((s) => s.id).join(', ')}`)
    const lang = language || business.language || 'es'
    const findActive = () => this.db.prepare("select * from drafts where business_id = ? and service_id = ? and language = ? and status != 'descartado' order by created_at desc limit 1").get(businessId, serviceId, lang)
    let existing = findActive()
    if (existing && !force) return { result: 'omitido', draftId: existing.id, message: 'Ya tiene un borrador para este servicio' }
    const ctx = { business, service, agency, language: lang }
    const content = await this.writeContent({ ...ctx, generator, modelId })
    // Mientras se redactaba (el modelo tarda), el negocio pudo borrarse o el borrador crearse, editarse o aprobarse.
    if (!this.getBusiness(businessId)) throw new TaskError(409, 'El negocio se borró mientras se redactaba')
    existing = findActive()
    if (existing && !force) return { result: 'omitido', draftId: existing.id, message: 'Ya tiene un borrador para este servicio' }
    const recipient = business.emails.verified[0] ?? ''
    let draft = existing
    if (!draft) {
      const id = `draft_${crypto.randomUUID()}`
      const now = this.now()
      this.db.prepare('insert into drafts (id, business_id, service_id, language, status, current_version, example, task_id, created_at, updated_at) values (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)')
        .run(id, businessId, serviceId, lang, content.generator === 'manual' ? 'borrador' : 'pendiente_revision', business.example ? 1 : 0, taskId, now, now)
      draft = this.requireDraft(id)
    }
    const v = this.addVersion(draft, { recipient, subject: content.subject, body: content.body, generator: content.generator, author: actor }, ctx)
    if (existing && existing.status === 'borrador' && content.generator !== 'manual') this.db.prepare("update drafts set status = 'pendiente_revision' where id = ?").run(draft.id)
    this.event(draft.id, taskId, existing ? 'regenerado' : 'creado', `Versión ${v} (${content.generator === 'plantilla' ? 'plantilla fija, sin IA' : content.generator})${recipient ? '' : ' · sin correo verificado'}`, actor)
    return { result: 'creado', draftId: draft.id }
  }

  editDraft(id, { recipient, subject, body, baseVersion, actor = 'interfaz' }) {
    const d = this.requireDraft(id)
    if (d.status === 'descartado') throw new TaskError(409, 'El borrador está descartado; reábrelo para editarlo')
    if (baseVersion !== undefined && Number(baseVersion) !== d.current_version) throw new TaskError(409, `El borrador ha cambiado (versión ${d.current_version}); recarga antes de editar`)
    const cur = this.version(id, d.current_version)
    const next = { recipient: recipient ?? cur.recipient, subject: subject ?? cur.subject, body: body ?? cur.body }
    if (typeof next.recipient !== 'string' || typeof next.subject !== 'string' || typeof next.body !== 'string') throw new TaskError(400, 'recipient, subject y body deben ser texto')
    if (next.recipient.trim() && !isEmail(next.recipient)) throw new TaskError(400, `Destinatario no válido: ${next.recipient}`)
    if (next.subject.length > 300 || next.body.length > 20000) throw new TaskError(400, 'Texto demasiado largo')
    const same = normEmail(next.recipient) === cur.recipient && next.subject.trim() === cur.subject && next.body.replace(/\r\n/g, '\n').trim() === cur.body
    if (same) return this.getDraft(id)
    const v = this.addVersion(d, { ...next, generator: 'edicion', author: actor })
    this.event(id, null, 'editado', `Versión ${v}${normEmail(next.recipient) !== cur.recipient ? ' · destinatario cambiado' : ''}`, actor)
    return this.getDraft(id)
  }

  submit(id, actor = 'interfaz') {
    const d = this.requireDraft(id)
    if (d.status !== 'borrador') throw new TaskError(409, `Solo un borrador en estado «borrador» se puede pasar a revisión (está en «${d.status}»)`)
    this.db.prepare("update drafts set status = 'pendiente_revision', updated_at = ? where id = ?").run(this.now(), id)
    this.event(id, null, 'enviado_a_revision', `Versión ${d.current_version}`, actor)
    return this.getDraft(id)
  }

  // La aprobación se liga a una versión y a su hash exactos. Hay que indicar qué versión se aprueba.
  approve(id, { version, approvedBy = 'interfaz', confirmUnverifiedRecipient = false } = {}) {
    const d = this.requireDraft(id)
    if (!['borrador', 'pendiente_revision'].includes(d.status)) throw new TaskError(409, `No se puede aprobar un borrador en estado «${d.status}»`)
    if (!Number.isInteger(Number(version)) || Number(version) !== d.current_version) throw new TaskError(409, `Indica la versión que has revisado; la actual es la ${d.current_version}`)
    const v = this.version(id, d.current_version)
    // Se vuelven a comprobar al aprobar: la agencia o la ficha pueden haber cambiado desde que se escribió.
    const checks = checkVersion(v, this.ctx(d))
    const blocks = blocking(checks)
    if (blocks.length) throw new TaskError(409, `No se puede aprobar: ${blocks.map((b) => b.message).join(' · ')}`, { issues: blocks })
    const confirm = checks.filter((c) => c.level === 'confirmar')
    if (confirm.length && confirmUnverifiedRecipient !== true) throw new TaskError(409, `Hay que confirmarlo expresamente: ${confirm.map((c) => c.message).join(' · ')}`, { issues: confirm })
    const now = this.now()
    tx(this.db, () => {
      // La misma versión puede volver a aprobarse si el borrador se descartó y se reabrió.
      this.db.prepare(`insert into approvals (draft_id, version, hash, approved_by, approved_at, acknowledged) values (?, ?, ?, ?, ?, ?)
        on conflict(draft_id, version) do update set hash = excluded.hash, approved_by = excluded.approved_by, approved_at = excluded.approved_at, acknowledged = excluded.acknowledged, revoked_at = null`)
        .run(id, v.version, v.hash, String(approvedBy).slice(0, 80), now, JSON.stringify(checks.filter((c) => c.level !== 'bloqueo')))
      this.db.prepare("update drafts set status = 'aprobado', updated_at = ? where id = ?").run(now, id)
    })
    this.event(id, null, 'aprobado', `Versión ${v.version} · ${v.hash.slice(0, 12)}${confirm.length ? ' · destinatario no verificado confirmado' : ''}`, approvedBy)
    return this.getDraft(id)
  }

  discard(id, { reason = '', actor = 'interfaz' } = {}) {
    const d = this.requireDraft(id)
    if (d.status === 'descartado') return this.getDraft(id)
    const now = this.now()
    this.db.prepare('update approvals set revoked_at = ? where draft_id = ? and revoked_at is null').run(now, id)
    this.db.prepare("update drafts set status = 'descartado', updated_at = ? where id = ?").run(now, id)
    this.event(id, null, 'descartado', String(reason || 'sin motivo').slice(0, 200), actor)
    return this.getDraft(id)
  }

  reopen(id, actor = 'interfaz') {
    const d = this.requireDraft(id)
    if (d.status !== 'descartado') throw new TaskError(409, 'Solo se reabre un borrador descartado')
    if (this.db.prepare("select 1 from drafts where business_id = ? and service_id = ? and language = ? and status != 'descartado' and id != ?").get(d.business_id, d.service_id, d.language, id)) {
      throw new TaskError(409, 'Ya hay otro borrador activo para este negocio y servicio')
    }
    this.db.prepare("update drafts set status = 'borrador', updated_at = ? where id = ?").run(this.now(), id)
    this.event(id, null, 'reabierto', `Versión ${d.current_version}`, actor)
    return this.getDraft(id)
  }

  version(id, n) {
    const v = this.db.prepare('select * from draft_versions where draft_id = ? and version = ?').get(id, n)
    return v && { version: v.version, recipient: v.recipient, subject: v.subject, body: v.body, hash: v.hash, generator: v.generator, checks: JSON.parse(v.checks_json), author: v.author, createdAt: v.created_at }
  }

  approvalOf(d, current) {
    const a = this.db.prepare('select * from approvals where draft_id = ? order by version desc limit 1').get(d.id)
    if (!a) return null
    const valid = d.status === 'aprobado' && !a.revoked_at && a.version === current.version && a.hash === current.hash
    return { version: a.version, hash: a.hash, approvedBy: a.approved_by, approvedAt: a.approved_at, acknowledged: JSON.parse(a.acknowledged), revokedAt: a.revoked_at, valid }
  }

  getDraft(id) {
    const d = this.requireDraft(id)
    const cur = this.version(id, d.current_version)
    const business = this.getBusiness(d.business_id)
    return {
      id: d.id,
      agent: AGENT_ID,
      businessId: d.business_id,
      businessName: business?.name ?? null,
      serviceId: d.service_id,
      language: d.language,
      status: d.status,
      example: Boolean(d.example),
      recipient: cur.recipient,
      subject: cur.subject,
      body: cur.body,
      version: cur.version,
      hash: cur.hash,
      generator: cur.generator,
      checks: cur.checks,
      approval: this.approvalOf(d, cur),
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      taskId: d.task_id,
      verifiedEmails: business?.emails.verified ?? [],
      versions: this.db.prepare('select version, generator, author, created_at, hash from draft_versions where draft_id = ? order by version').all(id)
        .map((v) => ({ version: v.version, generator: v.generator, author: v.author, createdAt: v.created_at, hash: v.hash })),
    }
  }

  listDrafts({ status, businessId, taskId } = {}) {
    const where = []
    const args = []
    if (status) (where.push('status = ?'), args.push(status))
    if (businessId) (where.push('business_id = ?'), args.push(businessId))
    if (taskId) (where.push('task_id = ?'), args.push(taskId))
    return this.db.prepare(`select id from drafts ${where.length ? `where ${where.join(' and ')}` : ''} order by updated_at desc limit 2000`).all(...args).map((r) => this.getDraft(r.id))
  }

  // Formato de intercambio (JSON) para JARVIS y PF EMAIL SENDER.
  exportDrafts(filter = {}) {
    const items = this.listDrafts(filter).map((d) => ({
      draftId: d.id,
      businessId: d.businessId,
      businessName: d.businessName,
      serviceId: d.serviceId,
      language: d.language,
      status: d.status,
      example: d.example,
      recipient: d.recipient,
      subject: d.subject,
      body: d.body,
      version: d.version,
      hash: d.hash,
      generator: d.generator,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      approval: d.approval,
      readyToSend: d.status === 'aprobado' && Boolean(d.approval?.valid) && !d.example,
      checks: d.checks,
    }))
    return { agent: AGENT_ID, agentVersion: AGENT_VERSION, exportedAt: this.now(), hashAlgorithm: 'sha256(JSON.stringify({recipient, subject, body}))', count: items.length, items }
  }

  history({ limit = 300, draftId } = {}) {
    const rows = draftId
      ? this.db.prepare('select * from events where draft_id = ? order by id desc limit ?').all(draftId, limit)
      : this.db.prepare('select * from events order by id desc limit ?').all(Math.min(limit, 2000))
    return rows.map((e) => ({ at: e.at, draftId: e.draft_id, taskId: e.task_id, action: e.action, detail: e.detail, actor: e.actor }))
  }

  // ---------- tareas (lotes) ----------
  createTask({ businessIds, serviceId, language, generator = 'auto', modelId, force = false, requestedBy = 'interfaz' }) {
    const ids = [...new Set((businessIds ?? []).map(String))]
    if (!ids.length) throw new TaskError(400, 'No hay negocios en la tarea')
    if (ids.length > MAX_TASK) throw new TaskError(400, `Máximo ${MAX_TASK} negocios por tarea`)
    if (!serviceId) throw new TaskError(400, 'Falta serviceId (el servicio que queremos ofrecer)')
    if (!['auto', 'plantilla', 'modelo', 'manual'].includes(generator)) throw new TaskError(400, 'generator debe ser auto, plantilla, modelo o manual')
    if (language && !/^[a-z]{2}$/.test(language)) throw new TaskError(400, 'language debe ser un código de dos letras (es, en…)')
    const missing = ids.filter((id) => !this.getBusiness(id))
    if (missing.length) throw new TaskError(404, `Negocios no recibidos: ${missing.slice(0, 5).join(', ')}`)
    const id = `task_${crypto.randomUUID()}`
    const now = this.now()
    tx(this.db, () => {
      this.db.prepare('insert into tasks (id, status, requested_by, params_json, total, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)')
        .run(id, 'pendiente', String(requestedBy).slice(0, 80), JSON.stringify({ serviceId, language: language ?? null, generator, modelId: modelId ?? null, force: Boolean(force) }), ids.length, now, now)
      const ins = this.db.prepare("insert into task_items (task_id, position, business_id, status) values (?, ?, ?, 'pendiente')")
      ids.forEach((b, i) => ins.run(id, i, b))
    })
    this.event(null, id, 'tarea_creada', `${ids.length} negocio(s) · servicio ${serviceId} · ${generator}`, requestedBy)
    this.kick()
    return this.getTask(id)
  }

  refreshTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) return
    const c = Object.fromEntries(this.db.prepare('select status, count(*) n from task_items where task_id = ? group by status').all(id).map((r) => [r.status, r.n]))
    const open = (c.pendiente ?? 0) + (c.redactando ?? 0)
    let status = open === t.total ? (c.redactando ? 'en_curso' : 'pendiente') : open ? 'en_curso' : null
    let finished = null
    if (!status) {
      status = (c.error ?? 0) === t.total ? 'error' : c.error ? 'parcial' : 'completado'
      finished = t.finished_at ?? this.now()
    }
    if (status !== t.status || finished !== t.finished_at) {
      this.db.prepare('update tasks set status = ?, finished_at = ?, updated_at = ? where id = ?').run(status, finished, this.now(), id)
      if (finished && !t.finished_at) this.event(null, id, 'tarea_terminada', status)
    }
  }

  getTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) throw new TaskError(404, 'Tarea no encontrada')
    const items = this.db.prepare('select * from task_items where task_id = ? order by position').all(id)
    const counts = { pendiente: 0, redactando: 0, completado: 0, omitido: 0, error: 0 }
    for (const i of items) counts[i.status]++
    return {
      id: t.id, agent: AGENT_ID, status: t.status, requestedBy: t.requested_by, params: JSON.parse(t.params_json),
      createdAt: t.created_at, updatedAt: t.updated_at, finishedAt: t.finished_at,
      progress: { total: t.total, done: t.total - counts.pendiente - counts.redactando, counts },
      items: items.map((i) => ({ businessId: i.business_id, status: i.status, draftId: i.draft_id, message: i.message, finishedAt: i.finished_at })),
    }
  }

  listTasks(limit = 100) {
    return this.db.prepare('select id from tasks order by created_at desc limit ?').all(limit).map((r) => {
      const t = this.getTask(r.id)
      delete t.items
      return t
    })
  }

  results(id) {
    const task = this.getTask(id)
    const ids = new Set(task.items.map((i) => i.draftId).filter(Boolean))
    const all = this.exportDrafts()
    const items = all.items.filter((d) => ids.has(d.draftId))
    return { ...all, count: items.length, items, task: { ...task, items: undefined }, itemStatus: task.items }
  }

  // ---------- trabajo en segundo plano ----------
  start() {
    // Si el proceso se cortó a mitad, lo que estaba «redactando» vuelve a la cola.
    this.db.prepare("update task_items set status = 'pendiente' where status = 'redactando'").run()
    this.running = true
    this.kick()
  }

  async stop() {
    this.running = false
    clearTimeout(this.timer)
    await Promise.allSettled([...this.inFlight])
  }

  kick() {
    if (!this.running) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.pump(), 0)
  }

  pump() {
    if (!this.running) return
    while (this.inFlight.size < this.config.concurrency) {
      const next = this.db.prepare("select task_id, position, business_id from task_items where status = 'pendiente' order by rowid limit 1").get()
      if (!next) break
      this.db.prepare("update task_items set status = 'redactando' where task_id = ? and position = ?").run(next.task_id, next.position)
      this.refreshTask(next.task_id)
      const p = this.processItem(next).finally(() => {
        this.inFlight.delete(p)
        this.kick()
      })
      this.inFlight.add(p)
    }
    if (!this.inFlight.size) this.idleWaiters.splice(0).forEach((r) => r())
  }

  idle() {
    if (!this.inFlight.size && !this.db.prepare("select 1 from task_items where status in ('pendiente','redactando')").get()) return Promise.resolve()
    return new Promise((r) => this.idleWaiters.push(r))
  }

  async processItem({ task_id: taskId, position, business_id: businessId }) {
    const t = this.db.prepare('select requested_by, params_json from tasks where id = ?').get(taskId)
    const p = JSON.parse(t.params_json)
    let status = 'completado'
    let draftId = null
    let message = null
    try {
      const r = await this.generate({ businessId, serviceId: p.serviceId, language: p.language, generator: p.generator, modelId: p.modelId, force: p.force, taskId, actor: t.requested_by })
      draftId = r.draftId
      if (r.result === 'omitido') (status = 'omitido'), (message = r.message)
    } catch (e) {
      status = 'error'
      message = e instanceof TaskError ? e.message : 'Error interno al redactar'
      if (!(e instanceof TaskError)) console.error(e)
      this.event(null, taskId, 'error', `${businessId}: ${message}`, t.requested_by)
    }
    this.db.prepare('update task_items set status = ?, draft_id = ?, message = ?, finished_at = ? where task_id = ? and position = ?').run(status, draftId, message, this.now(), taskId, position)
    this.refreshTask(taskId)
  }
}
