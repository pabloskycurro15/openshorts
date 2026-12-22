// Formato común de los resultados que recibe PF REPORTS y su validación.
// Cada dato lleva su base (hecho, estimación o hipótesis); cada resultado, su fecha de origen y al menos una fuente.
import { KNOWN_AGENTS } from './integrations/agents.js'
import { DATE, maskPersonal } from './text.js'

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export const BASIS = { hecho: 'Hecho', estimacion: 'Estimación', hipotesis: 'Hipótesis' }
export const ITEM_SECTIONS = { resultado: 'Resultados', decision: 'Decisiones', problema: 'Problemas', proximo_paso: 'Próximos pasos' }
export const SEVERITIES = ['critico', 'alto', 'medio', 'bajo']
const SLUG = /^[a-z0-9][a-z0-9_.-]{1,59}$/
const LIMITS = { facts: 200, items: 500, tables: 20, rows: 500, cols: 20, series: 20, points: 100, sources: 50, notes: 20 }

const isDate = (v) => typeof v === 'string' && (DATE.test(v) || !Number.isNaN(Date.parse(v))) && /^\d{4}-\d{2}-\d{2}/.test(v)

export function parseResult(body, { now }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TaskError(400, 'El resultado debe ser un objeto JSON')
  let masked = 0
  const txt = (v, max, field, { required = false } = {}) => {
    if (v === undefined || v === null || v === '') {
      if (required) throw new TaskError(400, `Falta ${field}`)
      return null
    }
    if (typeof v !== 'string' && typeof v !== 'number') throw new TaskError(400, `${field} debe ser texto`)
    const m = maskPersonal(String(v).trim().slice(0, max))
    masked += m.masked
    return m.text || null
  }
  const date = (v, field, { required = false, future = false } = {}) => {
    if (v === undefined || v === null || v === '') {
      if (required) throw new TaskError(400, `Falta ${field} (fecha de origen del dato)`)
      return null
    }
    if (!isDate(v)) throw new TaskError(400, `${field}: fecha no válida (ISO 8601 o AAAA-MM-DD)`)
    if (!future && Date.parse(v) > Date.parse(now) + 86_400_000) throw new TaskError(400, `${field}: la fecha está en el futuro`)
    return String(v)
  }
  const list = (v, field, max) => {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) throw new TaskError(400, `${field} debe ser una lista`)
    if (v.length > max) throw new TaskError(400, `${field}: máximo ${max} elementos`)
    return v
  }

  const sourceAgent = String(body.sourceAgent ?? '')
  if (!Object.hasOwn(KNOWN_AGENTS, sourceAgent)) throw new TaskError(400, `sourceAgent debe ser uno de: ${Object.keys(KNOWN_AGENTS).join(', ')}`)
  const kind = String(body.kind ?? '')
  if (!SLUG.test(kind)) throw new TaskError(400, 'kind: identificador en minúsculas (p. ej. estado_proyecto)')
  const title = txt(body.title, 200, 'title', { required: true })
  const producedAt = date(body.producedAt, 'producedAt', { required: true })

  let project = null
  if (body.project) {
    if (typeof body.project !== 'object') throw new TaskError(400, 'project debe ser un objeto {ref, name}')
    project = { ref: txt(body.project.ref, 120, 'project.ref'), name: txt(body.project.name, 160, 'project.name'), pmRef: txt(body.project.pmRef, 120, 'project.pmRef') }
    if (!project.ref && !project.name) throw new TaskError(400, 'project necesita ref o name')
  }
  const period = body.period ? { from: date(body.period.from, 'period.from', { future: true }), to: date(body.period.to, 'period.to', { future: true }) } : null
  if (period?.from && period?.to && period.from > period.to) throw new TaskError(400, 'period: from debe ser anterior a to')

  const facts = list(body.facts, 'facts', LIMITS.facts).map((x, i) => {
    const key = String(x?.key ?? '')
    if (!SLUG.test(key)) throw new TaskError(400, `facts[${i}].key no válido`)
    if (!Object.hasOwn(BASIS, x.basis)) throw new TaskError(400, `facts[${i}].basis debe ser: ${Object.keys(BASIS).join(', ')} (distingue hechos, estimaciones e hipótesis)`)
    let value = x.value ?? null
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TaskError(400, `facts[${i}].value no es un número válido`)
    if (typeof value === 'string') value = txt(value, 300, `facts[${i}].value`)
    else if (value !== null && typeof value !== 'number' && typeof value !== 'boolean') throw new TaskError(400, `facts[${i}].value: número, texto, sí/no o null`)
    return { key, label: txt(x.label, 120, `facts[${i}].label`) ?? key, value, unit: txt(x.unit, 20, `facts[${i}].unit`), basis: x.basis, at: date(x.at, `facts[${i}].at`), note: txt(x.note, 300, `facts[${i}].note`) }
  })
  const items = list(body.items, 'items', LIMITS.items).map((x, i) => {
    if (!Object.hasOwn(ITEM_SECTIONS, x?.section)) throw new TaskError(400, `items[${i}].section debe ser: ${Object.keys(ITEM_SECTIONS).join(', ')}`)
    if (x.severity && !SEVERITIES.includes(x.severity)) throw new TaskError(400, `items[${i}].severity: ${SEVERITIES.join(', ')}`)
    if (x.basis && !Object.hasOwn(BASIS, x.basis)) throw new TaskError(400, `items[${i}].basis no válido`)
    return { section: x.section, text: txt(x.text, 500, `items[${i}].text`, { required: true }), at: date(x.at, `items[${i}].at`), due: date(x.due, `items[${i}].due`, { future: true }), severity: x.severity ?? null, owner: txt(x.owner, 80, `items[${i}].owner`), basis: x.basis ?? 'hecho' }
  })
  const tables = list(body.tables, 'tables', LIMITS.tables).map((t, i) => {
    const columns = list(t?.columns, `tables[${i}].columns`, LIMITS.cols).map((c, j) => txt(c, 60, `tables[${i}].columns[${j}]`) ?? '')
    if (!columns.length) throw new TaskError(400, `tables[${i}] necesita columnas`)
    const rows = list(t.rows, `tables[${i}].rows`, LIMITS.rows).map((r, j) => {
      if (!Array.isArray(r)) throw new TaskError(400, `tables[${i}].rows[${j}] debe ser una lista`)
      return columns.map((_, k) => (r[k] === null || r[k] === undefined ? '' : txt(r[k], 200, `tables[${i}].rows[${j}]`) ?? ''))
    })
    return { title: txt(t.title, 120, `tables[${i}].title`) ?? `Tabla ${i + 1}`, columns, rows }
  })
  const series = list(body.series, 'series', LIMITS.series).map((s, i) => {
    if (s.basis && !Object.hasOwn(BASIS, s.basis)) throw new TaskError(400, `series[${i}].basis no válido`)
    const points = list(s?.points, `series[${i}].points`, LIMITS.points).map((p, j) => {
      if (typeof p?.value !== 'number' || !Number.isFinite(p.value)) throw new TaskError(400, `series[${i}].points[${j}].value debe ser un número (omite los puntos sin dato; no pongas 0)`)
      return { label: txt(p.label, 60, `series[${i}].points[${j}].label`) ?? String(j + 1), value: p.value }
    })
    return { title: txt(s.title, 120, `series[${i}].title`) ?? `Serie ${i + 1}`, unit: txt(s.unit, 20, `series[${i}].unit`), basis: s.basis ?? 'hecho', points }
  })
  const sources = list(body.sources, 'sources', LIMITS.sources).map((s, i) => {
    const url = typeof s?.url === 'string' && /^https?:\/\/[^\s@]+$/.test(s.url) ? s.url.slice(0, 500) : null
    return { label: txt(s?.label, 160, `sources[${i}].label`, { required: true }), ref: txt(s.ref, 200, `sources[${i}].ref`), url, at: date(s.at, `sources[${i}].at`) }
  })
  if (!sources.length) throw new TaskError(400, 'Falta al menos una fuente (sources): de dónde sale cada dato')
  const notes = list(body.notes, 'notes', LIMITS.notes).map((n, i) => txt(n, 300, `notes[${i}]`)).filter(Boolean)
  const externalRef = txt(body.externalRef, 120, 'externalRef') ?? project?.ref ?? 'global'
  return { sourceAgent, kind, externalRef, scope: project ? 'proyecto' : 'global', project, title, producedAt, period, facts, items, tables, series, sources, notes, example: Boolean(body.example), masked }
}

export const rowResult = (r) => ({
  id: r.id, sourceAgent: r.source_agent, agentName: KNOWN_AGENTS[r.source_agent]?.name ?? r.source_agent, kind: r.kind, origin: r.origin, externalRef: r.external_ref, scope: r.scope,
  projectId: r.project_id, projectHint: r.project_hint, linkMethod: r.link_method, title: r.title, producedAt: r.produced_at, receivedAt: r.received_at,
  period: r.period_start || r.period_end ? { from: r.period_start, to: r.period_end } : null,
  facts: JSON.parse(r.facts_json), items: JSON.parse(r.items_json), tables: JSON.parse(r.tables_json), series: JSON.parse(r.series_json), sources: JSON.parse(r.sources_json), notes: JSON.parse(r.notes_json),
  hash: r.data_hash, masked: r.masked, example: Boolean(r.example), supersededBy: r.superseded_by, current: !r.superseded_by, requestedBy: r.requested_by,
})
