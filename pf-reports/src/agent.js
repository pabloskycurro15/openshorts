// Núcleo de PF REPORTS: resultados, proyectos unificados, plantillas, informes con versiones, aprobación y eventos.
// No publica ni envía: un informe aprobado queda disponible para que JARVIS lo recoja; el envío lo decide otra parte.
import crypto from 'node:crypto'
import { buildReport, findContradictions, findGaps } from './build.js'
import { tx } from './db.js'
import { KNOWN_AGENTS, agentName } from './integrations/agents.js'
import { htmlToPdf, pdfStatus } from './pdf.js'
import { toCsvReport, toHtml, toMarkdown } from './render.js'
import { TaskError, parseResult, rowResult } from './results.js'
import { BUILTIN_TEMPLATES, REPORT_TYPES, parseTemplate, rowTemplate } from './templates.js'
import { DATE, jaccard, localDate, norm, weekOf } from './text.js'

export { TaskError }
export const AGENT_ID = 'pf-reports'
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', sincronizando: 'Leyendo resultados de los agentes', generando: 'Generando informe', esperando_aprobacion: 'Esperando aprobación humana', completado: 'Completado', error: 'Error' }
export const REPORT_STATUS = { borrador: 'Borrador', pendiente_aprobacion: 'Pendiente de aprobación', aprobado: 'Aprobado', rechazado: 'Rechazado', archivado: 'Archivado' }
export const TASK_TYPES = { generar_informe: 'Generar un informe', sincronizar: 'Leer resultados de los agentes', sincronizar_y_generar: 'Leer resultados y generar un informe' }
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000

const uid = (p) => `${p}_${crypto.randomUUID()}`
const sha = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex')
const rowProject = (p) => ({ id: p.id, name: p.name, example: Boolean(p.example), createdAt: p.created_at, updatedAt: p.updated_at })

