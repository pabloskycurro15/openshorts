// Web oficial del negocio: solo se lee si alguna fuente la ha señalado (CITYPULSE/OSM/Google).
// Se comprueba que la web menciona el negocio antes de tomar ningún dato de ella.
// Como máximo 3 páginas por web (inicio + contacto), respetando robots.txt y 1,5 s entre peticiones.
import { cut, dropComments } from '../html.js'
import { SourceError } from '../http.js'
import {
  NAME_MATCH, addressMatches, displayPhone, emailKind, extractEmails, hostOf, isDirectoryHost, norm, normalizeEmail, normalizePhone,
  normalizeUrl, siteKey, socialProfile, textMentions,
} from '../normalize.js'
import { inputAddress } from './osm.js'

const CONTACT_LINK = /contact|contacto|contactar|contacta|contactenos|contact-us|reserva|reservar|booking|donde-estamos|ubicacion|localizacion|como-llegar|find-us|location/i
const MAX_SITES = 2
const MAX_EXTRA_PAGES = 2

export function createWebsiteProvider({ id = 'website', label = 'Web oficial', origin = 'website', kind = 'gratuita', enabled = (c) => c.sources.website, applies = (b) => !b.example, httpFor = (ctx) => ctx.http } = {}) {
  return {
    id,
    label,
    kind,
    status: (config) => (enabled(config) ? { enabled: true } : { enabled: false, reason: 'Desactivada (SOURCE_WEBSITE=off)' }),
    applies,
    needsCandidates: true,

    async run(b, ctx, { candidates = [], knownPhones = [] } = {}) {
      const http = httpFor(ctx)
      const evidence = []
      const notes = []
      let discardedPersonal = 0
      let identity = { verdict: 'unknown', detail: 'Sin web que revisar' }
      const seen = new Set()
      const sites = []
      for (const c of candidates) {
        const key = siteKey(c.url)
        if (!key || seen.has(key)) continue
        seen.add(key)
        if (isDirectoryHost(key)) continue // redes y directorios no son la web oficial
        sites.push(c)
      }
      if (!sites.length) return { evidence, identity, skipped: true, note: 'Ninguna fuente indica una web propia' }

      for (const site of sites.slice(0, MAX_SITES)) {
        const home = await fetchPage(http, site.url)
        if (home.skip) {
          notes.push(home.skip)
          continue
        }
        const checkedAt = ctx.now()
        const page = parseHtml(home.text, home.url)
        const finalHost = hostOf(home.url)
        const mention = textMentions(`${page.title} ${page.ldNames.join(' ')} ${page.text}`, b.name, b.city)
        const phoneHit = knownPhones.some((p) => page.phones.includes(p))
        const official = !isDirectoryHost(finalHost) && (mention >= NAME_MATCH || phoneHit)
        const base = { provider: id, origin, sourceUrl: home.url, checkedAt }
        const siteUrl = normalizeUrl(new URL(home.url).origin)

        if (!official) {
          // No aporta evidencia: que cargue no confirma que sea del negocio.
          notes.push(`${finalHost}: no menciona «${b.name}», no se toman datos de ella`)
          continue
        }
        identity = { verdict: 'match', detail: `La web ${finalHost} menciona el negocio${phoneHit ? ' y su teléfono' : ''}` }
        evidence.push({ ...base, official: true, field: 'website', value: siteUrl })
        evidence.push({ ...base, official: true, field: 'name', value: b.name })

        const pages = [{ url: home.url, page, checkedAt }]
        const extra = page.links.filter((l) => hostOf(l.href) === finalHost && CONTACT_LINK.test(`${l.href} ${l.text}`)).map((l) => l.href)
        for (const href of [...new Set(extra)].filter((h) => h !== home.url).slice(0, MAX_EXTRA_PAGES)) {
          const r = await fetchPage(http, href)
          if (r.skip) notes.push(r.skip)
          else pages.push({ url: r.url, page: parseHtml(r.text, r.url), checkedAt: ctx.now() })
        }

        for (const p of pages) {
          const e = { provider: id, origin, official: true, sourceUrl: p.url, checkedAt: p.checkedAt }
          for (const ph of p.page.phones) evidence.push({ ...e, field: 'phone', value: ph })
          for (const em of p.page.emails) {
            if (emailKind(em, b.name, finalHost) === 'personal') discardedPersonal++
            else evidence.push({ ...e, field: 'email', value: em })
          }
          for (const s of p.page.social) evidence.push({ ...e, field: 'social', value: s.url, network: s.network })
          if (p.page.hasContactForm) evidence.push({ ...e, field: 'contactForm', value: normalizeUrl(p.url) })
          if (b.street && addressMatches({ street: b.street, number: b.number }, p.page.text)) evidence.push({ ...e, field: 'address', value: inputAddress(b) })
          for (const a of p.page.ldAddresses) {
            if (!a.street) continue
            const same = addressMatches({ street: b.street, number: b.number }, `${a.street}`)
            evidence.push({ ...e, field: 'address', value: same || !b.street ? inputAddress(b, a) : a })
          }
          if (b.city && ` ${norm(p.page.text)} `.includes(` ${norm(b.city)} `)) evidence.push({ ...e, field: 'city', value: b.city })
        }
        break // con una web oficial basta
      }
      return { evidence, identity, note: notes.join(' · ') || undefined, discardedPersonal }
    },
  }
}

