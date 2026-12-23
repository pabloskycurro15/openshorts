// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Núcleo común: encargos con pasos, trabajos con versiones, aprobación con clave, revisión de PF QUALITY y eventos para JARVIS HQ.
// La lógica propia de cada agente está en su definición (def.types[tipo].parse / .run). Nada de lo que hay aquí envía ni publica.
import crypto from 'node:crypto'
import { IntegrationError } from './client.js'
import { tx } from './db.js'
import { TaskError, bad, isObj, sha, text, uid } from './util.js'
import { SourceError } from './webread.js'

export const AGENT_STATUS = { disponible: 'Disponible', trabajando: 'Trabajando', esperando: 'Esperando aprobación humana', completado: 'Completado', error: 'Error' }
export const WORK_STATUS = { borrador: 'Borrador', en_revision: 'En revisión de PF QUALITY', revisado: 'Revisado por PF QUALITY', aprobado: 'Aprobado', rechazado: 'Rechazado' }
export const TASK_STATUS = { pendiente: 'En cola', en_curso: 'En curso', completado: 'Completado', error: 'Error' }
const QUALITY_OK = ['aprobado', 'aprobado_con_notas', 'aceptado_por_persona']
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000
const J = (s, d = null) => (s ? JSON.parse(s) : d)

export class Agent {
  constructor({ def, db, config, integrations, models = null, http = null, now = () => new Date().toISOString() }) {
    Object.assign(this, { def, db, config, integrations, models, http, now })
    this.listeners = new Set()
    this.queue = Promise.resolve()
  }

