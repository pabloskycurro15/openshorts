// Borradores de textos para redes y anuncios con plantillas, y comprobaciones automáticas.
// Lo que no se sabe se deja como [MARCADOR] y bloquea la aprobación hasta que una persona lo complete.
import { fold } from './briefing.js'

export const DRAFT_KINDS = { post: 'Publicación orgánica', anuncio_busqueda: 'Anuncio de búsqueda (Google Ads)', anuncio_social: 'Anuncio en redes (Meta)', newsletter: 'Email / newsletter', publicacion_google: 'Publicación en Perfil de Empresa de Google', articulo: 'Artículo de blog' }

// Límites por canal (los de anuncios son los del formato; en orgánico, el recomendado para que se lea).
export const LIMITS = {
  instagram: { text: 2200, recommended: 700, hashtags: 30 }, facebook: { text: 63206, recommended: 500 }, tiktok: { text: 2200, recommended: 300 }, linkedin: { text: 3000, recommended: 1300 },
  x: { text: 280 }, youtube: { text: 5000, recommended: 1000 }, google_business: { text: 1500 }, blog: { title: 60, meta: 155 },
  google_ads: { headline: 30, headlines: 15, description: 90, descriptions: 4 }, meta_ads: { primary: 125, headline: 40, description: 30 }, email: { subject: 60, preheader: 100 },
}
export const kindFor = (channel, format) => ({ google_ads: 'anuncio_busqueda', meta_ads: 'anuncio_social', email: 'newsletter', google_business: 'publicacion_google', blog: 'articulo' })[channel] ?? (format === 'articulo' ? 'articulo' : 'post')

const tag = (s) => `#${fold(s).replace(/[^a-z0-9]/g, '')}`
const OFFER = '[OFERTA A CONFIRMAR]'
const PHOTO = '[FOTO O VÍDEO REAL DEL NEGOCIO]'

// ctx: { client, analysis, strategy, item: {channel, format, pillar, topic} }
export function draftFromTemplate({ client, analysis, strategy, item }) {
  const kind = kindFor(item.channel, item.format)
  const where = analysis.location ?? client.location ?? null
  const service = analysis.services[0] ?? client.sector ?? 'nuestro servicio'
  const cta = strategy.cta
  const visual = `${PHOTO} — ${item.topic ?? item.pillar}`
  if (kind === 'anuncio_busqueda') {
    const headlines = [`${cap(service)}${where ? ` en ${where}` : ''}`, client.name, cta, `${cap(service)} con cita previa`, 'Atención cercana', where ? `Cerca de ti en ${where}` : 'Cerca de ti'].map((h) => h.slice(0, 60))
    return { kind, content: { headlines, descriptions: [`${client.name}: ${service}${where ? ` en ${where}` : ''}. ${cta} de forma sencilla.`, `Conoce nuestro equipo y nuestros servicios. ${cta}.`], finalUrl: client.website ?? '[URL DE DESTINO]', keywordsHint: 'Usar las palabras clave del plan SEO (volumen sin verificar).' } }
  }
  if (kind === 'anuncio_social') {
    return { kind, content: { primary: `${cap(service)}${where ? ` en ${where}` : ''} con ${client.name}. ${analysis.mentionsOffer ? `${OFFER}. ` : ''}${cta}.`, headline: cta, description: client.name, visual, audience: where ? `Personas en ${where} y alrededores${analysis.audience?.ages ? `, ${analysis.audience.ages}` : ''}` : '[ZONA A CONFIRMAR]', cta } }
  }
  if (kind === 'newsletter') {
    return { kind, content: { subject: `Novedades de ${client.name}`, preheader: `${item.pillar} y lo que viene este mes`, body: `Hola,\n\n${item.topic ?? item.pillar}.\n\n[CONTENIDO A COMPLETAR CON DATOS REALES]\n\n${cta}: ${client.website ?? '[ENLACE]'}\n\n—\nComunicación comercial de ${client.name} · [DIRECCIÓN Y DATOS DEL REMITENTE]\nSi no quieres recibir más correos, date de baja aquí: [ENLACE DE BAJA]`, consentRequired: true } }
  }
  if (kind === 'articulo') {
    const title = `${item.topic ?? item.pillar}`.slice(0, 60)
    return { kind, content: { title, meta: `${item.topic ?? item.pillar}${where ? ` en ${where}` : ''}. Lo explica ${client.name}.`.slice(0, 155), outline: ['Introducción: la duda del cliente', 'Respuesta clara paso a paso', 'Errores frecuentes', `Cuándo conviene acudir a un profesional${where ? ` en ${where}` : ''}`, `${cta}`], note: 'Esquema: el texto final debe basarse en conocimiento real del negocio.' } }
  }
  const hook = HOOKS[item.pillar] ?? ''
  const tags = [tag(service), where ? tag(where) : null, tag(client.name), where ? tag(`${service} ${where}`) : null].filter(Boolean).slice(0, item.channel === 'instagram' ? 8 : 3)
  const text = `${hook ? `${hook}\n\n` : ''}${item.topic ?? ''}\n\n${cta}${client.website ? ` 👉 ${client.website}` : ' 👉 [ENLACE O FORMA DE RESERVA]'}`
  return { kind, content: { text: item.channel === 'x' ? `${hook || item.topic} ${cta}`.slice(0, 280) : text, hashtags: ['x', 'google_business', 'linkedin'].includes(item.channel) ? [] : tags, visual, format: item.format } }
}
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1)
const HOOKS = {
  'Antes y después': '¿Te apetece un cambio? Así quedó 👇', 'Consejos de cuidado': 'Un consejo que tu pelo te agradecerá:', 'El equipo y el salón': 'Te presentamos a quien te atenderá:', 'Tendencias de temporada': 'Lo que más se va a pedir esta temporada:', 'Reserva fácil': 'Reservar te lleva menos de un minuto.',
  'Platos y producto': 'Hoy en la cocina:', 'Divulgación': 'Una duda que nos hacéis mucho:', 'Dudas frecuentes': 'Una pregunta que recibimos a menudo:', 'Producto destacado': 'Esta semana te recomendamos:',
}

