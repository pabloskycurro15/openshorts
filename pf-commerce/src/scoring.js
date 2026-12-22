// Puntuación comercial 0–100, explicable. Cada motivo dice si es un HECHO (dato confirmado con fuente),
// una ESTIMACIÓN (deducción de PF COMMERCE) o una HIPÓTESIS (de otra fuente, sin confirmar).
// «No encontrado» nunca se presenta como «no existe».
import { BOOKING_SECTORS, SERVICES } from './catalog.js'

export const SCORING_VERSION = 1
const H = (text) => ({ text, nature: 'hecho' })
const E = (text) => ({ text, nature: 'estimación' })
const Y = (text) => ({ text, nature: 'hipótesis' })

const CHANNELS = [['web', 'Web'], ['email', 'Correo'], ['phone', 'Teléfono'], ['form', 'Formulario de contacto'], ['socials', 'Redes sociales']]
const evidenceAbout = (b, re) => b.evidences.filter((e) => e.verified && re.test(e.text))
const isBookingSector = (b) => BOOKING_SECTORS.test(`${b.sector ?? ''} ${b.name}`)

export function recommendService(b, requested = null) {
  const web = b.contacts.web.status
  const reasons = []
  let id
  if (evidenceAbout(b, /reserv|cita/i).length) {
    id = 'reservas'
    reasons.push(H(`Evidencia verificada: «${evidenceAbout(b, /reserv|cita/i)[0].text}»`))
  } else if (['no_encontrado', 'sin_datos'].includes(web)) {
    id = 'web'
    reasons.push(web === 'no_encontrado' ? E('No se encontró web oficial en las fuentes consultadas (no prueba que no exista)') : E('Sin datos de web: el negocio no se ha investigado'))
  } else if (isBookingSector(b)) {
    id = 'reservas'
    reasons.push(E(`Sector donde suele trabajarse con cita o reserva (${b.sector ?? b.name})`))
  } else if (b.contacts.form.status === 'no_encontrado' && web === 'confirmado') {
    id = 'asistente'
    reasons.push(E('Tiene web pero no se encontró formulario de contacto: un asistente puede atender consultas'))
  } else {
    id = 'digitalizacion'
    reasons.push(E('No hay una carencia concreta detectada: se propone un plan de digitalización'))
  }
  for (const h of b.hypotheses) reasons.push(Y(`${h.source}: ${h.label}`))
  const alternatives = []
  if (requested && requested !== id) {
    alternatives.push(id)
    reasons.unshift(E(`Se pidió «${SERVICES[requested].name}»; por los datos encajaría mejor «${SERVICES[id].name}», que queda como alternativa`))
    id = requested
  }
  return { id, name: SERVICES[id].name, requested: requested ?? null, alternatives, reasons }
}

function need(b, service) {
  const r = []
  let p
  const web = b.contacts.web
  if (service === 'web') {
    p = { no_encontrado: 24, sin_datos: 15, pendiente: 12, contradictorio: 10, confirmado: 4 }[web.status] ?? 10
    if (web.status === 'no_encontrado' && b.identity !== 'confirmado') {
      p = 12
      r.push(E('Ni siquiera se pudo confirmar la identidad del negocio: no encontrar su web dice poco'))
    }
    r.push(web.status === 'confirmado' ? H(`Ya tiene web: ${web.value}`) : web.status === 'no_encontrado' ? E('No se encontró web oficial (no prueba que no tenga)') : web.status === 'pendiente' ? E(`Hay una web sin confirmar: ${web.value}`) : E(`Web: ${web.status.replace('_', ' ')}`))
    const issues = evidenceAbout(b, /web|página|pagina|móvil|movil|lenta|antigua|reserv/i)
    if (issues.length) {
      p += 6
      r.push(H(`Evidencia verificada: «${issues[0].text}»`))
    }
  } else if (service === 'reservas') {
    const ev = evidenceAbout(b, /reserv|cita/i)
    if (ev.length) {
      p = 28
      r.push(H(`Evidencia verificada: «${ev[0].text}»`))
    } else if (isBookingSector(b)) {
      p = 18
      r.push(E('Sector donde la cita o reserva es habitual'))
    } else {
      p = 6
      r.push(E('No hay indicios de que trabaje con reservas'))
    }
  } else {
    p = 10
    r.push(E(`Necesidad de «${SERVICES[service].name}» no comprobada: requiere conversación con el negocio`))
    if (b.evidences.some((e) => e.verified)) {
      p += 8
      r.push(H(`Evidencia verificada: «${b.evidences.find((e) => e.verified).text}»`))
    }
  }
  if (b.hypotheses.length) {
    p += 2
    for (const h of b.hypotheses) r.push(Y(`${h.source}: ${h.label}`))
  }
  return { points: Math.min(30, p), reasons: r }
}

