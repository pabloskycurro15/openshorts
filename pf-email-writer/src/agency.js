// Datos de PF Digital y su catálogo de servicios (archivo agencia.json, que rellena el usuario).
// Si falta un dato, se deja un [hueco] visible en el borrador: nunca se inventa, y un borrador
// con huecos no se puede aprobar.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { InputError } from './business.js'

export const EXAMPLE_AGENCY_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/agencia-ficticia.json')

const DEFAULT_OPT_OUT = {
  es: 'Si no quieres recibir más correos nuestros, responde a este mensaje con la palabra BAJA y no volveremos a escribirte.',
  en: "If you'd rather not hear from us again, just reply with the word UNSUBSCRIBE and we won't contact you again.",
}

// Texto en el idioma pedido. Sin traducción configurada → hueco visible.
export function pick(value, lang, what) {
  if (typeof value === 'string') return value.trim()
  const v = value?.[lang]
  if (typeof v === 'string') return v.trim()
  return `[${what} en «${lang}»]`
}

export function validateAgency(a, source) {
  if (!a || typeof a !== 'object') throw new InputError(`${source}: no es un objeto JSON`)
  if (typeof a.name !== 'string' || !a.name.trim()) throw new InputError(`${source}: falta name`)
  if (!Array.isArray(a.services) || !a.services.length) throw new InputError(`${source}: falta la lista services`)
  const ids = new Set()
  for (const s of a.services) {
    if (typeof s?.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id)) throw new InputError(`${source}: cada servicio necesita un id (letras, números, - o _)`)
    if (ids.has(s.id)) throw new InputError(`${source}: id de servicio repetido: ${s.id}`)
    ids.add(s.id)
    if (s.price !== null && s.price !== undefined && typeof s.price !== 'string') throw new InputError(`${source}: price del servicio ${s.id} debe ser texto o null`)
  }
  return {
    example: a.example === true,
    name: a.name.trim(),
    senderName: typeof a.senderName === 'string' ? a.senderName.trim() : '',
    senderRole: typeof a.senderRole === 'string' ? a.senderRole.trim() : '',
    email: typeof a.email === 'string' ? a.email.trim() : '',
    phone: typeof a.phone === 'string' ? a.phone.trim() : '',
    website: typeof a.website === 'string' ? a.website.trim() : '',
    commercialLabel: {
      position: ['asunto', 'cuerpo', 'ninguno'].includes(a.commercialLabel?.position) ? a.commercialLabel.position : 'asunto',
      text: a.commercialLabel?.text ?? { es: 'Publi', en: 'Ad' },
    },
    optOut: { ...DEFAULT_OPT_OUT, ...(a.optOut ?? {}) },
    services: a.services.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      price: typeof s.price === 'string' && s.price.trim() ? s.price.trim() : null,
      nextStep: s.nextStep ?? null,
    })),
  }
}

export function loadAgencyFile(file) {
  if (!fs.existsSync(file)) return { agency: null, error: `No existe ${path.basename(file)}. Copia agencia.example.json como agencia.json y rellénalo.` }
  try {
    return { agency: validateAgency(JSON.parse(fs.readFileSync(file, 'utf8')), path.basename(file)), error: null }
  } catch (e) {
    return { agency: null, error: e instanceof InputError ? e.message : `${path.basename(file)} no es un JSON válido` }
  }
}

export function loadExampleAgency() {
  return validateAgency(JSON.parse(fs.readFileSync(EXAMPLE_AGENCY_FILE, 'utf8')), 'agencia-ficticia.json')
}

// Huecos [entre corchetes] que siguen sin rellenar en los datos de la agencia.
export function agencyGaps(a) {
  if (!a) return []
  const out = []
  const walk = (v, p) => {
    if (typeof v === 'string') {
      if (/\[[^\]\n]{2,120}\]/.test(v) && !/^\[EJEMPLO\]/.test(v)) out.push(p)
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p ? `${p}.${k}` : k)
  }
  walk(a, '')
  return out
}