const BANNED = [
  [/\bgaranti(a|as|zad[oa]s?|zamos)\b/, 'Promesa de resultado garantizado', 'alto'], [/\b(el|la|los|las) mejor(es)? (de|del|en)\b/, 'Superlativo no demostrable («el mejor de…»)', 'alto'],
  [/\b(n[ºo°]\s?1|numero uno|lider(es)? (del|en el) (sector|mercado))\b/, 'Afirmación de liderazgo sin prueba', 'alto'], [/\b100 ?%/, '«100 %»: afirmación absoluta', 'medio'],
  [/\bsin riesgos?\b/, '«Sin riesgo»: promesa absoluta', 'medio'], [/\b(cura|curar|elimina para siempre|resultados? (inmediatos?|permanentes?))\b/, 'Promesa de resultado (especialmente delicada en salud o estética)', 'alto'],
  [/\b(solo hoy|ultimas plazas|ultimas unidades|corre que se acaba)\b/, 'Urgencia que debe ser cierta y verificable', 'medio'],
]
const TESTIMONIAL = [/«[^»]{10,}»\s*[-–—]\s*[A-ZÁÉÍÓÚ]/, /"[^"]{10,}"\s*[-–—]\s*[A-ZÁÉÍÓÚ]/, /\b(nuestros clientes (dicen|opinan)|testimonio|opinion de un cliente|5 estrellas|★★★)/i]

function texts(content) {
  return Object.entries(content).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x, i) => [`${k}[${i}]`, x]) : []))
}

