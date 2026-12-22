// Plantillas de informe: qué secciones lleva cada tipo, en qué orden, y qué datos se esperan para avisar de huecos.
// Las de serie se pueden editar (cada cambio sube su versión) y se pueden crear otras a partir de ellas.
import { TaskError } from './results.js'

export const REPORT_TYPES = { diario: 'Diario', semanal: 'Semanal', proyecto: 'Por proyecto' }
export const SECTIONS = {
  resumen: 'Resumen ejecutivo',
  estado: 'Estado por proyecto',
  resultados: 'Resultados',
  decisiones: 'Decisiones',
  problemas: 'Problemas',
  proximos_pasos: 'Próximos pasos',
  tablas: 'Tablas',
  graficos: 'Gráficos',
  analisis: 'Análisis (agente de Análisis)',
  calidad_datos: 'Datos contradictorios o incompletos',
  fuentes: 'Fuentes y agentes responsables',
}
const ALL = Object.keys(SECTIONS)
const GLOBAL_AGENTS = ['pf-project-manager', 'pf-finance', 'pf-commerce', 'pf-quality']
const PROJECT_AGENTS = ['pf-project-manager', 'pf-finance', 'pf-quality']

export const BUILTIN_TEMPLATES = [
  { id: 'tpl_diario', name: 'Informe diario', type: 'diario', title: 'Informe diario · {fecha}', sections: ALL, options: { expectedAgents: GLOBAL_AGENTS, keyFacts: [], maxItems: 30, charts: true } },
  { id: 'tpl_semanal', name: 'Informe semanal', type: 'semanal', title: 'Informe semanal · {desde} – {hasta}', sections: ALL, options: { expectedAgents: GLOBAL_AGENTS, keyFacts: [], maxItems: 50, charts: true } },
  { id: 'tpl_proyecto', name: 'Informe de proyecto', type: 'proyecto', title: 'Informe del proyecto · {proyecto}', sections: ALL, options: { expectedAgents: PROJECT_AGENTS, keyFacts: ['pm.progreso', 'pm.fecha_limite', 'presupuesto_coste_eur'], maxItems: 50, charts: true } },
]

export function parseTemplate(body, { partial = false, base = null } = {}) {
  const out = {}
  if (!partial || body.name !== undefined) {
    const name = String(body.name ?? '').trim().slice(0, 80)
    if (name.length < 3) throw new TaskError(400, 'name: mínimo 3 caracteres')
    out.name = name
  }
  if (!partial || body.type !== undefined) {
    if (!Object.hasOwn(REPORT_TYPES, body.type)) throw new TaskError(400, `type debe ser: ${Object.keys(REPORT_TYPES).join(', ')}`)
    out.type = body.type
  }
  if (!partial || body.title !== undefined) {
    const title = String(body.title ?? '').trim().slice(0, 160)
    if (title.length < 3) throw new TaskError(400, 'title: mínimo 3 caracteres (admite {fecha}, {desde}, {hasta}, {proyecto})')
    out.title = title
  }
  if (!partial || body.sections !== undefined) {
    if (!Array.isArray(body.sections) || !body.sections.length) throw new TaskError(400, `sections: lista con alguna de ${ALL.join(', ')}`)
    const bad = body.sections.filter((s) => !Object.hasOwn(SECTIONS, s))
    if (bad.length) throw new TaskError(400, `sections: no existen ${bad.join(', ')}`)
    out.sections = [...new Set(body.sections)]
  }
  if (!partial || body.options !== undefined) {
    const o = { ...(base?.options ?? {}), ...(body.options ?? {}) }
    const agents = Array.isArray(o.expectedAgents) ? o.expectedAgents.map(String).slice(0, 15) : []
    const keyFacts = Array.isArray(o.keyFacts) ? o.keyFacts.map(String).filter((k) => /^[a-z0-9][a-z0-9_.-]{1,59}$/.test(k)).slice(0, 30) : []
    const maxItems = Number.isInteger(o.maxItems) ? Math.min(200, Math.max(5, o.maxItems)) : 30
    out.options = { expectedAgents: agents, keyFacts, maxItems, charts: o.charts !== false }
  }
  return out
}

export const rowTemplate = (t) => ({ id: t.id, name: t.name, type: t.type, typeLabel: REPORT_TYPES[t.type], title: t.title, sections: JSON.parse(t.sections_json), options: JSON.parse(t.options_json), version: t.version, builtin: Boolean(t.builtin), updatedAt: t.updated_at, updatedBy: t.updated_by })
