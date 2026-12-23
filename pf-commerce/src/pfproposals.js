// PF PROPOSALS: módulo de PF COMMERCE que convierte oportunidades cualificadas en propuestas formales.
// Reutiliza de PF COMMERCE: oportunidades y puntuación, buildProposal (hechos y argumentos), tarifas de servicios.json,
// la tabla de versiones de propuestas, el autorizador con clave, las acciones con autorización y los eventos de JARVIS HQ.
// No envía nada ni acepta compromisos: aprobar, registrar el envío y registrar la decisión del cliente son cosas de una persona.
import crypto from 'node:crypto'
import { SERVICES, serviceFromText } from './catalog.js'
import { IntegrationError } from './integrations/http.js'
import { htmlToPdf, pdfStatus } from './pdf.js'
import { CLIENT_SOURCES, NEED_SOURCES, buildDocument, docChecks, toHtml, toMarkdown } from './proposal-doc.js'
import { buildProposal } from './proposals.js'

export const PROPOSAL_STATUS = {
  borrador: 'Borrador',
  en_revision: 'En revisión de PF QUALITY',
  revisada: 'Revisada por PF QUALITY',
  pendiente_aprobacion: 'Pendiente de aprobación',
  aprobada: 'Aprobada (lista para que una persona la envíe)',
  enviada: 'Enviada (registrada por una persona)',
  aceptada: 'Aceptada por el cliente',
  rechazada: 'Rechazada por el cliente',
  retirada: 'Retirada',
}
// Oportunidades «cualificadas»: las que PF COMMERCE ya ha calificado o con las que se está hablando.
export const QUALIFIED = ['cualificado', 'pendiente_contacto', 'contactado', 'interesado', 'propuesta_enviada']
export const PROPOSAL_STEPS = [
  ['recibir', 'Recibir la oportunidad', 5],
  ['necesidades', 'Incorporar necesidades verificadas', 10],
  ['servicios', 'Recomendar servicios', 10],
  ['alcance', 'Definir alcance, entregables, plazos y revisiones', 15],
  ['presupuesto', 'Preparar presupuesto orientativo', 15],
  ['documento', 'Generar versiones breve y detallada', 20],
  ['calidad', 'Solicitar revisión a PF QUALITY', 20],
  ['entregar', 'Dejar la propuesta pendiente de aprobación', 5],
]
const OK_CHAIN = ['aprobado', 'aprobado_con_notas', 'aceptado_por_persona']
const PM_TYPE = { web: 'web', reservas: 'web', app: 'app', automatizacion: 'automatizacion', asistente: 'automatizacion', digitalizacion: 'generico' }
const MASK = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo oculto]'],
  [/\b[A-Z]{2}\d{2}(?:\s?\d{4}){4,6}\b/g, '[IBAN oculto]'],
  [/(?:\+34[\s.-]?)?\b[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b/g, '[teléfono oculto]'],
  [/\b\d{8}[A-Za-z]\b/g, '[DNI oculto]'],
]
const mask = (s) => MASK.reduce((t, [re, rep]) => t.replace(re, rep), String(s))
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v ?? null))
const hashDoc = (doc) => crypto.createHash('sha256').update(stable({ ...doc, generatedAt: null, generatedBy: null })).digest('hex')
const J = (s, d = null) => (s ? JSON.parse(s) : d)

export class Proposals {
  constructor(agent) {
    this.agent = agent
    this.db = agent.db
    this.creatingPm = new Set()
  }

  err(status, message) {
    const E = this.agent.TaskError
    return new E(status, message)
  }

  now() {
    return this.agent.now()
  }

  history(oppId, action, actor, detail = null, version = null) {
    this.db.prepare('insert into proposal_history (opportunity_id, at, version, action, actor, detail) values (?, ?, ?, ?, ?, ?)').run(oppId, this.now(), version, action, String(actor ?? 'api').slice(0, 80), detail ? String(detail).slice(0, 500) : null)
  }

