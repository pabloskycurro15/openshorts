// PF PROJECT MANAGER: convierte encargos en proyectos con tareas, dependencias, responsables y fechas,
// y supervisa su avance. No ejecuta el trabajo ni coordina a JARVIS: publica asignaciones para que
// JARVIS las reparta, recibe los informes de avance, pide la revisión a PF QUALITY y no da un proyecto
// por terminado sin su aprobación (o la decisión de una persona con su clave).
import crypto from 'node:crypto'
import { AGENTS, CAPABILITIES, PERSON, SELF, agentName, chooseAgent } from './catalog.js'
import { readJsonFile } from './config.js'
import { PROJECT_TYPES, PlanError, TEMPLATES, buildPlanPrompt, isDay, parseModelPlan, parseRequest, topoOrder, validatePlan } from './planner.js'
import { computeSchedule, workdaysBetween } from './schedule.js'

export const AGENT_ID = SELF
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', planificando: 'Planificando', supervisando: 'Supervisando proyectos', esperando: 'Esperando a agentes o autorizaciones', completado: 'Completado', error: 'Error' }
export const TASK_STATUS = {
  pendiente: 'Pendiente', lista: 'Lista', asignada: 'Asignada', en_curso: 'En curso', en_revision: 'En revisión', esperando_correcciones: 'Esperando correcciones',
  bloqueada: 'Bloqueada', esperando_autorizacion: 'Esperando autorización', completada: 'Completada', fallida: 'Fallida', cancelada: 'Cancelada',
}
export const PROJECT_STATUS = { en_curso: 'En curso', completado: 'Completado', cancelado: 'Cancelado' }
export const HEALTH = { al_dia: 'Al día', esperando_autorizacion: 'Esperando autorización', en_riesgo: 'En riesgo de retraso', retrasado: 'Retrasado', bloqueado: 'Bloqueado', terminado: 'Terminado' }
export const PRIORITIES = ['urgente', 'alta', 'media', 'baja']
const DONE = ['completada', 'cancelada']
const ACTIVE = ['asignada', 'en_curso', 'en_revision', 'esperando_correcciones']
const APPROVED = ['APPROVED', 'APPROVED_WITH_NOTES']
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000
// Tarifas de EJEMPLO: solo para los proyectos de demostración. Las reales van en tarifas.json.
export const EXAMPLE_RATES = { hourly: { 'research-agent': 20, 'programming-agent': 35, 'documents-agent': 20, 'analysis-agent': 25, 'automation-agent': 30, 'integrations-agent': 30, 'pf-commerce': 15, 'pf-contact-researcher': 10, 'pf-email-writer': 10, 'pf-email-sender': 5, 'pf-quality': 5, citypulse: 5 }, external: { dominio_alojamiento: 60, publicacion_app: 25, servicio_externo: 20 } }

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const uid = (p) => `${p}_${crypto.randomUUID()}`
const J = (s, d = null) => (s ? JSON.parse(s) : d)
const round1 = (n) => Math.round(n * 10) / 10
const round2 = (n) => Math.round(n * 100) / 100

export class Agent {
  constructor({ db, config, models, integrations, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, models, integrations, now })
    this.listeners = new Set()
    this.locks = new Map()
    this.background = new Set()
    const file = readJsonFile(config.ratesFile)
    this.rates = { hourly: { ...(file?.hourly ?? {}) }, external: { ...(file?.external ?? {}) }, configured: Boolean(file) }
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

  history(projectId, taskId, actor, action, detail = null) {
    this.db.prepare('insert into history (project_id, task_id, actor, action, detail, at) values (?, ?, ?, ?, ?, ?)').run(projectId, taskId, String(actor).slice(0, 80), action, detail ? String(detail).slice(0, 2000) : null, this.now())
  }

  decision(projectId, kind, title, { detail = null, impact = null, by = SELF } = {}) {
    this.db.prepare('insert into decisions (project_id, kind, title, detail, impact_json, by, at) values (?, ?, ?, ?, ?, ?, ?)').run(projectId, kind, String(title).slice(0, 300), detail ? String(detail).slice(0, 4000) : null, impact ? JSON.stringify(impact) : null, String(by).slice(0, 80), this.now())
  }

