// Normalización y comparación de nombres, teléfonos, correos, URLs y redes sociales.
// Todo es determinista: estas reglas deciden qué es el mismo dato y qué no.

export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Palabras genéricas que no sirven para distinguir un negocio de otro.
const GENERIC = new Set(`el la los las lo un una de del y e en al a the and of to by
restaurante restaurant rest bar cafe cafeteria cafeteria chiringuito taberna tasca meson pizzeria heladeria
hotel hostal apartamentos apartamento apartments apart pension hospederia villa villas casa rural
peluqueria peluquerias barberia estetica centro clinica clinic tienda shop store supermercado farmacia
taller inmobiliaria gimnasio gym spa beach club grill sl s l sa slu cb ejemplo`.split(/\s+/))

export function tokens(s) {
  return norm(s).split(' ').filter(Boolean)
}

// `place` (municipio) también se ignora: «Bar Nerja» se distingue por «bar»+«nerja» solo si no hay nada más.
export function distinctiveTokens(name, place = '') {
  const all = tokens(name)
  const skip = new Set(tokens(place))
  const strong = all.filter((t) => t.length >= 3 && !GENERIC.has(t) && !skip.has(t))
  return strong.length ? strong : all.filter((t) => t.length >= 2)
}

function closeEnough(a, b) {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5) return false
  // distancia de edición <= 1 (erratas, plurales)
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

// Proporción de palabras distintivas de `name` presentes en `other` (0..1).
export function nameSimilarity(name, other, place = '') {
  const a = distinctiveTokens(name, place)
  if (!a.length) return 0
  const b = tokens(other)
  const hit = a.filter((t) => b.some((u) => closeEnough(t, u))).length
  return hit / a.length
}

// ¿Menciona un texto largo (una web) el nombre del negocio?
export function textMentions(text, name, place = '') {
  const a = distinctiveTokens(name, place)
  if (!a.length) return 0
  const padded = ` ${norm(text)} `
  const hit = a.filter((t) => padded.includes(` ${t} `)).length
  return hit / a.length
}

export const NAME_MATCH = 0.66

// ---- Teléfonos -------------------------------------------------------------
// Devuelve E.164 (+34XXXXXXXXX) o null. Sin prefijo se asume España.
export function normalizePhone(raw) {
  let s = String(raw ?? '').trim()
  if (!s) return null
  s = s.replace(/^tel:/i, '').replace(/\(0\)/g, '')
  const plus = s.startsWith('+') || s.startsWith('00')
  let d = s.replace(/\D/g, '')
  if (s.startsWith('00')) d = d.slice(2)
  if (plus) {
    if (d.startsWith('34')) return d.length === 11 && /^34[6789]/.test(d) ? `+${d}` : null
    return d.length >= 8 && d.length <= 15 ? `+${d}` : null
  }
  if (d.length === 9 && /^[6789]/.test(d)) return `+34${d}`
  if (d.length === 11 && /^34[6789]/.test(d)) return `+${d}`
  return null
}

export function displayPhone(e164) {
  const m = /^\+34(\d{3})(\d{2})(\d{2})(\d{2})$/.exec(e164 ?? '')
  return m ? `+34 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164
}

// ---- Correos -------------------------------------------------------------
const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi
const NOT_TLD = /\.(png|jpe?g|gif|webp|svg|css|js|ico|bmp|tiff?)$/i
const PLACEHOLDER = /(^|\.)(example\.(com|org|net|es)|domain\.com|tudominio\.|yourdomain\.|email\.com|correo\.com|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|godaddy\.com|test\.com)$/i

export function extractEmails(text) {
  const out = new Set()
  for (const m of String(text ?? '').matchAll(EMAIL_RE)) {
    const e = m[0].toLowerCase().replace(/\.+$/, '')
    const domain = e.split('@')[1]
    if (NOT_TLD.test(e) || PLACEHOLDER.test(domain)) continue
    out.add(e)
  }
  return [...out]
}

export function normalizeEmail(raw) {
  const e = String(raw ?? '').trim().replace(/^mailto:/i, '').split('?')[0].toLowerCase()
  const found = extractEmails(e)
  return found.length === 1 && found[0] === e ? e : null
}

// Buzones genéricos de empresa (no personales).
const ROLE = new Set(`info informacion information contacto contact contacta hola hello hi reservas reserva reservations reservation
booking bookings book ventas sales pedidos pedido orders order citas cita recepcion reception administracion admin
office oficina comercial tienda shop store eventos events clientes cliente atencion customer customers support soporte
mail correo general hotel restaurante restaurant gerencia direccion marketing prensa press team equipo web online
bienvenida welcome consultas consulta presupuestos presupuesto empleo jobs facturacion billing`.split(/\s+/))

// Un correo se acepta si es un buzón genérico o lleva el nombre del negocio.
// El resto (p. ej. nombre.apellido@) se descarta como posible correo personal.
export function emailKind(email, businessName, siteHost) {
  const [local] = email.split('@')
  const parts = local.split(/[._+\-\d]+/).filter(Boolean)
  if (parts.some((p) => ROLE.has(p))) return 'role'
  const brand = distinctiveTokens(businessName).filter((t) => t.length >= 4)
  const compactLocal = local.replace(/[^a-z0-9]/g, '')
  if (brand.some((t) => compactLocal.includes(t))) return 'brand'
  const label = (siteHost || '').replace(/^www\./, '').split('.')[0]
  if (label && compactLocal === label.replace(/[^a-z0-9]/g, '')) return 'brand'
  return 'personal'
}

// ---- URLs -------------------------------------------------------------
export function normalizeUrl(raw) {
  let s = String(raw ?? '').trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = `https://${s.replace(/^\/+/, '')}`
  try {
    const u = new URL(s)
    if (!['http:', 'https:'].includes(u.protocol)) return null
    u.hash = ''
    u.hostname = u.hostname.toLowerCase()
    let out = u.toString()
    if (u.pathname === '/' && !u.search) out = out.replace(/\/$/, '')
    return out
  } catch {
    return null
  }
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Clave para comparar dos webs: dominio sin www.
export const siteKey = (url) => hostOf(url)

// Dominios que no son la web oficial de un negocio (directorios, redes, reservas).
const NOT_OFFICIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl|tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|thefork\.[a-z.]+|eltenedor\.[a-z.]+|yelp\.[a-z.]+|paginasamarillas\.es|just-eat\.es|glovoapp\.com|ubereats\.com|expedia\.[a-z.]+|hotels\.com|linktr\.ee|wa\.me|whatsapp\.com|wix\.com|business\.site|treatwell\.es|bookitit\.com|fresha\.com|vivareal|idealista\.com|fotocasa\.es|tiendeo\.es|cylex\.es|infoisinfo\.es|qdq\.com|habitissimo\.es)$/i