  // ---------- necesidades ----------
  addNeed(oppId, body = {}, actor = 'interfaz') {
    this.agent.requireOpp(oppId)
    const text = typeof body.text === 'string' ? mask(body.text.trim()).slice(0, 400) : ''
    if (!text) throw this.err(400, 'Describe la necesidad (text)')
    if (!NEED_SOURCES[body.source]) throw this.err(400, `source debe ser: ${Object.keys(NEED_SOURCES).join(', ')}`)
    if (body.service && !SERVICES[body.service]) throw this.err(400, 'Servicio no válido')
    const wantVerified = Boolean(body.verified)
    if (wantVerified && !CLIENT_SOURCES.includes(body.source)) throw this.err(400, 'Solo se verifica lo que ha confirmado el propio negocio (llamada, reunión, escrito o formulario). La información pública queda pendiente de confirmar.')
    if (wantVerified && !String(body.verifiedBy ?? '').trim()) throw this.err(400, 'Indica quién lo confirmó con el negocio (verifiedBy)')
    const id = `need_${crypto.randomUUID()}`
    const now = this.now()
    this.db.prepare('insert into needs (id, opportunity_id, text, service, source, status, verified_by, verified_at, created_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, oppId, text, body.service ?? serviceFromText(text), body.source, wantVerified ? 'verificada' : 'pendiente', wantVerified ? String(body.verifiedBy).trim().slice(0, 80) : null, wantVerified ? now : null, String(actor).slice(0, 80), now, now)
    return this.listNeeds(oppId)
  }

  verifyNeed(needId, { verifiedBy, source } = {}) {
    const n = this.db.prepare('select * from needs where id = ?').get(needId)
    if (!n) throw this.err(404, 'Necesidad no encontrada')
    const src = source ?? n.source
    if (!CLIENT_SOURCES.includes(src)) throw this.err(400, 'Para verificarla, indica cómo la confirmó el negocio (source: cliente_llamada, cliente_reunion, cliente_escrito o formulario)')
    if (!String(verifiedBy ?? '').trim()) throw this.err(400, 'Indica quién lo confirmó (verifiedBy)')
    this.db.prepare("update needs set status = 'verificada', source = ?, verified_by = ?, verified_at = ?, updated_at = ? where id = ?").run(src, String(verifiedBy).trim().slice(0, 80), this.now(), this.now(), needId)
    return this.listNeeds(n.opportunity_id)
  }

  deleteNeed(needId) {
    const n = this.db.prepare('select * from needs where id = ?').get(needId)
    if (!n) throw this.err(404, 'Necesidad no encontrada')
    this.db.prepare('delete from needs where id = ?').run(needId)
    return this.listNeeds(n.opportunity_id)
  }

  listNeeds(oppId) {
    return this.db.prepare('select * from needs where opportunity_id = ? order by created_at').all(oppId).map((n) => ({
      id: n.id, text: n.text, service: n.service, serviceName: SERVICES[n.service]?.name ?? null, source: n.source, sourceLabel: NEED_SOURCES[n.source], status: n.status, verifiedBy: n.verified_by, verifiedAt: n.verified_at, createdBy: n.created_by, createdAt: n.created_at,
    }))
  }

  // ---------- recomendación de servicios ----------
  recommend(oppId) {
    const opp = this.agent.getOpportunity(oppId)
    const out = new Map()
    for (const n of this.listNeeds(oppId).filter((x) => x.status === 'verificada' && x.service)) {
      const r = out.get(n.service) ?? { id: n.service, name: SERVICES[n.service].name, fromNeeds: true, reasons: [] }
      r.reasons.push({ basis: 'hecho', text: `Necesidad confirmada (${n.sourceLabel}): ${n.text}` })
      out.set(n.service, r)
    }
    const rec = opp.serviceRecommendation
    if (rec && !out.has(rec.id)) out.set(rec.id, { id: rec.id, name: SERVICES[rec.id].name, fromNeeds: false, reasons: rec.reasons.map((x) => ({ basis: x.nature === 'hecho' ? 'hecho' : x.nature === 'hipótesis' ? 'hipotesis' : 'estimacion', text: x.text })) })
    return [...out.values()]
  }

  // ---------- generar versión ----------
  state(oppId) {
    return this.db.prepare('select * from proposal_state where opportunity_id = ?').get(oppId) ?? null
  }

  latestDocRow(oppId) {
    return this.db.prepare('select * from proposals where opportunity_id = ? and doc_json is not null order by version desc limit 1').get(oppId) ?? null
  }

  async generate(oppId, body = {}, actor = 'interfaz', { taskId = null } = {}) {
    const o = this.agent.requireOpp(oppId)
    if (!QUALIFIED.includes(o.status)) throw this.err(409, `La oportunidad está «${this.agent.oppLabel(o.status)}». PF PROPOSALS solo prepara propuestas de oportunidades cualificadas (${QUALIFIED.join(', ')}).`)
    const st = this.state(oppId)
    if (st && ['enviada', 'aceptada'].includes(st.status)) throw this.err(409, `La propuesta ya está «${PROPOSAL_STATUS[st.status]}»: no se cambia una propuesta enviada. Si hay que rehacerla, retírala primero.`)
    if (!this.agent.scoringOf(oppId)) this.agent.scoreOpportunity(oppId)
    const opp = this.agent.getOpportunity(oppId)
    let services = Array.isArray(body.services) && body.services.length ? [...new Set(body.services.map(String))] : this.recommend(oppId).sort((a, b) => Number(b.fromNeeds) - Number(a.fromNeeds)).map((s) => s.id)
    if (!services.length) throw this.err(409, 'No hay servicio recomendado: indica services')
    if (services.length > 4) throw this.err(400, 'Máximo 4 servicios por propuesta')
    for (const s of services) if (!SERVICES[s]) throw this.err(400, `Servicio desconocido «${s}»`)
    const overrides = this.parseOverrides(body.overrides ?? {}, services)
    const intro = typeof body.intro === 'string' && body.intro.trim() ? mask(body.intro.trim()).slice(0, 800) : null
    const base = buildProposal({ business: opp.business, scoring: { ...opp.scoring, service: { ...opp.scoring.service, id: services[0] } } }, { pricing: this.agent.pricing, agencyName: this.agent.config.agencyName })
    const doc = buildDocument({ opp, base, services, needs: this.listNeeds(oppId), pricing: this.agent.pricing, overrides, intro, agencyName: this.agent.config.agencyName, now: this.now(), actor })
    const hash = hashDoc(doc)
    const last = this.latestDocRow(oppId)
    if (last && last.hash === hash && st) return { changed: false, proposal: this.get(oppId) }
    const version = (this.db.prepare('select max(version) v from proposals where opportunity_id = ? and doc_json is not null').get(oppId).v ?? 0) + 1
    const now = this.now()
    this.db.prepare('insert into proposals (id, opportunity_id, version, service, content_json, generator, created_at, doc_json, hash) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(`prop_${crypto.randomUUID()}`, oppId, version, services[0], JSON.stringify(base), 'pf-proposals', now, JSON.stringify(doc), hash)
    const quality = J(st?.quality_json)
    this.db.prepare(`insert into proposal_state (opportunity_id, status, current_version, quality_json, updated_at) values (?, 'borrador', ?, ?, ?)
      on conflict(opportunity_id) do update set status = 'borrador', current_version = excluded.current_version, updated_at = excluded.updated_at, sent_json = null, decision_json = null`).run(oppId, version, quality ? JSON.stringify(quality) : null, now)
    this.history(oppId, last ? 'nueva_version' : 'creada', actor, last ? this.diff(J(last.doc_json), doc) : `Servicios: ${services.map((s) => SERVICES[s].name).join(', ')}`, version)
    this.agent.publish({ taskId, activity: `Propuesta v${version} preparada (borrador): ${opp.name}`, progress: taskId ? 80 : 100 })
    return { changed: true, proposal: this.get(oppId) }
  }

  parseOverrides(raw, services) {
    const out = {}
    for (const [id, v] of Object.entries(raw ?? {})) {
      if (!services.includes(id) || !v || typeof v !== 'object') continue
      const o = {}
      if (Array.isArray(v.deliverables)) o.deliverables = v.deliverables.filter((x) => typeof x === 'string' && x.trim()).slice(0, 20).map((x) => mask(x.trim()).slice(0, 200))
      if (Array.isArray(v.excluded)) o.excluded = v.excluded.filter((x) => typeof x === 'string' && x.trim()).slice(0, 20).map((x) => x.trim().slice(0, 200))
      if (v.weeks) {
        const min = Number(v.weeks.min ?? v.weeks)
        const max = Number(v.weeks.max ?? v.weeks.min ?? v.weeks)
        if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 104) throw this.err(400, `weeks de «${id}» no válido`)
        o.weeks = { min, max }
      }
      if (v.revisions !== undefined && v.revisions !== null && v.revisions !== '') {
        const r = Number(v.revisions)
        if (!Number.isInteger(r) || r < 0 || r > 20) throw this.err(400, `revisions de «${id}» no válido`)
        o.revisions = r
      }
      if (Array.isArray(v.items)) o.items = v.items.map(String).slice(0, 20)
      if (v.price) {
        const min = Number(v.price.min)
        const max = Number(v.price.max ?? v.price.min)
        if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) throw this.err(400, `price de «${id}» no válido`)
        if (!String(v.price.reason ?? '').trim()) throw this.err(400, `Explica por qué se ajusta el precio de «${id}» (price.reason)`)
        o.price = { min, max, unit: v.price.unit ? String(v.price.unit).slice(0, 40) : undefined, reason: String(v.price.reason).trim().slice(0, 200) }
      }
      out[id] = o
    }
    return out
  }

