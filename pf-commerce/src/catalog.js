// Servicios de PF Digital. Los textos son plantillas comerciales; los PRECIOS no están aquí:
// solo existen si el usuario los configura en servicios.json (sin archivo, no se muestra presupuesto).
import { readJsonFile } from './config.js'

export const SERVICES = {
  web: {
    name: 'Creación de página web',
    pitch: 'una web sencilla y rápida con la información clave del negocio, cómo llegar y una forma de contactar',
    benefits: ['Aparecer cuando alguien busca el negocio en Google', 'Tener la información (horario, servicios, ubicación) en un sitio propio y fiable', 'Recibir consultas sin depender solo del teléfono o de las redes sociales'],
    objections: [
      ['Ya tengo Instagram / Facebook', 'Las redes ayudan, pero no son vuestras ni aparecen igual en Google. Una web es el punto fijo al que pueden llevar todas las redes.'],
      ['Es caro', 'Se puede empezar con una versión pequeña y ampliarla después. El presupuesto es cerrado y sin permanencia.'],
      ['No tengo tiempo para mantenerla', 'Nos encargamos del mantenimiento; vosotros solo nos avisáis de los cambios.'],
    ],
  },
  reservas: {
    name: 'Sistema de reservas y gestión',
    pitch: 'un sistema de reservas o citas online conectado a vuestra agenda',
    benefits: ['Reservas a cualquier hora sin coger el teléfono', 'Menos olvidos con recordatorios automáticos', 'Agenda ordenada y visible para todo el equipo'],
    objections: [
      ['Mis clientes prefieren llamar', 'Se mantiene el teléfono; la reserva online es una opción más para quien la prefiera.'],
      ['Ya uso una libreta / agenda', 'Se puede empezar a la vez que la libreta y pasar del todo cuando os sintáis cómodos.'],
    ],
  },
  app: {
    name: 'Aplicación para el negocio',
    pitch: 'una aplicación a medida para clientes o para la gestión interna',
    benefits: ['Fidelizar a los clientes habituales', 'Centralizar pedidos, citas o socios en un solo sitio'],
    objections: [['No sé si mis clientes la usarían', 'Primero se valida con una versión mínima antes de invertir más.']],
  },
  automatizacion: {
    name: 'Automatizaciones con inteligencia artificial',
    pitch: 'automatizar tareas repetitivas (respuestas, presupuestos, facturas o avisos) con inteligencia artificial',
    benefits: ['Ahorrar horas de tareas repetitivas', 'Responder antes y con menos errores'],
    objections: [['La IA no entiende mi negocio', 'Se configura con vuestra información y una persona revisa lo importante antes de que salga.']],
  },
  asistente: {
    name: 'Asistente virtual',
    pitch: 'un asistente virtual que responda dudas frecuentes en la web o en WhatsApp',
    benefits: ['Responder preguntas frecuentes a cualquier hora', 'Derivar a una persona lo que necesita atención'],
    objections: [['No quiero que un robot hable con mis clientes', 'Solo responde lo que vosotros aprobéis y siempre ofrece hablar con una persona.']],
  },
  digitalizacion: {
    name: 'Digitalización del negocio',
    pitch: 'un plan para digitalizar el negocio paso a paso: presencia en internet, gestión y atención',
    benefits: ['Saber por dónde empezar y qué priorizar', 'Avanzar por fases según el presupuesto'],
    objections: [['No entiendo de tecnología', 'Por eso se hace por pasos y os acompañamos en cada uno.']],
  },
}
export const SERVICE_IDS = Object.keys(SERVICES)

// Sectores donde la reserva o cita previa es habitual (heurística, se presenta como estimación).
export const BOOKING_SECTORS = /pelu|barber|estétic|estetic|belleza|uñas|spa|masaj|fisio|clínic|clinic|dent|veterin|psicól|psicol|nutric|gimnas|yoga|pilates|taller|autoescuela|academia|restaur|hotel|hostal|apartament|alquiler/i

const SERVICE_WORDS = [
  ['reservas', /reserva|cita|agenda/i],
  ['asistente', /asistente|chatbot|bot\b|whatsapp/i],
  ['automatizacion', /automatiz|inteligencia artificial|\bia\b/i],
  ['app', /\bapp\b|aplicaci/i],
  ['web', /\bweb\b|página|pagina|sitio/i],
  ['digitalizacion', /digitaliz/i],
]
export function serviceFromText(text) {
  for (const [id, re] of SERVICE_WORDS) if (re.test(text ?? '')) return id
  return null
}

