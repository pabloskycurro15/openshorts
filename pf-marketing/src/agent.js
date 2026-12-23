// PF MARKETING: prepara estrategias y campañas para PF Digital y sus clientes. Nunca publica, envía ni gasta:
// deja todo preparado y pide autorización (clave de la persona responsable). No inventa métricas, testimonios,
// resultados ni datos de clientes: lo que falta queda como pregunta o [MARCADOR].
import crypto from 'node:crypto'
import { BriefError, CHANNELS, OBJECTIVES, analyzeBriefing, isDay } from './briefing.js'
import { DRAFT_KINDS, checkDraft, draftFromTemplate, kindFor, parseModelDraft } from './copy.js'
import { AGENT_NAMES, EXISTS } from './integrations/agents.js'
import { DERIVED_LABEL, METRICS, STATUS_LABEL, compare, derive, normMetric, parseMetricsCsv, totals, validateMetric } from './metrics.js'
import { ResearchError, readCompetitorPage } from './research.js'
import { buildCalendar, buildSeo, buildStrategy, defineKpis } from './strategy.js'

export const AGENT_ID = 'pf-marketing'
export const AGENT_VERSION = '0.1.0'
export const AGENT_STATUS = { disponible: 'Disponible', preparando: 'Preparando campaña', revisando: 'En revisión de calidad', esperando: 'Esperando aprobación o datos', analizando: 'Analizando métricas', completado: 'Completado', error: 'Error' }
export const CAMPAIGN_STATUS = { preparada: 'Preparada', en_curso: 'En curso', finalizada: 'Finalizada', cancelada: 'Cancelada' }
export const APPROVAL = { sin_enviar: 'Sin enviar a aprobación', pendiente: 'Pendiente de aprobación', aprobada: 'Aprobada', rechazada: 'Rechazada' }
export const DRAFT_STATUS = { borrador: 'Borrador', en_revision: 'En revisión (PF QUALITY)', revisado: 'Revisado', pendiente_aprobacion: 'Pendiente de aprobación', aprobado: 'Aprobado para publicar', rechazado: 'Rechazado', publicado: 'Publicado (por una persona)' }
export const AUTH_KIND = { publicacion: 'Publicación', envio: 'Envío de comunicación', gasto: 'Gasto en publicidad', campana: 'Aprobación de campaña' }
export const FACT_TYPES = ['hecho', 'estimación', 'hipótesis']
const APPROVED = ['APPROVED', 'APPROVED_WITH_NOTES']
const LOCK_FAILS = 5
const LOCK_MS = 15 * 60_000
const PERSONAL = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+34\s?)?[6-9]\d{2}[\s.]?\d{3}[\s.]?\d{3}|\b\d{8}[A-Z]\b/

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const uid = (p) => `${p}_${crypto.randomUUID()}`
const J = (s, d = null) => (s ? JSON.parse(s) : d)
const str = (v, max) => (v === undefined || v === null || typeof v === 'object' ? null : String(v).trim().slice(0, max) || null)

