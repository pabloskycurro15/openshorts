// PF QUALITY: departamento de control de calidad. Revisa el trabajo de otros agentes, detecta problemas,
// puntúa, decide y gestiona el circuito de corrección (máximo de rondas, luego decide una persona).
// Nunca modifica el trabajo original ni ejecuta acciones externas.
import crypto from 'node:crypto'
import { checksFor } from './checks/index.js'
import { InputError, WORK_TYPES, buildContext, normalizeSubmission } from './content.js'
import { compareReviews, lineDiff } from './diff.js'
import { buildPrompt, parseModelReview, wantsModel } from './modelReview.js'
import { DECISIONS, SEVERITY_EN, decide, scoreReview } from './scoring.js'

export const AGENT_ID = 'pf-quality'
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', recibiendo: 'Recibiendo trabajo', revisando: 'Revisando', esperando_correcciones: 'Esperando correcciones', completado: 'Completado', error: 'Error' }
export const CHAIN_STATUS = {
  en_revision: 'En revisión',
  pendiente_correccion: 'Pendiente de corrección',
  evidencia_insuficiente: 'Faltan datos para verificar',
  esperando_humano: 'Límite de rondas: decide una persona',
  aprobado: 'Aprobado',
  aprobado_con_notas: 'Aprobado con recomendaciones',
  aceptado_por_persona: 'Aceptado por una persona',
  cerrado_por_persona: 'Cerrado por una persona',
}
const OPEN_FOR_VERSION = ['pendiente_correccion', 'evidencia_insuficiente']
const SEV_ORDER = { critico: 0, alto: 1, medio: 2, bajo: 3 }
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export class Agent {
  constructor({ db, config, models, integrations, weights, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, models, integrations, weights, now })
    this.queue = Promise.resolve()
    this.listeners = new Set()
  }

  // Solo al arrancar el servidor (no desde la consola). Revisiones cortadas por un reinicio: quedan en error (se pueden repetir).
  recoverInterrupted() {
    const cut = this.db.prepare("select id, chain_id from reviews where status in ('pendiente', 'revisando')").all()
    for (const r of cut) {
      this.db.prepare("update reviews set status = 'error', error = 'Interrumpida por un reinicio del servidor', finished_at = ? where id = ?").run(this.now(), r.id)
      this.db.prepare("update chains set status = 'pendiente_correccion', updated_at = ? where id = ? and status = 'en_revision'").run(this.now(), r.chain_id)
    }
  }

  // ---------- registro y estado (JARVIS HQ) ----------
  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 500))
  }

  logs(limit = 300) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(limit)
  }

  publish({ status, taskId = null, activity, progress = 0, startedAt = null }) {
    const ev = { agent_id: AGENT_ID, task_id: taskId, status, current_activity: activity, progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: startedAt, updated_at: this.now() }
    const r = this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)')
      .run(ev.agent_id, ev.task_id, ev.status, ev.current_activity, ev.progress, ev.started_at, ev.updated_at)
    ev.id = Number(r.lastInsertRowid)
    for (const l of this.listeners) l(ev)
    return ev
  }

  statusEvents({ sinceId = 0, limit = 200 } = {}) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, limit)
  }

  currentStatus() {
    const last = this.db.prepare('select * from status_events order by id desc limit 1').get()
    return last ?? { agent_id: AGENT_ID, task_id: null, status: 'disponible', current_activity: 'Sin revisiones', progress: 0, started_at: null, updated_at: this.now() }
  }

  // ---------- persona que decide al llegar al límite de rondas ----------
  setAuthorizer(name, passphrase) {
    if (typeof name !== 'string' || !name.trim()) throw new TaskError(400, 'Falta el nombre')
    if (typeof passphrase !== 'string' || passphrase.length < 10) throw new TaskError(400, 'La clave debe tener al menos 10 caracteres')
    const salt = crypto.randomBytes(16).toString('hex')
    const hash = crypto.scryptSync(passphrase, salt, 32).toString('hex')
    this.db.prepare('insert into authorizer (id, name, salt, hash, created_at) values (1, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, salt = excluded.salt, hash = excluded.hash, created_at = excluded.created_at').run(name.trim().slice(0, 80), salt, hash, this.now())
    this.log(null, 'info', `Responsable de decisiones configurado: ${name.trim()}`)
  }

  authorizer() {
    const a = this.db.prepare('select name, created_at from authorizer where id = 1').get()
    return { configured: Boolean(a), name: a?.name ?? null, since: a?.created_at ?? null }
  }

  verifyAuthorizer(passphrase) {
    const a = this.db.prepare('select * from authorizer where id = 1').get()
    if (!a) throw new TaskError(409, 'No hay responsable configurado (npm run autorizador en el servidor)')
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

  // Rondas gastadas: una revisión que falló por un error técnico (agente caído, reinicio) no cuenta.
  completedRounds(chainId) {
    return this.db.prepare("select count(*) n from reviews where chain_id = ? and status = 'completada'").get(chainId).n
  }

  // ---------- recepción de trabajos ----------
  requireChain(id) {
    const c = this.db.prepare('select * from chains where id = ?').get(id)
    if (!c) throw new TaskError(404, 'Trabajo (chainId) no encontrado')
    return c
  }

  requireReview(id) {
    const r = this.db.prepare('select * from reviews where id = ?').get(id)
    if (!r) throw new TaskError(404, 'Revisión no encontrada')
    return r
  }

  // Interfaz común para cualquier agente: encargo original + resultado (o referencia para obtenerlo).
  // Para una nueva versión de un trabajo ya revisado basta con chainId + result.
  submit(body, requestedBy = 'api') {
    if (!body || typeof body !== 'object') throw new TaskError(400, 'Cuerpo no válido')
    let chain = null
    let input = { ...body }
    if (body.chainId) {
      chain = this.requireChain(String(body.chainId))
      const rounds = chain.max_rounds + chain.extra_rounds
      const done = this.completedRounds(chain.id)
      if (chain.status === 'esperando_humano') throw new TaskError(409, `Se alcanzó el límite de ${rounds} ronda(s). Hace falta que una persona decida (ronda extra, aceptar o cerrar).`)
      if (chain.status === 'en_revision') throw new TaskError(409, 'La versión anterior todavía se está revisando')
      if (!OPEN_FOR_VERSION.includes(chain.status)) throw new TaskError(409, `Este trabajo está cerrado (${CHAIN_STATUS[chain.status]}): no admite nuevas versiones`)
      if (done >= rounds) throw new TaskError(409, `Límite de ${rounds} ronda(s) alcanzado`)
      const orig = JSON.parse(chain.request_json)
      input = { ...orig, ...body, request: body.request ?? orig.request, workType: chain.work_type, sourceAgent: chain.source_agent, project: chain.project, example: body.example || Boolean(chain.example) }
    }
    const fetchFrom = input.sourceTaskId && (input.result === undefined || input.result === null) && !input.files
    const agentName = input.sourceAgent ?? input.source_agent
    if (fetchFrom && !(input.workType ?? input.work_type)) input.workType = { 'pf-commerce': 'investigacion', 'pf-contact-researcher': 'investigacion', 'pf-email-writer': 'email' }[agentName] ?? 'generico'
    let sub
    try {
      sub = normalizeSubmission(fetchFrom ? { ...input, result: '(pendiente de obtener)', request: input.request ?? { text: '(se obtendrá del agente)' } } : input, { maxBytes: this.config.maxResultBytes })
    } catch (e) {
      if (e instanceof InputError) throw new TaskError(400, e.message)
      throw e
    }
    const depth = ['basica', 'estandar', 'profunda'].includes(input.depth) ? input.depth : this.config.models.depth
    const now = this.now()
    if (!chain) {
      const id = `chn_${crypto.randomUUID()}`
      const title = sub.title ?? (input.request ? String(sub.request.text || sub.request.requirements[0]?.text || '').slice(0, 90) : `${input.sourceAgent} · ${input.sourceTaskId}`)
      this.db.prepare('insert into chains (id, title, project, source_agent, work_type, status, max_rounds, example, request_json, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, title || 'Trabajo sin título', sub.project, sub.sourceAgent, sub.workType, 'en_revision', this.config.maxRounds, sub.example ? 1 : 0, JSON.stringify({ request: input.request ?? null, meta: sub.meta, title: sub.title }), now, now)
      chain = this.requireChain(id)
    } else {
      this.db.prepare("update chains set status = 'en_revision', updated_at = ? where id = ?").run(now, chain.id)
    }
    const version = this.db.prepare('select coalesce(max(version), 0) + 1 v from reviews where chain_id = ?').get(chain.id).v
    const id = `rev_${crypto.randomUUID()}`
    const stored = fetchFrom ? { ...sub, result: null, request: input.request ? sub.request : null } : sub
    this.db.prepare('insert into reviews (id, chain_id, version, status, source_task_id, submission_json, depth, requested_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, chain.id, version, 'pendiente', input.sourceTaskId ? String(input.sourceTaskId).slice(0, 120) : null, JSON.stringify(stored), depth, String(requestedBy).slice(0, 80), now)
    this.log(id, 'info', `Recibido v${version} de «${chain.title}» (${sub.sourceAgent}, ${WORK_TYPES[sub.workType]}) de ${requestedBy}`)
    this.publish({ status: 'recibiendo', taskId: id, activity: `Recibido: ${chain.title} (v${version})`, progress: 0 })
    this.queue = this.queue.then(() => this.runReview(id)).catch(() => {})
    return this.reviewSummary(this.requireReview(id))
  }

  retry(id) {
    const r = this.requireReview(id)
    if (r.status !== 'error') throw new TaskError(409, 'Solo se puede repetir una revisión con error')
    if (r.attempts >= 1 + this.config.retries) throw new TaskError(409, `Ya se ha intentado ${r.attempts} veces`)
    this.db.prepare("update reviews set status = 'pendiente', error = null where id = ?").run(id)
    this.db.prepare("update chains set status = 'en_revision', updated_at = ? where id = ?").run(this.now(), r.chain_id)
    this.queue = this.queue.then(() => this.runReview(id)).catch(() => {})
    return this.reviewSummary(this.requireReview(id))
  }

  idle() {
    return this.queue
  }

  // ---------- revisión ----------
  async runReview(id) {
    const row = this.requireReview(id)
    const chain = this.requireChain(row.chain_id)
    const startedAt = this.now()
    this.db.prepare("update reviews set status = 'revisando', started_at = ?, attempts = attempts + 1 where id = ?").run(startedAt, id)
    let sub = JSON.parse(row.submission_json)
    let done = 0
    let total = 3
    const step = (activity, status = 'revisando') => {
      done++
      const progress = Math.min(99, (done * 100) / total)
      this.db.prepare('update reviews set progress = ?, current = ? where id = ?').run(Math.round(progress), activity, id)
      this.publish({ status, taskId: id, activity, progress, startedAt })
    }
    try {
      // 1. Obtener el resultado del agente de origen, si solo llegó la referencia.
      if (sub.result === null && row.source_task_id) {
        const got = await this.integrations.fetchResult(sub.sourceAgent, row.source_task_id)
        const reqText = sub.request?.text || got.requestText
        if (!reqText && !sub.request?.requirements?.length) throw new TaskError(400, 'El agente de origen no devuelve el encargo original: envíalo en request')
        sub = normalizeSubmission({ ...sub, workType: sub.workType ?? got.workType, request: sub.request ?? { text: reqText }, result: got.result, meta: { ...(got.meta ?? {}), ...sub.meta }, example: sub.example || got.example }, { maxBytes: this.config.maxResultBytes })
        this.db.prepare('update reviews set submission_json = ? where id = ?').run(JSON.stringify(sub), id)
      }
      const ctx = buildContext(sub)
      const checks = checksFor(sub.workType)
      const modelPlanned = row.depth === 'basica' ? 0 : this.models.status().models.some((m) => m.available) ? (row.depth === 'profunda' ? 2 : 1) : 0
      total = 1 + checks.length + modelPlanned + 2
      step(`Preparando ${checks.length} comprobaciones (${WORK_TYPES[sub.workType]})`, 'recibiendo')

      // 2. Comprobaciones automáticas (sin coste).
      const results = []
      const issues = []
      let requirements = []
      let constraints = []
      for (const c of checks) {
        let r
        try {
          r = c.run(ctx)
        } catch (e) {
          r = { status: 'no_verificable', detail: `La comprobación falló: ${e.message}`, issues: [] }
          this.log(id, 'error', `Comprobación ${c.id}: ${e.message}`)
        }
        results.push({ id: c.id, label: c.label, criterion: c.criterion, status: r.status, detail: r.detail, note: r.note ?? null, method: 'automática' })
        for (const i of r.issues) issues.push({ ...i, check: c.id, criterion: c.criterion, origin: 'automática', responsible: i.responsible ?? sub.sourceAgent })
        if (r.requirements) requirements = r.requirements
        if (r.constraints) constraints = r.constraints
        step(`Comprobación ${results.length}/${checks.length}: ${c.label}`)
      }

      // 3. Modelo de IA (solo si hace falta, hay modelo disponible y presupuesto).
      const model = { planned: modelPlanned, used: [], tried: [], discarded: 0, criteria: [] }
      const pendingChecks = () => results.filter((r) => r.status === 'no_verificable')
      if (modelPlanned) {
        const pre = scoreReview({ type: sub.workType, weights: this.weights, checks: results, issues })
        const need = wantsModel(row.depth, { pendingChecks: pendingChecks().length, pendingRequirements: requirements.filter((r) => r.status === 'no_verificable').length, unevaluated: pre.unevaluated.length })
        const roles = need ? (row.depth === 'profunda' ? ['revision_compleja', 'segunda_opinion'] : [ctx.text.length > 8000 || ['app', 'web', 'automatizacion'].includes(sub.workType) ? 'revision_compleja' : 'revision_general']) : []
        for (const role of roles) {
          const { system, prompt } = buildPrompt(ctx, { requirements, issues })
          const out = await this.models.run({ role, system, prompt, maxTokens: 1500, taskId: id })
          model.tried.push(...out.tried.map((t) => ({ role, ...t })))
          if (out.text) {
            const origin = `modelo:${out.modelId}`
            const parsed = parseModelReview(out.text, ctx, requirements, origin)
            model.used.push({ role, modelId: out.modelId, issues: parsed.issues.length, invalid: parsed.invalid })
            model.discarded += parsed.discarded
            const known = new Set(issues.map((i) => i.evidence))
            for (const i of parsed.issues) if (!known.has(i.evidence)) issues.push({ ...i, check: 'modelo', responsible: sub.sourceAgent })
            for (const u of parsed.requirementUpdates) Object.assign(requirements.find((r) => r.index === u.index), u)
            model.criteria.push(...parsed.criteria.filter((c) => !model.criteria.some((x) => x.criterion === c.criterion)))
          }
          step(out.text ? `Revisión con ${out.modelId} (${role.replace('_', ' ')})` : 'Ningún modelo disponible dentro del presupuesto: se mantienen las comprobaciones automáticas')
        }
        for (let k = roles.length; k < modelPlanned; k++) step(need ? 'Segunda opinión no necesaria' : 'Las comprobaciones automáticas bastan: no se usa ningún modelo')
        if (model.used.length) for (const r of results) if (r.status === 'no_verificable' && model.criteria.some((c) => c.criterion === r.criterion)) r.note = `${r.note ? `${r.note} ` : ''}Valorado también por el modelo.`
      }

      // 4. Puntuación y decisión.
      issues.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity])
      issues.forEach((i, k) => (i.id = `Q${k + 1}`))
      const sc = scoreReview({ type: sub.workType, weights: this.weights, checks: results, issues, modelCriteria: model.criteria })
      const pend = pendingChecks().map((r) => `${r.label}: ${r.detail}`)
      const dec = decide({ score: sc.score, coverage: sc.coverage, issues, requirements, pendingChecks: pend, approveMin: this.config.approveMin, minCoverage: this.config.minCoverage })
      step(`Decisión: ${DECISIONS[dec.decision]}${sc.score !== null ? ` (${sc.score}/100)` : ''}`)

      // 5. Comparación con la versión anterior y circuito de corrección.
      const prevRow = this.db.prepare("select * from reviews where chain_id = ? and version < ? and status = 'completada' order by version desc limit 1").get(chain.id, row.version)
      let comparison = null
      if (prevRow) {
        const prev = JSON.parse(prevRow.result_json)
        comparison = compareReviews({ ...prev, version: prevRow.version }, { issues, requirements, score: sc.score })
        const prevSub = JSON.parse(prevRow.submission_json)
        comparison.text = lineDiff(rawText(prevSub), rawText(sub))
        const persisting = new Set(comparison.persisting.map((i) => i.description))
        for (const i of issues) i.status = persisting.has(i.description) ? 'persistente' : 'nuevo'
      }
      const rounds = chain.max_rounds + chain.extra_rounds
      const approved = ['APPROVED', 'APPROVED_WITH_NOTES'].includes(dec.decision)
      const used = this.completedRounds(chain.id) + 1
      const limit = !approved && used >= rounds
      const requiresHuman = limit || dec.decision === 'INSUFFICIENT_EVIDENCE' || issues.some((i) => i.check === 'credenciales' || (i.severity === 'critico' && i.origin !== 'automática'))
      const chainStatus = dec.decision === 'APPROVED' ? 'aprobado' : dec.decision === 'APPROVED_WITH_NOTES' ? 'aprobado_con_notas' : limit ? 'esperando_humano' : dec.decision === 'INSUFFICIENT_EVIDENCE' ? 'evidencia_insuficiente' : 'pendiente_correccion'
      if (limit) dec.reasons.push(`Se han agotado las ${rounds} ronda(s) de corrección: el ciclo se detiene y decide una persona`)
      const usage = this.models.taskUsage(id)
      const out = {
        version: row.version, workType: sub.workType, sourceAgent: sub.sourceAgent, score: sc.score, coverage: sc.coverage, criteria: sc.criteria, unevaluated: sc.unevaluated,
        decision: dec.decision, decisionLabel: DECISIONS[dec.decision], reasons: dec.reasons, requirementsMet: dec.requirementsMet, requiresHuman,
        issues, requirements, constraints, checks: results, pending: pend, comparison, roundsUsed: used, roundsMax: rounds,
        model: { ...model, calls: usage.calls, costUsd: usage.cost }, context: { format: ctx.format, chars: ctx.text.length, items: ctx.items?.length ?? null, files: Object.keys(ctx.files).length },
        example: Boolean(sub.example),
      }
      const now = this.now()
      this.db.prepare("update reviews set status = 'completada', decision = ?, score = ?, requirements_met = ?, requires_human = ?, result_json = ?, progress = 100, current = ?, finished_at = ? where id = ?")
        .run(dec.decision, sc.score, dec.requirementsMet === null ? null : dec.requirementsMet ? 1 : 0, requiresHuman ? 1 : 0, JSON.stringify(out), 'Informe listo', now, id)
      this.db.prepare('update chains set status = ?, updated_at = ? where id = ?').run(chainStatus, now, chain.id)
      const summary = `${chain.title} v${row.version}: ${DECISIONS[dec.decision]}${sc.score !== null ? ` · ${sc.score}/100` : ''} · ${issues.length} problema(s)`
      this.log(id, 'info', summary)
      this.publish({ status: approved ? 'completado' : 'esperando_correcciones', taskId: id, activity: limit ? `${summary} · límite de rondas: decide una persona` : approved ? summary : `${summary} · esperando nueva versión`, progress: 100, startedAt })
      try {
        if (await this.integrations.notifyJarvis({ agent: AGENT_ID, reviewId: id, chainId: chain.id, report: this.reportJson(id) })) this.log(id, 'info', 'Informe enviado a JARVIS')
      } catch (e) {
        this.log(id, 'error', `No se pudo avisar a JARVIS: ${e.message}`)
      }
    } catch (e) {
      const message = e instanceof TaskError || e instanceof InputError || e.name === 'IntegrationError' ? e.message : 'Error interno al revisar'
      if (!(e instanceof TaskError || e instanceof InputError || e.name === 'IntegrationError')) this.log(id, 'error', `${e.name}: ${e.message}`)
      this.db.prepare("update reviews set status = 'error', error = ?, finished_at = ? where id = ?").run(message, this.now(), id)
      this.db.prepare("update chains set status = 'pendiente_correccion', updated_at = ? where id = ?").run(this.now(), chain.id)
      this.log(id, 'error', message)
      this.publish({ status: 'error', taskId: id, activity: `Error: ${message}`, progress: this.requireReview(id).progress, startedAt })
    }
  }

  // ---------- decisión humana al llegar al límite ----------
  humanDecision(chainId, { action, passphrase, note }) {
    const c = this.requireChain(chainId)
    if (!['ronda_extra', 'aceptar', 'cerrar'].includes(action)) throw new TaskError(400, 'action debe ser ronda_extra, aceptar o cerrar')
    if (action === 'ronda_extra' && c.status !== 'esperando_humano') throw new TaskError(409, 'Solo se concede una ronda extra cuando se ha alcanzado el límite')
    if (['aprobado', 'aceptado_por_persona', 'cerrado_por_persona'].includes(c.status)) throw new TaskError(409, `El trabajo ya está ${CHAIN_STATUS[c.status].toLowerCase()}`)
    if (c.status === 'en_revision') throw new TaskError(409, 'Espera a que termine la revisión en curso')
    const name = this.verifyAuthorizer(passphrase)
    const human = [...JSON.parse(c.human_json ?? '[]'), { action, by: name, note: note ? String(note).slice(0, 500) : null, at: this.now() }]
    const status = action === 'ronda_extra' ? 'pendiente_correccion' : action === 'aceptar' ? 'aceptado_por_persona' : 'cerrado_por_persona'
    this.db.prepare('update chains set status = ?, extra_rounds = extra_rounds + ?, human_json = ?, updated_at = ? where id = ?').run(status, action === 'ronda_extra' ? 1 : 0, JSON.stringify(human), this.now(), chainId)
    this.log(null, 'info', `${name}: ${action} en «${c.title}»${note ? ` (${note})` : ''}`)
    this.publish({ status: action === 'ronda_extra' ? 'esperando_correcciones' : 'completado', activity: `${name}: ${{ ronda_extra: 'concede una ronda extra', aceptar: 'acepta el trabajo', cerrar: 'cierra el trabajo' }[action]} · ${c.title}`, progress: 100 })
    return this.getChain(chainId)
  }

  // ---------- consultas ----------
  reviewSummary(r) {
    const c = this.requireChain(r.chain_id)
    return {
      id: r.id, chainId: c.id, title: c.title, project: c.project, sourceAgent: c.source_agent, workType: c.work_type, workTypeLabel: WORK_TYPES[c.work_type], version: r.version, status: r.status,
      progress: r.progress, current: r.current, decision: r.decision, decisionLabel: r.decision ? DECISIONS[r.decision] : null, score: r.score, requiresHumanReview: Boolean(r.requires_human),
      chainStatus: c.status, chainStatusLabel: CHAIN_STATUS[c.status], example: Boolean(c.example), error: r.error, requestedBy: r.requested_by, createdAt: r.created_at, finishedAt: r.finished_at,
    }
  }

  getReview(id) {
    const r = this.requireReview(id)
    const sub = JSON.parse(r.submission_json)
    const result = r.result_json ? JSON.parse(r.result_json) : null
    return { ...this.reviewSummary(r), depth: r.depth, sourceTaskId: r.source_task_id, attempts: r.attempts, request: sub.request, submitted: { format: result?.context.format ?? null, preview: previewOf(sub) }, review: result, logs: this.db.prepare('select at, level, message from logs where task_id = ? order by id').all(id) }
  }

  // Informe estructurado para JARVIS (y exportación JSON).
  reportJson(id) {
    const r = this.requireReview(id)
    if (r.status !== 'completada') throw new TaskError(409, r.status === 'error' ? `La revisión terminó con error: ${r.error}` : 'La revisión todavía no ha terminado')
    const c = this.requireChain(r.chain_id)
    const o = JSON.parse(r.result_json)
    return {
      agent_id: AGENT_ID, task_id: r.id, chain_id: c.id, source_agent: c.source_agent, source_task_id: r.source_task_id, project: c.project, work_type: c.work_type, title: c.title,
      review_version: r.version, rounds_max: o.roundsMax, quality_score: o.score, coverage_pct: o.coverage, decision: o.decision, decision_reasons: o.reasons,
      issues: o.issues.map((i) => ({ id: i.id, severity: SEVERITY_EN[i.severity], description: i.description, evidence: i.evidence, affected_part: i.location, recommended_fix: i.fix, responsible_agent: i.responsible, criterion: i.criterion, origin: i.origin, essential: Boolean(i.essential), status: i.status ?? 'nuevo' })),
      requirements: o.requirements.map((q) => ({ text: q.text, essential: q.essential, status: q.status, method: q.method, evidence: q.evidence })),
      requirements_met: o.requirementsMet, requires_human_review: o.requiresHuman,
      checks_performed: o.checks.filter((k) => ['superada', 'fallida'].includes(k.status)).map((k) => ({ check: k.label, result: k.status, detail: k.detail })),
      checks_pending: o.checks.filter((k) => k.status === 'no_verificable').map((k) => ({ check: k.label, reason: k.detail })),
      criteria: o.criteria.map((k) => ({ criterion: k.label, weight: k.weight, score: k.score, evaluated: k.evaluated })),
      comparison_with_previous: o.comparison ? { from_version: o.comparison.fromVersion, score_delta: o.comparison.scoreDelta, resolved: o.comparison.resolved.length, new: o.comparison.new.length, persisting: o.comparison.persisting.length } : null,
      model_usage: { calls: o.model.calls, cost_usd: Number(o.model.costUsd.toFixed(6)), models: o.model.used.map((u) => u.modelId) },
      example: o.example, generated_at: r.finished_at,
    }
  }

  // Informe legible.
  reportText(id) {
    const j = this.reportJson(id)
    const r = JSON.parse(this.requireReview(id).result_json)
    const L = []
    L.push(`INFORME DE CALIDAD · PF QUALITY${j.example ? ' · DATOS FICTICIOS DE DEMOSTRACIÓN' : ''}`)
    L.push(`${j.title}`, `Agente: ${j.source_agent} · Tipo: ${WORK_TYPES[j.work_type]} · Versión ${j.review_version} de un máximo de ${j.rounds_max}`)
    L.push('', `DECISIÓN: ${DECISIONS[j.decision]} (${j.decision})`, `Puntuación: ${j.quality_score ?? 'sin puntuación'}${j.quality_score !== null ? '/100' : ''} · criterios evaluados: ${j.coverage_pct}% del peso`)
    for (const x of j.decision_reasons) L.push(`  - ${x}`)
    if (j.requires_human_review) L.push('  ⚠ Requiere revisión de una persona')
    L.push('', `PROBLEMAS (${j.issues.length})`)
    for (const i of r.issues) L.push(`  [${i.severity.toUpperCase()}] ${i.description}`, `      Evidencia: ${i.evidence}`, `      Parte: ${i.location} · Corrige: ${i.responsible}`, `      Corrección: ${i.fix}`)
    if (!j.issues.length) L.push('  Ninguno')
    L.push('', `REQUISITOS (cumplidos: ${j.requirements_met === true ? 'sí, todos verificados' : j.requirements_met === false ? 'no' : 'sin verificar del todo'})`)
    for (const q of j.requirements) L.push(`  [${q.status}] ${q.text}${q.essential ? ' (esencial)' : ''} — ${q.evidence} (${q.method})`)
    L.push('', 'COMPROBACIONES REALIZADAS')
    for (const k of j.checks_performed) L.push(`  ${k.result === 'superada' ? '✓' : '✗'} ${k.check}: ${k.detail}`)
    L.push('', 'COMPROBACIONES PENDIENTES (no se han podido verificar)')
    for (const k of j.checks_pending) L.push(`  ? ${k.check}: ${k.reason}`)
    if (!j.checks_pending.length) L.push('  Ninguna')
    L.push('', 'PUNTUACIÓN POR CRITERIO')
    for (const k of j.criteria) L.push(`  ${k.criterion} (peso ${k.weight}): ${k.evaluated ? k.score : 'sin evaluar'}`)
    if (j.comparison_with_previous) L.push('', `FRENTE A LA VERSIÓN ${j.comparison_with_previous.from_version}: ${j.comparison_with_previous.resolved} resueltos, ${j.comparison_with_previous.new} nuevos, ${j.comparison_with_previous.persisting} pendientes${j.comparison_with_previous.score_delta !== null ? ` · puntuación ${j.comparison_with_previous.score_delta >= 0 ? '+' : ''}${j.comparison_with_previous.score_delta}` : ''}`)
    L.push('', `Modelos de IA: ${j.model_usage.calls ? `${j.model_usage.calls} llamada(s), ${j.model_usage.cost_usd.toFixed(4)} USD` : 'no se usaron (solo comprobaciones automáticas)'}`)
    L.push('PF QUALITY no modifica el trabajo ni ejecuta acciones: solo revisa e informa.')
    return L.join('\n')
  }

  // Lista de correcciones agrupada por agente responsable (para que JARVIS devuelva el trabajo).
  corrections(id) {
    const r = this.requireReview(id)
    if (r.status !== 'completada') throw new TaskError(409, 'La revisión todavía no ha terminado')
    const c = this.requireChain(r.chain_id)
    const o = JSON.parse(r.result_json)
    const by = {}
    for (const i of o.issues) (by[i.responsible] ??= []).push({ id: i.id, severity: i.severity, description: i.description, fix: i.fix, part: i.location })
    const left = c.max_rounds + c.extra_rounds - this.completedRounds(c.id)
    return {
      chainId: c.id, version: r.version, decision: o.decision, byAgent: by, acceptsNewVersion: OPEN_FOR_VERSION.includes(c.status), roundsLeft: Math.max(0, left), chainStatus: c.status,
      instructions: OPEN_FOR_VERSION.includes(c.status) ? 'Envía la versión corregida a POST /v1/reviews con { chainId, result }.' : c.status === 'esperando_humano' ? 'Límite de rondas alcanzado: una persona debe decidir (POST /v1/chains/{id}/decision).' : 'El trabajo no necesita más versiones.',
    }
  }

  getChain(id) {
    const c = this.requireChain(id)
    const versions = this.db.prepare('select * from reviews where chain_id = ? order by version').all(id).map((r) => this.reviewSummary(r))
    return { id: c.id, title: c.title, project: c.project, sourceAgent: c.source_agent, workType: c.work_type, status: c.status, statusLabel: CHAIN_STATUS[c.status], maxRounds: c.max_rounds, extraRounds: c.extra_rounds, example: Boolean(c.example), human: JSON.parse(c.human_json ?? '[]'), createdAt: c.created_at, updatedAt: c.updated_at, versions }
  }

  listReviews({ agent, project, status, decision, chainStatus, q } = {}) {
    const rows = this.db.prepare('select r.* from reviews r join chains c on c.id = r.chain_id order by r.created_at desc limit 500').all()
    return rows.map((r) => this.reviewSummary(r)).filter((r) => (!agent || r.sourceAgent === agent) && (!project || r.project === project) && (!status || r.status === status) && (!decision || r.decision === decision) && (!chainStatus || r.chainStatus === chainStatus) && (!q || `${r.title} ${r.project ?? ''}`.toLowerCase().includes(String(q).toLowerCase())))
  }

  listChains() {
    return this.db.prepare('select id from chains order by updated_at desc limit 300').all().map((c) => this.getChain(c.id))
  }

  stats() {
    const reviews = this.db.prepare("select * from reviews where status = 'completada'").all()
    const chains = this.db.prepare('select status, count(*) n from chains group by status').all()
    const bySeverity = { critico: 0, alto: 0, medio: 0, bajo: 0 }
    const byAgent = {}
    const byDecision = Object.fromEntries(Object.keys(DECISIONS).map((d) => [d, 0]))
    let scoreSum = 0
    let scored = 0
    for (const r of reviews) {
      const o = JSON.parse(r.result_json)
      byDecision[r.decision]++
      for (const i of o.issues) bySeverity[i.severity]++
      const a = (byAgent[o.sourceAgent] ??= { reviews: 0, approved: 0, scoreSum: 0, scored: 0 })
      a.reviews++
      if (['APPROVED', 'APPROVED_WITH_NOTES'].includes(r.decision)) a.approved++
      if (r.score !== null) {
        a.scoreSum += r.score
        a.scored++
        scoreSum += r.score
        scored++
      }
    }
    const cs = Object.fromEntries(Object.keys(CHAIN_STATUS).map((k) => [k, 0]))
    for (const c of chains) cs[c.status] = c.n
    return {
      reviewsCompleted: reviews.length,
      reviewsPending: this.db.prepare("select count(*) n from reviews where status in ('pendiente', 'revisando')").get().n,
      reviewsError: this.db.prepare("select count(*) n from reviews where status = 'error'").get().n,
      chainsByStatus: cs, byDecision, bySeverity, avgScore: scored ? Math.round(scoreSum / scored) : null,
      byAgent: Object.entries(byAgent).map(([agent, a]) => ({ agent, reviews: a.reviews, approved: a.approved, avgScore: a.scored ? Math.round(a.scoreSum / a.scored) : null })),
      modelCostUsd: this.db.prepare('select coalesce(sum(cost_usd), 0) c from model_usage').get().c,
      projects: this.db.prepare('select distinct project from chains where project is not null order by project').all().map((p) => p.project),
      agents: this.db.prepare('select distinct source_agent a from chains order by a').all().map((p) => p.a),
    }
  }

  // Carga los ejemplos FICTICIOS A–E y ejecuta sus revisiones (y correcciones) de verdad.
  async loadDemo(examples) {
    const out = []
    for (const ex of examples) {
      let chainId = null
      for (const [k, v] of ex.versions.entries()) {
        const body = k === 0 ? { ...v, title: ex.title, project: ex.project, sourceAgent: ex.sourceAgent, workType: ex.workType, example: true, depth: 'basica' } : { ...v, chainId, depth: 'basica' }
        const r = this.submit(body, 'demo')
        chainId = r.chainId
        await this.idle()
        if (this.requireReview(r.id).status !== 'completada') break
        const st = this.requireChain(chainId).status
        if (!['pendiente_correccion', 'evidencia_insuficiente'].includes(st)) break
      }
      out.push(this.getChain(chainId))
    }
    return out
  }

  exportRows() {
    return this.db.prepare("select id from reviews where status = 'completada' order by created_at").all().map(({ id }) => this.reportJson(id))
  }
}

// Contenido tal como se entregó (con sus saltos de línea), para comparar versiones línea a línea.
function rawText(sub) {
  const parts = []
  if (sub.result !== null && sub.result !== undefined) parts.push(typeof sub.result === 'string' ? sub.result : JSON.stringify(sub.result, null, 2))
  for (const [p, c] of Object.entries(sub.files ?? {}).sort(([a], [b]) => a.localeCompare(b))) parts.push(`=== ${p} ===\n${c}`)
  return parts.join('\n')
}

function previewOf(sub) {
  const files = Object.entries(sub.files ?? {})
  if ((sub.result === null || sub.result === undefined) && !files.length) return null
  const s = sub.result !== null && sub.result !== undefined
    ? (typeof sub.result === 'string' ? sub.result : JSON.stringify(sub.result, null, 2))
    : files.map(([p, c]) => `=== ${p} (${String(c).length} caracteres) ===\n${String(c).slice(0, 1500)}`).join('\n\n')
  return s.length > 6000 ? `${s.slice(0, 6000)}\n[…]` : s
}