// facts: cifras y datos que sí constan (briefing, ficha, métricas). Una cifra que no esté ahí es «sin fuente».
export function checkDraft({ kind, channel, content }, { facts = [], sector } = {}) {
  const issues = []
  const add = (severity, code, message) => issues.push({ severity, code, message })
  const L = LIMITS[channel] ?? {}
  const all = texts(content).filter(([k]) => !['visual', 'audience', 'keywordsHint', 'note', 'finalUrl', 'format'].includes(k))
  if (kind === 'anuncio_busqueda') {
    for (const h of content.headlines ?? []) if (h.length > L.headline) add('alto', 'longitud', `Título de ${h.length} caracteres (máx. ${L.headline}): «${h}»`)
    for (const d of content.descriptions ?? []) if (d.length > L.description) add('alto', 'longitud', `Descripción de ${d.length} caracteres (máx. ${L.description})`)
    if ((content.headlines ?? []).length < 3) add('alto', 'formato', 'Hacen falta al menos 3 títulos')
    if ((content.headlines ?? []).length > L.headlines) add('medio', 'formato', `Máximo ${L.headlines} títulos`)
  } else if (kind === 'anuncio_social') {
    if ((content.primary ?? '').length > L.primary) add('medio', 'longitud', `Texto principal de ${content.primary.length} caracteres: a partir de ${L.primary} se corta en pantalla`)
    if ((content.headline ?? '').length > L.headline) add('medio', 'longitud', `Título de más de ${L.headline} caracteres`)
  } else if (kind === 'newsletter') {
    if ((content.subject ?? '').length > L.subject) add('medio', 'longitud', `Asunto de más de ${L.subject} caracteres`)
    const body = fold(content.body ?? '')
    if (!/\bbaja\b/.test(body)) add('critico', 'lssi', 'Falta el enlace para darse de baja (LSSI art. 22)')
    if (!/publicidad|publi\b|comunicacion comercial/.test(`${body} ${fold(content.subject ?? '')}`)) add('medio', 'lssi', 'El correo no se identifica como comunicación comercial (LSSI art. 20)')
    if ((content.body ?? '').trim().length < 40) add('alto', 'vacio', 'El cuerpo del correo está casi vacío')
  } else if (kind === 'articulo') {
    if ((content.title ?? '').length > L.title) add('bajo', 'seo', `Título de más de ${L.title} caracteres`)
    if ((content.meta ?? '').length > L.meta) add('bajo', 'seo', `Meta descripción de más de ${L.meta} caracteres`)
  } else {
    const t = content.text ?? ''
    if (L.text && t.length > L.text) add('alto', 'longitud', `Texto de ${t.length} caracteres (máx. ${L.text} en ${channel})`)
    else if (L.recommended && t.length > L.recommended) add('bajo', 'longitud', `Texto largo (${t.length}); se recomienda menos de ${L.recommended}`)
    if (L.hashtags && (content.hashtags ?? []).length > L.hashtags) add('medio', 'formato', `Más de ${L.hashtags} hashtags`)
    if (!t.trim()) add('critico', 'vacio', 'El texto está vacío')
  }
  const factText = fold(facts.join(' '))
  for (const [field, v] of all) {
    const f = fold(v)
    for (const [re, msg, sev] of BANNED) if (re.test(f)) add(sev, 'afirmacion', `${msg} en ${field}`)
    for (const re of TESTIMONIAL) if (re.test(v)) add('critico', 'testimonio', `Posible testimonio en ${field}: solo se pueden usar opiniones reales, con permiso o enlazadas a la fuente`)
    for (const m of f.matchAll(/(\d+(?:[.,]\d+)?)\s?(%|€|euros|clientes|clientas|personas|socios|alumnos|anos|reservas|pacientes|opiniones|resenas|estrellas)/g)) {
      if (!factText.includes(m[1])) add('alto', 'cifra_sin_fuente', `Cifra sin fuente en ${field}: «${m[0]}». Aporta el dato real o quítala`)
    }
    for (const m of v.matchAll(/\[[A-ZÁÉÍÓÚÑ0-9 ,.—-]{3,}\]/g)) if (m[0] !== '[DEMO]') add('alto', 'marcador', `Falta completar ${m[0]} en ${field}`)
  }
  if (sector === 'clinica') add('bajo', 'sanitario', 'Publicidad sanitaria: revisar la normativa autonómica y no usar casos de pacientes sin cumplirla')
  if (content.visual && /\[FOTO/.test(content.visual)) add('bajo', 'creatividad', 'Necesita imagen o vídeo real: se ha preparado un encargo para PF DESIGN o para el cliente')
  const blocking = issues.filter((i) => ['critico', 'alto'].includes(i.severity))
  return { ok: !blocking.length, blocking: blocking.length, issues }
}

// Valida el borrador propuesto por un modelo: mismo esquema que la plantilla.
export function parseModelDraft(raw, kind) {
  const m = /\{[\s\S]*\}/.exec(raw ?? '')
  if (!m) return null
  try {
    const d = JSON.parse(m[0])
    const need = { post: ['text'], anuncio_busqueda: ['headlines', 'descriptions'], anuncio_social: ['primary', 'headline'], newsletter: ['subject', 'body'], publicacion_google: ['text'], articulo: ['title', 'meta'] }[kind] ?? ['text']
    if (!need.every((k) => d[k])) return null
    return d
  } catch {
    return null
  }
}