export class Agent {
  constructor({ db, config, models, integrations, now = () => new Date().toISOString() }) {
    Object.assign(this, { db, config, models, integrations, now })
    this.listeners = new Set()
    this.background = new Set()
    this.creatingPm = new Set()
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

  history(campaignId, actor, action, detail = null) {
    this.db.prepare('insert into history (campaign_id, actor, action, detail, at) values (?, ?, ?, ?, ?)').run(campaignId, String(actor).slice(0, 80), action, detail ? String(detail).slice(0, 2000) : null, this.now())
  }

  // ---------- eventos para JARVIS HQ ----------
  publish({ status, campaign = null, activity, progress = 0 }) {
    const ev = { agent_id: AGENT_ID, task_id: campaign?.id ?? null, status, current_activity: String(activity).slice(0, 300), progress: Math.max(0, Math.min(100, Math.round(progress))), started_at: campaign?.created_at ?? null, updated_at: this.now() }
    const r = this.db.prepare('insert into status_events (agent_id, task_id, status, current_activity, progress, started_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)').run(ev.agent_id, ev.task_id, ev.status, ev.current_activity, ev.progress, ev.started_at, ev.updated_at)
    const out = { id: Number(r.lastInsertRowid), ...ev }
    for (const l of this.listeners) l(out)
    return out
  }

  statusEvents({ sinceId = 0, limit = 200 } = {}) {
    return this.db.prepare('select * from status_events where id > ? order by id limit ?').all(sinceId, limit)
  }

  currentStatus() {
    return this.db.prepare('select * from status_events order by id desc limit 1').get() ?? { agent_id: AGENT_ID, task_id: null, status: 'disponible', current_activity: 'Sin campañas', progress: 0, started_at: null, updated_at: this.now() }
  }

  publishCampaign(id, status = null) {
    const c = this.requireCampaign(id)
    const d = this.db.prepare('select status, count(*) n from drafts where campaign_id = ? group by status').all(id)
    const n = Object.fromEntries(d.map((x) => [x.status, x.n]))
    const total = d.reduce((a, x) => a + x.n, 0)
    const progress = this.progress(c, n, total)
    const st = status ?? (c.status === 'finalizada' || c.status === 'cancelada' ? 'completado' : n.en_revision ? 'revisando' : c.status === 'en_curso' ? 'analizando' : 'esperando')
    const activity = `${c.title}: ${CAMPAIGN_STATUS[c.status]} · ${APPROVAL[c.approval].toLowerCase()} · ${n.aprobado ?? 0}/${total} borradores aprobados${n.pendiente_aprobacion ? `, ${n.pendiente_aprobacion} esperan aprobación` : ''}`
    const last = this.db.prepare('select * from status_events where task_id = ? order by id desc limit 1').get(id)
    if (last && last.current_activity === activity && last.status === st) return
    this.publish({ status: st, campaign: c, activity, progress })
  }

  // Progreso real: estrategia y calendario, borradores aprobados, campaña aprobada, lanzada y cerrada.
  progress(c, n, total) {
    if (c.status === 'finalizada' || c.status === 'cancelada') return 100
    const approvedDrafts = total ? ((n.aprobado ?? 0) + (n.publicado ?? 0)) / total : 0
    const steps = [c.strategy_json ? 1 : 0, this.db.prepare('select 1 from calendar_items where campaign_id = ? limit 1').get(c.id) ? 1 : 0, approvedDrafts * 2, c.approval === 'aprobada' ? 1 : 0, c.status === 'en_curso' ? 1 : 0]
    return Math.round((steps.reduce((a, b) => a + b, 0) / 7) * 100)
  }

  // ---------- persona responsable ----------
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

  // ---------- clientes (solo datos del negocio) ----------
  createClient(body = {}, by = 'api') {
    const name = str(body.name, 120)
    if (!name || name.length < 2) throw new TaskError(400, 'Falta el nombre del cliente')
    const notes = str(body.notes, 2000)
    if (notes && PERSONAL.test(notes)) throw new TaskError(400, 'Las notas parecen contener datos personales (email, teléfono o DNI). Guarda solo datos del negocio.')
    if (body.website && !/^https?:\/\/[^\s]+$/.test(body.website)) throw new TaskError(400, 'website debe empezar por http:// o https://')
    const id = uid('cli')
    const now = this.now()
    this.db.prepare('insert into clients (id, name, sector, location, website, notes, source, example, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name, str(body.sector, 80), str(body.location, 80), str(body.website, 300), notes, str(body.source, 120) ?? `alta manual (${by})`, body.example ? 1 : 0, now, now)
    this.history(null, by, 'cliente_creado', name)
    return this.getClient(id)
  }

  async importClientFromCommerce({ opportunityId, name }, by = 'api') {
    if (!/^opp_/.test(opportunityId ?? '')) throw new TaskError(400, 'opportunityId no válido')
    let o
    try {
      o = await this.integrations.findOpportunity(opportunityId, name)
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    if (!o) throw new TaskError(404, 'PF COMMERCE no tiene esa oportunidad (busca también por nombre)')
    return this.createClient({ name: o.name, sector: o.sector, location: o.municipality, source: `PF COMMERCE (${o.id})`, example: o.example }, by)
  }

  getClient(id) {
    const c = this.db.prepare('select * from clients where id = ?').get(String(id))
    if (!c) throw new TaskError(404, 'Cliente no encontrado')
    const camps = this.db.prepare('select id, title, status, approval from campaigns where client_id = ? order by created_at desc').all(c.id)
    return { ...c, example: Boolean(c.example), campaigns: camps }
  }

  listClients() {
    return this.db.prepare('select * from clients order by name').all().map((c) => ({ ...c, example: Boolean(c.example), campaigns: this.db.prepare('select count(*) n from campaigns where client_id = ?').get(c.id).n }))
  }

  // ---------- campañas ----------
  requireCampaign(id) {
    const c = this.db.prepare('select * from campaigns where id = ?').get(String(id))
    if (!c) throw new TaskError(404, 'Campaña no encontrada')
    return c
  }

  async createCampaign(body = {}, by = 'api') {
    const client = this.getClient(body.clientId)
    let a
    try {
      a = analyzeBriefing(body.briefing, { today: this.today(), client })
    } catch (e) {
      if (e instanceof BriefError) throw new TaskError(400, e.message)
      throw e
    }
    const dateOk = (d) => !d || isDay(d)
    if (!dateOk(body.startDate) || !dateOk(body.endDate)) throw new TaskError(400, 'Fechas reales con formato AAAA-MM-DD')
    if (body.budgetEur !== undefined && body.budgetEur !== null) a.budget = { amount: Number(body.budgetEur), monthly: false, text: 'indicado al crear la campaña' }
    if (a.budget && !(a.budget.amount >= 0)) throw new TaskError(400, 'budgetEur no válido')
    const start = body.startDate ?? a.period?.start ?? this.today()
    const end = body.endDate ?? a.period?.end ?? addDaysIso(start, 27)
    if (end < start) throw new TaskError(400, 'La fecha de fin es anterior a la de inicio')
    // Los hechos reflejan lo que de verdad se usará (fechas y presupuesto indicados al crear la campaña ganan al briefing).
    const periodSource = body.startDate || body.endDate ? 'indicado al crear la campaña' : a.period ? 'deducido del briefing' : 'supuesto: 4 semanas desde hoy (hipótesis)'
    a.period = { start, end, text: a.period?.text ?? null, source: periodSource }
    a.facts = a.facts.filter((f) => !/^(Periodo|Presupuesto):/.test(f.text))
    if (a.budget) a.facts.push({ text: `Presupuesto: ${a.budget.amount} €${a.budget.monthly ? '/mes' : ''}`, source: body.budgetEur !== undefined && body.budgetEur !== null ? 'indicado al crear la campaña' : 'deducido del briefing' })
    if (periodSource !== 'supuesto: 4 semanas desde hoy (hipótesis)') a.facts.push({ text: `Periodo: ${start} → ${end}`, source: periodSource })
    const id = uid('cmp')
    const now = this.now()
    const title = str(body.title, 140) ?? `${OBJECTIVES[a.primaryObjective]} · ${client.name}`
    this.db.prepare('insert into campaigns (id, client_id, title, briefing, analysis_json, status, start_date, end_date, budget_eur, example, requested_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, client.id, title, String(body.briefing).trim(), JSON.stringify(a), 'preparada', start, end, a.budget?.amount ?? null, body.example || client.example ? 1 : 0, String(by).slice(0, 80), now, now)
    const camp = () => this.requireCampaign(id)
    this.publish({ status: 'preparando', campaign: camp(), activity: `Analizando el briefing de ${title}`, progress: 5 })
    this.source(id, 'briefing', 'Briefing del cliente', `Briefing recibido de ${by}`)
    if (body.jarvisTaskId) this.history(id, 'jarvis', 'encargo_recibido', String(body.jarvisTaskId).slice(0, 80))
    const strategy = buildStrategy(a, client)
    const seo = buildSeo(a, client)
    const kpis = defineKpis(a)
    this.db.prepare('update campaigns set strategy_json = ?, seo_json = ?, kpis_json = ? where id = ?').run(JSON.stringify(strategy), JSON.stringify(seo), JSON.stringify(kpis), id)
    this.publish({ status: 'preparando', campaign: camp(), activity: `Estrategia, SEO e indicadores listos: ${title}`, progress: 15 })
    const items = buildCalendar(strategy, { start, end })
    const ins = this.db.prepare('insert into calendar_items (id, campaign_id, date, channel, format, pillar, topic) values (?, ?, ?, ?, ?, ?, ?)')
    for (const it of items) ins.run(uid('cal'), id, it.date, it.channel, it.format, it.pillar, it.topic)
    // Borradores: las primeras publicaciones del calendario y, si hay presupuesto, los anuncios.
    const first = this.db.prepare('select * from calendar_items where campaign_id = ? order by date limit ?').all(id, Math.max(0, Math.min(30, body.drafts ?? 8)))
    for (const it of first) await this.generateDraft(it.id, { by: AGENT_ID })
    for (const s of strategy.budgetSplit) await this.createAdDraft(id, s.channel)
    // Encargos que recogen PF DESIGN y PF RESEARCH (GET /v1/handoffs). «business» va aparte del texto para no tener que interpretarlo.
    const business = { name: client.name, sector: a.sectorName ?? client.sector ?? null, city: a.location ?? client.location ?? null, website: client.website ?? null }
    this.handoff(id, 'pf-design', 'creatividades', { business, request: 'Preparar imágenes y vídeos para los borradores aprobados. Usar fotos reales del negocio; nada de imágenes que aparenten ser del cliente sin serlo.', items: first.map((x) => ({ date: x.date, channel: x.channel, format: x.format, topic: x.topic })) })
    this.handoff(id, 'research-agent', 'investigacion_competidores', { business, request: `Identificar 3–5 competidores de ${client.name}${a.location ? ` en ${a.location}` : ''} (${a.sectorName}) con fuentes públicas autorizadas. Para cada dato: texto, tipo (hecho/estimación/hipótesis) y fuente.`, reportTo: 'POST /v1/handoffs/{id}/complete {result: {competitors: [{name, website, findings: [{text, type, source}]}]}}' })
    this.history(id, by, 'campana_creada', `${title} · ${items.length} publicaciones en el calendario`)
    this.log(id, 'info', `Campaña creada: ${title}`)
    this.publishCampaign(id, 'esperando')
    return this.getCampaign(id)
  }

  source(campaignId, kind, reference, title = null, note = null) {
    const id = uid('src')
    this.db.prepare('insert into sources (id, campaign_id, kind, reference, title, retrieved_at, note) values (?, ?, ?, ?, ?, ?, ?)').run(id, campaignId, kind, String(reference).slice(0, 500), title ? String(title).slice(0, 200) : null, this.now(), note ? String(note).slice(0, 500) : null)
    return id
  }

  facts(c) {
    const a = J(c.analysis_json)
    const client = this.getClient(c.client_id)
    const metrics = this.db.prepare('select value from metrics where campaign_id = ?').all(c.id).map((m) => String(m.value))
    return [c.briefing, client.name, client.notes ?? '', ...a.facts.map((f) => f.text), ...metrics]
  }

  setKpiTarget(campaignId, { key, target }, by = 'api') {
    const c = this.requireCampaign(campaignId)
    const kpis = J(c.kpis_json, [])
    const k = kpis.find((x) => x.key === key)
    if (!k) throw new TaskError(404, 'Indicador no encontrado')
    const v = target === null || target === '' ? null : Number(target)
    if (v !== null && !(v >= 0)) throw new TaskError(400, 'target no válido')
    Object.assign(k, { target: v, targetSource: v === null ? null : `fijado por ${by} el ${this.today()}`, note: v === null ? 'Sin objetivo numérico' : null })
    this.db.prepare('update campaigns set kpis_json = ?, updated_at = ? where id = ?').run(JSON.stringify(kpis), this.now(), c.id)
    this.history(c.id, by, 'objetivo_fijado', `${k.label}: ${v ?? 'sin objetivo'}`)
    return kpis
  }

  // ---------- borradores ----------
  async generateDraft(itemId, { by = 'api', useModel } = {}) {
    const it = this.db.prepare('select * from calendar_items where id = ?').get(String(itemId))
    if (!it) throw new TaskError(404, 'Publicación del calendario no encontrada')
    if (it.draft_id) return this.getDraft(it.draft_id)
    const c = this.requireCampaign(it.campaign_id)
    const id = await this.newDraft(c, { channel: it.channel, format: it.format, pillar: it.pillar, topic: it.topic }, it.id, { by, useModel })
    this.db.prepare("update calendar_items set draft_id = ?, status = 'con_borrador' where id = ?").run(id, it.id)
    return this.getDraft(id)
  }

  async createAdDraft(campaignId, channel) {
    const c = this.requireCampaign(campaignId)
    if (!['google_ads', 'meta_ads'].includes(channel)) throw new TaskError(400, 'channel debe ser google_ads o meta_ads')
    const id = await this.newDraft(c, { channel, format: channel === 'google_ads' ? 'anuncio_busqueda' : 'anuncio_social', pillar: 'Anuncio', topic: J(c.strategy_json).cta }, null, { by: AGENT_ID })
    return this.getDraft(id)
  }

  async newDraft(c, item, itemId, { by, useModel = this.config.models.useModels }) {
    const client = this.getClient(c.client_id)
    const analysis = J(c.analysis_json)
    const strategy = J(c.strategy_json)
    let { kind, content } = draftFromTemplate({ client, analysis, strategy, item })
    let origin = 'plantilla'
    const id = uid('drf')
    if (useModel && this.models) {
      const out = await this.models.run({
        role: 'redaccion', taskId: id, maxTokens: 900,
        system: 'Eres redactor de marketing de una agencia española. Mejora el borrador manteniendo el mismo JSON y los límites del canal. PROHIBIDO inventar cifras, testimonios, premios, ofertas o datos del cliente: deja [MARCADOR] si falta algo. Responde solo con JSON.',
        prompt: `CLIENTE: ${client.name} (${analysis.sectorName}${analysis.location ? `, ${analysis.location}` : ''})\nOBJETIVO: ${OBJECTIVES[analysis.primaryObjective]}\nCANAL: ${CHANNELS[item.channel]} · ${DRAFT_KINDS[kind]}\nTEMA: ${item.topic}\nBORRADOR:\n${JSON.stringify(content)}`,
      })
      const parsed = out.text ? parseModelDraft(out.text, kind) : null
      if (parsed) {
        content = { ...content, ...parsed }
        origin = `modelo:${out.modelId}`
      } else this.log(c.id, 'info', `Borrador con plantilla (${out.text ? 'respuesta del modelo no válida' : out.tried.map((t) => `${t.id}: ${t.skipped ?? t.error}`).join('; ') || 'sin modelos'})`)
    }
    const checks = checkDraft({ kind, channel: item.channel, content }, { facts: this.facts(c), sector: analysis.sector })
    const now = this.now()
    this.db.prepare('insert into drafts (id, campaign_id, item_id, channel, kind, content_json, checks_json, origin, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, c.id, itemId, item.channel, kind, JSON.stringify(content), JSON.stringify(checks), origin, 'borrador', now, now)
    this.history(c.id, by, 'borrador_creado', `${CHANNELS[item.channel]} · ${DRAFT_KINDS[kind]} (${origin})`)
    return id
  }

  requireDraft(id) {
    const d = this.db.prepare('select * from drafts where id = ?').get(String(id))
    if (!d) throw new TaskError(404, 'Borrador no encontrado')
    return d
  }

  draftView(d) {
    const it = d.item_id ? this.db.prepare('select date, pillar, topic, format from calendar_items where id = ?').get(d.item_id) : null
    return { id: d.id, campaignId: d.campaign_id, channel: d.channel, channelName: CHANNELS[d.channel], kind: d.kind, kindLabel: DRAFT_KINDS[d.kind], date: it?.date ?? null, pillar: it?.pillar ?? null, topic: it?.topic ?? null, content: J(d.content_json), checks: J(d.checks_json), origin: d.origin, status: d.status, statusLabel: DRAFT_STATUS[d.status], version: d.version, review: J(d.review_json), approvedBy: d.approved_by, approvedAt: d.approved_at, updatedAt: d.updated_at }
  }

  getDraft(id) {
    return this.draftView(this.requireDraft(id))
  }

  listDrafts({ campaign, status, channel } = {}) {
    return this.db.prepare('select d.*, c.title campaign_title, c.example from drafts d join campaigns c on c.id = d.campaign_id order by d.updated_at desc limit 1000').all()
      .filter((d) => (!campaign || d.campaign_id === campaign) && (!status || d.status === status) && (!channel || d.channel === channel))
      .map((d) => ({ ...this.draftView(d), campaignTitle: d.campaign_title, example: Boolean(d.example) }))
  }

  updateDraft(id, { content }, by = 'api') {
    const d = this.requireDraft(id)
    if (['publicado'].includes(d.status)) throw new TaskError(409, 'Un borrador publicado no se modifica: crea uno nuevo')
    if (!content || typeof content !== 'object') throw new TaskError(400, 'Falta content')
    const merged = { ...J(d.content_json), ...content }
    if (JSON.stringify(merged).length > 50_000) throw new TaskError(413, 'Contenido demasiado grande')
    const c = this.requireCampaign(d.campaign_id)
    const checks = checkDraft({ kind: d.kind, channel: d.channel, content: merged }, { facts: this.facts(c), sector: J(c.analysis_json).sector })
    // La nueva versión necesita otra revisión; se conserva la cadena de PF QUALITY para que sea una nueva ronda.
    const chainId = J(d.review_json)?.chainId
    this.db.prepare("update drafts set content_json = ?, checks_json = ?, version = version + 1, status = 'borrador', review_json = ?, approved_by = null, approved_at = null, updated_at = ? where id = ?").run(JSON.stringify(merged), JSON.stringify(checks), chainId ? JSON.stringify({ chainId }) : null, this.now(), d.id)
    // Una aprobación pedida para la versión anterior deja de valer.
    this.db.prepare("update authorizations set status = 'anulada', note = 'El borrador cambió después de pedir la aprobación', decided_at = ? where target_id = ? and status = 'pendiente'").run(this.now(), d.id)
    this.history(d.campaign_id, by, 'borrador_editado', `v${d.version + 1}${d.status === 'aprobado' ? ' (la aprobación anterior queda anulada)' : ''}`)
    this.publishCampaign(d.campaign_id)
    return this.getDraft(id)
  }

  async submitDraftReview(id, by = 'api') {
    const d = this.requireDraft(id)
    if (!['borrador', 'revisado', 'rechazado'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    if (!this.integrations.configured('pf-quality')) throw new TaskError(409, 'PF QUALITY no está conectado (QUALITY_URL)')
    const c = this.requireCampaign(d.campaign_id)
    const client = this.getClient(c.client_id)
    const prev = J(d.review_json)
    const content = J(d.content_json)
    const body = prev?.chainId
      ? { chainId: prev.chainId, result: content }
      : { sourceAgent: AGENT_ID, workType: d.kind === 'newsletter' ? 'email' : 'diseno', project: c.title, title: `${client.name} · ${CHANNELS[d.channel]} · ${DRAFT_KINDS[d.kind]}`, request: { text: `${c.briefing}\n\nCanal: ${CHANNELS[d.channel]} (${DRAFT_KINDS[d.kind]}). No inventar cifras, testimonios ni datos del cliente.`, requirements: [{ text: 'Sin cifras, testimonios ni resultados inventados', essential: true }], demo: Boolean(c.example) }, result: content, meta: { businessName: client.name }, example: Boolean(c.example) }
    let r
    try {
      r = await this.integrations.submitReview(body)
    } catch (e) {
      throw new TaskError(502, e.message)
    }
    // Si el borrador se editó mientras se enviaba, la revisión es de la versión anterior: la nueva tendrá que enviarse.
    if (this.requireDraft(d.id).version !== d.version) throw new TaskError(409, 'El borrador cambió mientras se enviaba a PF QUALITY: vuelve a pedir la revisión')
    this.db.prepare("update drafts set status = 'en_revision', review_json = ?, updated_at = ? where id = ?").run(JSON.stringify({ reviewId: r.id, chainId: r.chainId, sentAt: this.now(), version: d.version }), this.now(), d.id)
    this.history(d.campaign_id, by, 'revision_solicitada', `PF QUALITY ${r.id}`)
    this.publishCampaign(d.campaign_id, 'revisando')
    return this.getDraft(id)
  }

  // Consulta a PF QUALITY las revisiones pendientes (la llama el servidor cada SYNC_SECONDS).
  async tick() {
    if (!this.integrations.configured('pf-quality')) return
    for (const d of this.db.prepare("select * from drafts where status = 'en_revision'").all()) {
      const rv = J(d.review_json, {})
      try {
        const st = await this.integrations.reviewState(rv.reviewId)
        const cur = this.requireDraft(d.id)
        if (cur.status !== 'en_revision' || J(cur.review_json, {}).reviewId !== rv.reviewId) continue // editado mientras tanto
        if (!st.done) {
          if (st.status === 'error') this.applyReview(d.id, { decision: 'INSUFFICIENT_EVIDENCE', issues: [{ severity: 'medio', description: `PF QUALITY no pudo revisar: ${st.error ?? 'error'}` }] }, 'pf-quality')
          continue
        }
        this.applyReview(d.id, st, 'pf-quality')
      } catch (e) {
        this.log(d.campaign_id, 'error', `Consulta a PF QUALITY: ${e.message}`)
      }
    }
  }

  // Resultado de la revisión (de PF QUALITY, o informado a mano si no está conectado).
  applyReview(id, { decision, score = null, issues = [] }, by) {
    const d = this.requireDraft(id)
    if (!['APPROVED', 'APPROVED_WITH_NOTES', 'NEEDS_REVISION', 'REJECTED', 'INSUFFICIENT_EVIDENCE'].includes(decision)) throw new TaskError(400, 'decision no válida')
    if (!['en_revision', 'borrador'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    const rv = { ...J(d.review_json, {}), decision, score, issues: (issues ?? []).slice(0, 50), by, at: this.now(), version: d.version }
    this.db.prepare('update drafts set status = ?, review_json = ?, updated_at = ? where id = ?').run(APPROVED.includes(decision) ? 'revisado' : 'borrador', JSON.stringify(rv), this.now(), d.id)
    this.history(d.campaign_id, by, 'revision_recibida', `${decision}${score !== null ? ` (${score}/100)` : ''}`)
    this.publishCampaign(d.campaign_id)
    return this.getDraft(id)
  }

  requestDraftApproval(id, by = 'api') {
    const d = this.requireDraft(id)
    if (!['borrador', 'revisado'].includes(d.status)) throw new TaskError(409, `El borrador está ${DRAFT_STATUS[d.status].toLowerCase()}`)
    const checks = J(d.checks_json)
    if (!checks.ok) throw new TaskError(409, `Hay ${checks.blocking} problema(s) que impiden pedir la aprobación: ${checks.issues.filter((i) => ['critico', 'alto'].includes(i.severity)).map((i) => i.message).slice(0, 3).join(' · ')}`)
    const rv = J(d.review_json)
    if (this.integrations.configured('pf-quality') && !(rv && APPROVED.includes(rv.decision) && rv.version === d.version)) throw new TaskError(409, 'Antes de pedir la aprobación, PF QUALITY debe aprobar esta versión')
    const c = this.requireCampaign(d.campaign_id)
    if (c.status === 'cancelada') throw new TaskError(409, 'La campaña está cancelada')
    const kind = d.kind === 'newsletter' ? 'envio' : ['anuncio_busqueda', 'anuncio_social'].includes(d.kind) ? 'gasto' : 'publicacion'
    const split = (J(c.strategy_json).budgetSplit ?? []).find((s) => s.channel === d.channel)
    const aid = uid('aut')
    this.db.prepare('insert into authorizations (id, campaign_id, target_id, kind, description, amount_eur, status, requested_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(aid, c.id, d.id, kind, `${AUTH_KIND[kind]}: ${CHANNELS[d.channel]} · ${DRAFT_KINDS[d.kind]} (v${d.version})${rv ? '' : ' · SIN revisión de PF QUALITY'}`, kind === 'gasto' ? split?.amountEur ?? null : null, 'pendiente', String(by).slice(0, 80), this.now())
    this.db.prepare("update drafts set status = 'pendiente_aprobacion', updated_at = ? where id = ?").run(this.now(), d.id)
    this.history(c.id, by, 'aprobacion_pedida', AUTH_KIND[kind])
    this.notify({ agent: AGENT_ID, type: 'authorization_required', campaign_id: c.id, authorization_id: aid, kind })
    this.publishCampaign(c.id, 'esperando')
    return this.getDraft(id)
  }

  requestCampaignApproval(id, by = 'api') {
    const c = this.requireCampaign(id)
    if (['finalizada', 'cancelada'].includes(c.status)) throw new TaskError(409, 'La campaña ya está cerrada')
    if (c.approval === 'pendiente' || c.approval === 'aprobada') throw new TaskError(409, `La campaña ya está ${APPROVAL[c.approval].toLowerCase()}`)
    const kind = c.budget_eur > 0 ? 'gasto' : 'campana'
    this.db.prepare('insert into authorizations (id, campaign_id, target_id, kind, description, amount_eur, status, requested_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(uid('aut'), c.id, c.id, kind, `${AUTH_KIND[kind]}: ${c.title}${c.budget_eur > 0 ? ` · presupuesto ${c.budget_eur} €` : ' · sin gasto'}`, c.budget_eur ?? null, 'pendiente', String(by).slice(0, 80), this.now())
    this.db.prepare("update campaigns set approval = 'pendiente', updated_at = ? where id = ?").run(this.now(), c.id)
    this.history(c.id, by, 'aprobacion_campana_pedida', null)
    this.publishCampaign(c.id, 'esperando')
    return this.getCampaign(id)
  }

  decideAuthorization(id, { approve, passphrase, note }) {
    const a = this.db.prepare('select * from authorizations where id = ?').get(String(id))
    if (!a) throw new TaskError(404, 'Autorización no encontrada')
    if (a.status !== 'pendiente') throw new TaskError(409, `Ya está ${a.status}`)
    const name = this.verifyAuthorizer(passphrase)
    const now = this.now()
    this.db.prepare('update authorizations set status = ?, decided_by = ?, note = ?, decided_at = ? where id = ?').run(approve ? 'aprobada' : 'rechazada', name, str(note, 500), now, a.id)
    if (a.target_id?.startsWith('drf_')) this.db.prepare('update drafts set status = ?, approved_by = ?, approved_at = ?, updated_at = ? where id = ?').run(approve ? 'aprobado' : 'rechazado', approve ? name : null, approve ? now : null, now, a.target_id)
    if (a.target_id?.startsWith('cmp_')) this.db.prepare('update campaigns set approval = ?, updated_at = ? where id = ?').run(approve ? 'aprobada' : 'rechazada', now, a.campaign_id)
    this.history(a.campaign_id, name, approve ? 'autorizado' : 'rechazado', `${a.description}${note ? ` · ${note}` : ''}`)
    this.publishCampaign(a.campaign_id)
    return this.db.prepare('select * from authorizations where id = ?').get(a.id)
  }

  listAuthorizations({ status } = {}) {
    return this.db.prepare(`select a.*, c.title campaign_title, c.example from authorizations a join campaigns c on c.id = a.campaign_id ${status ? 'where a.status = ?' : ''} order by a.created_at desc limit 500`).all(...(status ? [status] : []))
  }

  // La publicación la hace una persona (o JARVIS con su permiso); aquí solo se registra.
  markPublished(id, { url, by = 'api' } = {}) {
    const d = this.requireDraft(id)
    if (d.status !== 'aprobado') throw new TaskError(409, 'Solo se registra como publicado un borrador aprobado')
    if (url && !/^https?:\/\//.test(url)) throw new TaskError(400, 'url no válida')
    this.db.prepare("update drafts set status = 'publicado', review_json = ?, updated_at = ? where id = ?").run(JSON.stringify({ ...J(d.review_json, {}), publishedUrl: url ?? null, publishedBy: by, publishedAt: this.now() }), this.now(), d.id)
    if (d.item_id) this.db.prepare("update calendar_items set status = 'publicado' where id = ?").run(d.item_id)
    this.history(d.campaign_id, by, 'publicado', url ?? 'sin enlace')
    this.publishCampaign(d.campaign_id)
    return this.getDraft(id)
  }

  setCampaignStatus(id, { status, passphrase, note }, by = 'api') {
    const c = this.requireCampaign(id)
    if (status === 'en_curso') {
      if (c.approval !== 'aprobada') throw new TaskError(409, 'La campaña necesita estar aprobada antes de empezar')
      if (c.status !== 'preparada') throw new TaskError(409, `La campaña está ${CAMPAIGN_STATUS[c.status].toLowerCase()}`)
    } else if (status === 'finalizada') {
      if (c.status !== 'en_curso') throw new TaskError(409, 'Solo se finaliza una campaña en curso')
    } else if (status === 'cancelada') {
      if (['finalizada', 'cancelada'].includes(c.status)) throw new TaskError(409, 'La campaña ya está cerrada')
      by = this.verifyAuthorizer(passphrase)
    } else throw new TaskError(400, 'status debe ser en_curso, finalizada o cancelada')
    this.db.prepare('update campaigns set status = ?, updated_at = ? where id = ?').run(status, this.now(), c.id)
    if (status === 'cancelada') {
      this.db.prepare("update authorizations set status = 'anulada', note = 'Campaña cancelada', decided_at = ? where campaign_id = ? and status = 'pendiente'").run(this.now(), c.id)
      this.db.prepare("update drafts set status = 'revisado', updated_at = ? where campaign_id = ? and status = 'pendiente_aprobacion'").run(this.now(), c.id)
      if (c.approval === 'pendiente') this.db.prepare("update campaigns set approval = 'rechazada' where id = ?").run(c.id)
    }
    this.history(c.id, by, `campana_${status}`, str(note, 500))
    if (status === 'finalizada') this.notify({ agent: AGENT_ID, type: 'campaign_report', campaign_id: c.id, report: this.report(c.id) })
    this.publishCampaign(c.id)
    return this.getCampaign(id)
  }

  // ---------- competidores y fuentes ----------
  addCompetitor(campaignId, body, by = 'api') {
    const { name, website, findings = [] } = body && typeof body === 'object' ? body : {}
    const c = this.requireCampaign(campaignId)
    if (!str(name, 120)) throw new TaskError(400, 'Falta el nombre del competidor')
    if (!Array.isArray(findings)) throw new TaskError(400, 'findings debe ser una lista')
    const clean = findings.slice(0, 50).map((f) => {
      if (!f || typeof f !== 'object') throw new TaskError(400, 'Cada dato debe ser {text, type, source}')
      const type = FACT_TYPES.includes(f.type) ? f.type : 'hipótesis'
      const text = str(f.text, 500)
      if (!text) throw new TaskError(400, 'Cada dato necesita texto')
      if (type === 'hecho' && !str(f.source, 500)) throw new TaskError(400, `Un hecho necesita fuente: «${text}»`)
      if (PERSONAL.test(text)) throw new TaskError(400, 'No se guardan datos personales de competidores')
      return { text, type, source: str(f.source, 500) ?? `aportado por ${by}` }
    })
    const id = uid('cmpt')
    this.db.prepare('insert into competitors (id, campaign_id, name, website, findings_json, created_at) values (?, ?, ?, ?, ?, ?)').run(id, c.id, str(name, 120), str(website, 300), JSON.stringify(clean), this.now())
    for (const s of new Set(clean.filter((f) => f.type === 'hecho').map((f) => f.source))) this.source(c.id, 'competidor', s, name, `aportado por ${by}`)
    this.history(c.id, by, 'competidor_anadido', `${name} · ${clean.length} dato(s)`)
    return this.competitors(c.id)
  }

  async readCompetitorWeb(campaignId, { name, url }, by = 'api') {
    const c = this.requireCampaign(campaignId)
    if (!this.config.allowWebFetch) throw new TaskError(409, 'La lectura de webs públicas está desactivada (ALLOW_WEB_FETCH=false)')
    let r
    try {
      r = await readCompetitorPage(url, { fetchImpl: this.integrations.fetchImpl ?? fetch, lookup: this.lookup, timeoutMs: this.config.fetchTimeoutMs, maxKb: this.config.maxPageKb, now: this.now() })
    } catch (e) {
      if (e instanceof ResearchError) throw new TaskError(422, e.message)
      throw new TaskError(502, `No se pudo leer la página: ${e.message}`)
    }
    const id = uid('cmpt')
    this.db.prepare('insert into competitors (id, campaign_id, name, website, findings_json, created_at) values (?, ?, ?, ?, ?, ?)').run(id, c.id, str(name, 120) ?? r.source.title, r.source.reference, JSON.stringify(r.findings), this.now())
    this.source(c.id, 'web_publica', r.source.reference, r.source.title, r.note)
    this.history(c.id, by, 'web_competidor_leida', r.source.reference)
    return { competitors: this.competitors(c.id), note: r.note }
  }

  competitors(campaignId) {
    return this.db.prepare('select * from competitors where campaign_id = ? order by created_at').all(campaignId).map((x) => ({ ...x, findings: J(x.findings_json, []) }))
  }

  // ---------- métricas (solo aportadas) ----------
  addMetrics(campaignId, items, by = 'api') {
    const c = this.requireCampaign(campaignId)
    if (!Array.isArray(items) || !items.length) throw new TaskError(400, 'Envía una lista de métricas {date, channel, metric, value, source}')
    if (items.length > 5000) throw new TaskError(413, 'Máximo 5000 filas por envío')
    items.forEach((m, i) => {
      const err = validateMetric(m)
      if (err) throw new TaskError(400, `Fila ${i + 1}: ${err}`)
    })
    const rows = items.map((m) => ({ date: m.date, channel: str(m.channel, 40) ?? 'general', metric: normMetric(m.metric), value: Number(String(m.value).replace(',', '.')), source: str(m.source, 200) ?? `aportado por ${by}` }))
    const ins = this.db.prepare('insert into metrics (campaign_id, date, channel, metric, value, source, created_at) values (?, ?, ?, ?, ?, ?, ?)')
    const del = this.db.prepare('delete from metrics where campaign_id = ? and date = ? and channel = ? and metric = ? and source = ?')
    let replaced = 0
    this.db.exec('begin immediate')
    try {
      // Volver a subir el mismo dato (fecha, canal, métrica y fuente) lo sustituye: así un CSV repetido no duplica los totales.
      // Dentro de un mismo envío sí se suman (p. ej. varios anuncios del mismo canal y día).
      for (const m of rows) replaced += Number(del.run(c.id, m.date, m.channel, m.metric, m.source).changes)
      for (const m of rows) ins.run(c.id, m.date, m.channel, m.metric, m.value, m.source, this.now())
      this.db.exec('commit')
    } catch (e) {
      this.db.exec('rollback')
      throw e
    }
    const detail = `${rows.length} fila(s)${replaced ? `, ${replaced} anterior(es) sustituida(s)` : ''}`
    this.source(c.id, 'metricas', `Métricas aportadas por ${by}`, detail)
    this.history(c.id, by, 'metricas_anadidas', detail)
    this.publishCampaign(c.id, 'analizando')
    return this.results(c.id)
  }

  importMetricsCsv(campaignId, text, by = 'api') {
    const { items, errors } = parseMetricsCsv(text)
    if (errors.length) throw new TaskError(400, errors.slice(0, 5).join(' · '))
    return this.addMetrics(campaignId, items, by)
  }

  results(campaignId) {
    const c = this.requireCampaign(campaignId)
    const rows = this.db.prepare('select * from metrics where campaign_id = ? order by date').all(c.id)
    const t = totals(rows)
    const byChannel = {}
    for (const r of rows) (byChannel[r.channel] ??= []).push(r)
    return {
      campaignId: c.id, rows: rows.length, totals: t, derived: derive(t), derivedLabels: DERIVED_LABEL,
      byChannel: Object.fromEntries(Object.entries(byChannel).map(([ch, list]) => [ch, { totals: totals(list), derived: derive(totals(list)) }])),
      kpis: compare(J(c.kpis_json, []), rows, { start: c.start_date, end: c.end_date, today: this.today() }).map((k) => ({ ...k, statusLabel: STATUS_LABEL[k.status] })),
      sources: [...new Set(rows.map((r) => r.source))],
      note: rows.length ? 'Datos aportados; los derivados se calculan con ellos. Las proyecciones son estimaciones.' : 'Sin métricas: aporta los datos de las plataformas (a mano o CSV). PF MARKETING no inventa resultados.',
    }
  }

  // ---------- encargos a otros agentes ----------
  handoff(campaignId, agent, kind, payload) {
    const id = uid('hof')
    const now = this.now()
    this.db.prepare('insert into handoffs (id, campaign_id, agent, kind, payload_json, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)').run(id, campaignId, agent, kind, JSON.stringify(payload), 'pendiente', now, now)
    return id
  }

  listHandoffs({ agent, status } = {}) {
    return this.db.prepare('select h.*, c.title campaign_title, c.example from handoffs h join campaigns c on c.id = h.campaign_id order by h.created_at desc').all()
      .filter((h) => (!agent || h.agent === agent) && (!status || h.status === status))
      .map((h) => ({ id: h.id, campaignId: h.campaign_id, campaignTitle: h.campaign_title, agent: h.agent, agentName: AGENT_NAMES[h.agent] ?? h.agent, agentExists: EXISTS[h.agent] ?? false, kind: h.kind, payload: J(h.payload_json), status: h.status, result: J(h.result_json), example: Boolean(h.example), createdAt: h.created_at, updatedAt: h.updated_at }))
  }

  completeHandoff(id, { result, status = 'completado' } = {}, by = 'api') {
    const h = this.db.prepare('select * from handoffs where id = ?').get(String(id))
    if (!h) throw new TaskError(404, 'Encargo no encontrado')
    if (h.status !== 'pendiente') throw new TaskError(409, `El encargo ya está ${h.status}`)
    if (!['completado', 'rechazado'].includes(status)) throw new TaskError(400, 'status debe ser completado o rechazado')
    if (h.kind === 'investigacion_competidores' && status === 'completado') {
      if (!Array.isArray(result?.competitors)) throw new TaskError(400, 'result.competitors debe ser una lista')
    }
    // Todo o nada: si un competidor no es válido no se guarda ninguno y el encargo sigue pendiente.
    this.db.exec('begin immediate')
    try {
      if (h.kind === 'investigacion_competidores' && status === 'completado') for (const comp of result.competitors.slice(0, 20)) this.addCompetitor(h.campaign_id, comp, by)
      this.db.prepare('update handoffs set status = ?, result_json = ?, updated_at = ? where id = ?').run(status, JSON.stringify(result ?? null), this.now(), h.id)
      this.history(h.campaign_id, by, 'encargo_' + status, `${AGENT_NAMES[h.agent]}: ${h.kind}`)
      this.db.exec('commit')
    } catch (e) {
      this.db.exec('rollback')
      throw e
    }
    return this.listHandoffs().find((x) => x.id === h.id)
  }

  async createPmProject(campaignId, by = 'api') {
    const c = this.requireCampaign(campaignId)
    if (c.pm_project_id) throw new TaskError(409, `Ya tiene proyecto en PF PROJECT MANAGER (${c.pm_project_id})`)
    if (this.creatingPm.has(c.id)) throw new TaskError(409, 'El proyecto ya se está creando')
    const s = J(c.strategy_json)
    const n = this.db.prepare('select count(*) n from calendar_items where campaign_id = ?').get(c.id).n
    const request = `Campaña de marketing «${c.title}». ${s.summary} Producir ${n} publicaciones del calendario editorial y las creatividades, revisar con PF QUALITY y preparar la publicación (requiere autorización). Del ${c.start_date} al ${c.end_date}.`
    let r
    this.creatingPm.add(c.id)
    try {
      r = await this.integrations.createProject({ request, title: c.title, deadline: c.start_date, budgetEur: c.budget_eur ?? undefined, type: 'generico', requestedBy: AGENT_ID })
    } catch (e) {
      throw new TaskError(502, e.message)
    } finally {
      this.creatingPm.delete(c.id)
    }
    this.db.prepare('update campaigns set pm_project_id = ?, updated_at = ? where id = ?').run(r.id, this.now(), c.id)
    this.history(c.id, by, 'proyecto_creado_pm', r.id)
    return this.getCampaign(c.id)
  }

  notify(body) {
    if (!this.integrations?.configured('jarvis')) return
    const p = this.integrations.notifyJarvis(body).catch((e) => this.log(body.campaign_id ?? null, 'error', `No se pudo avisar a JARVIS: ${e.message}`))
    this.background.add(p)
    p.finally(() => this.background.delete(p))
  }

  async idle() {
    await Promise.all([...this.background])
  }

  // ---------- consultas ----------
  summary(c) {
    const client = this.db.prepare('select name, example from clients where id = ?').get(c.client_id)
    const d = this.db.prepare('select status, count(*) n from drafts where campaign_id = ? group by status').all(c.id)
    const n = Object.fromEntries(d.map((x) => [x.status, x.n]))
    const total = d.reduce((a, x) => a + x.n, 0)
    const a = J(c.analysis_json)
    const res = this.results(c.id)
    return {
      id: c.id, title: c.title, clientId: c.client_id, clientName: client?.name, objective: a.primaryObjective, objectiveLabel: OBJECTIVES[a.primaryObjective], sectorName: a.sectorName,
      status: c.status, statusLabel: CAMPAIGN_STATUS[c.status], approval: c.approval, approvalLabel: APPROVAL[c.approval], startDate: c.start_date, endDate: c.end_date, budgetEur: c.budget_eur,
      draftsTotal: total, draftsApproved: (n.aprobado ?? 0) + (n.publicado ?? 0), draftsPending: n.pendiente_aprobacion ?? 0, draftsBlocked: this.db.prepare("select count(*) n from drafts where campaign_id = ? and json_extract(checks_json, '$.ok') = 0 and status = 'borrador'").get(c.id).n,
      progress: this.progress(c, n, total), metricsRows: res.rows, kpisMet: res.kpis.filter((k) => k.status === 'cumplido').length, kpisTotal: res.kpis.length, kpisBehind: res.kpis.filter((k) => k.status === 'por_debajo').length,
      pmProjectId: c.pm_project_id, example: Boolean(c.example), createdAt: c.created_at, updatedAt: c.updated_at,
    }
  }

  getCampaign(id) {
    const c = this.requireCampaign(id)
    return {
      ...this.summary(c), briefing: c.briefing, analysis: J(c.analysis_json), strategy: J(c.strategy_json), seo: J(c.seo_json), kpis: J(c.kpis_json, []),
      calendar: this.db.prepare('select * from calendar_items where campaign_id = ? order by date, channel').all(c.id), drafts: this.listDrafts({ campaign: c.id }),
      competitors: this.competitors(c.id), sources: this.db.prepare('select * from sources where campaign_id = ? order by retrieved_at').all(c.id), results: this.results(c.id),
      authorizations: this.db.prepare('select * from authorizations where campaign_id = ? order by created_at').all(c.id), handoffs: this.listHandoffs().filter((h) => h.campaignId === c.id),
      history: this.db.prepare('select * from history where campaign_id = ? order by id desc limit 300').all(c.id),
    }
  }

  listCampaigns({ status, client, q } = {}) {
    return this.db.prepare('select * from campaigns order by updated_at desc limit 500').all()
      .filter((c) => (!status || c.status === status) && (!client || c.client_id === client) && (!q || `${c.title} ${c.briefing}`.toLowerCase().includes(String(q).toLowerCase())))
      .map((c) => this.summary(c))
  }

  calendar({ from, to, campaign } = {}) {
    const start = from ?? this.today().slice(0, 8) + '01'
    const end = to ?? '9999-12-31'
    return this.db.prepare('select i.*, c.title campaign_title, c.example, cl.name client_name, d.status draft_status from calendar_items i join campaigns c on c.id = i.campaign_id join clients cl on cl.id = c.client_id left join drafts d on d.id = i.draft_id where i.date between ? and ? order by i.date').all(start, end)
      .filter((i) => !campaign || i.campaign_id === campaign)
      .map((i) => ({ id: i.id, date: i.date, campaignId: i.campaign_id, campaignTitle: i.campaign_title, clientName: i.client_name, channel: i.channel, channelName: CHANNELS[i.channel], format: i.format, pillar: i.pillar, topic: i.topic, draftId: i.draft_id, draftStatus: i.draft_status, status: i.status, example: Boolean(i.example) }))
  }

  // Informe de campaña: hechos (datos aportados), estimaciones (derivados y proyecciones) e hipótesis.
  report(campaignId) {
    const g = this.getCampaign(campaignId)
    const r = g.results
    return {
      agent_id: AGENT_ID, campaign_id: g.id, title: g.title, client: g.clientName, status: g.status, approval: g.approval, period: { start: g.startDate, end: g.endDate }, budget_eur: g.budgetEur, example: g.example,
      facts: [
        ...g.analysis.facts.map((f) => ({ text: f.text, source: f.source })),
        ...Object.entries(r.totals).map(([k, v]) => ({ text: `${METRICS[k] ?? k}: ${v}`, source: r.sources.join(', ') || 'métricas aportadas' })),
        ...g.competitors.flatMap((c) => c.findings.filter((f) => f.type === 'hecho').map((f) => ({ text: `${c.name}: ${f.text}`, source: f.source }))),
      ],
      estimates: [
        ...Object.entries(r.derived).map(([k, v]) => ({ text: `${DERIVED_LABEL[k]}: ${v}`, basis: 'calculado con los datos aportados' })),
        ...r.kpis.filter((k) => k.projection !== null).map((k) => ({ text: `${k.label}: proyección ${k.projection} al final del periodo`, basis: k.projectionType })),
        ...(g.strategy?.budgetSplit ?? []).map((s) => ({ text: `Reparto propuesto: ${s.name} ${s.share} % (${s.amountEur} €)`, basis: 'punto de partida, a ajustar con resultados' })),
      ],
      hypotheses: [
        ...(g.strategy ? [g.strategy.positioning, ...(g.strategy.assumptions ?? [])].map((x) => ({ text: x.text, why: x.why ?? null })) : []),
        ...(g.seo?.keywords ?? []).slice(0, 10).map((k) => ({ text: `Palabra clave: ${k.keyword}`, why: k.note })),
        ...g.competitors.flatMap((c) => c.findings.filter((f) => f.type !== 'hecho').map((f) => ({ text: `${c.name}: ${f.text}`, why: f.type }))),
      ],
      kpis: r.kpis,
      drafts: { total: g.draftsTotal, approved: g.draftsApproved, pending: g.draftsPending, published: g.drafts.filter((d) => d.status === 'publicado').length },
      recommendations: this.recommend(g),
      sources: g.sources.map((s) => ({ kind: s.kind, reference: s.reference, title: s.title, retrieved_at: s.retrieved_at })),
      pendingQuestions: g.analysis.questions,
      generated_at: this.now(),
    }
  }

  recommend(g) {
    const out = []
    const k = g.results.kpis
    if (!g.results.rows) out.push('Aportar las métricas de las plataformas para poder medir la campaña.')
    for (const x of k.filter((y) => y.status === 'por_debajo')) out.push(`${x.label} va por debajo del objetivo (${x.actual} de ${x.target}): revisar el canal con peor coste por resultado y mover presupuesto o contenido.`)
    for (const x of k.filter((y) => y.status === 'sin_objetivo')) out.push(`Fijar un objetivo numérico para «${x.label}» usando el dato actual (${x.actual}) como punto de partida.`)
    if (g.draftsBlocked) out.push(`${g.draftsBlocked} borrador(es) tienen problemas que impiden aprobarlos (marcadores, cifras sin fuente, límites).`)
    if (!g.competitors.length) out.push('Añadir competidores con fuentes (encargo pendiente al agente de Investigación).')
    return out
  }

  reportText(campaignId) {
    const r = this.report(campaignId)
    const L = [`INFORME DE CAMPAÑA — ${r.title}`, `Cliente: ${r.client} · ${r.period.start} → ${r.period.end} · estado: ${r.status} · aprobación: ${r.approval}${r.example ? ' · EJEMPLO FICTICIO' : ''}`, '', 'HECHOS (datos aportados, con fuente)']
    L.push(...(r.facts.length ? r.facts.map((f) => `· ${f.text} [${f.source}]`) : ['· Ninguno todavía']))
    L.push('', 'INDICADORES')
    L.push(...r.kpis.map((k) => `· ${k.label}: ${k.actual ?? 'sin datos'}${k.target !== null ? ` / objetivo ${k.target}` : ''} → ${STATUS_LABEL[k.status]}`))
    L.push('', 'ESTIMACIONES (calculadas o proyectadas)')
    L.push(...(r.estimates.length ? r.estimates.map((e) => `· ${e.text} (${e.basis})`) : ['· Ninguna']))
    L.push('', 'HIPÓTESIS (por validar)')
    L.push(...r.hypotheses.map((h) => `· ${h.text}${h.why ? ` — ${h.why}` : ''}`))
    L.push('', 'RECOMENDACIONES')
    L.push(...(r.recommendations.length ? r.recommendations.map((x) => `· ${x}`) : ['· Sin recomendaciones nuevas']))
    L.push('', 'FUENTES')
    L.push(...r.sources.map((s) => `· ${s.kind}: ${s.reference}${s.title ? ` (${s.title})` : ''} — ${s.retrieved_at.slice(0, 10)}`))
    L.push('', 'PF MARKETING no publica, no envía ni gasta: todo requiere autorización de la persona responsable.')
    return L.join('\n')
  }

  stats() {
    const camps = this.listCampaigns()
    const drafts = this.db.prepare('select status, count(*) n from drafts group by status').all()
    return {
      clients: this.db.prepare('select count(*) n from clients').get().n, campaigns: camps.length, byStatus: Object.fromEntries(Object.keys(CAMPAIGN_STATUS).map((s) => [s, camps.filter((c) => c.status === s).length])),
      draftsByStatus: Object.fromEntries(Object.keys(DRAFT_STATUS).map((s) => [s, drafts.find((d) => d.status === s)?.n ?? 0])),
      pendingAuthorizations: this.db.prepare("select count(*) n from authorizations where status = 'pendiente'").get().n, pendingHandoffs: this.db.prepare("select count(*) n from handoffs where status = 'pendiente'").get().n,
      kpisBehind: camps.reduce((a, c) => a + c.kpisBehind, 0), kpisMet: camps.reduce((a, c) => a + c.kpisMet, 0), upcoming: this.db.prepare('select count(*) n from calendar_items where date between ? and ?').get(this.today(), addDaysIso(this.today(), 7)).n,
      modelCostUsd: this.db.prepare('select coalesce(sum(cost_usd), 0) c from model_usage').get().c,
    }
  }

  exportCampaigns() {
    return this.db.prepare('select id from campaigns order by created_at').all().map((c) => ({ ...this.report(c.id), strategy: J(this.requireCampaign(c.id).strategy_json), seo: J(this.requireCampaign(c.id).seo_json) }))
  }

  exportMetrics() {
    return this.db.prepare('select m.*, c.title campaign_title, c.example from metrics m join campaigns c on c.id = m.campaign_id order by m.date').all()
  }

  async loadDemo(load) {
    return load(this)
  }
}

function addDaysIso(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