  diff(a, b) {
    const parts = []
    const sa = a.services.map((s) => s.id).join(',')
    const sb = b.services.map((s) => s.id).join(',')
    if (sa !== sb) parts.push(`servicios: ${b.services.map((s) => s.name).join(', ')}`)
    if (a.budget.text !== b.budget.text) parts.push('presupuesto cambiado')
    if (a.needs.length !== b.needs.length) parts.push(`necesidades confirmadas: ${a.needs.length} → ${b.needs.length}`)
    if (stable(a.services.map((s) => s.scope)) !== stable(b.services.map((s) => s.scope))) parts.push('alcance cambiado')
    if (a.intro !== b.intro) parts.push('introducción cambiada')
    return parts.join(' · ') || 'Cambios menores con los mismos datos'
  }

  // ---------- lectura ----------
  versionRow(oppId, version) {
    const r = version ? this.db.prepare('select * from proposals where opportunity_id = ? and version = ? and doc_json is not null').get(oppId, Number(version)) : this.latestDocRow(oppId)
    if (!r) throw this.err(404, version ? `No existe la versión ${version} de la propuesta formal` : 'Esta oportunidad no tiene propuesta formal (PF PROPOSALS)')
    return r
  }

  get(oppId, { version } = {}) {
    const st = this.state(oppId)
    if (!st) throw this.err(404, 'Esta oportunidad no tiene propuesta formal (PF PROPOSALS)')
    const row = this.versionRow(oppId, version)
    const doc = J(row.doc_json)
    const quality = J(st.quality_json)
    const checks = docChecks(doc, { quality: quality && { ...quality, version: row.version } })
    const opp = this.agent.requireOpp(oppId)
    return {
      opportunityId: oppId, opportunityName: opp.name, opportunityStatus: opp.status, status: st.status, statusLabel: PROPOSAL_STATUS[st.status],
      version: st.current_version, shownVersion: row.version, hash: row.hash, approvedVersion: st.approved_version, approvedShown: st.approved_version === row.version && st.approved_hash === row.hash,
      approvedBy: st.approved_by, approvedAt: st.approved_at, quality, sent: J(st.sent_json), decision: J(st.decision_json), pmProject: J(st.pm_json),
      checks, doc, example: doc.example, createdAt: row.created_at, updatedAt: st.updated_at,
    }
  }

