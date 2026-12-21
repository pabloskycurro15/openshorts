// Convierte lo que se recibe (fichas de PF CONTACT RESEARCHER o datos manuales) en el «negocio»
// que usa el redactor. Solo se conserva lo necesario para escribir el correo.
// Regla: un dato solo cuenta como verificado si la ficha lo marca como «confirmado».
import crypto from 'node:crypto'

export class InputError extends Error {}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && EMAIL_RE.test(s.trim())
export const normEmail = (s) => String(s ?? '').trim().toLowerCase()
const str = (v, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const isUrl = (v) => typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v.trim())
const LANGS = /^[a-z]{2}$/

function evidencesFrom(list) {
  if (!Array.isArray(list)) return []
  return list
    .map((e) => ({ text: str(e?.text, 300), verified: e?.verified === true, source: str(e?.source, 300) }))
    .filter((e) => e.text)
    .slice(0, 10)
}

function needFrom(ctx) {
  const label = str(ctx?.need?.label ?? ctx?.need, 200)
  return label ? { label, nature: 'hipótesis' } : null
}

// Ficha tal como la devuelve PF CONTACT RESEARCHER (GET /v1/fichas o /v1/tasks/{id}/results).
export function fromFicha(f) {
  if (!f || typeof f !== 'object' || !f.fields || !str(f.businessId, 200)) throw new InputError('No es una ficha de PF CONTACT RESEARCHER (falta businessId o fields)')
  const fl = f.fields
  const name = str(typeof fl.nombre?.value === 'string' ? fl.nombre.value : null) ?? str(f.input?.name)
  if (!name) throw new InputError(`La ficha ${f.businessId} no tiene nombre`)
  const verified = []
  const unverified = []
  const addEmail = (value, status) => {
    if (!isEmail(value)) return
    const e = normEmail(value)
    if (status === 'confirmado') verified.includes(e) || verified.push(e)
    else if (['pendiente', 'contradictorio'].includes(status)) unverified.includes(e) || unverified.push(e)
  }
  if (fl.email?.value) addEmail(fl.email.value, fl.email.status)
  for (const o of fl.email?.others ?? []) addEmail(o.value, o.status)
  const webValue = typeof fl.web?.value === 'string' && isUrl(fl.web.value) ? fl.web.value.trim() : null
  return {
    id: f.businessId,
    example: f.example === true,
    source: 'contact-researcher',
    name,
    sector: str(typeof fl.sector?.value === 'string' ? fl.sector.value : f.input?.sector),
    city: str(typeof fl.municipio?.value === 'string' ? fl.municipio.value : f.input?.city),
    emails: { verified: verified.filter((e) => !unverified.includes(e)), unverified: unverified.filter((e) => !verified.includes(e)) },
    web: webValue ? { url: webValue, verified: fl.web.status === 'confirmado' } : null,
    socials: (fl.redes?.items ?? []).filter((i) => i.status === 'confirmado' && isUrl(i.value)).map((i) => ({ network: str(i.network, 40) ?? 'red', url: i.value.trim() })),
    need: needFrom(f.input?.context),
    evidences: evidencesFrom(f.evidences),
    researchedAt: str(f.researchedAt, 40),
    language: LANGS.test(f.language ?? '') ? f.language : 'es',
  }
}

// Datos escritos a mano (o enviados por JARVIS sin ficha). Un correo escrito a mano NO cuenta como
// verificado salvo que se diga expresamente (emailVerified: true).
export function fromManual(m) {
  const name = str(m?.name ?? m?.nombre)
  if (!name) throw new InputError('Falta el nombre comercial')
  const email = str(m.email, 254)
  if (email && !isEmail(email)) throw new InputError(`Correo no válido: ${email}`)
  const city = str(m.city ?? m.municipio)
  const web = str(m.web ?? m.website, 500)
  if (web && !isUrl(web)) throw new InputError(`Web no válida: ${web}`)
  const id = str(m.id ?? m.businessId, 200) ?? `manual:${crypto.createHash('sha256').update(`${name}|${city ?? ''}`.toLowerCase()).digest('hex').slice(0, 16)}`
  const e = email ? normEmail(email) : null
  return {
    id,
    example: m.example === true,
    source: 'manual',
    name,
    sector: str(m.sector),
    city,
    emails: { verified: e && m.emailVerified === true ? [e] : [], unverified: e && m.emailVerified !== true ? [e] : [] },
    web: web ? { url: web, verified: m.webVerified === true } : null,
    socials: (Array.isArray(m.socials) ? m.socials : []).filter((s) => isUrl(s?.url)).map((s) => ({ network: str(s.network, 40) ?? 'red', url: s.url.trim() })),
    need: needFrom({ need: m.need }),
    evidences: evidencesFrom(m.evidences),
    researchedAt: null,
    language: LANGS.test(m.language ?? '') ? m.language : 'es',
  }
}

// Lista mixta: cada elemento puede ser una ficha (tiene fields) o datos manuales.
export function parseBusinesses(list) {
  if (!Array.isArray(list)) throw new InputError('Se esperaba una lista de negocios o fichas')
  if (list.length > 1000) throw new InputError('Máximo 1000 negocios por importación')
  const ok = []
  const errors = []
  list.forEach((item, i) => {
    try {
      ok.push(item?.fields ? fromFicha(item) : fromManual(item))
    } catch (e) {
      if (!(e instanceof InputError)) throw e
      errors.push({ index: i, error: e.message })
    }
  })
  return { ok, errors }
}