  // ---------- eventos para JARVIS HQ ----------
  publish({ status, project = null, activity, progress = 0 }) {
    const ev = { agent_id: AGENT_ID, task_id: project ? project.id : null, status, current_activity: String(activity).slice(0, 300), progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: project?.created_at ?? null, updated_at: this.now() }
    const r = this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)').run(ev.agent_id, ev.task_id, ev.status, ev.current_activity, ev.progress, ev.started_at, ev.updated_at)
    const out = { id: Number(r.lastInsertRowid), ...ev }
    for (const l of this.listeners) l(out)
    return out
  }

  statusEvents({ sinceId = 0, limit = 200 } = {}) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, limit)
  }

  currentStatus() {
    return this.db.prepare('select * from status_events order by id desc limit 1').get() ?? { agent_id: AGENT_ID, task_id: null, status: 'disponible', current_activity: 'Sin proyectos', progress: 0, started_at: null, updated_at: this.now() }
  }

  // ---------- persona responsable (autorizaciones) ----------
  setAuthorizer(name, passphrase) {
    if (typeof name !== 'string' || !name.trim()) throw new TaskError(400, 'Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw new TaskError(400, 'La clave debe tener al menos 10 caracteres')
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.scryptSync(passphrase, salt, 32).toString('hex')
    this.db.prepare('insert into authorizer (id, name, salt, hash, created_at) values (1, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at').run(name.trim().slice(0, 80), salt, hash, this.now())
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

  // ---------- acceso a datos ----------
  requireProject(id) {
    const p = this.db.prepare('select * from projects where id = ?').get(String(id))
    if (!p) throw new TaskError(404, 'Proyecto no encontrado')
    return p
  }

  requireTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(String(id))
    if (!t) throw new TaskError(404, 'Tarea no encontrada')
    return t
  }

  tasksOf(projectId) {
    return this.db.prepare('select * from tasks where project_id = ? order by seq').all(projectId).map((t) => ({ ...t, deps: J(t.deps_json, []) }))
  }

  load(agent) {
    return this.db.prepare(`select count(*) n from tasks t join projects p on p.id = t.project_id where t.agent = ? and t.status in (${ACTIVE.map(() => '?').join(',')}) and p.status = 'en_curso'`).get(agent, ...ACTIVE).n
  }

  ratesFor(project) {
    return project.example && !this.rates.configured ? { ...EXAMPLE_RATES, example: true } : { ...this.rates, example: false }
  }

  setTask(id, fields) {
    const keys = Object.keys(fields)
    this.db.prepare(`update tasks set ${keys.map((k) => `${k} = ?`).join(', ')}, last_update = ? where id = ?`).run(...keys.map((k) => fields[k]), this.now(), id)
  }

  // ---------- creación de proyectos ----------
  async createProject(body = {}, requestedBy = 'api') {
    if (!body || typeof body !== 'object') throw new TaskError(400, 'Cuerpo no válido')
    const text = String(body.request ?? body.text ?? '').trim()
    const today = this.today()
    let parsed
    try {
      parsed = parseRequest(text, today)
    } catch (e) {
      if (e instanceof PlanError) throw new TaskError(400, e.message)
      throw e
    }
    const type = PROJECT_TYPES[body.type] ? body.type : parsed.type
    const deadline = body.deadline ?? parsed.deadline?.date ?? null
    if (deadline && !isDay(deadline)) throw new TaskError(400, 'deadline debe ser una fecha real con formato AAAA-MM-DD')
    if (body.startDate && !isDay(body.startDate)) throw new TaskError(400, 'startDate debe ser una fecha real con formato AAAA-MM-DD')
    const startDate = body.startDate || today
    const budget = body.budgetEur !== undefined && body.budgetEur !== null ? Number(body.budgetEur) : parsed.budgetEur ?? this.config.defaultBudgetEur
    if (budget !== null && !(budget >= 0)) throw new TaskError(400, 'budgetEur no válido')
    const id = uid('prj')
    const notes = []
    if (parsed.deadline && !body.deadline) notes.push(`Fecha límite deducida del encargo («${parsed.deadline.text}» → ${parsed.deadline.date})`)
    if (parsed.budgetEur !== null && body.budgetEur === undefined) notes.push(`Presupuesto deducido del encargo: ${parsed.budgetEur} €`)
    if (!deadline) notes.push('Sin fecha límite: las fechas son solo previsiones')
    if (budget === null) notes.push('Sin presupuesto: cualquier gasto quedará bloqueado hasta que una persona fije uno')

    // Plan: plantilla por tipo, o modelo de IA (opcional, con presupuesto) validado; si falla, plantilla.
    const mode = ['plantilla', 'auto', 'modelo'].includes(body.planner) ? body.planner : this.config.models.planner
    let plan = null
    let origin = `plantilla:${type}`
    if (mode === 'modelo' || (mode === 'auto' && type === 'generico')) {
      const { system, prompt } = buildPlanPrompt(text, { ...parsed, type })
      const out = await this.models.run({ role: text.length > 1500 ? 'planificacion_compleja' : 'planificacion_general', system, prompt, maxTokens: 2500, taskId: id })
      if (out.text) {
        try {
          plan = validatePlan(parseModelPlan(out.text))
          origin = `modelo:${out.modelId}`
          notes.push(`Plan propuesto por ${out.modelId} y validado (agentes, dependencias y revisión de calidad). Las horas son estimaciones del modelo.`)
        } catch (e) {
          notes.push(`El plan del modelo no era válido (${e.message}): se usa la plantilla`)
        }
      } else if (mode === 'modelo') notes.push(`Ningún modelo disponible dentro del presupuesto (${out.tried.map((t) => `${t.id}: ${t.skipped ?? t.error}`).join('; ') || 'sin modelos'}): se usa la plantilla`)
    }
    if (!plan) plan = validatePlan(TEMPLATES[type]())
    const ordered = topoOrder(plan)

    const now = this.now()
    const urgent = parsed.urgent || body.priority === 'urgente' || (deadline && workdaysBetween(today, deadline) <= 5)
    const priority = PRIORITIES.includes(body.priority) ? body.priority : urgent ? 'urgente' : 'media'
    const title = String(body.title ?? parsed.title).slice(0, 120)
    const example = Boolean(body.example)
    this.db.prepare('insert into projects (id, title, request, type, client, status, priority, start_date, deadline, budget_eur, plan_origin, plan_notes, requirements_json, example, requested_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, title, text, type, body.client ?? parsed.client, 'en_curso', priority, startDate, deadline, budget, origin, JSON.stringify(notes), JSON.stringify(parsed.requirements), example ? 1 : 0, String(requestedBy).slice(0, 80), now, now)
    if (body.jarvisTaskId) this.decision(id, 'sistema', `Encargo recibido de JARVIS (${String(body.jarvisTaskId).slice(0, 80)})`, { by: 'jarvis' })
    let seq = 0
    const insert = (t, parent = null) => {
      const pick = chooseAgent(t.capability, { configured: (a) => this.integrations.configured(a), load: (a) => this.load(a), maxActive: this.config.maxActivePerAgent, preferred: t.agent })
      const tid = uid('tsk')
      this.db.prepare('insert into tasks (id, project_id, parent_id, key, seq, title, description, kind, capability, agent, assign_reason, status, priority, hours, work_type, requires_auth, external_cost_key, deps_json, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(tid, id, parent, t.key, seq++, t.title, t.description ?? null, t.kind ?? 'trabajo', t.capability, pick.agent, pick.reason, 'pendiente', 'media', Number(t.hours), t.workType ?? null, t.requiresAuth ?? null, t.externalCostKey ?? null, JSON.stringify(parent ? [] : t.deps ?? []), now)
      if (t.sourceKey) this.db.prepare('update tasks set review_json = ? where id = ?').run(JSON.stringify({ sourceKey: t.sourceKey, rounds: [] }), tid)
      return tid
    }
    for (const t of ordered) {
      const tid = insert(t)
      for (const s of t.subtasks ?? []) insert(s, tid)
    }
    // Las correcciones las hace el mismo agente que hizo el trabajo revisado.
    for (const c of this.tasksOf(id).filter((t) => t.kind === 'correccion')) {
      const srcKey = J(c.review_json)?.sourceKey
      const src = this.tasksOf(id).find((t) => t.key === srcKey && !t.parent_id)
      if (src && src.agent !== c.agent && src.agent !== PERSON) this.db.prepare('update tasks set agent = ?, assign_reason = ? where id = ?').run(src.agent, `Mismo agente que «${src.title}»`, c.id)
    }
    // Horas de los contenedores = suma de sus subtareas.
    this.db.prepare('update tasks set hours = (select sum(s.hours) from tasks s where s.parent_id = tasks.id) where project_id = ? and exists (select 1 from tasks s where s.parent_id = tasks.id)').run(id)
    // Prioridad: las tareas de la ruta crítica heredan la del proyecto.
    const sched = this.schedule(this.requireProject(id))
    for (const t of this.tasksOf(id)) {
      const s = sched.tasks.get(t.key)
      this.setTask(t.id, { priority: s?.critical ? (priority === 'media' ? 'alta' : priority) : priority === 'urgente' ? 'alta' : 'media' })
    }
    this.decision(id, 'plan', `Plan creado: ${PROJECT_TYPES[type]} · ${ordered.length} tareas`, { detail: notes.join('\n') || null, by: SELF })
    this.history(id, null, requestedBy, 'proyecto_creado', `${title} (${origin})`)
    this.log(null, 'info', `Proyecto creado: ${title} (${origin})`)
    this.publish({ status: 'planificando', project: this.requireProject(id), activity: `Plan creado: ${title} · ${ordered.length} tareas`, progress: 0 })
    await this.advance(id)
    return this.getProject(id)
  }

  // ---------- calendario ----------
  schedule(project) {
    const tasks = this.tasksOf(project.id)
    const keyOf = new Map(tasks.map((t) => [t.id, t.key]))
    return computeSchedule(tasks.map((t) => ({ key: t.key, deps: t.deps, hours: t.hours, progress: t.progress, status: t.status, parent_key: t.parent_id ? keyOf.get(t.parent_id) : null })), { today: this.today(), startDate: project.start_date, deadline: project.deadline, hoursPerDay: this.config.hoursPerDay })
  }

  refreshDates(projectId) {
    const p = this.requireProject(projectId)
    const s = this.schedule(p)
    for (const t of this.tasksOf(projectId)) {
      const d = s.tasks.get(t.key)
      if (!d || DONE.includes(t.status)) continue
      this.db.prepare('update tasks set planned_start = ?, planned_end = ?, due_date = ? where id = ?').run(d.plannedStart, d.plannedEnd, d.due, t.id)
    }
    return s
  }

  // ---------- motor: avanza las tareas cuyo estado puede cambiar ----------
  advance(projectId) {
    const prev = this.locks.get(projectId) ?? Promise.resolve()
    const next = prev.then(() => this.#advance(projectId)).catch((e) => this.log(null, 'error', `Avance de ${projectId}: ${e.name}: ${e.message}`))
    this.locks.set(projectId, next)
    return next
  }

  async #advance(projectId) {
    for (let pass = 0; pass < 60; pass++) {
      const p = this.requireProject(projectId)
      if (p.status !== 'en_curso') break
      const tasks = this.tasksOf(projectId)
      const byKey = new Map(tasks.filter((t) => !t.parent_id).map((t) => [t.key, t]))
      const byId = new Map(tasks.map((t) => [t.id, t]))
      const children = (t) => tasks.filter((c) => c.parent_id === t.id)
      let changed = false
      for (const t of tasks) {
        const parent = t.parent_id ? byId.get(t.parent_id) : null
        const ready = parent ? ['en_curso', 'lista'].includes(parent.status) : t.deps.every((d) => DONE.includes(byKey.get(d)?.status))
        if (t.status === 'pendiente' && ready && t.kind !== 'correccion') {
          if (t.requires_auth) {
            const a = this.ensureAuthorization(p, t)
            if (a.status === 'aprobada') this.setTask(t.id, { status: 'lista' })
            else if (a.status === 'rechazada') this.setTask(t.id, { status: 'cancelada', blocker: `No autorizada: ${a.note ?? 'sin motivo'}`, finished_at: this.now() })
            else this.setTask(t.id, { status: 'esperando_autorizacion' })
          } else this.setTask(t.id, { status: 'lista' })
          this.history(projectId, t.id, SELF, 'tarea_desbloqueada', t.title)
          changed = true
        } else if (t.status === 'lista') {
          if (children(t).length) {
            this.setTask(t.id, { status: 'en_curso', started_at: this.now() })
          } else if (t.agent === SELF) {
            await this.runAuto(p, t)
          } else if (t.kind === 'revision') {
            await this.requestReview(p, t, tasks)
          } else {
            this.setTask(t.id, { status: 'asignada' })
            this.history(projectId, t.id, SELF, 'tarea_asignada', `${t.title} → ${agentName(t.agent)}`)
            this.notify('/v1/agent-tasks', { agent_id: AGENT_ID, project_id: p.id, task_id: t.id, assigned_agent: t.agent, title: t.title, instructions: this.instructions(p, t), due_date: t.due_date, priority: t.priority, report_to: `/v1/tasks/${t.id}/report` })
          }
          changed = true
        } else if (t.status === 'en_curso' && children(t).length) {
          const ch = children(t)
          const hours = ch.reduce((a, c) => a + c.hours, 0) || 1
          const prog = Math.round(ch.reduce((a, c) => a + c.hours * (c.status === 'completada' ? 100 : c.status === 'cancelada' ? 100 : c.progress), 0) / hours)
          if (ch.every((c) => DONE.includes(c.status))) {
            this.setTask(t.id, { status: 'completada', progress: 100, finished_at: this.now(), result_json: JSON.stringify(this.mergeResults(ch)) })
            this.history(projectId, t.id, SELF, 'tarea_completada', `${t.title} (todas sus subtareas)`)
            changed = true
          } else if (prog !== t.progress) this.setTask(t.id, { progress: prog })
        }
      }
      if (!changed) break
    }
    this.refreshDates(projectId)
    this.checkCompletion(projectId)
    this.publishProject(projectId)
  }

  mergeResults(children) {
    const files = {}
    const parts = []
    let artifacts = null
    for (const c of children) {
      const r = J(c.result_json)
      if (!r) continue
      Object.assign(files, r.files ?? {})
      if (r.result !== undefined && r.result !== null) parts.push(typeof r.result === 'string' ? r.result : JSON.stringify(r.result))
      if (r.artifacts) artifacts = r.artifacts
    }
    return { result: parts.length ? parts.join('\n\n') : null, files: Object.keys(files).length ? files : undefined, artifacts: artifacts ?? undefined }
  }

  notify(path, body) {
    if (!this.integrations.configured('jarvis')) return
    const p = this.integrations.notifyJarvis(path, body).catch((e) => this.log(body.task_id ?? body.project_id ?? null, 'error', `No se pudo avisar a JARVIS: ${e.message}`))
    this.background.add(p)
    p.finally(() => this.background.delete(p))
  }

  async idle() {
    for (let i = 0; i < 10; i++) {
      await Promise.all([...this.locks.values(), ...this.background])
      if (![...this.background].length) break
    }
  }

  instructions(p, t) {
    const deps = this.tasksOf(p.id).filter((d) => t.deps.includes(d.key) && d.result_json).map((d) => ({ task: d.title, agent: d.agent, result: J(d.result_json) }))
    return {
      project: p.title, request: p.request, requirements: J(p.requirements_json, []), task: t.title, description: t.description, capability: CAPABILITIES[t.capability],
      inputs: deps, corrections: t.kind === 'correccion' ? J(t.review_json)?.corrections ?? null : null, round: t.round,
      deliver: t.work_type ? 'Informa el resultado con result (texto/JSON), files ({ruta: contenido}) y, si hay pruebas, artifacts.tests {passed, failed}' : 'Informa el resultado con result',
    }
  }

  // ---------- tareas de gestión que hace este agente ----------
  async runAuto(p, t) {
    const auto = { requisitos: 'requisitos', entrega: 'entrega', informar: 'informe' }[t.key] ?? 'entrega'
    if (auto === 'requisitos') {
      const reqs = J(p.requirements_json, [])
      this.complete(p, t, { result: { requirements: reqs, note: reqs.length ? 'Requisitos deducidos del texto del encargo: una persona debe confirmarlos o completarlos' : 'El encargo no detalla requisitos: hay que pedirlos al cliente' } }, SELF)
    } else if (auto === 'entrega') {
      const tasks = this.tasksOf(p.id)
      const deliverables = tasks.filter((x) => x.result_json && x.kind === 'trabajo' && !x.parent_id).map((x) => ({ task: x.title, agent: agentName(x.agent), summary: summarize(J(x.result_json)) }))
      const review = tasks.find((x) => x.kind === 'revision')
      this.complete(p, t, { result: { deliverables, quality: review ? J(review.review_json)?.last ?? null : null } }, SELF)
    } else {
      if (!p.quality_approved) {
        this.setTask(t.id, { status: 'bloqueada', blocker: 'No se informa a JARVIS de un proyecto terminado sin la aprobación de PF QUALITY (o el cierre de una persona)' })
        return
      }
      const sent = this.integrations.configured('jarvis')
      this.complete(p, t, { result: { sentToJarvis: sent, note: sent ? 'Informe final enviado a JARVIS al cerrar el proyecto' : 'JARVIS no está configurado: el informe queda en GET /v1/projects/{id}/report' } }, SELF)
    }
  }

  complete(p, t, result, by) {
    this.setTask(t.id, { status: 'completada', progress: 100, result_json: JSON.stringify(result), finished_at: this.now(), blocker: null, started_at: t.started_at ?? this.now() })
    this.history(p.id, t.id, by, 'tarea_completada', t.title)
  }

  // ---------- PF QUALITY ----------
  sourceResult(tasks, t) {
    const meta = J(t.review_json, {})
    // Trabajos añadidos por un cambio de alcance: se revisan junto con el entregable principal.
    const extras = tasks.filter((x) => meta.extraKeys?.includes(x.key) && !x.parent_id && x.status === 'completada' && x.result_json)
    const corr = tasks.find((x) => x.kind === 'correccion' && x.status === 'completada' && x.result_json && x.round === meta.rounds?.length)
    const src = tasks.find((x) => x.key === meta.sourceKey && !x.parent_id)
    const main = corr && meta.rounds?.length ? corr : src
    return { meta, data: main ? (extras.length ? this.mergeResults([main, ...extras]) : J(main.result_json)) : null, src }
  }

  async requestReview(p, t, tasks) {
    const { meta, data, src } = this.sourceResult(tasks, t)
    if (!data || ((data.result === null || data.result === undefined) && !data.files)) {
      this.setTask(t.id, { status: 'bloqueada', blocker: `Falta el entregable de «${src?.title ?? meta.sourceKey}»: el agente debe informar result o files` })
      return
    }
    if (!this.integrations.configured('pf-quality')) {
      this.setTask(t.id, { status: 'bloqueada', blocker: 'PF QUALITY no está conectado (QUALITY_URL). Conéctalo, o informa aquí el resultado de su revisión.' })
      this.history(p.id, t.id, SELF, 'revision_no_disponible', 'PF QUALITY sin configurar')
      return
    }
    const rounds = meta.rounds ?? []
    const body = rounds.length && meta.chainId
      ? { chainId: meta.chainId, result: data.result ?? null, files: data.files, artifacts: data.artifacts }
      : { sourceAgent: src?.agent ?? 'pf-project-manager', workType: t.work_type ?? 'generico', project: p.title, title: `${p.title} · ${src?.title ?? 'entregable'}`, request: { text: p.request, requirements: J(p.requirements_json, []).map((r) => ({ text: r.text })), demo: Boolean(p.example) }, result: data.result ?? null, files: data.files, artifacts: data.artifacts, example: Boolean(p.example), requestedBy: AGENT_ID }
    try {
      const r = await this.integrations.submitReview(body)
      if (this.requireProject(p.id).status !== 'en_curso') return // cerrado mientras se enviaba
      rounds.push({ reviewId: r.id, at: this.now() })
      this.setTask(t.id, { status: 'en_revision', started_at: t.started_at ?? this.now(), blocker: null, review_json: JSON.stringify({ ...meta, chainId: r.chainId, rounds }) })
      this.history(p.id, t.id, SELF, 'revision_solicitada', `PF QUALITY, ronda ${rounds.length} (${r.id})`)
    } catch (e) {
      this.setTask(t.id, { status: 'bloqueada', blocker: `PF QUALITY: ${e.message}` })
      this.log(t.id, 'error', `Revisión no enviada: ${e.message}`)
    }
  }

  // Consulta a PF QUALITY las revisiones en curso (lo llama el servidor cada SYNC_SECONDS).
  async tick() {
    for (const t of this.db.prepare("select t.* from tasks t join projects p on p.id = t.project_id where t.status = 'en_revision' and p.status = 'en_curso'").all()) {
      const meta = J(t.review_json, {})
      const last = meta.rounds?.at(-1)
      if (!last?.reviewId) continue
      try {
        const st = await this.integrations.reviewState(last.reviewId)
        if (!st.done) {
          if (st.status === 'error') this.setTask(t.id, { status: 'bloqueada', blocker: `PF QUALITY no pudo revisar: ${st.error ?? 'error'}` })
          continue
        }
        const cur = this.requireTask(t.id)
        if (cur.status !== 'en_revision' || J(cur.review_json, {}).rounds?.at(-1)?.reviewId !== last.reviewId) continue // resuelta a mano mientras tanto
        await this.applyReview(this.requireProject(t.project_id), cur, { decision: st.decision, score: st.score, chainStatus: st.chainStatus, requiresHuman: st.requiresHuman, corrections: flattenCorrections(st.corrections), reviewId: last.reviewId }, 'pf-quality')
      } catch (e) {
        this.log(t.id, 'error', `Consulta a PF QUALITY: ${e.message}`)
      }
    }
    for (const p of this.db.prepare("select id from projects where status = 'en_curso'").all()) await this.advance(p.id)
  }

  async applyReview(p, t, r, by) {
    if (!['APPROVED', 'APPROVED_WITH_NOTES', 'NEEDS_REVISION', 'REJECTED', 'INSUFFICIENT_EVIDENCE'].includes(r.decision)) throw new TaskError(400, 'decision debe ser APPROVED, APPROVED_WITH_NOTES, NEEDS_REVISION, REJECTED o INSUFFICIENT_EVIDENCE')
    const meta = J(t.review_json, {})
    const rounds = meta.rounds ?? []
    // Resultado informado a mano (sin PF QUALITY conectado): abre una ronda nueva.
    if (!rounds.length || rounds.at(-1).decision) rounds.push({ reviewId: r.reviewId ?? null, at: this.now(), manual: !r.reviewId })
    Object.assign(rounds.at(-1), { decision: r.decision, score: r.score ?? null, by })
    const last = { decision: r.decision, score: r.score ?? null, round: rounds.length, reviewId: r.reviewId ?? null, by, corrections: r.corrections ?? [] }
    const corr = this.tasksOf(p.id).find((x) => x.kind === 'correccion' && x.review_json && J(x.review_json).sourceKey === meta.sourceKey)
    if (APPROVED.includes(r.decision)) {
      this.complete(p, t, { result: { decision: r.decision, score: r.score ?? null } }, by)
      this.setTask(t.id, { review_json: JSON.stringify({ ...meta, rounds, last }) })
      this.db.prepare('update projects set quality_approved = 1, updated_at = ? where id = ?').run(this.now(), p.id)
      if (corr && !DONE.includes(corr.status)) this.setTask(corr.id, { status: 'cancelada', blocker: 'No necesaria: PF QUALITY aprobó el trabajo', finished_at: this.now() })
      this.decision(p.id, 'calidad', `PF QUALITY aprobó el trabajo (ronda ${rounds.length}${r.score !== undefined && r.score !== null ? `, ${r.score}/100` : ''})`, { by })
    } else {
      const limit = rounds.length >= this.config.maxReviewRounds || r.chainStatus === 'esperando_humano'
      this.decision(p.id, 'correcciones', `PF QUALITY pide correcciones (ronda ${rounds.length}: ${r.decision})`, { detail: (r.corrections ?? []).map((c) => `· [${c.severity ?? '-'}] ${c.description}${c.fix ? ` → ${c.fix}` : ''}`).join('\n') || null, by })
      if (limit) {
        this.setTask(t.id, { status: 'bloqueada', blocker: `Se agotaron las ${rounds.length} ronda(s) de revisión sin aprobación: decide una persona (cerrar el proyecto con tu clave o conceder otra ronda en PF QUALITY)`, review_json: JSON.stringify({ ...meta, rounds, last }) })
      } else {
        this.setTask(t.id, { status: 'esperando_correcciones', review_json: JSON.stringify({ ...meta, rounds, last }) })
        if (corr) this.assignCorrections(p, corr, rounds.length, r.corrections ?? [])
      }
    }
    await this.advance(p.id)
  }

  assignCorrections(p, corr, round, corrections) {
    this.setTask(corr.id, { status: 'asignada', round, progress: 0, finished_at: null, result_json: null, blocker: null, review_json: JSON.stringify({ ...J(corr.review_json, {}), corrections }) })
    this.history(p.id, corr.id, SELF, 'correcciones_asignadas', `${corrections.length} corrección(es) → ${agentName(corr.agent)}`)
    this.notify('/v1/agent-tasks', { agent_id: AGENT_ID, project_id: p.id, task_id: corr.id, assigned_agent: corr.agent, title: corr.title, instructions: this.instructions(p, this.tasksOf(p.id).find((x) => x.id === corr.id)), report_to: `/v1/tasks/${corr.id}/report` })
  }

  // ---------- informes de avance (JARVIS o el propio agente) ----------
  async reportTask(id, body = {}, by = 'api') {
    const t = this.requireTask(id)
    const p = this.requireProject(t.project_id)
    if (p.status !== 'en_curso') throw new TaskError(409, `El proyecto está ${PROJECT_STATUS[p.status].toLowerCase()}`)
    if (t.kind === 'revision') {
      if (!['en_revision', 'bloqueada', 'lista'].includes(t.status)) throw new TaskError(409, `La revisión está ${TASK_STATUS[t.status].toLowerCase()}`)
      await this.applyReview(p, t, { decision: body.review?.decision ?? body.decision, score: body.review?.score ?? body.score, corrections: body.review?.corrections ?? body.corrections ?? [], reviewId: body.review?.reviewId ?? null }, by)
      return this.getTask(id)
    }
    if (this.tasksOf(p.id).some((c) => c.parent_id === t.id)) throw new TaskError(409, 'Esta tarea se completa con sus subtareas')
    if (!['asignada', 'en_curso', 'bloqueada'].includes(t.status)) throw new TaskError(409, `No se puede informar de una tarea ${TASK_STATUS[t.status].toLowerCase()}`)
    const status = body.status
    if (!['en_curso', 'completada', 'fallida', 'bloqueada'].includes(status)) throw new TaskError(400, 'status debe ser en_curso, completada, fallida o bloqueada')
    const fields = {}
    if (body.actualHours !== undefined) fields.actual_hours = Number(body.actualHours) || 0
    if (body.actualCostEur !== undefined) fields.actual_cost_eur = Number(body.actualCostEur) || 0
    const note = body.note ? String(body.note).slice(0, 1000) : null
    if (status === 'en_curso') {
      Object.assign(fields, { status: 'en_curso', blocker: null, started_at: t.started_at ?? this.now(), progress: Math.max(0, Math.min(99, Number(body.progress) || t.progress)) })
    } else if (status === 'bloqueada') {
      Object.assign(fields, { status: 'bloqueada', blocker: note ?? 'Bloqueada sin motivo indicado' })
    } else if (status === 'fallida') {
      const attempts = t.attempts + 1
      const retry = attempts < this.config.maxAttempts
      Object.assign(fields, { attempts, status: retry ? 'asignada' : 'fallida', blocker: retry ? `Falló el intento ${attempts}: ${note ?? 'sin detalle'} · reintento ${attempts + 1}/${this.config.maxAttempts}` : `Falló ${attempts} veces (${note ?? 'sin detalle'}): decide una persona (reintentar con su clave, reasignar o cambiar el alcance)`, progress: 0 })
      this.log(t.id, 'error', `${t.title}: intento ${attempts} fallido${note ? ` (${note})` : ''}`)
    } else {
      const parentWork = t.parent_id ? this.db.prepare('select work_type from tasks where id = ?').get(t.parent_id)?.work_type : null
      const needsDeliverable = Boolean(t.work_type || parentWork) || t.kind === 'correccion'
      const result = { result: body.result ?? null, files: body.files && typeof body.files === 'object' ? body.files : undefined, artifacts: body.artifacts ?? undefined, note }
      if (needsDeliverable && (result.result === null || result.result === '') && !result.files) throw new TaskError(400, 'Esta tarea entrega un trabajo que revisará PF QUALITY: informa result o files')
      if (t.capability === 'decision' && Array.isArray(body.requirements)) {
        const reqs = body.requirements.map((r) => ({ text: String(r?.text ?? r ?? '').trim().slice(0, 300), source: 'confirmado por una persona' })).filter((r) => r.text)
        this.db.prepare('update projects set requirements_json = ? where id = ?').run(JSON.stringify(reqs), p.id)
        this.decision(p.id, 'decision', 'Requisitos confirmados', { detail: reqs.map((r) => `· ${r.text}`).join('\n'), by })
      }
      if (JSON.stringify(result).length > 2_000_000) throw new TaskError(413, 'Resultado demasiado grande')
      Object.assign(fields, { status: 'completada', progress: 100, result_json: JSON.stringify(result), finished_at: this.now(), blocker: null, started_at: t.started_at ?? this.now() })
    }
    this.setTask(t.id, fields)
    this.history(p.id, t.id, by, `informe_${status}`, `${t.title}${note ? `: ${note}` : ''}`)
    // Una corrección terminada vuelve a PF QUALITY (nueva ronda).
    if (t.kind === 'correccion' && status === 'completada') {
      const review = this.tasksOf(p.id).find((x) => x.kind === 'revision' && J(x.review_json)?.sourceKey === J(t.review_json)?.sourceKey)
      if (review && review.status === 'esperando_correcciones') this.setTask(review.id, { status: 'lista' })
    }
    await this.advance(p.id)
    return this.getTask(id)
  }

  async retryTask(id, { passphrase, note } = {}) {
    const t = this.requireTask(id)
    const p = this.requireProject(t.project_id)
    if (t.status === 'fallida') {
      const name = this.verifyAuthorizer(passphrase)
      this.setTask(t.id, { status: 'lista', blocker: null, attempts: Math.max(0, this.config.maxAttempts - 1) })
      this.decision(p.id, 'decision', `${name} concede otro intento a «${t.title}»`, { detail: note ?? null, by: name })
    } else if (t.status === 'bloqueada') {
      const rv = J(t.review_json, {})
      const rounds = rv.rounds ?? []
      const corr = this.tasksOf(p.id).find((x) => x.kind === 'correccion' && J(x.review_json)?.sourceKey === rv.sourceKey)
      // Rondas agotadas: solo una persona concede otra, y el trabajo vuelve antes a quien debe corregirlo.
      if (t.kind === 'revision' && corr && rounds.at(-1)?.decision && rounds.length >= this.config.maxReviewRounds && !(corr.status === 'completada' && corr.round === rounds.length)) {
        const name = this.verifyAuthorizer(passphrase)
        this.setTask(t.id, { status: 'esperando_correcciones', blocker: null })
        this.assignCorrections(p, corr, rounds.length, rv.last?.corrections ?? [])
        this.decision(p.id, 'decision', `${name} concede otra ronda de corrección`, { detail: note ?? 'Si PF QUALITY también ha agotado sus rondas, concédela allí también', by: name })
      } else {
        this.setTask(t.id, { status: 'lista', blocker: null })
        this.history(p.id, t.id, 'api', 'reintento', t.title)
      }
    } else throw new TaskError(409, 'Solo se reintentan tareas bloqueadas o fallidas')
    await this.advance(p.id)
    return this.getTask(id)
  }

  async reassignTask(id, { agent, reason, by = 'api' } = {}) {
    const t = this.requireTask(id)
    if (!AGENTS[agent]) throw new TaskError(400, 'Agente desconocido')
    if (DONE.includes(t.status) || t.agent === SELF || t.kind === 'revision') throw new TaskError(409, 'Esta tarea no se puede reasignar')
    if (agent === SELF) throw new TaskError(400, 'PF PROJECT MANAGER coordina: no hace el trabajo de otros agentes')
    if (this.tasksOf(t.project_id).some((c) => c.parent_id === t.id)) throw new TaskError(409, 'Esta tarea se divide en subtareas: reasigna cada subtarea')
    const fit = AGENTS[agent].capabilities.includes(t.capability) || agent === PERSON
    this.setTask(t.id, { agent, assign_reason: `Reasignada a ${agentName(agent)}${reason ? `: ${reason}` : ''}${fit ? '' : ' (sin esa capacidad declarada)'}`, status: ['asignada', 'en_curso', 'fallida', 'bloqueada'].includes(t.status) ? 'lista' : t.status, blocker: null, attempts: 0 })
    this.decision(t.project_id, 'decision', `«${t.title}»: ${agentName(t.agent)} → ${agentName(agent)}`, { detail: reason ?? null, by })
    await this.advance(t.project_id)
    return this.getTask(id)
  }

  async updateTask(id, body = {}, by = 'api') {
    const t = this.requireTask(id)
    const f = {}
    if (body.priority !== undefined) {
      if (!PRIORITIES.includes(body.priority)) throw new TaskError(400, `priority debe ser ${PRIORITIES.join(', ')}`)
      f.priority = body.priority
    }
    if (body.hours !== undefined) {
      if (!(Number(body.hours) > 0 && Number(body.hours) <= 400)) throw new TaskError(400, 'hours no válido')
      f.hours = Number(body.hours)
    }
    if (!Object.keys(f).length) throw new TaskError(400, 'Nada que cambiar (priority, hours)')
    this.setTask(t.id, f)
    if (f.hours !== undefined) this.decision(t.project_id, 'estimacion', `Estimación de «${t.title}»: ${t.hours} h → ${f.hours} h`, { by, impact: { hours: round1(f.hours - t.hours) } })
    this.history(t.project_id, t.id, by, 'tarea_editada', JSON.stringify(f))
    await this.advance(t.project_id)
    return this.getTask(id)
  }

  // ---------- autorizaciones (gastos, publicaciones, acciones externas) ----------
  ensureAuthorization(p, t) {
    const a = this.db.prepare('select * from authorizations where task_id = ? order by created_at desc limit 1').get(t.id)
    if (a) return a
    const rates = this.ratesFor(p)
    const amount = t.external_cost_key ? rates.external[t.external_cost_key] ?? null : null
    const what = { gasto: 'Gasto', publicacion: 'Publicación', externa: 'Acción externa' }[t.requires_auth] ?? 'Acción'
    const id = uid('aut')
    this.db.prepare('insert into authorizations (id, project_id, task_id, kind, description, amount_eur, status, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, p.id, t.id, t.requires_auth, `${what}: ${t.title} (${agentName(t.agent)})${amount !== null ? ` · coste estimado ${amount} €${rates.example ? ' (tarifa de EJEMPLO)' : ''}` : ' · coste sin estimar'}`, amount, 'pendiente', this.now())
    this.history(p.id, t.id, SELF, 'autorizacion_pedida', t.title)
    this.notify('/v1/agent-results', { agent: AGENT_ID, type: 'authorization_required', project_id: p.id, authorization_id: id, task: t.title })
    return this.db.prepare('select * from authorizations where id = ?').get(id)
  }

  async decideAuthorization(id, { approve, passphrase, note }) {
    const a = this.db.prepare('select * from authorizations where id = ?').get(String(id))
    if (!a) throw new TaskError(404, 'Autorización no encontrada')
    if (a.status !== 'pendiente') throw new TaskError(409, `Ya está ${a.status}`)
    const p = this.requireProject(a.project_id)
    if (p.status !== 'en_curso') throw new TaskError(409, `El proyecto ya está ${PROJECT_STATUS[p.status].toLowerCase()}`)
    if (approve && a.amount_eur !== null && a.amount_eur > 0) {
      if (p.budget_eur === null) throw new TaskError(409, 'El proyecto no tiene presupuesto: fija uno antes de aprobar gastos')
      const c = this.costs(p)
      if (c.committedEur + a.amount_eur > p.budget_eur + 1e-9) throw new TaskError(409, `Supera el presupuesto: comprometido ${round2(c.committedEur)} € + ${a.amount_eur} € > ${p.budget_eur} €. Amplía el presupuesto o recorta el alcance.`)
    }
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare('update authorizations set status = ?, decided_by = ?, note = ?, decided_at = ? where id = ?').run(approve ? 'aprobada' : 'rechazada', name, note ? String(note).slice(0, 500) : null, this.now(), a.id)
    const t = a.task_id ? this.requireTask(a.task_id) : null
    if (t && t.status === 'esperando_autorizacion') {
      if (approve) this.setTask(t.id, { status: 'lista' })
      else this.setTask(t.id, { status: 'cancelada', blocker: `No autorizada por ${name}${note ? `: ${note}` : ''}`, finished_at: this.now() })
    }
    this.decision(p.id, 'autorizacion', `${name} ${approve ? 'autoriza' : 'rechaza'}: ${a.description}`, { detail: note ?? null, by: name, impact: a.amount_eur ? { costEur: approve ? a.amount_eur : 0 } : null })
    await this.advance(p.id)
    return this.db.prepare('select * from authorizations where id = ?').get(a.id)
  }

  listAuthorizations({ status } = {}) {
    return this.db.prepare(`select a.*, p.title project_title, p.example from authorizations a join projects p on p.id = a.project_id ${status ? 'where a.status = ?' : ''} order by a.created_at desc limit 500`).all(...(status ? [status] : []))
  }

  async setBudget(projectId, { amountEur, passphrase, reason }) {
    const p = this.requireProject(projectId)
    const v = Number(amountEur)
    if (!(v >= 0)) throw new TaskError(400, 'amountEur no válido')
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare('update projects set budget_eur = ?, updated_at = ? where id = ?').run(v, this.now(), p.id)
    this.decision(p.id, 'presupuesto', `Presupuesto: ${p.budget_eur ?? 'sin fijar'} → ${v} €`, { detail: reason ?? null, by: name, impact: { budgetEur: round2(v - (p.budget_eur ?? 0)) } })
    await this.advance(p.id)
    return this.getProject(p.id)
  }

  // ---------- decisiones y cambios de alcance ----------
  addDecision(projectId, { title, detail, by = 'api' } = {}) {
    this.requireProject(projectId)
    if (typeof title !== 'string' || title.trim().length < 3) throw new TaskError(400, 'Falta el título de la decisión')
    this.decision(projectId, 'decision', title.trim(), { detail, by })
    return this.decisions(projectId)
  }

  async changeScope(projectId, { add = [], remove = [], reason, by = 'api' } = {}) {
    const p = this.requireProject(projectId)
    if (p.status !== 'en_curso') throw new TaskError(409, 'El proyecto no está en curso')
    if (typeof reason !== 'string' || reason.trim().length < 3) throw new TaskError(400, 'Indica el motivo del cambio de alcance')
    if (!add.length && !remove.length) throw new TaskError(400, 'Nada que cambiar (add, remove)')
    const before = { schedule: this.schedule(p), costs: this.costs(p), hours: this.tasksOf(p.id).filter((t) => !t.parent_id && t.status !== 'cancelada').reduce((a, t) => a + t.hours, 0) }
    const tasks = this.tasksOf(p.id)
    for (const id of remove) {
      const t = tasks.find((x) => x.id === id)
      if (!t) throw new TaskError(404, `Tarea ${id} no encontrada en el proyecto`)
      if (DONE.includes(t.status) || ['en_curso', 'en_revision'].includes(t.status) || t.agent === SELF || ['revision', 'correccion', 'decision', 'gestion'].includes(t.kind)) throw new TaskError(409, `«${t.title}» no se puede quitar (${TASK_STATUS[t.status]})`)
    }
    const existing = tasks.filter((t) => !t.parent_id).map((t) => ({ key: t.key, title: t.title, capability: t.capability, hours: t.hours, deps: t.deps, kind: t.kind }))
    const newOnes = add.map((a, i) => ({ key: String(a.key ?? `extra_${tasks.length + i + 1}`).toLowerCase(), title: String(a.title ?? '').slice(0, 120), capability: a.capability, hours: Number(a.hours), deps: Array.isArray(a.deps) ? a.deps : [], kind: a.requiresAuth ? 'externa' : 'trabajo', requiresAuth: ['gasto', 'publicacion', 'externa'].includes(a.requiresAuth) ? a.requiresAuth : null, workType: a.workType ?? null, agent: a.agent, externalCostKey: a.externalCostKey ?? null }))
    try {
      validatePlan([...existing, ...newOnes])
    } catch (e) {
      if (e instanceof PlanError) throw new TaskError(400, e.message)
      throw e
    }
    for (const id of remove) this.setTask(id, { status: 'cancelada', blocker: `Fuera de alcance: ${reason}`, finished_at: this.now() })
    let seq = tasks.length
    const now = this.now()
    for (const t of newOnes) {
      const pick = chooseAgent(t.capability, { configured: (a) => this.integrations.configured(a), load: (a) => this.load(a), maxActive: this.config.maxActivePerAgent, preferred: t.agent })
      this.db.prepare('insert into tasks (id, project_id, key, seq, title, kind, capability, agent, assign_reason, status, priority, hours, work_type, requires_auth, external_cost_key, deps_json, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uid('tsk'), p.id, t.key, seq++, t.title, t.kind, t.capability, pick.agent, pick.reason, 'pendiente', 'media', t.hours, t.workType, t.requiresAuth, t.externalCostKey, JSON.stringify(t.deps), now)
    }
    // La entrega espera también a las tareas nuevas que no tienen sucesoras (para que entren en el proyecto).
    const delivery = this.tasksOf(p.id).find((t) => t.key === 'entrega' && !DONE.includes(t.status))
    if (delivery) {
      const all = this.tasksOf(p.id)
      const leaves = newOnes.filter((n) => !n.requiresAuth && !all.some((o) => o.deps.includes(n.key)) && !n.deps.includes('entrega')).map((n) => n.key)
      if (leaves.length) this.setTask(delivery.id, { deps_json: JSON.stringify([...new Set([...delivery.deps, ...leaves])]) })
    }
    const after = { schedule: this.schedule(this.requireProject(p.id)), costs: this.costs(this.requireProject(p.id)), hours: this.tasksOf(p.id).filter((t) => !t.parent_id && t.status !== 'cancelada').reduce((a, t) => a + t.hours, 0) }
    const impact = { hours: round1(after.hours - before.hours), projectedEndBefore: before.schedule.projectedEnd, projectedEndAfter: after.schedule.projectedEnd, costEstimateEur: round2(after.costs.estimatedEur - before.costs.estimatedEur), deadline: p.deadline, atRisk: after.schedule.atRisk }
    this.decision(p.id, 'cambio_alcance', `Cambio de alcance: +${newOnes.length} / −${remove.length} tarea(s)`, { detail: [reason, ...newOnes.map((t) => `+ ${t.title} (${t.hours} h)`), ...remove.map((id) => `− ${tasks.find((x) => x.id === id).title}`)].join('\n'), impact, by })
    if (p.quality_approved && newOnes.length) {
      this.db.prepare('update projects set quality_approved = 0 where id = ?').run(p.id)
      this.decision(p.id, 'calidad', 'El alcance ha cambiado después de la aprobación de PF QUALITY: hará falta una nueva revisión', { by: SELF })
    }
    // El trabajo añadido también pasa por PF QUALITY (salvo lo que por su orden va después de la revisión).
    const rev = this.tasksOf(p.id).find((t) => t.kind === 'revision' && !t.parent_id)
    if (rev && (p.quality_approved || ['pendiente', 'lista'].includes(rev.status))) {
      const byKey = new Map(this.tasksOf(p.id).filter((t) => !t.parent_id).map((t) => [t.key, t]))
      const after = (key, seen = new Set()) => key === rev.key || (!seen.has(key) && Boolean(seen.add(key)) && (byKey.get(key)?.deps ?? []).some((d) => after(d, seen)))
      const work = newOnes.filter((n) => !n.requiresAuth && !after(n.key)).map((n) => n.key)
      const meta = J(rev.review_json, {})
      const fields = { deps_json: JSON.stringify([...new Set([...rev.deps, ...work])]) }
      // Tras una aprobación, PF QUALITY ya cerró aquel trabajo: se abre una revisión nueva.
      if (p.quality_approved && newOnes.length) Object.assign(fields, { status: 'pendiente', progress: 0, finished_at: null, result_json: null })
      const base = p.quality_approved && newOnes.length ? { sourceKey: meta.sourceKey, rounds: [], extraKeys: meta.extraKeys, previousRounds: [...(meta.previousRounds ?? []), ...(meta.rounds ?? [])] } : meta
      this.setTask(rev.id, { ...fields, review_json: JSON.stringify({ ...base, extraKeys: [...new Set([...(meta.extraKeys ?? []), ...work])] }) })
    }
    await this.advance(p.id)
    return { project: this.getProject(p.id), impact }
  }

  // ---------- cierre ----------
  checkCompletion(projectId) {
    const p = this.requireProject(projectId)
    if (p.status !== 'en_curso') return
    const top = this.tasksOf(projectId).filter((t) => !t.parent_id)
    if (!top.every((t) => DONE.includes(t.status)) || !p.quality_approved) return
    this.db.prepare("update projects set status = 'completado', closed_at = ?, updated_at = ? where id = ?").run(this.now(), this.now(), p.id)
    this.decision(p.id, 'cierre', 'Proyecto terminado con la aprobación de PF QUALITY', { by: SELF })
    this.history(p.id, null, SELF, 'proyecto_completado', p.title)
    this.notify('/v1/agent-results', { agent: AGENT_ID, project_id: p.id, report: this.report(p.id) })
  }

  async closeProject(projectId, { action, passphrase, note }) {
    const p = this.requireProject(projectId)
    if (p.status !== 'en_curso') throw new TaskError(409, `El proyecto ya está ${PROJECT_STATUS[p.status].toLowerCase()}`)
    if (!['completar', 'cancelar'].includes(action)) throw new TaskError(400, 'action debe ser completar o cancelar')
    const name = this.verifyAuthorizer(passphrase)
    for (const t of this.tasksOf(p.id)) if (!DONE.includes(t.status)) this.setTask(t.id, { status: 'cancelada', blocker: `Proyecto ${action === 'completar' ? 'cerrado' : 'cancelado'} por ${name}`, finished_at: this.now() })
    this.db.prepare("update authorizations set status = 'rechazada', decided_by = ?, note = 'Proyecto cerrado sin decidirla', decided_at = ? where project_id = ? and status = 'pendiente'").run(name, this.now(), p.id)
    this.db.prepare('update projects set status = ?, closed_at = ?, updated_at = ? where id = ?').run(action === 'completar' ? 'completado' : 'cancelado', this.now(), this.now(), p.id)
    const without = action === 'completar' && !p.quality_approved
    this.decision(p.id, 'cierre', `${name} ${action === 'completar' ? 'da el proyecto por terminado' : 'cancela el proyecto'}${without ? ' SIN la aprobación de PF QUALITY' : ''}`, { detail: note ?? null, by: name })
    this.history(p.id, null, name, action === 'completar' ? 'proyecto_cerrado_por_persona' : 'proyecto_cancelado', note)
    this.notify('/v1/agent-results', { agent: AGENT_ID, project_id: p.id, report: this.report(p.id) })
    this.publishProject(p.id)
    return this.getProject(p.id)
  }

  // ---------- estado, alertas y costes ----------
  costs(p) {
    const rates = this.ratesFor(p)
    let estimated = 0
    let unknown = 0
    const tasks = this.tasksOf(p.id)
    const leaves = tasks.filter((t) => !tasks.some((c) => c.parent_id === t.id) && t.status !== 'cancelada')
    for (const t of leaves) {
      if (t.agent === SELF || t.agent === PERSON) continue
      const rate = rates.hourly[t.agent]
      if (rate === undefined || rate === null) unknown++
      else estimated += rate * t.hours
    }
    const auths = this.db.prepare('select * from authorizations where project_id = ?').all(p.id)
    for (const t of leaves.filter((x) => x.external_cost_key)) {
      const amount = rates.external[t.external_cost_key]
      if (amount === undefined || amount === null) unknown++
      else estimated += amount
    }
    const actual = tasks.reduce((a, t) => a + (t.actual_cost_eur ?? 0), 0)
    const approved = auths.filter((a) => a.status === 'aprobada')
    const approvedExternal = approved.reduce((s, a) => s + (a.amount_eur ?? 0), 0)
    // Lo ya gastado de un importe autorizado no se cuenta dos veces.
    const spent = new Map(tasks.map((t) => [t.id, t.actual_cost_eur ?? 0]))
    const pendingExternal = approved.reduce((s, a) => s + Math.max(0, (a.amount_eur ?? 0) - (spent.get(a.task_id) ?? 0)), 0)
    const modelUsd = this.db.prepare('select coalesce(sum(cost_usd), 0) c from model_usage where task_id = ?').get(p.id).c
    return { estimatedEur: round2(estimated), unknownItems: unknown, actualEur: round2(actual), approvedExternalEur: round2(approvedExternal), committedEur: round2(actual + pendingExternal), budgetEur: p.budget_eur, exampleRates: Boolean(rates.example), ratesConfigured: this.rates.configured, modelUsd: round2(modelUsd), overBudget: p.budget_eur !== null && estimated > p.budget_eur }
  }

  alerts(p, tasks, sched) {
    const out = []
    const today = this.today()
    const add = (severity, kind, text, taskId = null) => out.push({ severity, kind, text, taskId })
    if (p.status !== 'en_curso') return out
    const missing = new Map()
    const latePending = []
    for (const t of tasks) {
      if (t.status === 'bloqueada') add('alto', 'bloqueo', `«${t.title}» bloqueada: ${t.blocker}`, t.id)
      if (t.status === 'fallida') add('alto', 'fallo', `«${t.title}»: ${t.blocker}`, t.id)
      if (t.status === 'esperando_autorizacion') add('medio', 'autorizacion', `«${t.title}» espera tu autorización`, t.id)
      if (!DONE.includes(t.status) && t.due_date && t.due_date < today) {
        if (t.status === 'pendiente') latePending.push(t)
        else if (!t.parent_id) add('alto', 'retraso', `«${t.title}» debía terminar el ${t.due_date}`, t.id)
      }
      if (!DONE.includes(t.status) && !t.parent_id && t.agent !== SELF && t.agent !== PERSON && AGENTS[t.agent] && !AGENTS[t.agent].implemented) missing.set(t.agent, [...(missing.get(t.agent) ?? []), t])
      if (ACTIVE.includes(t.status) && t.last_update && Date.parse(this.now()) - Date.parse(t.last_update) > this.config.staleHours * 3_600_000) add('medio', 'sin_noticias', `«${t.title}» sin noticias desde ${t.last_update.slice(0, 10)}`, t.id)
    }
    if (latePending.length) add('alto', 'retraso', `${latePending.length} tarea(s) que aún no han empezado ya están fuera de plazo`)
    for (const [a, list] of missing) add('medio', 'recurso', `${agentName(a)} aún no existe: ${list.length} tarea(s) (${list.map((t) => t.title).slice(0, 3).join(', ')}${list.length > 3 ? '…' : ''}). JARVIS tendrá que asignarlas a otro agente o a una persona.`, list[0].id)
    const busy = new Map()
    for (const t of tasks.filter((x) => ACTIVE.includes(x.status) && x.agent !== SELF && x.agent !== PERSON)) busy.set(t.agent, this.load(t.agent))
    for (const [a, n] of busy) if (n > this.config.maxActivePerAgent) add('medio', 'recurso', `${agentName(a)} tiene ${n} tareas activas (máx. ${this.config.maxActivePerAgent})`)
    if (p.deadline && p.deadline < today) add('alto', 'retraso', `La fecha límite del proyecto (${p.deadline}) ya ha pasado`)
    else if (sched.atRisk) add('alto', 'riesgo', `Fin previsto ${sched.projectedEnd} > fecha límite ${p.deadline}: hay que recortar alcance, añadir recursos o mover la fecha`)
    const c = this.costs(p)
    if (c.overBudget) add('alto', 'presupuesto', `Coste estimado ${c.estimatedEur} € > presupuesto ${p.budget_eur} €`)
    if (p.budget_eur === null && tasks.some((t) => t.external_cost_key && !DONE.includes(t.status))) add('medio', 'presupuesto', 'Hay gastos previstos y el proyecto no tiene presupuesto')
    return out
  }

  health(p, alerts) {
    if (p.status !== 'en_curso') return 'terminado'
    if (alerts.some((a) => ['bloqueo', 'fallo'].includes(a.kind))) return 'bloqueado'
    if (alerts.some((a) => a.kind === 'retraso')) return 'retrasado'
    if (alerts.some((a) => a.kind === 'riesgo')) return 'en_riesgo'
    if (alerts.some((a) => a.kind === 'autorizacion')) return 'esperando_autorizacion'
    return 'al_dia'
  }

  progress(tasks) {
    const top = tasks.filter((t) => !t.parent_id && t.status !== 'cancelada')
    const total = top.reduce((a, t) => a + t.hours, 0) || 1
    return Math.round(top.reduce((a, t) => a + t.hours * (t.status === 'completada' ? 100 : t.progress), 0) / total)
  }

  publishProject(projectId) {
    const p = this.requireProject(projectId)
    const tasks = this.tasksOf(projectId)
    const progress = p.status === 'en_curso' ? this.progress(tasks) : 100
    const active = tasks.filter((t) => ACTIVE.includes(t.status))
    const waiting = tasks.filter((t) => t.status === 'esperando_autorizacion')
    const blocked = tasks.filter((t) => ['bloqueada', 'fallida'].includes(t.status))
    const status = p.status !== 'en_curso' ? 'completado' : active.length ? 'supervisando' : 'esperando'
    const activity = p.status !== 'en_curso' ? `${p.title}: ${PROJECT_STATUS[p.status]}` : `${p.title}: ${active.length} en marcha${waiting.length ? `, ${waiting.length} esperando autorización` : ''}${blocked.length ? `, ${blocked.length} bloqueada(s)` : ''} · ${progress}%`
    const last = this.db.prepare('select * from status_events where task_id = ? order by id desc limit 1').get(p.id)
    if (last && last.current_activity === activity && last.status === status) return
    this.publish({ status, project: p, activity, progress })
  }

  // ---------- consultas ----------
  taskView(t, sched = null) {
    const r = J(t.result_json)
    const rv = J(t.review_json)
    const s = sched?.tasks.get(t.key)
    return {
      id: t.id, projectId: t.project_id, parentId: t.parent_id, key: t.key, title: t.title, description: t.description, kind: t.kind, capability: t.capability, capabilityLabel: CAPABILITIES[t.capability],
      agent: t.agent, agentName: agentName(t.agent), agentExists: AGENTS[t.agent]?.implemented ?? false, assignReason: t.assign_reason, status: t.status, statusLabel: TASK_STATUS[t.status], priority: t.priority,
      hours: t.hours, deps: t.deps ?? J(t.deps_json, []), workType: t.work_type, requiresAuth: t.requires_auth, plannedStart: t.planned_start, plannedEnd: t.planned_end, dueDate: t.due_date,
      critical: s?.critical ?? false, slackHours: s?.slackHours ?? null, progress: t.status === 'completada' ? 100 : t.progress, attempts: t.attempts, round: t.round, blocker: t.blocker,
      overdue: !DONE.includes(t.status) && Boolean(t.due_date) && t.due_date < this.today(), result: r, review: rv, actualHours: t.actual_hours, actualCostEur: t.actual_cost_eur,
      lastUpdate: t.last_update, startedAt: t.started_at, finishedAt: t.finished_at,
    }
  }

  getTask(id) {
    const t = this.requireTask(id)
    return this.taskView({ ...t, deps: J(t.deps_json, []) }, this.schedule(this.requireProject(t.project_id)))
  }

  decisions(projectId) {
    return this.db.prepare('select * from decisions where project_id = ? order by id').all(projectId).map((d) => ({ ...d, impact: J(d.impact_json) }))
  }

  summary(p) {
    const tasks = this.tasksOf(p.id)
    const sched = this.schedule(p)
    const alerts = this.alerts(p, tasks, sched)
    const top = tasks.filter((t) => !t.parent_id)
    return {
      id: p.id, title: p.title, type: p.type, typeLabel: PROJECT_TYPES[p.type], client: p.client, status: p.status, statusLabel: PROJECT_STATUS[p.status], priority: p.priority,
      health: this.health(p, alerts), healthLabel: HEALTH[this.health(p, alerts)], progress: p.status === 'completado' ? 100 : this.progress(tasks), startDate: p.start_date, deadline: p.deadline,
      projectedEnd: p.status === 'en_curso' ? sched.projectedEnd : p.closed_at?.slice(0, 10), atRisk: p.status === 'en_curso' && sched.atRisk, budgetEur: p.budget_eur, qualityApproved: Boolean(p.quality_approved),
      tasksTotal: top.length, tasksDone: top.filter((t) => DONE.includes(t.status)).length, blocked: tasks.filter((t) => ['bloqueada', 'fallida'].includes(t.status)).length,
      waitingAuth: tasks.filter((t) => t.status === 'esperando_autorizacion').length, alerts: alerts.length, agents: [...new Set(tasks.map((t) => t.agent))],
      costs: this.costs(p), example: Boolean(p.example), planOrigin: p.plan_origin, createdAt: p.created_at, updatedAt: p.updated_at, closedAt: p.closed_at,
    }
  }

  getProject(id) {
    const p = this.requireProject(id)
    const tasks = this.tasksOf(p.id)
    const sched = this.schedule(p)
    return {
      ...this.summary(p), request: p.request, requirements: J(p.requirements_json, []), planNotes: J(p.plan_notes, []), tasks: tasks.map((t) => this.taskView(t, sched)),
      alertsList: this.alerts(p, tasks, sched), decisions: this.decisions(p.id), authorizations: this.db.prepare('select * from authorizations where project_id = ? order by created_at').all(p.id),
      history: this.db.prepare('select * from history where project_id = ? order by id desc limit 300').all(p.id), remainingHours: sched.remainingHours,
    }
  }

  listProjects({ status, q, health } = {}) {
    let rows = this.db.prepare('select * from projects order by updated_at desc limit 500').all()
    if (status) rows = rows.filter((p) => p.status === status)
    if (q) rows = rows.filter((p) => `${p.title} ${p.client ?? ''} ${p.request}`.toLowerCase().includes(String(q).toLowerCase()))
    let out = rows.map((p) => this.summary(p))
    if (health) out = out.filter((p) => p.health === health)
    return out
  }

  listTasks({ project, agent, status, open } = {}) {
    const rows = this.db.prepare('select t.*, p.title project_title, p.status project_status, p.example from tasks t join projects p on p.id = t.project_id order by t.due_date is null, t.due_date, t.seq').all()
    return rows
      .filter((t) => (!project || t.project_id === project) && (!agent || t.agent === agent) && (!status || t.status === status) && (!open || (!DONE.includes(t.status) && t.project_status === 'en_curso')))
      .map((t) => ({ ...this.taskView({ ...t, deps: J(t.deps_json, []) }), projectTitle: t.project_title, projectStatus: t.project_status, example: Boolean(t.example) }))
  }

  // Lo que JARVIS (o cada agente) tiene que hacer ahora.
  assignments({ agent } = {}) {
    return this.db.prepare("select t.* from tasks t join projects p on p.id = t.project_id where t.status in ('asignada', 'en_curso') and p.status = 'en_curso' order by t.due_date is null, t.due_date").all()
      .filter((t) => (!agent || t.agent === agent) && !this.db.prepare('select 1 from tasks where parent_id = ? limit 1').get(t.id))
      .map((t) => {
        const p = this.requireProject(t.project_id)
        const task = { ...t, deps: J(t.deps_json, []) }
        return { taskId: t.id, projectId: p.id, project: p.title, agent: t.agent, agentName: agentName(t.agent), title: t.title, status: t.status, priority: t.priority, dueDate: t.due_date, attempt: t.attempts + 1, maxAttempts: this.config.maxAttempts, instructions: this.instructions(p, task), reportTo: `POST /v1/tasks/${t.id}/report`, example: Boolean(p.example) }
      })
  }

  calendar({ from, to } = {}) {
    const start = from ?? this.today()
    const end = to ?? `${start.slice(0, 4)}-12-31`
    const items = []
    for (const p of this.db.prepare("select * from projects where status = 'en_curso'").all()) {
      if (p.deadline && p.deadline >= start && p.deadline <= end) items.push({ date: p.deadline, type: 'fecha_limite_proyecto', projectId: p.id, project: p.title, title: `Fecha límite: ${p.title}` })
      for (const t of this.tasksOf(p.id).filter((x) => !x.parent_id && !DONE.includes(x.status))) {
        if (t.planned_start && t.planned_end && t.planned_end >= start && t.planned_start <= end) items.push({ date: t.planned_start, end: t.planned_end, due: t.due_date, type: 'tarea', taskId: t.id, projectId: p.id, project: p.title, title: t.title, agent: agentName(t.agent), status: t.status, overdue: Boolean(t.due_date && t.due_date < this.today()) })
      }
    }
    return items.sort((a, b) => a.date.localeCompare(b.date))
  }

  agentsView() {
    return Object.entries(AGENTS).map(([id, a]) => {
      const tasks = this.db.prepare("select t.status, t.hours from tasks t join projects p on p.id = t.project_id where t.agent = ? and p.status = 'en_curso'").all(id)
      return { id, name: a.name, implemented: a.implemented, configured: id === SELF || id === PERSON || this.integrations.configured(id), capabilities: a.capabilities.map((c) => CAPABILITIES[c]), active: tasks.filter((t) => ACTIVE.includes(t.status)).length, pending: tasks.filter((t) => ['pendiente', 'lista', 'esperando_autorizacion'].includes(t.status)).length, blocked: tasks.filter((t) => ['bloqueada', 'fallida'].includes(t.status)).length, hoursOpen: round1(tasks.filter((t) => !DONE.includes(t.status)).reduce((s, t) => s + t.hours, 0)), maxActive: this.config.maxActivePerAgent }
    })
  }

  stats() {
    const projects = this.db.prepare('select * from projects').all().map((p) => this.summary(p))
    const tasks = this.db.prepare("select t.status from tasks t join projects p on p.id = t.project_id where p.status = 'en_curso' and t.parent_id is null").all()
    const byStatus = Object.fromEntries(Object.keys(TASK_STATUS).map((s) => [s, 0]))
    for (const t of tasks) byStatus[t.status]++
    const active = projects.filter((p) => p.status === 'en_curso')
    return {
      projectsActive: active.length, projectsDone: projects.filter((p) => p.status === 'completado').length, projectsCancelled: projects.filter((p) => p.status === 'cancelado').length,
      byHealth: Object.fromEntries(Object.keys(HEALTH).map((h) => [h, active.filter((p) => p.health === h).length])), tasksByStatus: byStatus,
      overdueTasks: this.db.prepare(`select count(*) n from tasks t join projects p on p.id = t.project_id where p.status = 'en_curso' and t.due_date < ? and t.status not in ('completada', 'cancelada')`).get(this.today()).n,
      pendingAuthorizations: this.db.prepare("select count(*) n from authorizations where status = 'pendiente'").get().n,
      estimatedCostEur: round2(active.reduce((a, p) => a + p.costs.estimatedEur, 0)), unknownCostItems: active.reduce((a, p) => a + p.costs.unknownItems, 0), actualCostEur: round2(projects.reduce((a, p) => a + p.costs.actualEur, 0)),
      exampleRatesUsed: active.some((p) => p.costs.exampleRates), modelCostUsd: this.db.prepare('select coalesce(sum(cost_usd), 0) c from model_usage').get().c,
    }
  }

  // Informe del proyecto para JARVIS.
  report(projectId) {
    const g = this.getProject(projectId)
    const review = g.tasks.find((t) => t.kind === 'revision')
    return {
      agent_id: AGENT_ID, project_id: g.id, title: g.title, type: g.type, status: g.status, health: g.health, progress: g.progress, deadline: g.deadline, projected_end: g.projectedEnd,
      quality: { approved: g.qualityApproved, rounds: review?.review?.rounds?.length ?? 0, last: review?.review?.last ?? null },
      tasks: g.tasks.filter((t) => !t.parentId).map((t) => ({ id: t.id, title: t.title, agent: t.agent, status: t.status, due_date: t.dueDate, blocker: t.blocker })),
      deliverables: g.tasks.filter((t) => t.key === 'entrega')[0]?.result?.result?.deliverables ?? [],
      alerts: g.alertsList, costs: g.costs, decisions: g.decisions.map((d) => ({ kind: d.kind, title: d.title, by: d.by, at: d.at })), example: g.example, generated_at: this.now(),
    }
  }

  exportProjects() {
    return this.db.prepare('select id from projects order by created_at').all().map((p) => this.report(p.id))
  }

  // ---------- demostración ----------
  async loadDemo(load) {
    return load(this)
  }
}

function summarize(r) {
  if (!r) return null
  if (r.files) return `${Object.keys(r.files).length} archivo(s): ${Object.keys(r.files).slice(0, 6).join(', ')}`
  const s = typeof r.result === 'string' ? r.result : JSON.stringify(r.result ?? r)
  return s.length > 200 ? `${s.slice(0, 200)}…` : s
}

function flattenCorrections(c) {
  if (!c?.byAgent) return []
  return Object.entries(c.byAgent).flatMap(([agent, list]) => list.map((i) => ({ agent, severity: i.severity, description: i.description, fix: i.fix })))
}