  list({ status, q } = {}) {
    const rows = this.db.prepare('select s.*, o.name, o.municipality, o.status opp_status, o.example from proposal_state s join opportunities o on o.id = s.opportunity_id order by s.updated_at desc limit 500').all()
    return rows.filter((r) => (!status || r.status === status) && (!q || `${r.name} ${r.municipality ?? ''}`.toLowerCase().includes(String(q).toLowerCase()))).map((r) => {
      const doc = J(this.latestDocRow(r.opportunity_id).doc_json)
      return { opportunityId: r.opportunity_id, name: r.name, municipality: r.municipality, title: doc.title, services: doc.services.map((s) => s.name), budget: doc.budget.text, status: r.status, statusLabel: PROPOSAL_STATUS[r.status], version: r.current_version, approvedVersion: r.approved_version, quality: J(r.quality_json)?.last ?? null, example: Boolean(r.example), updatedAt: r.updated_at }
    })
  }

  versions(oppId) {
    return this.db.prepare('select version, hash, created_at, doc_json from proposals where opportunity_id = ? and doc_json is not null order by version desc').all(oppId).map((r) => {
      const d = J(r.doc_json)
      return { version: r.version, hash: r.hash, createdAt: r.created_at, generatedBy: d.generatedBy, services: d.services.map((s) => s.name), budget: d.budget.text }
    })
  }

  historyOf(oppId) {
    return this.db.prepare('select at, version, action, actor, detail from proposal_history where opportunity_id = ? order by id desc').all(oppId)
  }

  setState(oppId, fields) {
    const keys = Object.keys(fields)
    this.db.prepare(`update proposal_state set ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? where opportunity_id = ?`).run(...keys.map((k) => fields[k]), this.now(), oppId)
  }

  requireState(oppId, allowed, what) {
    const st = this.state(oppId)
    if (!st) throw this.err(404, 'Esta oportunidad no tiene propuesta formal (PF PROPOSALS)')
    if (allowed && !allowed.includes(st.status)) throw this.err(409, `No se puede ${what}: la propuesta está «${PROPOSAL_STATUS[st.status]}»`)
    return st
  }

  // ---------- PF QUALITY ----------
  async requestQuality(oppId, actor = 'interfaz', { taskId = null } = {}) {
    const st = this.requireState(oppId, ['borrador', 'revisada', 'pendiente_aprobacion'], 'pedir la revisión')
    const qa = this.agent.integrations.quality
    if (!qa?.configured()) throw this.err(409, 'PF QUALITY no está conectado (QUALITY_URL). Puedes aprobar igualmente reconociendo el aviso «sin revisión».')
    const quality = J(st.quality_json, { chainId: null, rounds: [], last: null })
    if (quality.rounds.some((r) => r.version === st.current_version)) throw this.err(409, `La versión ${st.current_version} ya se envió a PF QUALITY`)
    const p = this.get(oppId)
    const md = toMarkdown(p.doc, { variant: 'detallada' })
    const body = quality.chainId
      ? { chainId: quality.chainId, result: md, request: undefined }
      : {
          sourceAgent: 'pf-commerce', workType: 'propuesta', project: p.opportunityName, title: p.doc.title, example: p.example, requestedBy: 'pf-commerce',
          request: {
            text: `Propuesta comercial de PF Digital para ${p.opportunityName} (${p.doc.services.map((s) => s.name).join(', ')}), basada en necesidades confirmadas por el negocio e información pública.`,
            requirements: [
              { text: 'No inventa datos del cliente: solo necesidades confirmadas e información pública citada', essential: true },
              { text: 'No promete resultados garantizados', essential: true },
              { text: 'Incluye servicios, alcance, entregables, plazos y revisiones incluidas' },
              { text: 'El presupuesto es orientativo y coincide con las tarifas configuradas' },
              { text: 'Claro y comprensible para un pequeño negocio' },
            ],
            constraints: ['No se envía al cliente sin aprobación humana'],
            format: 'markdown', demo: p.example,
          },
          result: md,
        }
    let r
    try {
      r = await qa.req('/v1/reviews', { method: 'POST', body })
    } catch (e) {
      throw this.err(502, `PF QUALITY: ${e instanceof IntegrationError ? e.message : 'error al enviar'}`)
    }
    if (this.state(oppId)?.current_version !== st.current_version) throw this.err(409, 'La propuesta cambió mientras se enviaba a PF QUALITY: vuelve a pedir la revisión')
    quality.chainId = r?.chainId ?? quality.chainId
    quality.rounds.push({ reviewId: r?.id ?? null, version: st.current_version, at: this.now() })
    this.setState(oppId, { status: 'en_revision', quality_json: JSON.stringify(quality) })
    this.history(oppId, 'revision_solicitada', actor, `PF QUALITY, ronda ${quality.rounds.length} (${r?.id ?? '¿sin id?'})`, st.current_version)
    this.agent.publish({ taskId, activity: `Propuesta v${st.current_version} en revisión de PF QUALITY: ${p.opportunityName}`, progress: taskId ? 90 : 50 })
    return this.get(oppId)
  }