async function fetchPage(http, url) {
  const u = normalizeUrl(url)
  if (!u) return { skip: `URL no válida: ${url}` }
  await http.limiter.wait(`site:${hostOf(u)}`, 1500)
  let r
  try {
    r = await http.fetchText(u, { robots: true })
  } catch (e) {
    if (e.code !== 'robots') throw e
    return { skip: `${hostOf(u)}: robots.txt no permite leer ${new URL(u).pathname}` }
  }
  if (r.status >= 500) throw new SourceError('http', `${hostOf(u)} respondió HTTP ${r.status}`, { retryable: true, status: r.status })
  if (r.status !== 200) return { skip: `${hostOf(u)}: HTTP ${r.status}` }
  if (!/html/i.test(r.contentType) && !/^\s*</.test(r.text)) return { skip: `${hostOf(u)}: no es una página HTML` }
  return { url: r.url, text: r.text }
}

// ---- Lectura de HTML (sin dependencias) ----
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', ccedil: 'ç', ordm: 'º', ordf: 'ª', copy: '©' }
export const decodeEntities = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1].toLowerCase() === 'x' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10)
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m
  }
  return Object.hasOwn(ENT, e) ? ENT[e] : m
})

// Cloudflare oculta los correos como data-cfemail="<hex>".
export function decodeCfEmail(hex) {
  if (!/^[0-9a-f]{4,}$/i.test(hex) || hex.length % 2) return null
  const key = Number.parseInt(hex.slice(0, 2), 16)
  let out = ''
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16) ^ key)
  return out
}

const PHONE_CONTEXT = /(?:tel[eé]fono|tel[eé]f\.?|tlf\.?|tfno\.?|tel\.|tel:|phone|m[oó]vil|whatsapp|ll[aá]manos|call us|reservas|reservations|☎|📞)\s*[:.]?\s*((?:\+|00)?\s?(?:34)?[\s.\-]?\(?[6789](?:[\s.\-)]?\d){8})/gi

