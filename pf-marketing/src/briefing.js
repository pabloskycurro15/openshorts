// Análisis del briefing con reglas deterministas. Todo lo que se deduce queda marcado como
// «deducido del briefing»; lo que falta se convierte en preguntas para el cliente. No se inventa nada.

export class BriefError extends Error {}

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const OBJECTIVES = {
  reservas: 'Conseguir reservas o citas',
  leads: 'Conseguir contactos de clientes potenciales',
  ventas: 'Aumentar las ventas',
  trafico: 'Llevar visitas a la web',
  reconocimiento: 'Dar a conocer la marca',
  comunidad: 'Hacer crecer la comunidad en redes',
  fidelizacion: 'Fidelizar a los clientes actuales',
}
const OBJECTIVE_RULES = [
  ['reservas', /\b(reserva\w*|citas?|agenda\w*|pedir hora)\b/],
  ['leads', /\b(leads?|contactos?|solicitudes|presupuestos|formularios?|captar clientes|clientes potenciales|llamadas)\b/],
  ['ventas', /\b(ventas?|vender|facturacion|pedidos|compras?|tienda online)\b/],
  ['trafico', /\b(trafico|visitas a la web|visitas web|sesiones)\b/],
  ['comunidad', /\b(seguidores|comunidad|engagement|interaccion\w*)\b/],
  ['fidelizacion', /\b(fideliz\w*|repetir|clientes actuales|recurrentes)\b/],
  ['reconocimiento', /\b(dar(se)? a conocer|conocimiento de marca|notoriedad|visibilidad|marca|reconocimiento|apertura|inauguracion)\b/],
]

export const CHANNELS = {
  instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', x: 'X (Twitter)', youtube: 'YouTube',
  google_business: 'Perfil de Empresa de Google', google_ads: 'Google Ads', meta_ads: 'Anuncios de Meta (Facebook/Instagram)', email: 'Email marketing', blog: 'Blog / SEO de contenido',
}
const CHANNEL_RULES = [
  ['instagram', /\binstagram|\big\b|reels?\b/], ['facebook', /\bfacebook\b/], ['tiktok', /\btik ?tok\b/], ['linkedin', /\blinked ?in\b/], ['x', /\btwitter\b|\bx\.com\b/],
  ['youtube', /\byoutube\b/], ['google_business', /\b(google business|perfil de empresa|google maps|ficha de google)\b/], ['google_ads', /\b(google ads|adwords|anuncios en google|sem)\b/],
  ['meta_ads', /\b(meta ads|anuncios en (instagram|facebook)|facebook ads|instagram ads|publicidad en redes)\b/], ['email', /\b(email|newsletter|correo|boletin)\b/], ['blog', /\b(blog|articulos|seo)\b/],
]