export class Agent {
  constructor({ db, config, integrations, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, integrations, now })
    this.listeners = new Set()
    this.background = new Set()
    this.seedTemplates()
  }

  log(taskId, level, message) {
    this.db.prepare('insert into logs (at, task_id, level, message) values (?, ?, ?, ?)').run(this.now(), taskId, level, String(message).slice(0, 1000))
  }

  logs(limit = 300) {
    return this.db.prepare('select * from logs order by id desc limit ?').all(limit)
  }

  today() {
    return localDate(this.now(), this.config.timezone)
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

  // ---------- persona responsable (aprueba los informes) ----------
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

  // ---------- proyectos unificados ----------
  // Orden: 1) misma referencia del mismo agente; 2) referencia de PF PROJECT MANAGER que guarda otro agente;
  // 3) mismo nombre normalizado; 4) si el resultado trae referencia propia, proyecto nuevo (avisando de nombres parecidos);
  // sin referencia y sin coincidencia exacta, queda sin proyecto para que una persona lo asigne.
  linkProject(agent, project, example) {
    if (!project) return { projectId: null, method: null, notes: [] }
    const byRef = (a, ref) => (ref ? this.db.prepare('select project_id from project_aliases where agent = ? and ref = ?').get(a, ref)?.project_id : null)
    const addAlias = (pid, method) => {
      if (project.ref) this.db.prepare('insert into project_aliases (project_id, agent, ref, name, method, created_at) values (?, ?, ?, ?, ?, ?) on conflict do nothing').run(pid, agent, project.ref, project.name, method, this.now())
      else if (project.name && !this.db.prepare('select 1 from project_aliases where project_id = ? and agent = ? and name = ?').get(pid, agent, project.name)) this.db.prepare('insert into project_aliases (project_id, agent, ref, name, method, created_at) values (?, ?, null, ?, ?, ?)').run(pid, agent, project.name, method, this.now())
    }
    let pid = byRef(agent, project.ref)
    if (pid) {
      if (project.name) this.db.prepare('update project_aliases set name = ? where agent = ? and ref = ?').run(project.name, agent, project.ref)
      return { projectId: pid, method: 'referencia', notes: [] }
    }
    pid = byRef('pf-project-manager', project.pmRef)
    if (pid) {
      addAlias(pid, 'referencia_pm')
      return { projectId: pid, method: 'referencia_pm', notes: [] }
    }
    if (project.name) {
      const key = norm(project.name)
      const hit = this.db.prepare('select id from projects where norm_key = ?').get(key)
      const aliasHit = hit ? null : this.db.prepare('select project_id, name from project_aliases where name is not null').all().find((a) => norm(a.name) === key)
      const found = hit?.id ?? aliasHit?.project_id
      // Dos proyectos distintos de PF PROJECT MANAGER con el mismo nombre no son el mismo: se crea otro y se avisa.
      const other = found && agent === 'pf-project-manager' && project.ref && this.db.prepare('select 1 from project_aliases where project_id = ? and agent = ? and ref is not null and ref != ?').get(found, agent, project.ref)
      if (found && !other) {
        addAlias(found, 'nombre')
        return { projectId: found, method: 'nombre', notes: [] }
      }
    }
    if (!project.ref || !project.name) return { projectId: null, method: null, notes: [] }
    const id = uid('prj')
    this.db.prepare('insert into projects (id, name, norm_key, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?)').run(id, project.name, norm(project.name), example ? 1 : 0, this.now(), this.now())
    addAlias(id, 'nuevo')
    const similar = this.db.prepare('select id, name from projects where id != ?').all(id).filter((p) => jaccard(p.name, project.name) >= 0.6)
    return { projectId: id, method: 'nuevo', notes: similar.map((p) => `Posible duplicado del proyecto «${p.name}». Si es el mismo, únelos (POST /v1/projects/{id}/merge).`) }
  }

  listProjects() {
    return this.db.prepare('select * from projects order by updated_at desc').all().map((p) => {
      const rs = this.db.prepare('select source_agent, produced_at, example from results where project_id = ? and superseded_by is null').all(p.id)
      return { ...rowProject(p), agents: [...new Set(rs.map((r) => r.source_agent))].map((a) => ({ id: a, name: agentName(a) })), results: rs.length, lastAt: rs.map((r) => r.produced_at).sort().at(-1) ?? null, aliases: this.aliases(p.id) }
    })
  }

  aliases(projectId) {
    return this.db.prepare('select agent, ref, name, method, created_at from project_aliases where project_id = ? order by created_at').all(projectId).map((a) => ({ agent: a.agent, agentName: agentName(a.agent), ref: a.ref, name: a.name, method: a.method, at: a.created_at }))
  }

  requireProject(id) {
    const p = this.db.prepare('select * from projects where id = ?').get(String(id ?? ''))
    if (!p) throw new TaskError(404, 'Proyecto no encontrado')
    return p
  }

  getProject(id) {
    const p = this.requireProject(id)
    const results = this.currentResults({ projectId: p.id })
    return { ...rowProject(p), aliases: this.aliases(p.id), results, checks: this.projectChecks(p.id, results), reports: this.listReports({ project: p.id }) }
  }

  projectChecks(projectId, results = this.currentResults({ projectId })) {
    const tpl = rowTemplate(this.requireTemplate('tpl_proyecto'))
    return { contradictions: findContradictions(results), ...findGaps(results, { expectedAgents: tpl.options.expectedAgents, keyFacts: tpl.options.keyFacts, now: this.now(), staleDays: this.config.staleDays, scopeLabel: 'para este proyecto' }) }
  }

  renameProject(id, name) {
    this.requireProject(id)
    const n = String(name ?? '').trim().slice(0, 160)
    if (n.length < 2) throw new TaskError(400, 'Falta el nombre')
    this.db.prepare('update projects set name = ?, norm_key = ?, updated_at = ? where id = ?').run(n, norm(n), this.now(), id)
    return this.getProject(id)
  }

  // Une dos proyectos que resultaron ser el mismo: resultados, alias e informes pasan al de destino.
  mergeProjects(id, into, by) {
    if (id === into) throw new TaskError(400, 'No se puede unir un proyecto consigo mismo')
    const a = this.requireProject(id)
    const b = this.requireProject(into)
    tx(this.db, () => {
      this.db.prepare('update results set project_id = ?, link_method = ? where project_id = ?').run(b.id, 'unido_por_persona', a.id)
      // Las referencias pasan al destino: así los próximos resultados de ese agente siguen llegando al proyecto unido.
      this.db.prepare("update project_aliases set project_id = ?, name = coalesce(name, ?), method = 'unido_por_persona' where project_id = ?").run(b.id, a.name, a.id)
      this.db.prepare('update reports set project_id = ? where project_id = ?').run(b.id, a.id)
      this.db.prepare('delete from projects where id = ?').run(a.id)
      this.db.prepare('update projects set updated_at = ? where id = ?').run(this.now(), b.id)
    })
    this.log(null, 'info', `Proyecto «${a.name}» unido a «${b.name}» (${by})`)
    return this.getProject(b.id)
  }

  // ---------- resultados ----------
  ingest(body, { origin = 'push', by = 'api' } = {}) {
    const r = parseResult(body, { now: this.now() })
    const hash = sha({ ...r, masked: undefined })
    return tx(this.db, () => {
      const same = this.db.prepare('select * from results where source_agent = ? and kind = ? and external_ref = ? and data_hash = ? and superseded_by is null').get(r.sourceAgent, r.kind, r.externalRef, hash)
      if (same) return { status: 'sin_cambios', result: rowResult(same), notes: [] }
      const link = this.linkProject(r.sourceAgent, r.project, r.example)
      const id = uid('res')
      const prev = this.db.prepare('select id, produced_at from results where source_agent = ? and kind = ? and external_ref = ? and superseded_by is null').all(r.sourceAgent, r.kind, r.externalRef)
      const newest = prev.every((p) => p.produced_at <= r.producedAt)
      this.db.prepare(`insert into results (id, source_agent, kind, origin, external_ref, scope, project_id, project_hint, link_method, title, produced_at, received_at, period_start, period_end,
        facts_json, items_json, tables_json, series_json, sources_json, notes_json, data_hash, masked, example, superseded_by, requested_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, r.sourceAgent, r.kind, origin, r.externalRef, r.scope, link.projectId, r.project?.name ?? r.project?.ref ?? null, link.method, r.title, r.producedAt, this.now(), r.period?.from ?? null, r.period?.to ?? null,
          JSON.stringify(r.facts), JSON.stringify(r.items), JSON.stringify(r.tables), JSON.stringify(r.series), JSON.stringify(r.sources), JSON.stringify([...r.notes, ...link.notes]), hash, r.masked, r.example ? 1 : 0,
          newest ? null : prev.sort((a, b) => b.produced_at.localeCompare(a.produced_at))[0].id, String(by).slice(0, 80))
      if (newest) for (const p of prev) this.db.prepare('update results set superseded_by = ? where id = ?').run(id, p.id)
      if (link.projectId) this.db.prepare('update projects set updated_at = ? where id = ?').run(this.now(), link.projectId)
      const notes = [...link.notes]
      if (r.masked) notes.push(`Se ocultaron ${r.masked} dato(s) personales: los informes no los necesitan.`)
      if (!newest) notes.push('Ya había una versión más reciente de este resultado: se guarda como historial.')
      if (r.project && !link.projectId) notes.push(`Sin proyecto asignado: no hay ninguno llamado «${r.project.name ?? r.project.ref}». Asígnalo en el panel o con POST /v1/results/{id}/project.`)
      this.log(null, 'info', `Resultado ${prev.length ? 'actualizado' : 'nuevo'} de ${agentName(r.sourceAgent)}: ${r.title} (${origin})`)
      return { status: prev.length ? 'actualizado' : 'nuevo', result: this.getResult(id), notes }
    })
  }

  getResult(id) {
    const r = this.db.prepare('select * from results where id = ?').get(String(id ?? ''))
    if (!r) throw new TaskError(404, 'Resultado no encontrado')
    return rowResult(r)
  }

  currentResults({ projectId, agent, scope } = {}) {
    const where = ['superseded_by is null']
    const args = []
    if (projectId !== undefined) {
      where.push(projectId === null ? 'project_id is null' : 'project_id = ?')
      if (projectId !== null) args.push(projectId)
    }
    if (agent) {
      where.push('source_agent = ?')
      args.push(agent)
    }
    if (scope) {
      where.push('scope = ?')
      args.push(scope)
    }
    return this.db.prepare(`select * from results where ${where.join(' and ')} order by produced_at desc`).all(...args).map(rowResult)
  }

  listResults({ project, agent, unassigned = false, history = false, limit = 500 } = {}) {
    const where = [history ? '1 = 1' : 'superseded_by is null']
    const args = []
    if (project) {
      where.push('project_id = ?')
      args.push(project)
    }
    if (agent) {
      where.push('source_agent = ?')
      args.push(agent)
    }
    if (unassigned) where.push("scope = 'proyecto' and project_id is null")
    return this.db.prepare(`select * from results where ${where.join(' and ')} order by received_at desc limit ?`).all(...args, Math.min(2000, limit)).map(rowResult)
  }

  assignResult(id, projectId, by) {
    const r = this.getResult(id)
    if (r.scope !== 'proyecto') throw new TaskError(400, 'Es un resultado general de la agencia: no se asigna a un proyecto')
    if (projectId) this.requireProject(projectId)
    tx(this.db, () => {
      this.db.prepare('update results set project_id = ?, link_method = ? where source_agent = ? and kind = ? and external_ref = ?').run(projectId ?? null, projectId ? 'asignado_por_persona' : null, r.sourceAgent, r.kind, r.externalRef)
      if (projectId && r.projectHint && !this.db.prepare('select 1 from project_aliases where project_id = ? and agent = ? and name = ?').get(projectId, r.sourceAgent, r.projectHint)) this.db.prepare('insert into project_aliases (project_id, agent, ref, name, method, created_at) values (?, ?, null, ?, ?, ?)').run(projectId, r.sourceAgent, r.projectHint, 'asignado_por_persona', this.now())
    })
    this.log(null, 'info', `Resultado «${r.title}» ${projectId ? 'asignado a un proyecto' : 'sin proyecto'} (${by})`)
    return this.getResult(id)
  }

  // ---------- sincronización (solo lectura de los agentes configurados) ----------
  async sync({ agents, by = 'api', taskId = null } = {}) {
    const pullable = Object.keys(KNOWN_AGENTS).filter((a) => KNOWN_AGENTS[a].pull)
    const wanted = (agents?.length ? agents : pullable).filter((a) => pullable.includes(a))
    if (agents?.length && !wanted.length) throw new TaskError(400, `agents: ${pullable.join(', ')}`)
    const started = this.now()
    const out = []
    let i = 0
    for (const a of wanted) {
      i++
      if (!this.integrations?.configured(a)) {
        out.push({ agent: a, name: agentName(a), ok: false, skipped: true, error: 'no configurado' })
        continue
      }
      this.publish({ status: 'sincronizando', taskId, startedAt: started, activity: `Leyendo resultados de ${agentName(a)}`, progress: (i / (wanted.length + 1)) * 100 })
      try {
        const items = await this.integrations.pull(a, { now: this.now(), today: this.today() })
        let fresh = 0
        const rejected = []
        for (const it of items) {
          try {
            if (this.ingest(it, { origin: 'pull', by }).status !== 'sin_cambios') fresh++
          } catch (e) {
            // Un resultado mal formado no impide leer los demás ni a los otros agentes.
            if (!(e instanceof TaskError)) throw e
            rejected.push(e.message)
            this.log(taskId, 'error', `Resultado de ${agentName(a)} descartado: ${e.message}`)
          }
        }
        this.db.prepare('insert into sync_runs (agent, at, ok, received, new_count, error) values (?, ?, 1, ?, ?, ?)').run(a, this.now(), items.length, fresh, rejected.length ? `${rejected.length} descartado(s): ${rejected[0]}`.slice(0, 300) : null)
        out.push({ agent: a, name: agentName(a), ok: true, received: items.length, changed: fresh, ...(rejected.length ? { rejected: rejected.length, error: rejected[0] } : {}) })
      } catch (e) {
        this.db.prepare('insert into sync_runs (agent, at, ok, error) values (?, ?, 0, ?)').run(a, this.now(), String(e.message).slice(0, 300))
        this.log(taskId, 'error', `Lectura de ${agentName(a)}: ${e.message}`)
        out.push({ agent: a, name: agentName(a), ok: false, error: e.message })
      }
    }
    if (!taskId) this.publish({ status: 'completado', startedAt: started, activity: `Lectura terminada: ${out.filter((x) => x.ok).length} de ${out.length} agentes`, progress: 100 })
    return { at: this.now(), agents: out }
  }

  syncRuns(limit = 50) {
    return this.db.prepare('select * from sync_runs order by id desc limit ?').all(limit).map((s) => ({ ...s, name: agentName(s.agent), ok: Boolean(s.ok) }))
  }

  // ---------- plantillas ----------
  seedTemplates() {
    for (const t of BUILTIN_TEMPLATES) this.db.prepare('insert into templates (id, name, type, title, sections_json, options_json, version, builtin, updated_at, updated_by) values (?, ?, ?, ?, ?, ?, 1, 1, ?, ?) on conflict(id) do nothing').run(t.id, t.name, t.type, t.title, JSON.stringify(t.sections), JSON.stringify(t.options), this.now(), 'pf-reports')
  }

  requireTemplate(id) {
    const t = this.db.prepare('select * from templates where id = ?').get(String(id ?? ''))
    if (!t) throw new TaskError(404, 'Plantilla no encontrada')
    return t
  }

  listTemplates() {
    return this.db.prepare('select * from templates order by builtin desc, name').all().map(rowTemplate)
  }

  createTemplate(body, by) {
    const t = parseTemplate(body)
    const id = uid('tpl')
    this.db.prepare('insert into templates (id, name, type, title, sections_json, options_json, version, builtin, updated_at, updated_by) values (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)').run(id, t.name, t.type, t.title, JSON.stringify(t.sections), JSON.stringify(t.options), this.now(), String(by).slice(0, 80))
    return rowTemplate(this.requireTemplate(id))
  }

  updateTemplate(id, body, by) {
    const cur = rowTemplate(this.requireTemplate(id))
    if (body.type !== undefined && body.type !== cur.type) throw new TaskError(400, 'No se puede cambiar el tipo de una plantilla: crea otra')
    const t = { ...cur, ...parseTemplate(body, { partial: true, base: cur }) }
    this.db.prepare('update templates set name = ?, title = ?, sections_json = ?, options_json = ?, version = version + 1, updated_at = ?, updated_by = ? where id = ?').run(t.name, t.title, JSON.stringify(t.sections), JSON.stringify(t.options), this.now(), String(by).slice(0, 80), id)
    this.log(null, 'info', `Plantilla «${t.name}» modificada (${by})`)
    return rowTemplate(this.requireTemplate(id))
  }

  // ---------- informes ----------
  resolvePeriod(type, { date, from, to }) {
    if (type === 'diario') {
      const d = date ?? from ?? this.today()
      if (!DATE.test(d)) throw new TaskError(400, 'date: AAAA-MM-DD')
      return { from: d, to: d }
    }
    if (type === 'semanal') {
      if (from || to) {
        if (!DATE.test(from ?? '') || !DATE.test(to ?? '') || from > to) throw new TaskError(400, 'from y to: AAAA-MM-DD, from anterior a to')
        if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 31) throw new TaskError(400, 'Un informe semanal cubre como máximo 31 días')
        return { from, to }
      }
      const d = date ?? this.today()
      if (!DATE.test(d)) throw new TaskError(400, 'date: AAAA-MM-DD')
      return weekOf(d)
    }
    if (from || to) {
      if (!DATE.test(from ?? '') || !DATE.test(to ?? '') || from > to) throw new TaskError(400, 'from y to: AAAA-MM-DD, from anterior a to')
      return { from, to }
    }
    return null
  }

  generateReport(body = {}, { by = 'api', taskId = null } = {}) {
    const type = body.type
    if (!Object.hasOwn(REPORT_TYPES, type)) throw new TaskError(400, `type debe ser: ${Object.keys(REPORT_TYPES).join(', ')}`)
    const tplRow = this.requireTemplate(body.templateId ?? `tpl_${type}`)
    const template = rowTemplate(tplRow)
    if (template.type !== type) throw new TaskError(400, `La plantilla «${template.name}» es de tipo ${template.type}`)
    const project = body.project ? rowProject(this.requireProject(body.project)) : null
    if (type === 'proyecto' && !project) throw new TaskError(400, 'Un informe de proyecto necesita project (id del proyecto)')
    const period = this.resolvePeriod(type, body)
    const scopeKey = project ? project.id : 'global'
    const started = this.now()
    this.publish({ status: 'generando', taskId, startedAt: started, activity: `Generando informe ${REPORT_TYPES[type].toLowerCase()}${project ? ` de «${project.name}»` : ''}`, progress: 30 })
    const results = project ? this.currentResults({ projectId: project.id }) : this.currentResults()
    const unassigned = this.db.prepare("select count(*) n from results where superseded_by is null and scope = 'proyecto' and project_id is null").get().n
    const content = buildReport({ type, template, project, period, results, projects: this.db.prepare('select id, name from projects').all(), now: this.now(), tz: this.config.timezone, staleDays: this.config.staleDays, unassigned })
    const inputHash = sha({ inputs: content.inputs, template: template.version, period, staleDays: this.config.staleDays })
    const { generatedAt, ...stable } = content
    const hash = sha(stable)

    const out = tx(this.db, () => {
      let rep = this.db.prepare("select * from reports where type = ? and scope_key = ? and template_id = ? and coalesce(period_start, '') = ? and coalesce(period_end, '') = ?").get(type, scopeKey, template.id, period?.from ?? '', period?.to ?? '')
      if (rep) {
        const cur = this.db.prepare('select * from report_versions where report_id = ? and version = ?').get(rep.id, rep.current_version)
        if (cur && cur.hash === hash && rep.status !== 'archivado') return { id: rep.id, created: false, changed: false }
      } else {
        const id = uid('rep')
        this.db.prepare('insert into reports (id, type, scope_key, project_id, period_start, period_end, template_id, title, status, current_version, example, created_at, updated_at, requested_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)')
          .run(id, type, scopeKey, project?.id ?? null, period?.from ?? null, period?.to ?? null, template.id, content.title, 'borrador', content.example ? 1 : 0, this.now(), this.now(), String(by).slice(0, 80))
        rep = this.db.prepare('select * from reports where id = ?').get(id)
      }
      const prev = rep.current_version ? JSON.parse(this.db.prepare('select content_json from report_versions where report_id = ? and version = ?').get(rep.id, rep.current_version).content_json) : null
      const version = rep.current_version + 1
      const change = diffVersions(prev, content)
      this.db.prepare('insert into report_versions (report_id, version, content_json, hash, input_hash, template_version, change_json, generated_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(rep.id, version, JSON.stringify(content), hash, inputHash, template.version, JSON.stringify(change), String(by).slice(0, 80), this.now())
      // Una versión nueva vuelve a borrador: la aprobación anterior solo vale para la versión aprobada.
      this.db.prepare("update reports set current_version = ?, title = ?, status = 'borrador', example = ?, updated_at = ? where id = ?").run(version, content.title, content.example ? 1 : 0, this.now(), rep.id)
      this.history(rep.id, version === 1 ? 'creado' : 'nueva_version', version, change.summary, by)
      return { id: rep.id, created: version === 1, changed: true }
    })
    if (!taskId) this.publish({ status: 'completado', startedAt: started, activity: out.changed ? `Informe listo (borrador): ${content.title}` : `Sin cambios en los datos: ${content.title}`, progress: 100 })
    return { ...out, report: this.getReport(out.id) }
  }

  regenerate(id, by) {
    const r = this.requireReport(id)
    return this.generateReport({ type: r.type, project: r.project_id ?? undefined, templateId: r.template_id, ...(r.type === 'proyecto' ? (r.period_start ? { from: r.period_start, to: r.period_end } : {}) : r.type === 'diario' ? { date: r.period_start } : { from: r.period_start, to: r.period_end }) }, { by })
  }

  requireReport(id) {
    const r = this.db.prepare('select * from reports where id = ?').get(String(id ?? ''))
    if (!r) throw new TaskError(404, 'Informe no encontrado')
    return r
  }

  reportMeta(r) {
    return {
      id: r.id, type: r.type, typeLabel: REPORT_TYPES[r.type], projectId: r.project_id, project: r.project_id ? this.db.prepare('select name from projects where id = ?').get(r.project_id)?.name ?? null : null,
      period: r.period_start ? { from: r.period_start, to: r.period_end } : null, templateId: r.template_id, title: r.title, status: r.status, statusLabel: REPORT_STATUS[r.status],
      version: r.current_version, approvedVersion: r.approved_version, approvedBy: r.approved_by, approvedAt: r.approved_at, deliverable: r.approved_version !== null && r.status !== 'archivado',
      example: Boolean(r.example), createdAt: r.created_at, updatedAt: r.updated_at,
    }
  }

  listReports({ type, project, status, from, to, q } = {}) {
    const where = ['1 = 1']
    const args = []
    for (const [col, v] of [['type', type], ['project_id', project], ['status', status]]) if (v) {
      where.push(`${col} = ?`)
      args.push(v)
    }
    if (from) {
      where.push("coalesce(period_end, substr(updated_at, 1, 10)) >= ?")
      args.push(from)
    }
    if (to) {
      where.push("coalesce(period_start, substr(created_at, 1, 10)) <= ?")
      args.push(to)
    }
    if (q) {
      where.push('lower(title) like ?')
      args.push(`%${String(q).toLowerCase().slice(0, 80)}%`)
    }
    return this.db.prepare(`select * from reports where ${where.join(' and ')} order by updated_at desc limit 500`).all(...args).map((r) => {
      const v = this.db.prepare('select content_json from report_versions where report_id = ? and version = ?').get(r.id, r.current_version)
      const c = v ? JSON.parse(v.content_json) : null
      return { ...this.reportMeta(r), counts: c ? { contradictions: c.calidad_datos.contradictions.length, incomplete: c.calidad_datos.incomplete.length, problems: c.problemas.length, sources: c.fuentes.length } : null }
    })
  }

  version(id, n) {
    const r = this.requireReport(id)
    const v = this.db.prepare('select * from report_versions where report_id = ? and version = ?').get(r.id, n ?? r.current_version)
    if (!v) throw new TaskError(404, 'Versión no encontrada')
    return { r, v, content: JSON.parse(v.content_json) }
  }

  getReport(id, n) {
    const { r, v, content } = this.version(id, n)
    return { ...this.reportMeta(r), shownVersion: v.version, hash: v.hash, generatedBy: v.generated_by, change: JSON.parse(v.change_json), approvedShown: r.approved_version === v.version, content }
  }

  versions(id) {
    const r = this.requireReport(id)
    return this.db.prepare('select version, hash, template_version, change_json, generated_by, created_at from report_versions where report_id = ? order by version desc').all(r.id).map((v) => ({ version: v.version, hash: v.hash, templateVersion: v.template_version, change: JSON.parse(v.change_json), generatedBy: v.generated_by, createdAt: v.created_at, approved: r.approved_version === v.version }))
  }

  history(reportId, action, version, detail, actor) {
    this.db.prepare('insert into report_history (report_id, action, version, detail, actor, at) values (?, ?, ?, ?, ?, ?)').run(reportId, action, version, detail ? String(detail).slice(0, 1000) : null, String(actor).slice(0, 80), this.now())
  }

  reportHistory(id) {
    this.requireReport(id)
    return this.db.prepare('select * from report_history where report_id = ? order by id desc').all(id)
  }

  requestApproval(id, by) {
    const r = this.requireReport(id)
    if (!['borrador', 'rechazado'].includes(r.status)) throw new TaskError(409, `El informe está ${REPORT_STATUS[r.status].toLowerCase()}`)
    this.db.prepare("update reports set status = 'pendiente_aprobacion', updated_at = ? where id = ?").run(this.now(), r.id)
    this.history(r.id, 'aprobacion_solicitada', r.current_version, null, by)
    this.publish({ status: 'esperando_aprobacion', activity: `Esperando aprobación humana: ${r.title} (v${r.current_version})`, progress: 100 })
    return this.getReport(r.id)
  }

  // Aprobar = autorizar que esa versión exacta se pueda entregar. Con contradicciones o huecos, la persona debe
  // confirmar que los ha visto (acknowledgeWarnings). La aprobación no envía nada.
  approve(id, { passphrase, version, acknowledgeWarnings = false, note } = {}) {
    const r = this.requireReport(id)
    if (!['borrador', 'pendiente_aprobacion', 'rechazado'].includes(r.status)) throw new TaskError(409, `El informe está ${REPORT_STATUS[r.status].toLowerCase()}`)
    if (Number(version) !== r.current_version) throw new TaskError(409, `Se aprueba una versión concreta: la actual es la ${r.current_version}`)
    const { v, content } = this.version(r.id)
    const q = content.calidad_datos
    const warnings = q.contradictions.length + q.incomplete.length + q.stale.length
    if (warnings && !acknowledgeWarnings) throw new TaskError(409, `El informe tiene ${q.contradictions.length} contradicción(es), ${q.incomplete.length} hueco(s) y ${q.stale.length} dato(s) desactualizados. Revísalos y confirma que los has visto (acknowledgeWarnings).`)
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare("update reports set status = 'aprobado', approved_version = ?, approved_hash = ?, approved_by = ?, approved_at = ?, updated_at = ? where id = ?").run(v.version, v.hash, name, this.now(), this.now(), r.id)
    this.history(r.id, 'aprobado', v.version, [note && String(note).slice(0, 300), warnings ? `con ${warnings} aviso(s) revisados` : null].filter(Boolean).join(' · ') || null, name)
    this.publish({ status: 'completado', activity: `Informe aprobado por ${name}: ${r.title} (v${v.version})`, progress: 100 })
    return this.getReport(r.id)
  }

  reject(id, { passphrase, note } = {}) {
    const r = this.requireReport(id)
    if (!['borrador', 'pendiente_aprobacion'].includes(r.status)) throw new TaskError(409, `El informe está ${REPORT_STATUS[r.status].toLowerCase()}`)
    const name = this.verifyAuthorizer(passphrase)
    this.db.prepare("update reports set status = 'rechazado', updated_at = ? where id = ?").run(this.now(), r.id)
    this.history(r.id, 'rechazado', r.current_version, note ? String(note).slice(0, 300) : null, name)
    return this.getReport(r.id)
  }

  archive(id, by) {
    const r = this.requireReport(id)
    this.db.prepare("update reports set status = 'archivado', updated_at = ? where id = ?").run(this.now(), r.id)
    this.history(r.id, 'archivado', r.current_version, null, by)
    return this.getReport(r.id)
  }

  // ---------- exportación ----------
  async render(id, format, { version, deliverable = false } = {}) {
    const r = this.requireReport(id)
    let n = version ? Number(version) : r.current_version
    if (deliverable) {
      if (r.approved_version === null || r.status === 'archivado') throw new TaskError(409, 'Este informe no está aprobado: no se puede entregar. Una persona debe aprobarlo con su clave.')
      n = r.approved_version
    }
    const { v, content } = this.version(r.id, n)
    const meta = { version: v.version, approved: r.approved_version === v.version && r.approved_hash === v.hash, approvedBy: r.approved_by, approvedAt: r.approved_at }
    const base = `${r.type}-${(r.period_start ?? r.project_id ?? r.id).slice(0, 40)}-v${v.version}${meta.approved ? '' : '-borrador'}`
    if (format === 'json') return { body: JSON.stringify({ report: this.reportMeta(r), version: v.version, approved: meta.approved, hash: v.hash, content }, null, 2), type: 'application/json; charset=utf-8', name: `${base}.json` }
    if (format === 'md') return { body: toMarkdown(content, meta), type: 'text/markdown; charset=utf-8', name: `${base}.md` }
    if (format === 'csv') return { body: toCsvReport(content, meta), type: 'text/csv; charset=utf-8', name: `${base}.csv` }
    if (format === 'html') return { body: toHtml(content, meta), type: 'text/html; charset=utf-8', name: `${base}.html` }
    if (format === 'pdf') {
      const pdf = await htmlToPdf(toHtml(content, meta), this.config)
      if (!pdf) throw new TaskError(501, pdfStatus(this.config).note)
      return { body: pdf, type: 'application/pdf', name: `${base}.pdf` }
    }
    throw new TaskError(400, 'Formato: md, json, csv, html o pdf')
  }

  // ---------- encargos (JARVIS) ----------
  createTask(body = {}, by = 'api') {
    if (!Object.hasOwn(TASK_TYPES, body.type)) throw new TaskError(400, `type debe ser: ${Object.keys(TASK_TYPES).join(', ')}`)
    const input = body.input && typeof body.input === 'object' ? body.input : {}
    if (body.type !== 'sincronizar') {
      if (!Object.hasOwn(REPORT_TYPES, input.type)) throw new TaskError(400, `input.type debe ser: ${Object.keys(REPORT_TYPES).join(', ')}`)
      if (input.project) this.requireProject(input.project)
    }
    const id = uid('task')
    const ext = body.task_id ? String(body.task_id).slice(0, 120) : null
    this.db.prepare('insert into tasks (id, external_id, type, input_json, status, progress, current, requested_by, created_at) values (?, ?, ?, ?, ?, 0, ?, ?, ?)').run(id, ext, body.type, JSON.stringify(input), 'pendiente', 'En cola', String(by).slice(0, 80), this.now())
    this.launch(id)
    return this.getTask(id)
  }

  // Al arrancar el servidor: los encargos que se cortaron a mitad se vuelven a lanzar (leer y generar no duplica nada).
  recoverInterrupted() {
    for (const { id } of this.db.prepare("select id from tasks where status in ('pendiente', 'en_curso') order by created_at").all()) this.launch(id)
  }

  launch(id) {
    const p = this.runTask(id).catch((e) => this.log(id, 'error', e.message))
    this.background.add(p)
    p.finally(() => this.background.delete(p))
  }

  async runTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    const evId = t.external_id ?? id
    const input = JSON.parse(t.input_json)
    const started = this.now()
    const step = (status, progress, current) => {
      this.db.prepare('update tasks set status = ?, progress = ?, current = ?, started_at = coalesce(started_at, ?) where id = ?').run(status, progress, current, started, id)
      this.publish({ status: status === 'en_curso' ? (current.startsWith('Leyendo') ? 'sincronizando' : 'generando') : status, taskId: evId, startedAt: started, activity: current, progress })
    }
    try {
      const result = {}
      if (t.type !== 'generar_informe') {
        step('en_curso', 10, 'Leyendo resultados de los agentes')
        result.sync = await this.sync({ agents: input.agents, by: t.requested_by, taskId: evId })
      }
      if (t.type !== 'sincronizar') {
        step('en_curso', 70, 'Generando informe')
        const g = this.generateReport(input, { by: t.requested_by, taskId: evId })
        result.report = { id: g.report.id, title: g.report.title, version: g.report.version, status: g.report.status, changed: g.changed, contradictions: g.report.content.calidad_datos.contradictions.length, incomplete: g.report.content.calidad_datos.incomplete.length }
        result.note = 'Informe en borrador: no se entrega hasta que una persona lo apruebe con su clave.'
      }
      this.db.prepare("update tasks set status = 'completada', progress = 100, current = ?, result_json = ?, finished_at = ? where id = ?").run(result.report ? 'Informe en borrador, pendiente de aprobación humana' : 'Lectura terminada', JSON.stringify(result), this.now(), id)
      this.publish({ status: result.report ? 'esperando_aprobacion' : 'completado', taskId: evId, startedAt: started, activity: result.report ? `Borrador listo: ${result.report.title}. Falta aprobación humana.` : 'Lectura de resultados terminada', progress: 100 })
    } catch (e) {
      this.db.prepare("update tasks set status = 'error', current = 'Error', error = ?, finished_at = ? where id = ?").run(String(e.message).slice(0, 500), this.now(), id)
      this.publish({ status: 'error', taskId: evId, startedAt: started, activity: `Error: ${String(e.message).slice(0, 200)}`, progress: 100 })
    }
  }

  getTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(String(id ?? ''))
    if (!t) throw new TaskError(404, 'Encargo no encontrado')
    return { id: t.id, task_id: t.external_id ?? t.id, type: t.type, typeLabel: TASK_TYPES[t.type], input: JSON.parse(t.input_json), status: t.status, progress: t.progress, current: t.current, result: t.result_json ? JSON.parse(t.result_json) : null, error: t.error, requestedBy: t.requested_by, createdAt: t.created_at, startedAt: t.started_at, finishedAt: t.finished_at }
  }

  listTasks(limit = 100) {
    return this.db.prepare('select id from tasks order by created_at desc limit ?').all(limit).map((t) => this.getTask(t.id))
  }

  async idle() {
    while (this.background.size) await Promise.all([...this.background])
  }

  // ---------- resumen para el panel ----------
  stats() {
    const n = (sql, ...a) => this.db.prepare(sql).get(...a).n
    return {
      results: n('select count(*) n from results where superseded_by is null'),
      unassigned: n("select count(*) n from results where superseded_by is null and scope = 'proyecto' and project_id is null"),
      projects: n('select count(*) n from projects'),
      reports: n("select count(*) n from reports where status != 'archivado'"),
      pendingApproval: n("select count(*) n from reports where status = 'pendiente_aprobacion'"),
      approved: n("select count(*) n from reports where status = 'aprobado'"),
      examples: n('select count(*) n from results where superseded_by is null and example = 1'),
      byAgent: this.db.prepare('select source_agent a, count(*) n, max(produced_at) last from results where superseded_by is null group by source_agent').all().map((x) => ({ agent: x.a, name: agentName(x.a), results: x.n, lastAt: x.last })),
      lastSync: this.syncRuns(10),
      pdf: pdfStatus(this.config),
    }
  }

  // Borra solo los datos de demostración (resultados, proyectos e informes marcados como ficticios).
  clearDemo() {
    return tx(this.db, () => {
      const res = this.db.prepare('delete from results where example = 1').run().changes
      const reps = this.db.prepare('delete from reports where example = 1').run().changes
      const prj = this.db.prepare('delete from projects where example = 1 and id not in (select project_id from results where project_id is not null)').run().changes
      return { results: res, reports: reps, projects: prj }
    })
  }
}

// Qué cambió entre dos versiones de un informe (para el historial).
export function diffVersions(prev, cur) {
  if (!prev) return { summary: 'Primera versión', facts: [], added: {}, removed: {} }
  const key = (g, x) => `${g.project}|${x.agent}|${x.key}`
  const pf = new Map(prev.estado.flatMap((g) => g.facts.map((x) => [key(g, x), { label: `${g.project}: ${x.label}`, display: x.display }])))
  const facts = []
  for (const g of cur.estado) for (const x of g.facts) {
    const p = pf.get(key(g, x))
    if (p && p.display !== x.display) facts.push({ label: `${g.project}: ${x.label}`, from: p.display, to: x.display })
  }
  const added = {}
  const removed = {}
  for (const s of ['resultados', 'decisiones', 'problemas', 'proximos_pasos']) {
    const a = new Set(prev[s].map((i) => i.text))
    const b = new Set(cur[s].map((i) => i.text))
    const add = [...b].filter((t) => !a.has(t))
    const rem = [...a].filter((t) => !b.has(t))
    if (add.length) added[s] = add.slice(0, 10)
    if (rem.length) removed[s] = rem.slice(0, 10)
  }
  const dc = cur.calidad_datos.contradictions.length - prev.calidad_datos.contradictions.length
  const ps = new Set(prev.summary.map((x) => x.text))
  const summaryChanged = cur.summary.some((x) => !ps.has(x.text)) || cur.summary.length !== prev.summary.length
  const parts = [facts.length && `${facts.length} dato(s) cambiados`, ...Object.entries(added).map(([s, l]) => `+${l.length} en ${s.replace('_', ' ')}`), ...Object.entries(removed).map(([s, l]) => `−${l.length} en ${s.replace('_', ' ')}`), dc && `${dc > 0 ? '+' : ''}${dc} contradicción(es)`, prev.template.version !== cur.template.version && 'plantilla modificada', summaryChanged && 'resumen actualizado'].filter(Boolean)
  return { summary: parts.length ? parts.join(' · ') : 'Cambios de presentación con los mismos datos', facts: facts.slice(0, 30), added, removed }
}