  // Encargos que quedaron a medias al apagarse el servidor: se repiten desde el principio (no guardan nada hasta terminar).
  recover() {
    const rows = this.db.prepare("select id from tasks where status in ('pendiente', 'en_curso') order by created_at").all()
    for (const r of rows) {
      this.db.prepare("update tasks set status = 'pendiente', progress = 0, steps_json = '[]' where id = ?").run(r.id)
      this.enqueue(r.id)
    }
    return rows.length
  }

  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 1000))
  }

  logs(limit = 200) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(limit)
  }

  today() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: this.config.timezone }).format(new Date(this.now()))
  }

  // ---------- eventos para JARVIS HQ ----------
  publish({ status, taskId = null, startedAt = null, activity, progress = 0 }) {
    const at = this.now()
    const ev = { agent_id: this.def.id, task_id: taskId, status, current_activity: String(activity).slice(0, 300), progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: startedAt ?? at, updated_at: at }
    const r = this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)').run(...Object.values(ev))
    const out = { id: Number(r.lastInsertRowid), ...ev }
    for (const l of this.listeners) l(out)
    return out
  }

  statusEvents(sinceId = 0, limit = 200) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, limit)
  }

  currentStatus() {
    return this.db.prepare('select * from status_events order by id desc limit 1').get() ?? { id: 0, agent_id: this.def.id, task_id: null, status: 'disponible', current_activity: 'Sin actividad', progress: 0, started_at: null, updated_at: this.now() }
  }

  // ---------- persona responsable ----------
  setAuthorizer(name, passphrase) {
    if (typeof name !== 'string' || !name.trim()) throw bad('Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw bad('La clave debe tener al menos 10 caracteres')
    const salt = crypto.randomBytes(16).toString('hex')
    const h = crypto.scryptSync(passphrase, salt, 32).toString('hex')
    this.db.prepare('insert into authorizer (id, name, salt, hash, created_at) values (1, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at').run(name.trim().slice(0, 80), salt, h, this.now())
    this.log(null, 'info', 'Persona responsable configurada')
  }

  authorizer() {
    const a = this.db.prepare('select name from authorizer where id = 1').get()
    return { configured: Boolean(a), name: a?.name ?? null }
  }

  verifyAuthorizer(passphrase) {
    const a = this.db.prepare('select * from authorizer where id = 1').get()
    if (!a) throw new TaskError(409, 'No hay persona responsable configurada (npm run autorizador en el servidor)')
    const since = new Date(Date.parse(this.now()) - LOCK_MS).toISOString()
    if (this.db.prepare('select count(*) n from auth_failures where at > ?').get(since).n >= LOCK_FAILS) throw new TaskError(429, 'Demasiados intentos fallidos. Espera 15 minutos.')
    const ok = typeof passphrase === 'string' && passphrase !== '' && crypto.timingSafeEqual(crypto.scryptSync(passphrase, a.salt, 32), Buffer.from(a.hash, 'hex'))
    if (!ok) {
      this.db.prepare('insert into auth_failures (at) values (?)').run(this.now())
      throw new TaskError(403, 'Clave incorrecta')
    }
    this.db.prepare('delete from auth_failures').run()
    return a.name
  }

  // Límite diario para servicios con cuota (p. ej. un buscador). true = se puede usar y queda contado.
  spend(name, dailyLimit) {
    const key = `${name}:${this.today()}`
    const n = this.db.prepare('select n from usage_counters where key = ?').get(key)?.n ?? 0
    if (n >= dailyLimit) return false
    this.db.prepare('insert into usage_counters (key, n) values (?, 1) on conflict(key) do update set n = n + 1').run(key)
    return true
  }

  // ---------- encargos ----------
  createTask(body, by = 'api') {
    if (!isObj(body)) throw bad('El encargo debe ser un objeto JSON')
    const externalId = text(body.taskId ?? body.task_id, 'taskId', { max: 120 })
    const workId = text(body.workId, 'workId', { max: 80 })
    const work = workId ? this.requireWork(workId) : null
    const type = work?.type ?? body.type
    if (!Object.hasOwn(this.def.types, type ?? '')) throw bad(`type debe ser uno de: ${Object.keys(this.def.types).join(', ')}`)
    if (externalId) {
      const prev = this.db.prepare('select id from tasks where external_id = ?').get(externalId)
      if (prev) return { ...this.getTask(prev.id), duplicate: true }
    }
    if (body.input !== undefined && !isObj(body.input)) throw bad('input debe ser un objeto')
    // Al corregir un trabajo se parte de su última entrada y se cambian solo los campos enviados.
    const raw = work ? { ...this.versionRow(work).input, ...(body.input ?? {}) } : (body.input ?? {})
    const input = this.def.types[type].parse(raw, this)
    const id = uid('task')
    this.db.prepare('insert into tasks (id, external_id, type, work_id, input_json, quality, status, requested_by, example, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, externalId, type, workId, JSON.stringify(input), body.requestQuality === true ? 1 : 0, 'pendiente', String(by).slice(0, 80), (work ? work.example : body.example === true) ? 1 : 0, this.now())
    this.enqueue(id)
    return this.getTask(id)
  }

  enqueue(id) {
    this.queue = this.queue.then(() => this.runTask(id)).catch((e) => console.error(`Encargo ${id}: ${e?.message ?? e}`))
  }

  idle() {
    return this.queue
  }

  async runTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t || t.status !== 'pendiente') return
    const startedAt = this.now()
    const evId = t.external_id ?? id
    const steps = []
    const step = (activity, progress) => {
      steps.push({ at: this.now(), activity, progress })
      this.db.prepare('update tasks set progress = ?, current = ?, steps_json = ? where id = ?').run(progress, activity, JSON.stringify(steps), id)
      this.publish({ status: 'trabajando', taskId: evId, startedAt, activity, progress })
    }
    this.db.prepare("update tasks set status = 'en_curso', started_at = ? where id = ?").run(startedAt, id)
    try {
      step('Encargo recibido', 5)
      const input = J(t.input_json)
      const out = await this.def.types[t.type].run(input, { agent: this, config: this.config, integrations: this.integrations, models: this.models, http: this.http, taskId: id, example: Boolean(t.example), now: this.now, today: this.today(), step })
      const { work, changed } = this.saveVersion(t, input, out)
      let quality = null
      if (t.quality) {
        step('Pedir revisión a PF QUALITY', 90)
        try {
          await this.requestQuality(work.id, t.requested_by)
          quality = 'solicitada'
        } catch (e) {
          if (!(e instanceof TaskError)) throw e
          quality = `no solicitada: ${e.message}`
        }
      }
      const w = this.getWork(work.id)
      const report = { agent: this.def.id, taskId: id, externalTaskId: t.external_id, workId: w.id, version: w.version, changed, title: w.title, status: w.status, summary: w.output.summary, warnings: w.output.warnings, blocking: w.output.blocking, quality, example: w.example, externalActions: 'Ninguna: una persona aprueba el resultado con su clave.' }
      this.db.prepare("update tasks set status = 'completado', progress = 100, current = ?, work_id = ?, result_json = ?, finished_at = ? where id = ?").run(w.output.summary.slice(0, 300), w.id, JSON.stringify(report), this.now(), id)
      this.publish({ status: 'esperando', taskId: evId, startedAt, activity: `${w.title}: listo para revisar (v${w.version})`, progress: 100 })
      await this.notifyJarvis(report)
    } catch (e) {
      const known = e instanceof TaskError || e instanceof IntegrationError || e instanceof SourceError
      const msg = known ? e.message : 'Error interno al hacer el encargo'
      if (!known) console.error(e)
      this.db.prepare("update tasks set status = 'error', error = ?, finished_at = ? where id = ?").run(msg, this.now(), id)
      this.log(id, 'error', msg)
      this.publish({ status: 'error', taskId: evId, startedAt, activity: msg, progress: this.db.prepare('select progress from tasks where id = ?').get(id).progress })
    }
  }

  // SUPOSICIÓN: la API de JARVIS aún no se conoce; misma ruta que usan los demás agentes. Un fallo aquí no afecta al encargo.
  async notifyJarvis(report) {
    if (!this.integrations?.configured('jarvis')) return
    try {
      await this.integrations.req('jarvis', '/v1/agent-results', { method: 'POST', body: report })
    } catch (e) {
      this.log(report.taskId, 'warn', `No se pudo avisar a JARVIS: ${e.message}`)
    }
  }

  getTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(String(id))
    if (!t) throw new TaskError(404, 'Encargo no encontrado')
    return { id: t.id, externalId: t.external_id, type: t.type, typeLabel: this.def.types[t.type]?.label ?? t.type, workId: t.work_id, status: t.status, statusLabel: TASK_STATUS[t.status], progress: t.progress, current: t.current, steps: J(t.steps_json, []), report: J(t.result_json), error: t.error, requestedBy: t.requested_by, example: Boolean(t.example), createdAt: t.created_at, startedAt: t.started_at, finishedAt: t.finished_at }
  }

  listTasks(limit = 100) {
    return this.db.prepare('select id from tasks order by created_at desc, rowid desc limit ?').all(limit).map((r) => ({ ...this.getTask(r.id), steps: undefined }))
  }

  retryTask(id) {
    const t = this.getTask(id)
    if (t.status !== 'error') throw new TaskError(409, 'Solo se reintentan los encargos con error')
    this.db.prepare("update tasks set status = 'pendiente', progress = 0, error = null, finished_at = null, steps_json = '[]' where id = ?").run(id)
    this.enqueue(id)
    return this.getTask(id)
  }

  // ---------- trabajos y versiones ----------
  requireWork(id) {
    const w = this.db.prepare('select * from works where id = ?').get(String(id))
    if (!w) throw new TaskError(404, 'Trabajo no encontrado')
    return w
  }

  versionRow(w, version = w.current_version) {
    const v = this.db.prepare('select * from work_versions where work_id = ? and version = ?').get(w.id, version)
    if (!v) throw new TaskError(404, 'Versión no encontrada')
    return { version: v.version, input: J(v.input_json), output: J(v.output_json), hash: v.hash, createdBy: v.created_by, createdAt: v.created_at }
  }

  addHistory(workId, version, action, actor, detail = null) {
    this.db.prepare('insert into history (work_id, at, version, action, actor, detail) values (?, ?, ?, ?, ?, ?)').run(workId, this.now(), version, action, String(actor).slice(0, 80), detail ? String(detail).slice(0, 1000) : null)
  }

  saveVersion(t, input, out) {
    const output = { title: String(out.title).slice(0, 160), summary: String(out.summary ?? ''), markdown: out.markdown ?? '', data: out.data ?? {}, files: out.files ?? {}, warnings: out.warnings ?? [], blocking: out.blocking ?? [], tests: out.tests ?? null }
    // «data.meta» (fechas de lectura…) no cuenta como cambio.
    const hash = sha({ title: output.title, summary: output.summary, data: { ...output.data, meta: undefined }, files: output.files, blocking: output.blocking, warnings: output.warnings })
    return tx(this.db, () => {
      const now = this.now()
      let w = t.work_id ? this.requireWork(t.work_id) : null
      if (w && this.versionRow(w).hash === hash) return { work: w, changed: false }
      const id = w?.id ?? uid('work')
      const version = (w?.current_version ?? 0) + 1
      if (!w) this.db.prepare('insert into works (id, type, title, status, example, requested_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)').run(id, t.type, output.title, 'borrador', t.example, t.requested_by, now, now)
      this.db.prepare('insert into work_versions (work_id, version, input_json, output_json, hash, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?)').run(id, version, JSON.stringify(input), JSON.stringify(output), hash, t.requested_by, now)
      // Una versión nueva vuelve a borrador: la aprobación anterior sigue valiendo solo para su versión.
      this.db.prepare("update works set current_version = ?, title = ?, status = 'borrador', updated_at = ? where id = ?").run(version, output.title, now, id)
      // El encargo queda unido a su trabajo en la misma transacción: si el servidor se apaga aquí, al reanudar no se duplica.
      this.db.prepare('update tasks set work_id = ? where id = ?').run(id, t.id)
      this.addHistory(id, version, version === 1 ? 'creado' : 'nueva_version', t.requested_by, output.summary)
      w = this.requireWork(id)
      return { work: w, changed: true }
    })
  }

  checks(w, v) {
    const q = J(w.quality_json)
    const warnings = [...v.output.warnings]
    if (w.example) warnings.unshift('Trabajo de DEMOSTRACIÓN con datos ficticios: no usar con clientes reales')
    if (!q?.last) warnings.push('Sin revisión de PF QUALITY')
    else if (q.last.version !== v.version) warnings.push(`La revisión de PF QUALITY es de la versión ${q.last.version}, no de la ${v.version}`)
    else if (!QUALITY_OK.includes(q.last.chainStatus)) warnings.push(`PF QUALITY: ${q.last.decision ?? q.last.chainStatus}${q.last.score === null ? '' : ` (${q.last.score}/100)`}; revisa sus correcciones`)
    return { blocking: v.output.blocking, warnings }
  }

  workSummary(w) {
    const v = this.versionRow(w)
    const q = J(w.quality_json)
    return { id: w.id, type: w.type, typeLabel: this.def.types[w.type]?.label ?? w.type, title: w.title, status: w.status, statusLabel: WORK_STATUS[w.status], version: w.current_version, approvedVersion: w.approved_version, approvedBy: w.approved_by, approvedAt: w.approved_at, quality: q, example: Boolean(w.example), summary: v.output.summary, files: Object.keys(v.output.files), requestedBy: w.requested_by, createdAt: w.created_at, updatedAt: w.updated_at }
  }

  listWorks({ status, type, q } = {}) {
    return this.db.prepare('select * from works order by updated_at desc, rowid desc limit 500').all()
      .filter((w) => (!status || w.status === status) && (!type || w.type === type) && (!q || w.title.toLowerCase().includes(String(q).toLowerCase())))
      .map((w) => this.workSummary(w))
  }

  getWork(id, version) {
    const w = this.requireWork(id)
    const v = this.versionRow(w, version)
    return { ...this.workSummary(w), shownVersion: v.version, approvedShown: w.approved_version === v.version, input: v.input, output: v.output, hash: v.hash, versionCreatedAt: v.createdAt, checks: this.checks(w, v), actions: Object.entries(this.def.actions ?? {}).filter(([, a]) => !a.types || a.types.includes(w.type)).map(([key, a]) => ({ key, label: a.label, needsApproval: Boolean(a.needsApproval) })) }
  }

  versions(id) {
    const w = this.requireWork(id)
    return this.db.prepare('select version, hash, created_by, created_at, output_json from work_versions where work_id = ? order by version desc').all(w.id).map((v) => ({ version: v.version, hash: v.hash, createdBy: v.created_by, createdAt: v.created_at, summary: J(v.output_json).summary, approved: v.version === w.approved_version }))
  }

  history(id) {
    return this.db.prepare('select at, version, action, actor, detail from history where work_id = ? order by id desc').all(this.requireWork(id).id)
  }

  approve(id, { passphrase, version, acknowledgeWarnings } = {}) {
    const w = this.requireWork(id)
    if (version !== w.current_version) throw new TaskError(409, `La versión actual es la ${w.current_version}: indica «version» con la que has revisado`)
    if (w.approved_version === w.current_version) throw new TaskError(409, 'Esa versión ya está aprobada')
    const v = this.versionRow(w)
    const c = this.checks(w, v)
    if (c.blocking.length) throw new TaskError(409, `No se puede aprobar: ${c.blocking.join(' · ')}`)
    if (c.warnings.length && acknowledgeWarnings !== true) throw new TaskError(409, `Hay avisos; confírmalos con acknowledgeWarnings: ${c.warnings.join(' · ')}`)
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare("update works set status = 'aprobado', approved_version = ?, approved_hash = ?, approved_by = ?, approved_at = ?, updated_at = ? where id = ?").run(v.version, v.hash, name, this.now(), this.now(), w.id)
    this.addHistory(w.id, v.version, 'aprobado', name)
    this.publish({ status: 'completado', activity: `Aprobado: ${w.title} v${v.version}`, progress: 100 })
    return this.getWork(w.id)
  }

  reject(id, { passphrase, reason } = {}) {
    const w = this.requireWork(id)
    const r = text(reason, 'reason', { max: 500, required: true })
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare("update works set status = 'rechazado', approved_version = null, approved_hash = null, approved_by = null, approved_at = null, updated_at = ? where id = ?").run(this.now(), w.id)
    this.addHistory(w.id, w.current_version, 'rechazado', name, r)
    return this.getWork(w.id)
  }

  removeWork(id) {
    const w = this.requireWork(id)
    tx(this.db, () => {
      this.db.prepare('delete from works where id = ?').run(w.id)
      this.db.prepare("delete from tasks where work_id = ? and status in ('completado', 'error')").run(w.id)
    })
    return { deleted: w.id }
  }

  // ---------- PF QUALITY ----------
  async requestQuality(id, by = 'api') {
    const w = this.requireWork(id)
    if (!this.integrations?.configured('pf-quality')) throw new TaskError(409, 'PF QUALITY no está configurado (QUALITY_URL)')
    const q = J(w.quality_json, {})
    this.asking ??= new Set()
    if (this.asking.has(w.id)) throw new TaskError(409, 'Ya se está pidiendo la revisión de este trabajo')
    if (q.reviewId && q.version === w.current_version) throw new TaskError(409, 'Esta versión ya se envió a PF QUALITY')
    const v = this.versionRow(w)
    const body = this.def.types[w.type].quality(v.input, v.output)
    let r
    this.asking.add(w.id)
    try {
      r = await this.integrations.req('pf-quality', '/v1/reviews', { method: 'POST', body: q.chainId ? { chainId: q.chainId, result: body.result, files: body.files, artifacts: body.artifacts, requestedBy: this.def.id } : { sourceAgent: this.def.id, title: w.title, example: Boolean(w.example), requestedBy: this.def.id, ...body, request: { ...body.request, demo: Boolean(w.example) } } })
    } catch (e) {
      throw new TaskError(e.status && e.status < 500 ? 409 : 502, e.message)
    } finally {
      this.asking.delete(w.id)
    }
    const next = { ...q, reviewId: r.id, chainId: r.chainId ?? q.chainId ?? null, version: v.version, requestedAt: this.now() }
    this.db.prepare("update works set quality_json = ?, status = case when status in ('borrador', 'revisado') and current_version = ? then 'en_revision' else status end, updated_at = ? where id = ?").run(JSON.stringify(next), v.version, this.now(), w.id)
    this.addHistory(w.id, v.version, 'revision_pedida', by, r.id)
    return this.getWork(w.id)
  }

  async refreshQuality(id) {
    const w = this.requireWork(id)
    const q = J(w.quality_json)
    if (!q?.reviewId) throw new TaskError(409, 'No hay ninguna revisión pedida')
    let r
    let c
    try {
      r = await this.integrations.req('pf-quality', `/v1/reviews/${encodeURIComponent(q.reviewId)}`)
      if (r.status !== 'completada') return { done: false, status: r.status, work: this.getWork(id) }
      c = await this.integrations.req('pf-quality', `/v1/reviews/${encodeURIComponent(q.reviewId)}/corrections`)
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    // Mientras se consultaba se ha podido pedir otra revisión: la respuesta antigua no pisa la nueva.
    if (J(this.requireWork(id).quality_json)?.reviewId !== q.reviewId) return { done: false, status: 'sustituida', work: this.getWork(id) }
    if (q.last?.reviewId === q.reviewId) return { done: true, work: this.getWork(id) }
    const last = { reviewId: q.reviewId, version: q.version, decision: r.review?.decision ?? null, score: r.review?.score ?? null, chainStatus: r.chainStatus ?? null, at: this.now(), corrections: Object.values(c?.byAgent ?? {}).flat().map((x) => ({ severity: x.severity, description: x.description, fix: x.fix ?? null })) }
    this.db.prepare("update works set quality_json = ?, status = case when status = 'en_revision' then 'revisado' else status end, updated_at = ? where id = ?").run(JSON.stringify({ ...q, last }), this.now(), w.id)
    this.addHistory(w.id, q.version, 'revision_recibida', 'pf-quality', `${last.decision ?? last.chainStatus}${last.score === null ? '' : ` · ${last.score}/100`}`)
    return { done: true, work: this.getWork(id) }
  }

  async tick() {
    if (!this.integrations?.configured('pf-quality')) return
    for (const w of this.db.prepare("select id from works where status = 'en_revision'").all()) await this.refreshQuality(w.id).catch((e) => this.log(null, 'warn', `PF QUALITY: ${e.message}`))
  }

  // Encargos que otros agentes han dejado para este (p. ej. los de PF MARKETING). Solo lectura.
  async inbox() {
    if (!this.def.inbox) return { items: [], notes: [] }
    try {
      return { items: await this.def.inbox(this.integrations), notes: [] }
    } catch (e) {
      if (!(e instanceof IntegrationError)) throw e
      return { items: [], notes: [e.message] }
    }
  }

  // ---------- acciones propias del agente (entregar a otro agente) ----------
  async runAction(id, key, body, by) {
    const a = Object.hasOwn(this.def.actions ?? {}, key) ? this.def.actions[key] : null
    const w = this.requireWork(id)
    if (!a || (a.types && !a.types.includes(w.type))) throw new TaskError(404, 'Acción no disponible para este trabajo')
    if (a.needsApproval && w.approved_version !== w.current_version) throw new TaskError(409, 'Primero una persona tiene que aprobar la versión actual')
    const v = this.versionRow(w)
    let detail
    try {
      detail = await a.run({ agent: this, work: this.workSummary(w), version: v, body: body ?? {}, integrations: this.integrations })
    } catch (e) {
      if (e instanceof IntegrationError) throw new TaskError(e.status && e.status < 500 ? 409 : 502, e.message)
      throw e
    }
    this.addHistory(w.id, v.version, key.replace(/-/g, '_'), by, detail)
    return { ok: true, detail, work: this.getWork(id) }
  }

  stats() {
    const count = (sql) => Object.fromEntries(this.db.prepare(sql).all().map((r) => [r.k, r.n]))
    return { works: count('select status k, count(*) n from works group by status'), tasks: count('select status k, count(*) n from tasks group by status'), modelCostUsd: this.db.prepare('select coalesce(sum(cost_usd), 0) c from model_usage').get().c }
  }
}