// Sectores con plantillas propias (si no encaja, «general»).
export const SECTORS = {
  peluqueria: { name: 'Peluquería y estética', re: /\b(peluquer\w*|barber\w*|estetica|salon de belleza|unas|manicura)\b/ },
  restaurante: { name: 'Restauración', re: /\b(restaurante|bar|cafeteria|pizzeria|hamburgueseria|tapas|brunch)\b/ },
  clinica: { name: 'Salud y clínicas', re: /\b(clinica|dental|dentista|fisioterap\w*|psicolog\w*|veterinari\w*|optica)\b/ },
  gimnasio: { name: 'Deporte y bienestar', re: /\b(gimnasio|gym|crossfit|yoga|pilates|entrenador)\b/ },
  tienda: { name: 'Comercio', re: /\b(tienda|comercio|boutique|floristeria|libreria|ecommerce)\b/ },
  servicios: { name: 'Servicios profesionales', re: /\b(abogad\w*|asesor\w*|gestoria|consultor\w*|inmobiliaria|arquitect\w*|agencia)\b/ },
  formacion: { name: 'Formación', re: /\b(academia|formacion|cursos?|escuela|clases particulares)\b/ },
  hosteleria: { name: 'Alojamiento y turismo', re: /\b(hotel|hostal|apartamentos turisticos|casa rural|turismo)\b/ },
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
// Fecha AAAA-MM-DD que existe de verdad (2026-02-31 no).
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
const ddmm = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

function parsePeriod(f, today) {
  const p = findPeriod(f, today)
  return p && isDay(p.start) && isDay(p.end) ? p : null
}
function findPeriod(f, today) {
  let m = /\bdel? (\d{1,2})\/(\d{1,2})\/(\d{4}) al (\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(f)
  if (m) return { start: ddmm(m[1], m[2], m[3]), end: ddmm(m[4], m[5], m[6]), text: m[0] }
  m = /\b(\d{4}-\d{2}-\d{2}) (?:al|a|hasta(?: el)?) (\d{4}-\d{2}-\d{2})\b/.exec(f)
  if (m) return { start: m[1], end: m[2], text: m[0] }
  m = /\b(?:durante|en|por) (\d{1,2}) (semana|mes|dia)(?:es|s)?\b/.exec(f)
  if (m) {
    const n = Number(m[1])
    const days = m[2] === 'semana' ? n * 7 : m[2] === 'mes' ? n * 30 : n
    return { start: today, end: addDays(today, days - 1), text: m[0] }
  }
  m = new RegExp(`\\b(?:en|durante|para) (${MONTHS.join('|')})\\b`).exec(f)
  if (m) {
    const mi = MONTHS.indexOf(m[1]) + 1
    let y = Number(today.slice(0, 4))
    if (ddmm(28, mi, y) < today) y++
    const last = new Date(Date.UTC(y, mi, 0)).getUTCDate()
    return { start: ddmm(1, mi, y), end: ddmm(last, mi, y), text: m[0] }
  }
  return null
}

function parseBudget(f) {
  const m = /\bpresupuesto(?: total| maximo| mensual| de)*\s*(?:de\s*)?(\d[\d.]*(?:,\d+)?)\s*(?:€|eur|euros)(\s*(?:al|\/|por) mes|\s*mensuales)?/.exec(f) ?? /\b(\d[\d.]*(?:,\d+)?)\s*(?:€|eur|euros)(\s*(?:al|\/|por) mes|\s*mensuales)?\s*(?:de|en|para)? (?:publicidad|anuncios|presupuesto)/.exec(f)
  if (!m) return null
  return { amount: Number(m[1].replace(/\./g, '').replace(',', '.')), monthly: Boolean(m[2]) || /\bmensual\b/.test(m[0]), text: m[0] }
}

// Objetivos numéricos que da el cliente («conseguir 40 reservas», «aumentar un 20 % las ventas»).
const TARGET_RULES = [
  ['reservas', /\b(\d[\d.]*) (?:nuevas )?(?:reservas|citas)\b/],
  ['leads', /\b(\d[\d.]*) (?:nuevos )?(?:leads|contactos|solicitudes|presupuestos)\b/],
  ['ventas', /\b(\d[\d.]*) (?:ventas|pedidos)\b/],
  ['seguidores', /\b(\d[\d.]*) (?:nuevos )?seguidores\b/],
  ['visitas', /\b(\d[\d.]*) (?:visitas|sesiones)\b/],
]
function parseTargets(f) {
  const out = []
  for (const [metric, re] of TARGET_RULES) {
    const m = re.exec(f)
    if (m) out.push({ metric, value: Number(m[1].replace(/\./g, '')), kind: 'absoluto', text: m[0], source: 'indicado en el briefing' })
  }
  const pct = /\b(?:aumentar|subir|crecer|incrementar)(?: un| en un| en)? (\d{1,3}) ?% (?:las |los |el |la )?(\w+)/.exec(f)
  if (pct) out.push({ metric: pct[2], value: Number(pct[1]), kind: 'porcentaje', text: pct[0], source: 'indicado en el briefing' })
  return out
}

function parseAudience(text, f) {
  const out = {}
  const age = /\b(?:de|entre) (\d{2}) (?:a|y) (\d{2}) anos\b/.exec(f)
  if (age) out.ages = `${age[1]}–${age[2]} años`
  const m = /(?:p[uú]blico(?: objetivo)?|dirigid[oa] a|nuestros clientes son|clientes? ideal(?:es)?)[:\s]+([^.\n;]{4,140})/i.exec(text)
  if (m) out.description = m[1].trim()
  const groups = ['familias', 'jovenes', 'estudiantes', 'mujeres', 'hombres', 'empresas', 'autonomos', 'turistas', 'mayores', 'padres', 'deportistas', 'profesionales', 'vecinos'].filter((g) => new RegExp(`\\b${g}\\b`).test(f))
  if (groups.length) out.groups = groups
  return Object.keys(out).length ? out : null
}

function parseLocation(text) {
  const m = /\b(?:en|de|zona de|barrio de|ciudad de)\s+((?:[A-ZÁÉÍÓÚÑ][\wáéíóúñü-]+)(?:\s+(?:de\s+|del\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñü-]+){0,3})/.exec(text)
  if (!m) return null
  const bad = ['Instagram', 'Facebook', 'Google', 'TikTok', 'LinkedIn', 'YouTube', 'Navidad', 'Semana', ...MONTHS.map((x) => x[0].toUpperCase() + x.slice(1))]
  return bad.some((b) => m[1].startsWith(b)) ? null : m[1]
}

function parseServices(f) {
  const m = /\b(?:servicios?|productos?|ofrecemos|vendemos|especialistas en)[:\s]+([^.\n]{3,200})/.exec(f)
  if (!m) return []
  const seg = m[1].split(/\b(?:y )?(?:conseguir|queremos|para|que|durante|dirigid[oa]s?)\b/)[0]
  return seg.split(/,| y | e /).map((s) => s.trim().replace(/^(de|del|el|la|los|las|un|una|nuevo|nueva)\s+/, '').replace(/^(de|del)\s+/, '').trim()).filter((s) => s.length >= 3 && s.length <= 50).slice(0, 8)
}

export function analyzeBriefing(text, { today, client = null } = {}) {
  const raw = String(text ?? '').trim()
  if (raw.length < 20) throw new BriefError('El briefing es demasiado corto (mínimo 20 caracteres)')
  if (raw.length > 12000) throw new BriefError('El briefing es demasiado largo (máximo 12 000 caracteres)')
  const f = fold(raw)
  const objectives = OBJECTIVE_RULES.filter(([, re]) => re.test(f)).map(([k]) => k)
  const channels = CHANNEL_RULES.filter(([, re]) => re.test(f)).map(([k]) => k)
  const sectorKey = Object.entries(SECTORS).find(([, s]) => s.re.test(fold(`${raw} ${client?.sector ?? ''}`)))?.[0] ?? 'general'
  const period = parsePeriod(f, today)
  const budget = parseBudget(f)
  const targets = parseTargets(f)
  const audience = parseAudience(raw, f)
  const location = client?.location ?? parseLocation(raw)
  const services = parseServices(f)
  const offer = /\b(oferta|descuento|promocion|2x1|regalo|primera visita gratis)\b/.test(f)
  const D = 'deducido del briefing'
  const questions = []
  if (!objectives.length) questions.push('¿Cuál es el objetivo principal: reservas, contactos, ventas, visitas a la web o dar a conocer la marca?')
  if (!targets.length) questions.push('¿Hay un objetivo numérico (por ejemplo, número de reservas o contactos al mes)? Sin él solo se puede medir la evolución.')
  if (!audience) questions.push('¿Quién es el cliente ideal (edad aproximada, zona, intereses, qué problema le resuelves)?')
  if (!location) questions.push('¿En qué zona o ciudad trabaja el negocio?')
  if (!budget) questions.push('¿Hay presupuesto para publicidad? Sin presupuesto, la propuesta será solo orgánica (sin gasto).')
  if (!period) questions.push('¿Durante cuánto tiempo o en qué fechas se hará la campaña?')
  if (!services.length) questions.push('¿Qué servicios o productos hay que destacar y cuál deja más margen?')
  if (offer) questions.push('Se menciona una oferta: confirma condiciones, fechas y letra pequeña antes de usarla en textos.')
  questions.push('¿Hay fotos y vídeos reales del negocio que se puedan usar (con permiso de quien aparece)?')
  questions.push('¿Qué métricas tienes hoy (seguidores, reservas, visitas) para usarlas como punto de partida?')
  return {
    objectives: objectives.length ? objectives : ['reconocimiento'],
    objectivesSource: objectives.length ? D : 'no indicado: se supone «dar a conocer la marca» (hipótesis)',
    primaryObjective: objectives[0] ?? 'reconocimiento',
    sector: sectorKey,
    sectorName: SECTORS[sectorKey]?.name ?? 'General',
    channelsRequested: channels,
    location,
    audience,
    services,
    period,
    budget,
    targets,
    mentionsOffer: offer,
    questions,
    facts: [
      ...(location ? [{ text: `Zona: ${location}`, source: client?.location ? 'ficha del cliente' : D }] : []),
      ...(budget ? [{ text: `Presupuesto: ${budget.amount} €${budget.monthly ? '/mes' : ''}`, source: D }] : []),
      ...targets.map((t) => ({ text: `Objetivo: ${t.text}`, source: D })),
      ...(period ? [{ text: `Periodo: ${period.start} → ${period.end}`, source: D }] : []),
    ],
  }
}
