// Redacción con plantilla fija (sin IA) y piezas comunes a cualquier forma de redactar:
// etiqueta comercial, firma y forma de darse de baja. Todo sale de datos verificados o de la
// configuración de la agencia; lo que falta queda como [hueco].
import { pick } from './agency.js'

export const TEMPLATE_LANGS = ['es', 'en']

const T = {
  es: {
    greeting: (b) => `Hola, equipo de ${b.name}:`,
    intro: (a) => `Me llamo ${a.senderName || '[tu nombre]'} y os escribo de ${a.name}.`,
    evidence: (e) => `Nos hemos fijado en que ${e}.`,
    price: (p) => `Como referencia, el precio es ${p}.`,
    nextStep: '¿Os parece bien que lo hablemos en una llamada corta? Si os interesa, basta con responder a este correo.',
    bye: 'Un saludo,',
  },
  en: {
    greeting: (b) => `Hello ${b.name} team,`,
    intro: (a) => `My name is ${a.senderName || '[your name]'} and I'm writing from ${a.name}.`,
    evidence: (e) => `We noticed that ${e}.`,
    price: (p) => `For reference, the price is ${p}.`,
    nextStep: "Would you be open to a short call about it? If you're interested, just reply to this email.",
    bye: 'Best regards,',
  },
}

export function serviceText(service, lang) {
  return {
    name: pick(service.name, lang, 'nombre del servicio'),
    description: pick(service.description, lang, 'descripción del servicio'),
    nextStep: typeof service.nextStep === 'string' ? service.nextStep.trim() : (service.nextStep?.[lang] ?? '').trim(),
  }
}

export function signature(agency, lang) {
  const contact = [agency.website, agency.email, agency.phone].filter(Boolean).join(' · ')
  return [lang === 'es' ? 'Un saludo,' : T[lang]?.bye ?? '', agency.senderName || `[${lang === 'es' ? 'tu nombre' : 'your name'}]`, agency.senderRole ? `${agency.senderRole}, ${agency.name}` : agency.name, contact || `[${lang === 'es' ? 'contacto de la agencia' : 'agency contact'}]`]
    .filter(Boolean)
    .join('\n')
}

export const optOutText = (agency, lang) => pick(agency.optOut, lang, 'texto para darse de baja')

// Etiqueta de comunicación comercial (LSSI art. 20: «publicidad» o «publi» al comienzo).
export function applyLabel(agency, lang, subject, body) {
  const { position, text } = agency.commercialLabel
  if (position === 'ninguno') return { subject, body }
  const label = pick(text, lang, 'etiqueta comercial')
  if (position === 'asunto') return { subject: subject.startsWith(`${label}:`) ? subject : `${label}: ${subject}`, body }
  return { subject, body: body.startsWith(label) ? body : `${label}\n\n${body}` }
}

// Une el texto principal (de la plantilla o del modelo) con firma y baja, que el agente pone siempre.
export function finish(agency, lang, subject, main) {
  const body = `${main.trim()}\n\n${signature(agency, lang)}\n\n${optOutText(agency, lang)}`
  return applyLabel(agency, lang, subject.trim(), body)
}

// Plantilla fija: no es IA. Solo menciona evidencias verificadas; nunca la hipótesis de necesidad.
export function fromTemplate({ business, service, agency, language }) {
  const t = T[language]
  if (!t) throw new Error(`Sin plantilla para «${language}». Conecta un modelo o redacta a mano.`)
  const s = serviceText(service, language)
  const evidence = business.evidences.find((e) => e.verified)
  const lines = [t.greeting(business), '', `${t.intro(agency)} ${s.description}`]
  if (evidence) lines.push('', t.evidence(evidence.text.replace(/[.\s]+$/, '')))
  if (service.price) lines.push('', t.price(service.price))
  lines.push('', s.nextStep || t.nextStep)
  return finish(agency, language, `${s.name} · ${business.name}`, lines.join('\n'))
}

// Esqueleto para redactar a mano: deja huecos que impiden aprobar hasta rellenarlos.
export function manualSkeleton({ business, agency, language }) {
  const t = T[language] ?? T.es
  const main = `${t.greeting(business)}\n\n[${language === 'es' ? 'escribe aquí el mensaje' : 'write your message here'}]`
  return finish(agency, language, `[${language === 'es' ? 'asunto' : 'subject'}]`, main)
}
