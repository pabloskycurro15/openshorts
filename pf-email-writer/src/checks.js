// Comprobaciones de cada versión de un borrador, se haya escrito con plantilla, con IA o a mano.
//   bloqueo   → no se puede aprobar.
//   confirmar → se puede aprobar solo si quien aprueba lo confirma expresamente.
//   aviso     → se muestra y queda registrado al aprobar, pero no impide aprobar.
import { isEmail, normEmail } from './business.js'
import { optOutText } from './compose.js'

const OPT_OUT_WORDS = /\b(baja|darte de baja|no (quieres|quiere|queréis|deseas|desea) recibir|dejar de recibir|unsubscribe|opt[- ]?out|no longer (wish|want) to receive|stop receiving|désinscri|abmelden|cancellar|cancelar la suscripci)/i
const PRICE = /(\d[\d.,]*\s?(€|eur\b|euros?\b|\$|usd\b|£|gbp\b))|((€|\$|£)\s?\d)/i
const PROMISES = /(garantiz|te aseguro|os aseguramos|le aseguramos|resultados asegurados|100\s?%|duplic\w+ (tus|sus|vuestr)|triplic|primer(a|o)s? (puesto|posici[oó]n|lugar|p[aá]gina) (en|de) google|m[aá]s (ventas|clientes) seguro|guarantee|double your|triple your|first page of google)/i
const FAMILIARITY = /(como (ya )?(sabes|sabéis|sabe|hablamos|comentamos|te dije|quedamos)|nos conocimos|un placer (volver a|verte)|como cliente nuestro|seguimos en contacto|as we discussed|as you know|we met|great to see you again)/i
const PLACEHOLDER = /\[(?!EJEMPLO\])[^\]\n]{2,120}\]/
const URL_RE = /https?:\/\/[^\s<>)"']+/gi
const EMAIL_IN_TEXT = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\d[\s.-]?){9,12}\d?/g

const norm = (u) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[/.,;:]+$/, '')
const digits = (s) => s.replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')

export function checkVersion({ recipient, subject, body }, { business, service, agency, language }) {
  const issues = []
  const add = (level, code, message) => issues.push({ level, code, message })
  const text = `${subject}\n${body}`

  if (!recipient) add('bloqueo', 'sin_destinatario', 'Sin destinatario: la ficha no tiene un correo comercial verificado')
  else if (!isEmail(recipient)) add('bloqueo', 'destinatario_no_valido', `Destinatario no válido: ${recipient}`)
  else if (!business.emails.verified.includes(normEmail(recipient))) {
    add('confirmar', 'destinatario_no_verificado', business.emails.unverified.includes(normEmail(recipient))
      ? 'El destinatario está en la ficha pero sin confirmar por PF CONTACT RESEARCHER'
      : 'El destinatario no es un correo verificado de la ficha')
  }
  if (!subject.trim()) add('bloqueo', 'sin_asunto', 'Falta el asunto')
  if (!body.trim()) add('bloqueo', 'sin_cuerpo', 'Falta el cuerpo del correo')
  const gap = text.match(PLACEHOLDER)
  if (gap) add('bloqueo', 'huecos', `Quedan datos sin rellenar, por ejemplo ${gap[0]}`)
  if (!body.includes(optOutText(agency, language)) && !OPT_OUT_WORDS.test(body)) add('bloqueo', 'sin_baja', 'Falta la forma de pedir que no se envíen más correos')
  if (!service.price && PRICE.test(text)) add('bloqueo', 'precio_no_configurado', 'Menciona un precio, pero el servicio no tiene precio configurado')
  if (agency.commercialLabel.position !== 'ninguno') {
    const label = typeof agency.commercialLabel.text === 'string' ? agency.commercialLabel.text : agency.commercialLabel.text?.[language]
    const where = agency.commercialLabel.position === 'asunto' ? subject : body
    if (label && !where.trimStart().toLowerCase().startsWith(label.toLowerCase())) add('aviso', 'sin_etiqueta', `Falta la etiqueta «${label}» al comienzo del ${agency.commercialLabel.position}`)
  }

  const promise = text.match(PROMISES)
  if (promise) add('aviso', 'promesa', `Posible promesa de resultados: «${promise[0]}»`)
  const familiar = text.match(FAMILIARITY)
  if (familiar) add('aviso', 'trato_previo', `Da a entender un trato previo: «${familiar[0]}»`)

  // Enlaces, correos y teléfonos que no salen ni de la ficha ni de la agencia (posible invención).
  const knownUrls = [agency.website, business.web?.url, ...business.socials.map((s) => s.url)].filter(Boolean).map(norm)
  for (const u of body.match(URL_RE) ?? []) if (!knownUrls.some((k) => norm(u) === k || ['/', '?', '#'].some((c) => norm(u).startsWith(k + c)))) add('aviso', 'enlace_desconocido', `Enlace que no está en la ficha ni en los datos de la agencia: ${u}`)
  const knownEmails = [agency.email, ...business.emails.verified, ...business.emails.unverified].filter(Boolean).map(normEmail)
  for (const e of body.match(EMAIL_IN_TEXT) ?? []) if (!knownEmails.includes(normEmail(e))) add('aviso', 'correo_desconocido', `Correo que no está en la ficha ni en los datos de la agencia: ${e}`)
  const knownPhones = [agency.phone].filter(Boolean).map(digits)
  for (const p of body.match(PHONE_RE) ?? []) if (digits(p).length >= 9 && !knownPhones.includes(digits(p))) add('aviso', 'telefono_desconocido', `Teléfono que no está en los datos de la agencia: ${p.trim()}`)

  if (subject.length > 90) add('aviso', 'asunto_largo', `Asunto largo (${subject.length} caracteres)`)
  const words = body.split(/\s+/).filter(Boolean).length
  if (words > 220) add('aviso', 'largo', `Correo largo (${words} palabras); se pidió que fuera breve`)
  if (business.example) add('aviso', 'ejemplo', 'Negocio FICTICIO de ejemplo: no se debe enviar nunca')
  return issues
}

export const blocking = (issues) => issues.filter((i) => i.level === 'bloqueo')
