// Núcleo del agente: negocios, tareas por lotes, cola de trabajo, pausa/reanudación,
// reintentos, recuperación tras un corte y exportaciones.
import crypto from 'node:crypto'
import { tx } from './db.js'
import { SourceError } from './http.js'
import { researchBusiness, AGENT_ID, AGENT_VERSION } from './research.js'
import { toCsv } from './csv.js'
import { FIELDS, FIELD_LABEL } from './verify.js'

export const TASK_STATUS = ['pendiente', 'investigando', 'completado', 'parcial', 'error']
const MAX_TASK = 500

export class Agent {
  constructor({ db, config, providers, http, model, now = () => new Date().toISOString(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    Object.assign(this, { db, config, providers, http, model, now, sleep })
    this.inFlight = new Set()
    this.running = false
    this.timer = null
    this.idleWaiters = []
  }

  // ---------- registro ----------
  log(taskId, businessId, level, message) {
    this.db.prepare('insert into logs (task_id, business_id, level, message, at) values (?, ?, ?, ?, ?)').run(taskId, businessId, level, String(message).slice(0, 500), this.now())
  }

  // ---------- negocios ----------
  // Clave(s) por las que se reconoce un negocio excluido.
  static exclusionKeys(b) {
    return [b.id, b.citypulse_ref, b.osm_ref].filter(Boolean)
  }

  isExcluded(b) {
    const keys = Agent.exclusionKeys(b)
    return keys.length > 0 && Boolean(this.db.prepare(`select 1 from exclusions where key in (${keys.map(() => '?').join(',')})`).get(...keys))
  }

  // Importa y dice cuántos se han saltado por estar excluidos.
  importChecked(list) {
    const allowed = list.filter((b) => !this.isExcluded(b))
    return { ids: this.importBusinesses(allowed), excluded: list.length - allowed.length }
  }

  importBusinesses(list) {
    list = list.filter((b) => !this.isExcluded(b))
    const now = this.now()
    const ids = []
    tx(this.db, () => {
      const byOsm = this.db.prepare('select id from businesses where osm_ref = ?')
      const byCp = this.db.prepare('select id from businesses where citypulse_ref = ?')
      const upsert = this.db.prepare(`insert into businesses (id, origin, example, name, sector, category, city, street, number, postcode, lat, lon, website_hint, osm_ref, citypulse_ref, context_json, imported_at, updated_at)
        values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        on conflict(id) do update set name=excluded.name, sector=coalesce(excluded.sector, sector), category=coalesce(excluded.category, category),
          city=coalesce(excluded.city, city), street=coalesce(excluded.street, street), number=coalesce(excluded.number, number),
          postcode=coalesce(excluded.postcode, postcode), lat=coalesce(excluded.lat, lat), lon=coalesce(excluded.lon, lon),
          website_hint=coalesce(excluded.website_hint, website_hint), osm_ref=coalesce(excluded.osm_ref, osm_ref),
          citypulse_ref=coalesce(excluded.citypulse_ref, citypulse_ref), context_json=excluded.context_json, updated_at=excluded.updated_at`)
      for (const b of list) {
        // Un mismo negocio importado por dos vías (API y CSV) no se duplica.
        const existing = (b.citypulse_ref && byCp.get(b.citypulse_ref)?.id) || (b.osm_ref && byOsm.get(b.osm_ref)?.id)
        const id = existing || b.id
        upsert.run(id, b.origin, b.example ? 1 : 0, b.name, b.sector ?? null, b.category ?? null, b.city ?? null, b.street ?? null, b.number ?? null,
          b.postcode ?? null, b.lat ?? null, b.lon ?? null, b.website_hint ?? null, b.osm_ref ?? null, b.citypulse_ref ?? null, JSON.stringify(b.context ?? {}), now, now)
        ids.push(id)
      }
    })
    return [...new Set(ids)]
  }

  // Pendientes = sin ficha vigente y sin tarea en curso.
  listBusinesses({ state = 'pendientes', limit = 500 } = {}) {
    const now = this.now()
    const rows = this.db.prepare(`select b.*, f.researched_at, f.expires_at,
        exists(select 1 from task_items ti where ti.business_id = b.id and ti.status in ('pendiente','investigando')) as in_task
      from businesses b left join fichas f on f.business_id = b.id
      order by b.imported_at desc, b.name limit ?`).all(Math.min(limit, 5000))
    const out = rows.map((r) => ({
      id: r.id, origin: r.origin, example: Boolean(r.example), name: r.name, sector: r.sector, category: r.category, city: r.city,
      address: [r.street, r.number].filter(Boolean).join(' ') || null, postcode: r.postcode, website: r.website_hint, osmRef: r.osm_ref,
      citypulseRef: r.citypulse_ref, context: JSON.parse(r.context_json), inTask: Boolean(r.in_task),
      ficha: r.researched_at ? { researchedAt: r.researched_at, expiresAt: r.expires_at, valid: r.expires_at > now } : null,
    }))
    if (state === 'pendientes') return out.filter((b) => !b.inTask && !b.ficha?.valid)
    return out
  }

  // ---------- tareas ----------
  createTask({ businessIds, pendingLimit, force = false, requestedBy = 'interfaz' } = {}) {
    let ids = businessIds
    if (!ids?.length && pendingLimit) ids = this.listBusinesses({ state: 'pendientes' }).slice(0, pendingLimit).map((b) => b.id)
    ids = [...new Set(ids ?? [])]
    if (!ids.length) throw new TaskError(400, 'No hay negocios que investigar')
    if (ids.length > MAX_TASK) throw new TaskError(400, `Máximo ${MAX_TASK} negocios por tarea`)
    const known = new Set(this.db.prepare(`select id from businesses where id in (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.id))
    const missing = ids.filter((id) => !known.has(id))
    if (missing.length) throw new TaskError(404, `Negocios no importados: ${missing.slice(0, 5).join(', ')}`)
    const id = `task_${crypto.randomUUID()}`
    const now = this.now()
    let reused = 0
    tx(this.db, () => {
      this.db.prepare('insert into tasks (id, status, force, requested_by, total, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)').run(id, 'pendiente', force ? 1 : 0, String(requestedBy).slice(0, 80), ids.length, now, now)
      const ins = this.db.prepare('insert into task_items (task_id, business_id, position, status, force, finished_at) values (?, ?, ?, ?, ?, ?)')
      const valid = this.db.prepare('select 1 from fichas where business_id = ? and expires_at > ?')
      ids.forEach((bid, i) => {
        const reuse = !force && valid.get(bid, now)
        if (reuse) reused++
        ins.run(id, bid, i, reuse ? 'reutilizado' : 'pendiente', force ? 1 : 0, reuse ? now : null)
      })
    })
    this.log(id, null, 'info', `Tarea creada con ${ids.length} negocio(s)${reused ? `; ${reused} con ficha vigente (no se repiten)` : ''}`)
    this.refreshTask(id)
    this.kick()
    return this.getTask(id)
  }

  pause(id) {
    this.requireTask(id)
    this.db.prepare('update tasks set paused = 1, updated_at = ? where id = ?').run(this.now(), id)
    this.log(id, null, 'info', 'Tarea en pausa (los negocios en curso terminan)')
    this.refreshTask(id)
    return this.getTask(id)
  }

  resume(id) {
    this.requireTask(id)
    this.db.prepare('update tasks set paused = 0, updated_at = ? where id = ?').run(this.now(), id)
    this.log(id, null, 'info', 'Tarea reanudada')
    this.refreshTask(id)
    this.kick()
    return this.getTask(id)
  }

  retryFailed(id) {
    this.requireTask(id)
    const n = this.db.prepare("update task_items set status = 'pendiente', force = 1, error = null, finished_at = null where task_id = ? and status in ('error','parcial')").run(id).changes
    this.db.prepare('update tasks set paused = 0, finished_at = null, updated_at = ? where id = ?').run(this.now(), id)
    this.log(id, null, 'info', n ? `Reintento de ${n} negocio(s) con fallos` : 'No hay negocios con fallos que reintentar')
    this.refreshTask(id)
    this.kick()
    return this.getTask(id)
  }

  requireTask(id) {
    if (!this.db.prepare('select 1 from tasks where id = ?').get(id)) throw new TaskError(404, 'Tarea no encontrada')
  }

  refreshTask(id) {
    const c = Object.fromEntries(this.db.prepare('select status, count(*) n from task_items where task_id = ? group by status').all(id).map((r) => [r.status, r.n]))
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) return
    const open = (c.pendiente ?? 0) + (c.investigando ?? 0)
    let status
    let finished = null
    if (open) {
      const started = (c.investigando ?? 0) > 0 || t.total - open > 0
      status = c.investigando ? 'investigando' : t.paused ? 'pendiente' : started ? 'investigando' : 'pendiente'
    } else {
      const errors = c.error ?? 0
      const partial = c.parcial ?? 0
      status = errors === t.total ? 'error' : errors + partial ? 'parcial' : 'completado'
      finished = t.finished_at ?? this.now()
    }
    if (status !== t.status || finished !== t.finished_at) {
      this.db.prepare('update tasks set status = ?, finished_at = ?, updated_at = ? where id = ?').run(status, finished, this.now(), id)
      if (finished && !t.finished_at) this.log(id, null, status === 'completado' ? 'info' : 'aviso', `Tarea terminada: ${status}`)
    }
  }

  getTask(id) {
    const t = this.db.prepare('select * from tasks where id = ?').get(id)
    if (!t) throw new TaskError(404, 'Tarea no encontrada')
    const items = this.db.prepare(`select ti.*, b.name, b.city, b.example from task_items ti join businesses b on b.id = ti.business_id where ti.task_id = ? order by ti.position`).all(id)
    const counts = Object.fromEntries(['pendiente', 'investigando', 'completado', 'parcial', 'error', 'reutilizado'].map((s) => [s, items.filter((i) => i.status === s).length]))
    const done = t.total - counts.pendiente - counts.investigando
    return {
      id: t.id,
      agent: AGENT_ID,
      status: t.status,
      paused: Boolean(t.paused),
      force: Boolean(t.force),
      requestedBy: t.requested_by,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
      finishedAt: t.finished_at,
      progress: { total: t.total, done, percent: t.total ? Math.round((done * 100) / t.total) : 100, counts },
      items: items.map((i) => ({
        businessId: i.business_id, name: i.name, city: i.city, example: Boolean(i.example), status: i.status, attempts: i.attempts,
        error: i.error, sources: i.sources_json ? JSON.parse(i.sources_json) : null, startedAt: i.started_at, finishedAt: i.finished_at,
      })),
    }
  }

  listTasks(limit = 50) {
    return this.db.prepare('select id from tasks order by created_at desc limit ?').all(Math.min(limit, 500)).map((r) => {
      const t = this.getTask(r.id)
      delete t.items
      return t
    })
  }

  logs({ taskId, limit = 200 } = {}) {
    const rows = taskId
      ? this.db.prepare('select * from logs where task_id = ? order by id desc limit ?').all(taskId, Math.min(limit, 2000))
      : this.db.prepare('select * from logs order by id desc limit ?').all(Math.min(limit, 2000))
    return rows.map((r) => ({ id: r.id, taskId: r.task_id, businessId: r.business_id, level: r.level, message: r.message, at: r.at }))
  }

  // ---------- fichas y exportación ----------
  getFicha(businessId) {
    const r = this.db.prepare('select data_json from fichas where business_id = ?').get(businessId)
    return r ? JSON.parse(r.data_json) : null
  }

  listFichas({ taskId, limit = 1000 } = {}) {
    const rows = taskId
      ? this.db.prepare('select f.data_json from task_items ti join fichas f on f.business_id = ti.business_id where ti.task_id = ? order by ti.position').all(taskId)
      : this.db.prepare('select data_json from fichas order by researched_at desc limit ?').all(Math.min(limit, 10000))
    return rows.map((r) => JSON.parse(r.data_json))
  }

  results(taskId) {
    const task = this.getTask(taskId)
    return { agent: AGENT_ID, agentVersion: AGENT_VERSION, task: { ...task, items: undefined }, fichas: this.listFichas({ taskId }), statusLabels: FIELD_LABEL }
  }

  fichasCsv(fichas) {
    const head = ['negocio_id', 'ficticio', 'identidad']
    for (const [key, , label] of FIELDS) {
      if (key === 'redes') head.push('redes', 'redes_estado', 'redes_fuentes')
      else head.push(key, `${key}_estado`, `${key}_fuente`, ...(['telefono', 'email'].includes(key) ? [`${key}_otros`] : []))
    }
    head.push('fecha_consulta', 'vigente_hasta', 'fuentes_consultadas', 'avisos')
    const rows = fichas.map((f) => {
      const row = [f.businessId, f.example ? 'sí' : 'no', FIELD_LABEL[f.identity.status] ?? f.identity.status]
      for (const [key] of FIELDS) {
        const v = f.fields[key]
        if (key === 'redes') {
          row.push(v.items.map((i) => `${i.network}: ${i.value ?? '—'}`).join(' | '), FIELD_LABEL[v.status], v.items.flatMap((i) => i.sources.map((s) => s.url)).filter(Boolean).join(' | '))
          continue
        }
        row.push(v.display ?? v.value ?? '', FIELD_LABEL[v.status], v.sources.map((s) => s.url ?? s.provider).join(' | '))
        if (['telefono', 'email'].includes(key)) row.push(v.others.map((o) => `${o.display ?? o.value} (${FIELD_LABEL[o.status]})`).join(' | '))
      }
      row.push(f.researchedAt, f.expiresAt, f.sources.map((s) => `${s.label}: ${s.status}`).join(' | '), f.warnings.join(' | '))
      return row
    })
    return toCsv(head, rows)
  }

  // ---------- borrado y retención ----------
  // Borra todo lo que el agente guarda de un negocio (ficha, registro, su paso por tareas)
  // y, salvo que se pida lo contrario, lo excluye para que no se vuelva a importar ni investigar.
  forget(businessId, { exclude = true } = {}) {
    const b = this.db.prepare('select * from businesses where id = ?').get(businessId)
    if (!b) throw new TaskError(404, 'Negocio no encontrado')
    if (this.db.prepare("select 1 from task_items where business_id = ? and status = 'investigando'").get(businessId)) {
      throw new TaskError(409, 'Se está investigando ahora mismo; pausa la tarea o espera a que termine')
    }
    const tasks = this.db.prepare('select distinct task_id from task_items where business_id = ?').all(businessId).map((r) => r.task_id)
    tx(this.db, () => {
      this.db.prepare('delete from logs where business_id = ?').run(businessId)
      this.db.prepare('delete from fichas where business_id = ?').run(businessId)
      this.db.prepare('delete from task_items where business_id = ?').run(businessId)
      for (const t of tasks) this.db.prepare('update tasks set total = total - 1, updated_at = ? where id = ?').run(this.now(), t)
      this.db.prepare('delete from businesses where id = ?').run(businessId)
      if (exclude) {
        const ins = this.db.prepare('insert into exclusions (key, created_at) values (?, ?) on conflict(key) do nothing')
        for (const k of Agent.exclusionKeys(b)) ins.run(k, this.now())
      }
    })
    for (const t of tasks) {
      if (this.db.prepare('select total from tasks where id = ?').get(t)?.total === 0) this.db.prepare('delete from tasks where id = ?').run(t)
      else this.refreshTask(t)
    }
    this.log(null, null, 'info', `Negocio borrado${exclude ? ' y excluido' : ''} (${tasks.length} tarea(s) afectadas)`)
    return { deleted: true, excluded: exclude, tasksAffected: tasks.length }
  }

  // Quita una exclusión (por si se añadió por error).
  unexclude(key) {
    return { removed: this.db.prepare('delete from exclusions where key = ?').run(key).changes > 0 }
  }

  exclusionsCount() {
    return this.db.prepare('select count(*) n from exclusions').get().n
  }

  // Retención: no guardar datos más tiempo del necesario.
  purge() {
    const r = this.config.retention
    const ago = (days) => new Date(Date.parse(this.now()) - days * 86400e3).toISOString()
    const out = tx(this.db, () => {
      const fichas = this.db.prepare('delete from fichas where expires_at < ?').run(ago(r.expiredFichaDays)).changes
      const oldTasks = this.db.prepare("select id from tasks where finished_at is not null and finished_at < ?").all(ago(r.taskDays)).map((x) => x.id)
      for (const id of oldTasks) {
        this.db.prepare('delete from task_items where task_id = ?').run(id)
        this.db.prepare('delete from logs where task_id = ?').run(id)
        this.db.prepare('delete from tasks where id = ?').run(id)
      }
      const logs = this.db.prepare('delete from logs where at < ?').run(ago(r.logDays)).changes
      const businesses = this.db.prepare(`delete from businesses where updated_at < ?
        and not exists (select 1 from fichas f where f.business_id = businesses.id)
        and not exists (select 1 from task_items ti where ti.business_id = businesses.id)`).run(ago(r.businessDays)).changes
      return { fichas, tasks: oldTasks.length, logs, businesses }
    })
    if (out.fichas + out.tasks + out.logs + out.businesses) this.log(null, null, 'info', `Limpieza: ${out.fichas} ficha(s) caducadas, ${out.tasks} tarea(s), ${out.logs} registro(s) y ${out.businesses} negocio(s) antiguos`)
    return out
  }

  // ---------- cola de trabajo ----------
  start() {
    // Recuperación: lo que estaba «investigando» cuando se cortó vuelve a la cola.
    const stuck = this.db.prepare("select task_id, count(*) n from task_items where status = 'investigando' group by task_id").all()
    for (const s of stuck) {
      this.db.prepare("update task_items set status = 'pendiente', error = 'Interrumpido: se reanuda' where task_id = ? and status = 'investigando'").run(s.task_id)
      this.log(s.task_id, null, 'aviso', `Recuperada tras una interrupción: ${s.n} negocio(s) vuelven a la cola`)
      this.refreshTask(s.task_id)
    }
    this.running = true
    this.purge()
    this.purgeTimer = setInterval(() => this.purge(), 24 * 3600e3)
    this.purgeTimer.unref?.()
    this.kick()
  }

  async stop() {
    this.running = false
    clearTimeout(this.timer)
    clearInterval(this.purgeTimer)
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
      const next = this.db.prepare(`select ti.task_id, ti.business_id from task_items ti join tasks t on t.id = ti.task_id
        where ti.status = 'pendiente' and t.paused = 0 order by t.created_at, ti.position limit 1`).get()
      if (!next) break
      const claimed = this.db.prepare("update task_items set status = 'investigando', attempts = attempts + 1, started_at = ?, error = null where task_id = ? and business_id = ? and status = 'pendiente'")
        .run(this.now(), next.task_id, next.business_id).changes
      if (!claimed) continue
      this.refreshTask(next.task_id)
      const p = this.processItem(next.task_id, next.business_id).finally(() => {
        this.inFlight.delete(p)
        this.kick()
      })
      this.inFlight.add(p)
    }
    if (!this.inFlight.size) this.idleWaiters.splice(0).forEach((r) => r())
  }

  // Para pruebas y scripts: espera a que no quede trabajo.
  idle() {
    return new Promise((resolve) => {
      this.idleWaiters.push(resolve)
      this.kick()
    })
  }

  async processItem(taskId, businessId) {
    const b = this.db.prepare('select * from businesses where id = ?').get(businessId)
    const item = this.db.prepare('select force from task_items where task_id = ? and business_id = ?').get(taskId, businessId)
    const now = this.now()
    // Otra tarea pudo investigarlo mientras esperaba en la cola.
    if (!item.force && this.db.prepare('select 1 from fichas where business_id = ? and expires_at > ?').get(businessId, now)) {
      this.db.prepare("update task_items set status = 'reutilizado', finished_at = ? where task_id = ? and business_id = ?").run(now, taskId, businessId)
      this.refreshTask(taskId)
      return
    }
    try {
      const ctx = {
        config: this.config, providers: this.providers, http: this.http, model: this.model, now: this.now, sleep: this.sleep,
        budget: { reserve: (provider, limit) => this.reserveBudget(provider, limit) },
        onInternalError: (e) => console.error(`[${taskId}] ${businessId}:`, e),
      }
      const r = await researchBusiness({ ...b, example: Boolean(b.example) }, ctx)
      for (const l of r.logs) this.log(taskId, businessId, l.level, `${b.name}: ${l.message}`)
      // Si no respondió ninguna fuente, no se pisa una ficha anterior con datos.
      const keep = r.itemStatus === 'error' && this.db.prepare('select 1 from fichas where business_id = ?').get(businessId)
      tx(this.db, () => {
        if (!keep) this.db.prepare(`insert into fichas (business_id, data_json, researched_at, expires_at, task_id, example) values (?, ?, ?, ?, ?, ?)
          on conflict(business_id) do update set data_json = excluded.data_json, researched_at = excluded.researched_at, expires_at = excluded.expires_at, task_id = excluded.task_id`)
          .run(businessId, JSON.stringify(r.ficha), r.ficha.researchedAt, r.ficha.expiresAt, taskId, b.example)
        this.db.prepare('update task_items set status = ?, sources_json = ?, finished_at = ?, error = ? where task_id = ? and business_id = ?')
          .run(r.itemStatus, JSON.stringify(r.sources), this.now(), r.itemStatus === 'completado' ? null : r.sources.filter((s) => ['fallo', 'sin_presupuesto'].includes(s.status)).map((s) => `${s.label}: ${s.note}`).join(' · ') || null, taskId, businessId)
      })
    } catch (e) {
      console.error(`[${taskId}] ${businessId}:`, e)
      this.db.prepare("update task_items set status = 'error', error = ?, finished_at = ? where task_id = ? and business_id = ?").run('Error interno al investigar', this.now(), taskId, businessId)
      this.log(taskId, businessId, 'error', `${b.name}: error interno al investigar`)
    }
    this.refreshTask(taskId)
  }

  reserveBudget(provider, limit) {
    const period = this.now().slice(0, 7)
    return tx(this.db, () => {
      const used = this.db.prepare('select calls from usage where provider = ? and period = ?').get(provider, period)?.calls ?? 0
      if (used >= limit) throw new SourceError('budget_exceeded', `Presupuesto mensual agotado (${used}/${limit} llamadas en ${period})`)
      this.db.prepare('insert into usage (provider, period, calls) values (?, ?, 1) on conflict(provider, period) do update set calls = calls + 1').run(provider, period)
      return used + 1
    })
  }

  usage() {
    return this.db.prepare('select provider, period, calls from usage order by period desc, provider').all()
  }

  sourcesStatus() {
    return this.providers.filter((p) => p.kind !== 'ejemplo').map((p) => ({ id: p.id, label: p.label, kind: p.kind, ...p.status(this.config) }))
  }
}

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