  async refreshQuality(oppId) {
    const st = this.requireState(oppId)
    const quality = J(st.quality_json)
    const round = quality?.rounds?.at(-1)
    if (!round?.reviewId) throw this.err(409, 'No hay ninguna revisión de PF QUALITY en curso')
    const qa = this.agent.integrations.quality
    const r = await qa.req(`/v1/reviews/${encodeURIComponent(round.reviewId)}`)
    if (r.status !== 'completada') return { done: false, status: r.status, proposal: this.get(oppId) }
    let corrections = []
    try {
      const c = await qa.req(`/v1/reviews/${encodeURIComponent(round.reviewId)}/corrections`)
      corrections = Object.values(c?.byAgent ?? {}).flat().map((i) => ({ severity: i.severity, description: i.description, fix: i.fix })).slice(0, 30)
    } catch {
      // sin correcciones detalladas
    }
    quality.last = { reviewId: round.reviewId, version: round.version, decision: r.review?.decision ?? r.decision ?? null, score: r.review?.score ?? r.score ?? null, chainStatus: r.chainStatus ?? null, requiresHuman: Boolean(r.review?.requiresHuman ?? r.requiresHumanReview), corrections, at: this.now() }
    const fields = { quality_json: JSON.stringify(quality) }
    if (st.status === 'en_revision' && round.version === st.current_version) fields.status = 'revisada'
    this.setState(oppId, fields)
    this.history(oppId, 'revision_recibida', 'pf-quality', `${quality.last.decision ?? quality.last.chainStatus}${quality.last.score !== null ? ` · ${quality.last.score}/100` : ''}${OK_CHAIN.includes(quality.last.chainStatus) ? '' : ` · ${corrections.length} corrección(es)`}`, round.version)
    this.agent.publish({ activity: `PF QUALITY revisó la propuesta v${round.version}: ${quality.last.decision ?? quality.last.chainStatus}`, progress: 100 })
    return { done: true, proposal: this.get(oppId) }
  }

  async tick() {
    if (!this.agent.integrations.quality?.configured()) return
    for (const r of this.db.prepare("select opportunity_id from proposal_state where status = 'en_revision'").all()) {
      try {
        await this.refreshQuality(r.opportunity_id)
      } catch (e) {
        this.agent.log(null, 'aviso', `PF QUALITY (propuesta ${r.opportunity_id}): ${e.message}`)
      }
    }
  }

  // ---------- aprobación y registro (siempre personas) ----------
  requestApproval(oppId, actor = 'interfaz') {
    const st = this.requireState(oppId, ['borrador', 'revisada', 'en_revision'], 'pedir la aprobación')
    this.setState(oppId, { status: 'pendiente_aprobacion' })
    this.history(oppId, 'aprobacion_pedida', actor, null, st.current_version)
    this.agent.publish({ activity: `Esperando aprobación: propuesta v${st.current_version} de ${this.agent.requireOpp(oppId).name}`, progress: 100 })
    return this.get(oppId)
  }

  approve(oppId, { passphrase, version, acknowledgeWarnings, note } = {}) {
    const st = this.requireState(oppId, ['borrador', 'revisada', 'pendiente_aprobacion', 'en_revision'], 'aprobar')
    if (Number(version) !== st.current_version) throw this.err(409, `Solo se aprueba la versión actual (v${st.current_version}); indica version`)
    const p = this.get(oppId)
    if (p.checks.blocking.length) throw this.err(409, `No se puede aprobar: ${p.checks.blocking.join(' ')}`)
    if (p.checks.warnings.length && acknowledgeWarnings !== true) throw this.err(409, `Revisa estos avisos y confirma con acknowledgeWarnings: ${p.checks.warnings.join(' · ')}`)
    const name = this.agent.verifyAuthorizer(passphrase)
    this.setState(oppId, { status: 'aprobada', approved_version: st.current_version, approved_hash: p.hash, approved_by: name, approved_at: this.now() })
    this.history(oppId, 'aprobada', name, [p.checks.warnings.length ? `con ${p.checks.warnings.length} aviso(s) revisados` : null, note ? String(note).slice(0, 200) : null].filter(Boolean).join(' · ') || null, st.current_version)
    this.agent.publish({ activity: `Propuesta v${st.current_version} aprobada por ${name}: ${p.opportunityName}. No se ha enviado nada.`, progress: 100 })
    return this.get(oppId)
  }

