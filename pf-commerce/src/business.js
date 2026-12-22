// Convierte lo que llega (fichas de PF CONTACT RESEARCHER o negocios aportados a mano) en un registro común.
// Nunca se rellenan datos que no vengan en la entrada.
export class InputError extends Error {}

const STATUS = new Set(['confirmado', 'pendiente', 'no_encontrado', 'contradictorio'])
const clean = (v, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const field = (f) => {
  if (!f || typeof f !== 'object') return { status: 'sin_datos', value: null, sources: [] }
  const status = STATUS.has(f.status) ? f.status : 'pendiente'
  return { status, value: status === 'no_encontrado' ? null : clean(String(f.value ?? f.display ?? ''), 500), sources: Array.isArray(f.sources) ? f.sources.slice(0, 10).map((s) => ({ provider: clean(s.provider, 60), url: clean(s.url, 500), checkedAt: clean(s.checkedAt, 40) })) : [] }
}

export function fromFicha(f) {
  if (!f || typeof f !== 'object' || !f.fields) throw new InputError('Ficha no válida (falta fields)')
  const name = clean(f.fields.nombre?.value) ?? clean(f.input?.name)
  if (!name) throw new InputError('Ficha sin nombre')
  const socials = Array.isArray(f.fields.redes?.items) ? f.fields.redes.items.map((i) => ({ network: clean(i.network, 30), ...field(i) })) : []
  return {
    name,
    municipality: clean(f.fields.municipio?.value) ?? clean(f.input?.city),
    sector: clean(f.fields.sector?.value) ?? clean(f.input?.sector),
    example: Boolean(f.example),
    source: 'pf-contact-researcher',
    sourceRef: clean(f.businessId, 200),
    identity: clean(f.identity?.status, 30) ?? 'pendiente',
    researchedAt: clean(f.researchedAt, 40),
    contacts: {
      web: field(f.fields.web), email: field(f.fields.email), phone: field(f.fields.telefono),
      form: field(f.fields.formulario), address: field(f.fields.direccion),
      socials: { status: f.fields.redes?.status && STATUS.has(f.fields.redes.status) ? f.fields.redes.status : socials.length ? 'confirmado' : 'sin_datos', items: socials },
    },
    evidences: (Array.isArray(f.evidences) ? f.evidences : []).slice(0, 20).map((e) => ({ text: clean(e.text, 400), verified: Boolean(e.verified && e.source), source: clean(e.source, 300) })).filter((e) => e.text),
    hypotheses: f.input?.context?.need?.label ? [{ label: clean(f.input.context.need.label, 200), source: clean(f.input.context.need.nature, 80) ?? 'hipótesis' }] : [],
  }
}

// Negocio aportado a mano o por JARVIS sin investigar: todo queda «pendiente» de verificar.
export function fromManual(b) {
  const name = clean(b?.name)
  if (!name) throw new InputError('Falta el nombre del negocio')
  const given = (v) => (clean(v) ? { status: 'pendiente', value: clean(v), sources: [{ provider: 'aportado', url: null, checkedAt: null }] } : { status: 'sin_datos', value: null, sources: [] })
  const socials = (Array.isArray(b.socials) ? b.socials : []).map((s) => ({ network: null, ...given(typeof s === 'string' ? s : s?.url) })).filter((s) => s.value)
  return {
    name, municipality: clean(b.municipality ?? b.city), sector: clean(b.sector), example: Boolean(b.example), source: clean(b.source, 60) ?? 'manual', sourceRef: clean(b.id, 200),
    identity: 'pendiente', researchedAt: null,
    contacts: { web: given(b.web), email: given(b.email), phone: given(b.phone), form: given(null), address: given(b.address), socials: { status: socials.length ? 'pendiente' : 'sin_datos', items: socials } },
    evidences: [], hypotheses: b.need ? [{ label: clean(b.need, 200), source: 'aportado' }] : [],
  }
}

export function parseInput(items) {
  const ok = []
  const indices = []
  const errors = []
  for (const [i, it] of (Array.isArray(items) ? items : []).entries()) {
    try {
      ok.push(it?.fields ? fromFicha(it) : fromManual(it))
      indices.push(i)
    } catch (e) {
      if (!(e instanceof InputError)) throw e
      errors.push({ index: i, error: e.message })
    }
  }
  return { ok, indices, errors }
}

// Claves para detectar duplicados (cualquiera que coincida = mismo negocio).
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function dedupeKeys(b) {
  const keys = [`nombre:${norm(b.name)}|${norm(b.municipality)}`]
  if (b.sourceRef) keys.push(`ref:${b.source}:${b.sourceRef}`)
  const web = b.contacts.web.value
  if (web) {
    try {
      const host = new URL(/^https?:/i.test(web) ? web : `https://${web}`).hostname.replace(/^www\./, '')
      if (!/(instagram|facebook|tiktok|google|linktr)\./.test(host)) keys.push(`web:${host}`)
    } catch {}
  }
  const phone = (b.contacts.phone.value ?? '').replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')
  if (phone.length >= 9) keys.push(`tel:${phone}`)
  if (b.contacts.email.value) keys.push(`email:${b.contacts.email.value.toLowerCase()}`)
  return keys
}