// Un enlace mal escrito («mailto:%») no debe tirar la lectura de toda la página.
const safeDecode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function parseHtml(html, pageUrl) {
  // Sin comentarios: un teléfono dentro de un comentario no está publicado.
  const raw = dropComments(String(html ?? ''))
  const scripts = []
  const visible = cut(raw, 'script|style|noscript|svg|template', (tag, content) => scripts.push([tag, content]))
  const titleM = /<title[^<>]*>([^<]{0,1000})/i.exec(visible)
  const title = titleM ? decodeEntities(titleM[1]).replace(/\s+/g, ' ').trim() : ''

  const ld = []
  for (const [tag, content] of scripts) {
    if (!/^<script[^>]+application\/ld\+json/i.test(tag)) continue
    try {
      ld.push(JSON.parse(content.trim()))
    } catch {
      /* JSON-LD mal formado: se ignora */
    }
  }
  const ldNodes = []
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (n && typeof n === 'object') {
      ldNodes.push(n)
      if (n['@graph']) walk(n['@graph'])
    }
  }
  walk(ld)

  const links = []
  for (const m of visible.matchAll(/<a\b[^<>]{0,500}?\bhref\s*=\s*(["'])([^"'<>]{0,2000})\1[^<>]{0,2000}>([\s\S]{0,2000}?)<\/a>/gi)) {
    const href = decodeEntities(m[2]).trim()
    let abs
    try {
      abs = new URL(href, pageUrl).toString()
    } catch {
      continue
    }
    links.push({ href: abs, text: decodeEntities(m[3].replace(/<[^<>]+>/g, ' ')).replace(/\s+/g, ' ').trim() })
  }

  const body = visible
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^<>]+>/g, ' ')
  const text = decodeEntities(body).replace(/[ \t\f\v\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

  const phones = new Set()
  const emails = new Set()
  const social = new Map()
  for (const l of links) {
    if (/^tel:/i.test(l.href)) {
      const p = normalizePhone(safeDecode(l.href))
      if (p) phones.add(p)
    } else if (/^mailto:/i.test(l.href)) {
      const e = normalizeEmail(safeDecode(l.href))
      if (e) emails.add(e)
    } else if (/cdn-cgi\/l\/email-protection#([0-9a-f]+)/i.test(l.href)) {
      const e = normalizeEmail(decodeCfEmail(/#([0-9a-f]+)/i.exec(l.href)[1]))
      if (e) emails.add(e)
    } else {
      const s = socialProfile(l.href)
      if (s && !social.has(s.url)) social.set(s.url, s)
    }
  }
  for (const m of raw.matchAll(/data-cfemail\s*=\s*["']([0-9a-f]+)["']/gi)) {
    const e = normalizeEmail(decodeCfEmail(m[1]))
    if (e) emails.add(e)
  }
  for (const e of extractEmails(text)) emails.add(e)
  for (const m of text.matchAll(PHONE_CONTEXT)) {
    const p = normalizePhone(m[1])
    if (p) phones.add(p)
  }

  const ldNames = []
  const ldAddresses = []
  for (const n of ldNodes) {
    if (typeof n.name === 'string') ldNames.push(n.name)
    for (const t of [n.telephone].flat().filter(Boolean)) {
      const p = normalizePhone(String(t))
      if (p) phones.add(p)
    }
    for (const em of [n.email].flat().filter(Boolean)) {
      const e = normalizeEmail(String(em))
      if (e) emails.add(e)
    }
    for (const s of [n.sameAs].flat().filter(Boolean)) {
      const p = socialProfile(String(s))
      if (p && !social.has(p.url)) social.set(p.url, p)
    }
    const a = n.address
    if (a && typeof a === 'object' && !Array.isArray(a) && typeof a.streetAddress === 'string') {
      ldAddresses.push({ street: a.streetAddress.trim(), number: null, postcode: a.postalCode ? String(a.postalCode) : null, city: a.addressLocality ? String(a.addressLocality) : null })
    }
  }

  let hasContactForm = false
  cut(visible, 'form', (attrs, inner) => {
    const looksContact = /<textarea\b/i.test(inner) || /type\s*=\s*["']?email/i.test(inner)
    const notContact = /search|buscar|newsletter|suscri|subscribe|login|password|mailchimp|cart|carrito|coupon|cupon/i.test(attrs + cut(inner, 'textarea'))
    if (looksContact && (!notContact || /<textarea\b/i.test(inner))) hasContactForm = true
  })

  return { title, text, links, phones: [...phones], emails: [...emails], social: [...social.values()], ldNames, ldAddresses, hasContactForm, display: (p) => displayPhone(p) }
}