  backToDraft(oppId, { reason } = {}, actor = 'interfaz') {
    const st = this.requireState(oppId, ['revisada', 'pendiente_aprobacion', 'aprobada', 'en_revision'], 'devolver a borrador')
    if (!String(reason ?? '').trim()) throw this.err(400, 'Indica el motivo')
    this.setState(oppId, { status: 'borrador' })
    this.history(oppId, 'devuelta_a_borrador', actor, String(reason).slice(0, 300), st.current_version)
    return this.get(oppId)
  }

  // Una persona envió la propuesta (fuera de PF COMMERCE) y lo registra con su clave.
  markSent(oppId, { passphrase, version, channel, note } = {}) {
    const st = this.requireState(oppId, ['aprobada'], 'registrar el envío')
    if (Number(version) !== st.approved_version) throw this.err(409, `Solo se registra el envío de la versión aprobada (v${st.approved_version})`)
    const p = this.get(oppId, { version })
    if (!p.approvedShown) throw this.err(409, 'La versión no coincide con la aprobada')
    const ch = ['correo', 'en_persona', 'otro'].includes(channel) ? channel : null
    if (!ch) throw this.err(400, 'channel: correo, en_persona u otro')
    const name = this.agent.verifyAuthorizer(passphrase)
    this.setState(oppId, { status: 'enviada', sent_json: JSON.stringify({ version: st.approved_version, channel: ch, by: name, at: this.now(), note: note ? String(note).slice(0, 300) : null }) })
    this.history(oppId, 'envio_registrado', name, `Canal: ${ch}. Enviada por una persona; PF COMMERCE no envía.`, st.approved_version)
    const o = this.agent.requireOpp(oppId)
    if (o.status !== 'propuesta_enviada') this.agent.setStatus(oppId, 'propuesta_enviada', name, `Propuesta v${st.approved_version} enviada (${ch})`)
    this.agent.publish({ activity: `Envío registrado por ${name}: propuesta v${st.approved_version} de ${p.opportunityName}`, progress: 100 })
    return this.get(oppId)
  }

  recordDecision(oppId, { passphrase, decision, note } = {}) {
    const st = this.requireState(oppId, ['enviada'], 'registrar la decisión del cliente')
    if (!['aceptada', 'rechazada'].includes(decision)) throw this.err(400, 'decision: aceptada o rechazada')
    const name = this.agent.verifyAuthorizer(passphrase)
    this.setState(oppId, { status: decision, decision_json: JSON.stringify({ decision, by: name, at: this.now(), note: note ? String(note).slice(0, 300) : null }) })
    this.history(oppId, decision === 'aceptada' ? 'aceptada_por_cliente' : 'rechazada_por_cliente', name, note ? String(note).slice(0, 300) : null, st.approved_version)
    if (decision === 'aceptada') this.agent.setStatus(oppId, 'ganado', name, `Propuesta v${st.approved_version} aceptada por el cliente`)
    else this.agent.addNote(oppId, `Propuesta v${st.approved_version} rechazada por el cliente${note ? `: ${String(note).slice(0, 200)}` : ''}`, name)
    return this.get(oppId)
  }

  withdraw(oppId, { reason } = {}, actor = 'interfaz') {
    const st = this.requireState(oppId, Object.keys(PROPOSAL_STATUS).filter((s) => !['aceptada', 'retirada'].includes(s)), 'retirar')
    if (!String(reason ?? '').trim()) throw this.err(400, 'Indica el motivo')
    this.setState(oppId, { status: 'retirada' })
    this.history(oppId, 'retirada', actor, String(reason).slice(0, 300), st.current_version)
    return this.get(oppId)
  }

  // Con la propuesta aceptada, una persona autoriza crear el proyecto en PF PROJECT MANAGER.
  async createPmProject(oppId, { passphrase } = {}) {
    const st = this.requireState(oppId, ['aceptada'], 'crear el proyecto')
    if (J(st.pm_json)?.projectId) throw this.err(409, 'El proyecto ya se creó en PF PROJECT MANAGER')
    const pm = this.agent.integrations.projectManager
    if (!pm?.configured()) throw this.err(409, 'PF PROJECT MANAGER no está conectado (PM_URL)')
    const name = this.agent.verifyAuthorizer(passphrase)
    if (this.creatingPm.has(oppId)) throw this.err(409, 'El proyecto ya se está creando en PF PROJECT MANAGER')
    this.creatingPm.add(oppId) // dos pulsaciones seguidas no crean dos proyectos
    try {
      return await this.sendPmProject(oppId, st, pm, name)
    } finally {
      this.creatingPm.delete(oppId)
    }
  }