export const isDirectoryHost = (host) => NOT_OFFICIAL.test(host)

// ---- Redes sociales -------------------------------------------------------------
const SOCIAL = [
  { network: 'facebook', re: /^https?:\/\/(?:[a-z]+\.)?(?:facebook|fb)\.com\/(?!sharer|share|dialog|plugins|tr\b|login|privacy|policies|help|groups\/?$)([A-Za-z0-9.\-_]+(?:\/[0-9]+)?)\/?(?:[?#].*)?$/i, fmt: (m) => `https://www.facebook.com/${m[1]}` },
  { network: 'facebook', re: /^https?:\/\/(?:[a-z]+\.)?facebook\.com\/profile\.php\?id=(\d+)/i, fmt: (m) => `https://www.facebook.com/profile.php?id=${m[1]}` },
  { network: 'instagram', re: /^https?:\/\/(?:www\.)?instagram\.com\/(?!p\/|reel|explore|accounts|stories|direct)([A-Za-z0-9._]{2,30})\/?(?:[?#].*)?$/i, fmt: (m) => `https://www.instagram.com/${m[1].toLowerCase()}` },
  { network: 'tiktok', re: /^https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9._]{2,30})\/?(?:[?#].*)?$/i, fmt: (m) => `https://www.tiktok.com/@${m[1].toLowerCase()}` },
  { network: 'x', re: /^https?:\/\/(?:www\.)?(?:twitter|x)\.com\/(?!intent|share|home|hashtag|search|i\/)([A-Za-z0-9_]{1,15})\/?(?:[?#].*)?$/i, fmt: (m) => `https://x.com/${m[1]}` },
  // Solo páginas de empresa: los perfiles /in/ son de personas.
  { network: 'linkedin', re: /^https?:\/\/(?:[a-z]+\.)?linkedin\.com\/company\/([A-Za-z0-9\-_%]+)\/?(?:[?#].*)?$/i, fmt: (m) => `https://www.linkedin.com/company/${m[1]}` },
  { network: 'youtube', re: /^https?:\/\/(?:www\.)?youtube\.com\/((?:channel|c|user)\/[A-Za-z0-9\-_]+|@[A-Za-z0-9.\-_]+)\/?(?:[?#].*)?$/i, fmt: (m) => `https://www.youtube.com/${m[1]}` },
]

export function socialProfile(raw) {
  const url = String(raw ?? '').trim()
  for (const s of SOCIAL) {
    const m = s.re.exec(url)
    if (m) return { network: s.network, url: s.fmt(m) }
  }
  return null
}

// OSM guarda a veces solo el usuario ("contact:instagram=minegocio").
export function socialFromTag(network, value) {
  const v = String(value ?? '').trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) return socialProfile(v)
  const handle = v.replace(/^@/, '')
  const base = { facebook: 'https://www.facebook.com/', instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/@', x: 'https://x.com/', youtube: 'https://www.youtube.com/@' }[network]
  return base && /^[A-Za-z0-9._\-]{2,60}$/.test(handle) ? socialProfile(base + handle) : null
}

// ---- Direcciones -------------------------------------------------------------
export function addressText(a) {
  if (!a) return ''
  const line = [a.street, a.number].filter(Boolean).join(' ')
  return [line, [a.postcode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

// ¿Coincide la calle (y el número, si ambos lo tienen) de `a` con un texto?
export function addressMatches(a, text) {
  if (!a?.street) return false
  const street = distinctiveTokens(a.street.replace(/^(calle|c\/|avenida|avda\.?|av\.?|plaza|pza\.?|paseo|camino|carretera|ctra\.?)\s+/i, ''))
  if (!street.length) return false
  const t = ` ${norm(text)} `
  if (!street.every((s) => t.includes(` ${s} `))) return false
  if (a.number && /\d/.test(t)) {
    const num = norm(a.number).split(' ')[0]
    return t.includes(` ${num} `)
  }
  return true
}

export function distanceMeters(a, b) {
  if (![a?.lat, a?.lon, b?.lat, b?.lon].every((x) => Number.isFinite(x))) return null
  const R = 6371000
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
