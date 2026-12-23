// Borradores de respuesta. Nunca se envían: los aprueba una persona con su clave y los envía ella misma.
// Solo usan: el mensaje del cliente, la documentación AUTORIZADA de su proyecto/cliente/general y lo que el
// responsable ha confirmado. No incluyen soluciones, plazos ni compromisos que no estén en esas fuentes.
import { findCommitments } from './rules.js'

const ACK = {
  error: 'Sentimos las molestias. Hemos registrado la incidencia para revisarla.',
  acceso: 'Hemos registrado el problema de acceso para revisarlo.',
  cambio: 'Hemos recibido tu petición de cambio.',
  facturacion: 'Hemos recibido tu consulta sobre facturación y la revisará la persona encargada.',
  plazo: 'Hemos recibido tu consulta sobre los plazos. La consultamos con la persona responsable del proyecto para darte una información confirmada.',
  consulta: 'Gracias por tu consulta.',
  otro: 'Hemos recibido tu mensaje.',
}
const clean = (name) => String(name ?? '').replace(/^\[DEMO\]\s*/, '').trim()

export function greeting(client, contactName) {
  return contactName ? `Hola, ${contactName}:` : `Hola, equipo de ${clean(client.name)}:`
}

// Plantilla determinista: misma entrada → mismo texto.
export function templateDraft({ ticket, client, contactName, matches = [], confirmed = [], missing = [], signature }) {
  const parts = [greeting(client, contactName), '', `Gracias por escribirnos sobre «${ticket.subject}». ${ACK[ticket.category] ?? ACK.otro}`]
  if (confirmed.length) {
    parts.push('', 'Te confirmamos lo siguiente:')
    for (const c of confirmed) parts.push(`- ${c.text}`)
  }
  if (matches.length) {
    parts.push('', 'En la documentación de tu proyecto figura lo siguiente, por si te sirve mientras tanto:')
    for (const m of matches) parts.push(`- «${m.excerpt}» (${m.title})`)
  }
  if (missing.length) {
    parts.push('', 'Para poder revisarlo necesitamos que nos indiques:')
    for (const m of missing) parts.push(`- ${m.question}`)
  }
  parts.push('', confirmed.length ? 'Si necesitas algo más, respóndenos a este mensaje.' : 'La persona responsable de tu proyecto lo está revisando. Te mantendremos al tanto de cualquier novedad.')
  parts.push('', 'Un saludo,', signature)
  return parts.join('\n')
}

export function modelPrompt({ ticket, client, contactName, messages, matches, confirmed, missing, signature }) {
  const system = [
    'Eres el asistente de atención al cliente de PF Digital. Redactas BORRADORES en español que una persona revisará y enviará; tú no envías nada.',
    'Reglas obligatorias:',
    '- Usa solo la información de la CONSULTA, la DOCUMENTACIÓN AUTORIZADA y lo CONFIRMADO POR EL RESPONSABLE que se te dan.',
    '- No inventes soluciones, causas, plazos, fechas, precios, descuentos, compensaciones ni garantías. Si no está en las fuentes, no lo digas.',
    '- Si falta información, pídela con las preguntas indicadas. Nunca pidas contraseñas.',
    '- No menciones a otros clientes, agentes internos ni herramientas internas.',
    '- Tono cercano y profesional, frases claras, sin tecnicismos innecesarios. Máximo 220 palabras.',
    `- Empieza con «${greeting(client, contactName)}» y termina con «Un saludo,\\n${signature}».`,
    'Devuelve solo el texto del borrador.',
  ].join('\n')
  const prompt = [
    `CONSULTA (asunto: ${ticket.subject}; categoría: ${ticket.category}):`,
    ...messages.map((m) => `[${m.direction === 'entrada' ? 'Cliente' : 'PF Digital'}] ${m.body}`),
    '',
    'DOCUMENTACIÓN AUTORIZADA:',
    ...(matches.length ? matches.map((m) => `- (${m.title}) ${m.excerpt}`) : ['- (ninguna aplicable)']),
    '',
    'CONFIRMADO POR EL RESPONSABLE:',
    ...(confirmed.length ? confirmed.map((c) => `- ${c.text}`) : ['- (nada confirmado todavía: no prometas soluciones ni plazos)']),
    '',
    'INFORMACIÓN QUE FALTA (pídela):',
    ...(missing.length ? missing.map((m) => `- ${m.question}`) : ['- (nada)']),
  ].join('\n')
  return { system, prompt }
}

// Comprueba un texto (generado o editado): compromisos no respaldados, otros clientes, contraseñas.
// quoted: asunto del cliente; citarlo entre «» no es un compromiso nuestro.
export function checkDraft(text, { sourcesText = '', otherClientNames = [], quoted = '' } = {}) {
  const own = quoted ? String(text).split(`«${quoted}»`).join('«»') : text
  const warnings = findCommitments(own, sourcesText).map((c) => ({ code: `compromiso_${c.kind}`, label: c.label, text: c.text, blocking: true }))
  const low = String(text).toLowerCase()
  for (const n of otherClientNames) {
    const name = clean(n).toLowerCase()
    if (name.length >= 4 && low.includes(name)) warnings.push({ code: 'otro_cliente', label: 'Menciona a otro cliente', text: clean(n), blocking: true })
  }
  if (/\b(env[ií]a(nos|me)?|dinos|ind[ií]canos|facil[ií]tanos)\b[^.\n]{0,40}\b(contrase(ñ|n)a|clave|password)\b/i.test(text)) warnings.push({ code: 'pide_clave', label: 'Pide una contraseña', text: 'contraseña', blocking: true })
  if (String(text).trim().length < 40) warnings.push({ code: 'muy_corto', label: 'Texto demasiado corto', text: '', blocking: true })
  return warnings
}