  async sendPmProject(oppId, st, pm, name) {
    const p = this.get(oppId, { version: st.approved_version })
    const d = p.doc
    const text = [`Proyecto aceptado por ${d.client.name} (propuesta v${st.approved_version} de PF COMMERCE).`, ...d.services.map((s) => `${s.name}: ${s.scope.deliverables.join('; ')}. Plazo orientativo: ${s.scope.weeksText}. ${s.scope.revisionsText}.`)].join('\n')
    // El precio de venta no se manda como presupuesto de coste: en PF PROJECT MANAGER ese dato es otro.
    const body = { title: `${d.services.map((s) => s.name).join(' + ')} · ${d.client.name}`.slice(0, 120), request: text, type: PM_TYPE[d.services[0].id] ?? 'generico', client: d.client.name, example: d.example, requestedBy: 'pf-commerce' }
    let r
    try {
      r = await pm.req('/v1/projects', { method: 'POST', body })
    } catch (e) {
      throw this.err(502, `PF PROJECT MANAGER: ${e instanceof IntegrationError ? e.message : 'error'}`)
    }
    const info = { projectId: r?.id ?? r?.project?.id ?? null, by: name, at: this.now() }
    this.setState(oppId, { pm_json: JSON.stringify(info) })
    this.history(oppId, 'proyecto_creado', name, `PF PROJECT MANAGER: ${info.projectId ?? 'sin id'}`, st.approved_version)
    this.agent.publish({ activity: `Proyecto creado en PF PROJECT MANAGER para ${d.client.name}`, progress: 100 })
    return this.get(oppId)
  }

  // ---------- exportación ----------
  banner(p) {
    const b = []
    if (!p.approvedShown) b.push(`BORRADOR · versión ${p.shownVersion} sin aprobar. No enviar.`)
    if (p.example) b.push('FICTICIO · negocio de demostración.')
    if (p.doc.budget.example) b.push('PRECIOS DE EJEMPLO · no son tarifas reales.')
    return b
  }

  async render(oppId, format, { version, variant = 'detallada', deliverable = false } = {}) {
    if (!['breve', 'detallada'].includes(variant)) throw this.err(400, 'variant: breve o detallada')
    const st = this.requireState(oppId)
    if (deliverable && !st.approved_version) throw this.err(409, 'No hay ninguna versión aprobada')
    const p = this.get(oppId, { version: deliverable ? st.approved_version : version })
    if (deliverable && !p.approvedShown) throw this.err(409, 'La versión aprobada ya no coincide')
    const banner = this.banner(p)
    const base = `propuesta-${p.opportunityName.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-v${p.shownVersion}-${variant}${p.approvedShown ? '' : '-borrador'}`
    if (format === 'json') {
      const { internal, ...client } = p.doc
      return { type: 'application/json; charset=utf-8', name: `${base}.json`, body: JSON.stringify({ agent: 'pf-commerce', module: 'pf-proposals', opportunityId: oppId, version: p.shownVersion, hash: p.hash, status: p.status, approved: p.approvedShown, approvedBy: p.approvedShown ? p.approvedBy : null, example: p.example, variant, document: client, internal: deliverable ? undefined : internal, checks: deliverable ? undefined : p.checks }, null, 2) }
    }
    if (format === 'md') return { type: 'text/markdown; charset=utf-8', name: `${base}.md`, body: toMarkdown(p.doc, { variant, banner }) }
    const html = toHtml(p.doc, { variant, banner })
    if (format === 'html') return { type: 'text/html; charset=utf-8', name: `${base}.html`, body: html }
    if (format === 'pdf') {
      const pdf = await htmlToPdf(html, this.agent.config)
      if (!pdf) throw this.err(501, pdfStatus(this.agent.config).note)
      return { type: 'application/pdf', name: `${base}.pdf`, body: pdf }
    }
    throw this.err(400, 'Formato: md, json, html o pdf')
  }

  // ---------- encargos de JARVIS (POST /v1/tasks {type: 'preparar_propuesta'}) ----------
  createTask({ opportunityId, services, overrides, intro, requestQuality = true, taskId = null, requestedBy = 'api' }) {
    if (!opportunityId) throw this.err(400, 'Falta opportunityId')
    const o = this.agent.requireOpp(opportunityId)
    if (!QUALIFIED.includes(o.status)) throw this.err(409, `La oportunidad está «${this.agent.oppLabel(o.status)}»: solo se preparan propuestas de oportunidades cualificadas`)
    const id = `task_${crypto.randomUUID()}`
    const steps = PROPOSAL_STEPS.map(([key, label, weight]) => ({ key, label, weight, status: 'pendiente', fraction: 0, detail: null, startedAt: null, finishedAt: null }))
    const now = this.now()
    this.db.prepare("insert into tasks (id, type, status, request_json, steps_json, progress, requested_by, external_ref, created_at, updated_at) values (?, 'preparar_propuesta', 'pendiente', ?, ?, 0, ?, ?, ?, ?)")
      .run(id, JSON.stringify({ input: null, fichas: null, proposal: { opportunityId, services: services ?? null, overrides: overrides ?? null, intro: intro ?? null, requestQuality: requestQuality !== false } }), JSON.stringify(steps), String(requestedBy).slice(0, 80), taskId ? String(taskId).slice(0, 120) : null, now, now)
    this.agent.log(id, 'info', `Encargo de propuesta para ${o.name} recibido de ${requestedBy}`)
    this.agent.queue = this.agent.queue.then(() => this.runTask(id)).catch(() => {})
    return this.agent.getTask(id)
  }