// Precios orientativos: { currency, ejemplo, services: { web: { min, max, unit, note } } }
export function loadPricing(file) {
  const data = readJsonFile(file)
  return validatePricing(data)
}
export function validatePricing(data) {
  if (!data) return null
  const out = { currency: String(data.currency || 'EUR').slice(0, 3), ejemplo: Boolean(data.ejemplo), services: {} }
  for (const [id, p] of Object.entries(data.services ?? {})) {
    if (!SERVICES[id]) throw new Error(`servicios.json: servicio desconocido «${id}» (válidos: ${SERVICE_IDS.join(', ')})`)
    if (p.min === null || p.min === undefined || p.min === '') throw new Error(`servicios.json: falta el precio de «${id}» (rellénalo o quita ese servicio)`)
    const min = Number(p.min)
    const max = Number(p.max ?? p.min)
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) throw new Error(`servicios.json: precio no válido para «${id}»`)
    out.services[id] = { min, max, unit: String(p.unit || 'proyecto').slice(0, 40), note: p.note ? String(p.note).slice(0, 200) : null, scope: validateScope(id, p) }
  }
  // Condiciones generales de las propuestas (PF PROPOSALS). Si faltan, la propuesta dice «a concretar».
  out.terms = {
    taxNote: data.taxNote ? String(data.taxNote).slice(0, 200) : null,
    validDays: data.validDays === undefined || data.validDays === null ? null : intIn(data.validDays, 1, 365, 'validDays'),
    paymentTerms: data.paymentTerms ? String(data.paymentTerms).slice(0, 300) : null,
  }
  return out
}

export function estimateBudget(pricing, serviceId) {
  const p = pricing?.services?.[serviceId]
  if (!p) return { configured: false, text: 'Presupuesto sin configurar: añade los precios de este servicio en servicios.json' }
  const range = p.min === p.max ? `${p.min} ${pricing.currency}` : `${p.min}–${p.max} ${pricing.currency}`
  return { configured: true, example: pricing.ejemplo, min: p.min, max: p.max, currency: pricing.currency, unit: p.unit, text: `${pricing.ejemplo ? '[PRECIO DE EJEMPLO] ' : ''}Orientativo: ${range} por ${p.unit}${p.note ? ` (${p.note})` : ''}. Presupuesto final tras hablar con el negocio.` }
}

const intIn = (v, min, max, label) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`servicios.json: ${label} debe ser un entero entre ${min} y ${max}`)
  return n
}
const strList = (v, label, max = 20) => {
  if (v === undefined || v === null) return null
  if (!Array.isArray(v)) throw new Error(`servicios.json: ${label} debe ser una lista de textos`)
  return v.filter((x) => typeof x === 'string' && x.trim()).slice(0, max).map((x) => x.trim().slice(0, 200))
}

// Alcance configurable por servicio (PF PROPOSALS): entregables, plazo orientativo en semanas, revisiones incluidas,
// exclusiones y partidas opcionales con precio. Todo es opcional: lo que no se configure, la propuesta no lo promete.
export function validateScope(id, p) {
  const weeks = p.weeks === undefined || p.weeks === null ? null : { min: intIn(p.weeks.min ?? p.weeks, 1, 104, `${id}.weeks.min`), max: intIn(p.weeks.max ?? p.weeks.min ?? p.weeks, 1, 104, `${id}.weeks.max`) }
  if (weeks && weeks.max < weeks.min) throw new Error(`servicios.json: ${id}.weeks.max menor que weeks.min`)
  const items = (p.items ?? []).map((it, i) => {
    if (!/^[a-z0-9_-]{1,40}$/.test(String(it?.id ?? ''))) throw new Error(`servicios.json: ${id}.items[${i}].id no válido`)
    const min = Number(it.min)
    const max = Number(it.max ?? it.min)
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) throw new Error(`servicios.json: precio no válido en ${id}.items[${i}]`)
    return { id: it.id, label: String(it.label || it.id).slice(0, 120), min, max, unit: String(it.unit || p.unit || 'proyecto').slice(0, 40) }
  })
  return {
    deliverables: strList(p.deliverables, `${id}.deliverables`),
    excluded: strList(p.excluded, `${id}.excluded`),
    weeks,
    revisions: p.revisions === undefined || p.revisions === null ? null : intIn(p.revisions, 0, 20, `${id}.revisions`),
    items,
  }
}
