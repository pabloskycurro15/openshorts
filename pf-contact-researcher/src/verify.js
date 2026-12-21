// Verificación: convierte las evidencias de cada fuente en una ficha con un estado por dato.
//
// Reglas (deterministas):
//  · confirmado     → lo publica la web oficial verificada del negocio, o lo dan al menos dos
//                     fuentes independientes (OSM, Google, web…) con el mismo valor.
//  · pendiente      → una sola fuente no oficial, o elegido con ayuda de IA.
//  · contradictorio → fuentes independientes dan valores distintos y ninguno está confirmado,
//                     o la identidad del negocio es dudosa (dos candidatos indistinguibles).
//  · no_encontrado  → ninguna de las fuentes consultadas lo tiene.
// CITYPULSE sale de OpenStreetMap: sus datos cuentan como la misma fuente que OSM.
import { addressText, displayPhone, norm, siteKey } from './normalize.js'

export const FIELD_STATUS = ['confirmado', 'pendiente', 'no_encontrado', 'contradictorio']
export const FIELD_LABEL = { confirmado: 'Confirmado', pendiente: 'Pendiente de verificar', no_encontrado: 'No encontrado', contradictorio: 'Datos contradictorios' }
export const FIELDS = [
  ['nombre', 'name', 'Nombre comercial'],
  ['sector', 'sector', 'Sector'],
  ['municipio', 'city', 'Municipio'],
  ['direccion', 'address', 'Dirección comercial'],
  ['telefono', 'phone', 'Teléfono comercial'],
  ['email', 'email', 'Correo comercial'],
  ['web', 'website', 'Web oficial'],
  ['formulario', 'contactForm', 'Formulario de contacto'],
  ['redes', 'social', 'Redes sociales'],
]
const MULTI = new Set(['phone', 'email', 'social'])

const keyOf = (field, value) => {
  switch (field) {
    case 'website':
      return siteKey(value)
    case 'address':
      return `${norm(value.street)}|${norm(value.number ?? '').split(' ')[0]}`
    case 'contactForm':
    case 'social':
      return String(value).toLowerCase().replace(/\/$/, '')
    case 'name':
    case 'city':
      return norm(value)
    default:
      return String(value)
  }
}

const display = (field, value) => {
  if (field === 'phone') return displayPhone(value)
  if (field === 'address') return addressText(value)
  return value
}

function groupEvidence(field, evidence, { identityDoubtful }) {
  const groups = new Map()
  for (const e of evidence) {
    if (e.value === null || e.value === undefined || e.value === '') continue
    const k = (field === 'social' ? `${e.network}|` : '') + keyOf(field, e.value)
    if (!groups.has(k)) groups.set(k, { key: k, value: e.value, network: e.network, ev: [] })
    groups.get(k).ev.push(e)
  }
  return [...groups.values()].map((g) => {
    const origins = new Set(g.ev.map((e) => e.origin))
    const official = g.ev.some((e) => e.official)
    const viaModel = g.ev.some((e) => e.viaModel)
    const confirmed = !viaModel && (official || (origins.size >= 2 && !identityDoubtful))
    return {
      value: g.value,
      display: display(field, g.value),
      network: g.network,
      status: confirmed ? 'confirmado' : 'pendiente',
      origins,
      official,
      // Una misma URL citada por dos vías (p. ej. CITYPULSE y OSM, que es su origen) se muestra una vez.
      sources: g.ev
        .filter((e, i, all) => !e.sourceUrl || all.findIndex((x) => x.sourceUrl === e.sourceUrl) === i)
        .map((e) => ({ provider: e.provider, url: e.sourceUrl ?? null, checkedAt: e.checkedAt, official: Boolean(e.official), ...(e.note ? { note: e.note } : {}) })),
    }
  })
}

const rank = (g) => (g.status === 'confirmado' ? 100 : 0) + (g.official ? 10 : 0) + g.origins.size
const disjoint = (a, b) => [...a.origins].every((o) => !b.origins.has(o))

function resolve(field, groups) {
  if (!groups.length) return { status: 'no_encontrado', value: null, display: null, sources: [], others: [] }
  const sorted = [...groups].sort((a, b) => rank(b) - rank(a))
  const [first, ...rest] = sorted
  const clean = (g) => ({ value: g.value, display: g.display, status: g.status, sources: g.sources, ...(g.network ? { network: g.network } : {}) })
  const conflict = first.status !== 'confirmado' && rest.some((g) => disjoint(first, g))
  if (conflict && !MULTI.has(field)) {
    return { status: 'contradictorio', value: null, display: null, sources: [], others: sorted.map((g) => ({ ...clean(g), status: 'contradictorio' })) }
  }
  if (conflict) {
    return { status: 'contradictorio', value: first.value, display: first.display, sources: first.sources, others: rest.map((g) => ({ ...clean(g), status: disjoint(first, g) ? 'contradictorio' : g.status })) }
  }
  return { status: first.status, value: first.value, display: first.display, sources: first.sources, others: rest.map(clean) }
}

export function buildFields(evidence, { identityDoubtful = false } = {}) {
  const out = {}
  for (const [key, field] of FIELDS) {
    const ev = evidence.filter((e) => e.field === field)
    if (field === 'social') {
      const byNetwork = new Map()
      for (const g of groupEvidence(field, ev, { identityDoubtful })) {
        if (!byNetwork.has(g.network)) byNetwork.set(g.network, [])
        byNetwork.get(g.network).push(g)
      }
      const items = [...byNetwork.entries()].map(([network, gs]) => ({ network, ...resolve(field, gs) }))
      const best = ['confirmado', 'pendiente', 'contradictorio'].find((s) => items.some((i) => i.status === s))
      out[key] = { status: best ?? 'no_encontrado', items }
      continue
    }
    out[key] = resolve(field, groupEvidence(field, ev, { identityDoubtful }))
  }
  return out
}

// Identidad: ¿estamos seguros de que hablamos de este negocio y no de otro parecido?
export function buildIdentity(signals) {
  const reasons = signals.filter((s) => s.detail).map((s) => `${s.label}: ${s.detail}`)
  const matches = new Set(signals.filter((s) => s.verdict === 'match').map((s) => s.origin))
  const mismatch = signals.some((s) => s.verdict === 'mismatch')
  const ambiguous = signals.some((s) => s.verdict === 'ambiguous' && !s.resolvedByModel)
  let status
  if (mismatch || (ambiguous && matches.size < 2)) status = 'contradictorio'
  else if (matches.size >= 2) status = 'confirmado'
  else if (matches.size === 1) status = 'pendiente'
  else status = 'no_encontrado'
  return { status, reasons }
}