  async runTask(id) {
    const a = this.agent
    const t = a.requireTask(id)
    const req = J(t.request_json).proposal
    const steps = J(t.steps_json)
    const evId = t.external_ref ?? id
    const startedAt = this.now()
    a.running = id
    this.db.prepare("update tasks set status = 'en_curso', started_at = ?, attempts = attempts + 1, updated_at = ? where id = ?").run(startedAt, this.now(), id)
    const save = (activity) => {
      const progress = Math.round(steps.reduce((acc, s) => acc + s.weight * (['completado', 'omitido'].includes(s.status) ? 1 : s.fraction), 0))
      this.db.prepare('update tasks set steps_json = ?, current = ?, progress = ?, updated_at = ? where id = ?').run(JSON.stringify(steps), activity, progress, this.now(), id)
      a.publish({ taskId: evId, activity, progress, startedAt })
    }
    const done = (key, detail, status = 'completado') => {
      Object.assign(steps.find((s) => s.key === key), { status, fraction: 1, finishedAt: this.now(), detail })
      save(`${steps.find((s) => s.key === key).label}: ${detail}`)
    }
    try {
      const o = a.getOpportunity(req.opportunityId)
      done('recibir', `${o.name} (${o.statusLabel})`)
      const needs = this.listNeeds(o.id)
      const verified = needs.filter((n) => n.status === 'verificada').length
      done('necesidades', `${verified} confirmada(s)${needs.length - verified ? `, ${needs.length - verified} sin confirmar (no se usan)` : ''}`)
      const rec = this.recommend(o.id)
      done('servicios', (req.services ?? rec.map((r) => r.id)).map((s) => SERVICES[s]?.name ?? s).join(', ') || 'ninguno')
      const out = await this.generate(o.id, { services: req.services ?? undefined, overrides: req.overrides ?? undefined, intro: req.intro ?? undefined }, t.requested_by, { taskId: evId })
      const p = out.proposal
      done('alcance', p.doc.services.map((s) => `${s.name}: ${s.scope.deliverables.length} entregables, ${s.scope.weeksText.toLowerCase()}`).join(' · '))
      done('presupuesto', p.doc.budget.text)
      done('documento', out.changed ? `Versión ${p.version} (breve y detallada)` : `Sin cambios: se mantiene la versión ${p.version}`)
      let qnote = 'no solicitada'
      if (req.requestQuality && a.integrations.quality?.configured() && !['aprobada'].includes(p.status) && !(p.quality?.rounds ?? []).some((r) => r.version === p.version)) {
        await this.requestQuality(o.id, t.requested_by, { taskId: evId })
        qnote = 'enviada a PF QUALITY'
        done('calidad', qnote)
      } else {
        if (req.requestQuality && !a.integrations.quality?.configured()) qnote = 'PF QUALITY no está conectado'
        done('calidad', qnote, 'omitido')
      }
      const cur = this.get(o.id)
      if (['borrador', 'revisada'].includes(cur.status)) this.requestApproval(o.id, t.requested_by)
      const final = this.get(o.id)
      const report = { agent: 'pf-commerce', module: 'pf-proposals', taskId: id, externalTaskId: t.external_ref, opportunityId: o.id, name: o.name, version: final.version, status: final.status, quality: qnote, budget: final.doc.budget.text, warnings: final.checks.warnings, blocking: final.checks.blocking, example: final.example, externalActions: 'Ninguna. La propuesta necesita la aprobación de una persona y la envía una persona.', exports: `/v1/opportunities/${o.id}/proposal/export.{md,json,html,pdf}?variant=breve|detallada` }
      Object.assign(steps.find((s) => s.key === 'entregar'), { status: 'completado', fraction: 1, finishedAt: this.now(), detail: final.statusLabel })
      this.db.prepare("update tasks set report_json = ?, status = 'completado', steps_json = ?, progress = 100, finished_at = ?, updated_at = ? where id = ?").run(JSON.stringify(report), JSON.stringify(steps), this.now(), this.now(), id)
      a.running = null
      a.publish({ taskId: evId, activity: `Propuesta v${final.version} lista para revisar: ${o.name} (${final.statusLabel})`, progress: 100, startedAt })
      a.notifyJarvis(id, report)
    } catch (e) {
      const message = e?.status ? e.message : e instanceof IntegrationError ? e.message : 'Error inesperado'
      if (!e?.status && !(e instanceof IntegrationError)) console.error(e)
      const cur = steps.find((s) => s.status !== 'completado' && s.status !== 'omitido')
      if (cur) Object.assign(cur, { status: 'error', finishedAt: this.now() })
      this.db.prepare("update tasks set status = 'error', error = ?, steps_json = ?, finished_at = ?, updated_at = ? where id = ?").run(message, JSON.stringify(steps), this.now(), this.now(), id)
      a.running = null
      a.log(id, 'error', message)
      a.publish({ taskId: evId, activity: `Error: ${message}`, progress: a.requireTask(id).progress, startedAt })
    } finally {
      a.running = null
    }
  }

  stats() {
    const by = Object.fromEntries(Object.keys(PROPOSAL_STATUS).map((s) => [s, 0]))
    for (const r of this.db.prepare('select status, count(*) n from proposal_state group by status').all()) by[r.status] = r.n
    return { total: Object.values(by).reduce((x, y) => x + y, 0), byStatus: by, pendingApproval: by.pendiente_aprobacion, pdf: pdfStatus(this.agent.config) }
  }
}