function presence(b) {
  const r = []
  let confirmed = 0
  let pending = 0
  for (const [k, label] of CHANNELS) {
    const s = b.contacts[k].status
    if (s === 'confirmado') {
      confirmed++
      r.push(H(`${label}: confirmado${b.contacts[k].value ? ` (${b.contacts[k].value})` : ''}`))
    } else if (s === 'pendiente') {
      pending++
      r.push(E(`${label}: hay un dato sin confirmar`))
    } else if (s === 'no_encontrado') r.push(E(`${label}: no encontrado en las fuentes consultadas`))
  }
  const level = confirmed + pending / 2
  let p
  if (level === 0) {
    p = 4
    r.push(E('Sin canales digitales encontrados: difícil de contactar y no se sabe si está activo'))
  } else if (level <= 2) {
    p = 18
    r.push(E('Presencia digital limitada: margen claro de mejora'))
  } else if (level <= 3) {
    p = 13
    r.push(E('Presencia digital media'))
  } else {
    p = 7
    r.push(E('Presencia digital ya amplia: menos margen'))
  }
  return { points: p, reasons: r }
}

function potential(b) {
  const r = []
  let p
  if (isBookingSector(b)) {
    p = 11
    r.push(E('Sector con clientela recurrente y citas: suele aprovechar bien estos servicios'))
  } else if (b.sector) {
    p = 8
    r.push(E(`Sector: ${b.sector}`))
  } else {
    p = 5
    r.push(E('Sector desconocido'))
  }
  if (['email', 'phone'].some((k) => b.contacts[k].status === 'confirmado')) {
    p += 4
    r.push(H('Tiene un canal de contacto comercial confirmado'))
  } else r.push(E('Sin canal de contacto confirmado: habría que conseguirlo antes'))
  r.push(E('No se conocen facturación ni tamaño del negocio: el potencial es una estimación'))
  return { points: Math.min(15, p), reasons: r }
}

function fit(b, rec) {
  const r = []
  let p
  if (rec.requested && rec.alternatives.length) {
    p = 10
    r.push(E('El servicio pedido no es el que mejor encaja con los datos'))
  } else if (rec.id === 'digitalizacion') {
    p = 10
    r.push(E('Encaje genérico (plan de digitalización)'))
  } else {
    p = 20
    r.push(E(`«${SERVICES[rec.id].name}» responde a lo detectado`))
  }
  return { points: p, reasons: r }
}

function quality(b) {
  const r = []
  let p = 0
  if (b.identity === 'confirmado') {
    p += 5
    r.push(H('Identidad del negocio confirmada'))
  } else r.push(E(`Identidad: ${b.identity}`))
  const keys = ['web', 'email', 'phone', 'address']
  const conf = keys.filter((k) => b.contacts[k].status === 'confirmado').length + (b.municipality ? 1 : 0)
  p += Math.min(6, conf + (conf >= 3 ? 1 : 0))
  r.push(H(`${conf} dato(s) confirmados con fuente`))
  if (keys.some((k) => b.contacts[k].status === 'contradictorio')) {
    p -= 3
    r.push(E('Hay datos contradictorios entre fuentes'))
  }
  if (b.researchedAt) {
    const days = (Date.now() - Date.parse(b.researchedAt)) / 86400000
    if (days <= 180) {
      p += 4
      r.push(H(`Investigado hace ${Math.max(0, Math.round(days))} días`))
    } else r.push(E('Datos de hace más de 6 meses: conviene revisarlos'))
  } else r.push(E('Datos aportados sin investigar'))
  if (b.example) r.push(H('Negocio FICTICIO de demostración'))
  return { points: Math.max(0, Math.min(15, p)), reasons: r }
}

export function scoreBusiness(b, requested = null) {
  const rec = recommendService(b, requested)
  const parts = [
    ['necesidad', 'Necesidad del servicio', 30, need(b, rec.id)],
    ['presencia', 'Presencia digital', 20, presence(b)],
    ['potencial', 'Potencial comercial', 15, potential(b)],
    ['adecuacion', 'Adecuación a PF Digital', 20, fit(b, rec)],
    ['calidad', 'Calidad y fiabilidad de los datos', 15, quality(b)],
  ].map(([key, label, max, c]) => ({ key, label, max, points: c.points, reasons: c.reasons }))
  const score = Math.max(0, Math.min(100, parts.reduce((a, c) => a + c.points, 0)))
  const all = parts.flatMap((c) => c.reasons)
  return {
    score, version: SCORING_VERSION, components: parts, service: rec,
    summary: {
      facts: all.filter((x) => x.nature === 'hecho').length,
      estimates: all.filter((x) => x.nature === 'estimación').length,
      hypotheses: all.filter((x) => x.nature === 'hipótesis').length,
    },
    band: score >= 70 ? 'alta' : score >= 45 ? 'media' : 'baja',
  }
}
