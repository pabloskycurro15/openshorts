// Lee UNA página HTML: texto por bloques, fecha declarada y señales visibles. Sin ejecutar nada de la página.
import { cut, dropComments } from './core/html.js'
import { isDay } from './core/util.js'

const ENT = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', apos: "'", euro: '€', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', iquest: '¿', iexcl: '¡', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', middot: '·', ordm: 'º', ordf: 'ª', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' }
const cp = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ')
export const decode = (s) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, d, x, n) => (d ? cp(Number(d)) : x ? cp(Number.parseInt(x, 16)) : (Object.hasOwn(ENT, n) ? ENT[n] : all)))
export const strip = (s) => decode(s.replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

const meta = (html, name) => {
  for (const m of html.matchAll(/<meta\b[^<>]*>/gi)) {
    if (new RegExp(`(?:name|property|itemprop)\\s*=\\s*["']${name}["']`, 'i').test(m[0])) {
      const c = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[0])
      if (c) return strip(c[1] ?? c[2] ?? '')
    }
  }
  return ''
}
const isoDate = (s) => (isDay(s.slice(0, 10)) ? s.slice(0, 10) : null)

export function parsePage(raw) {
  const html = dropComments(raw)
  let ld = ''
  const noCode = cut(html, 'script|style|noscript|template|svg', (tag, content) => {
    if (/ld\+json/i.test(tag)) ld += `${content}\n`
  })
  const body = cut(noCode, 'head')
  // Menús y pies no son contenido, pero sus enlaces sí cuentan como señales.
  const main = cut(body, 'nav|footer|form|aside')
  const blocks = strip2(main)
  const text = strip(body)
  return {
    title: strip(/<title[^<>]*>([^<]{0,1000})/i.exec(noCode)?.[1] ?? ''),
    description: meta(html, 'description') || meta(html, 'og:description'),
    published: isoDate(meta(html, 'article:published_time') || /"datePublished"\s*:\s*"([^"]+)"/.exec(ld)?.[1] || ''),
    modified: isoDate(meta(html, 'article:modified_time') || /"dateModified"\s*:\s*"([^"]+)"/.exec(ld)?.[1] || ''),
    headings: [...main.matchAll(/<h([12])\b[^<>]*>([\s\S]{0,600}?)<\/h\1>/gi)].map((m) => strip(m[2])).filter((h) => h && h.length < 140).slice(0, 10),
    blocks,
    socials: [...new Set([...body.matchAll(/href\s*=\s*["']https?:\/\/(?:www\.)?(instagram|facebook|tiktok|linkedin|youtube|x|twitter)\.com\/[^"']+/gi)].map((m) => m[1].toLowerCase()))],
    blog: /href\s*=\s*["'][^"']*\/(blog|noticias|articulos)\b/i.test(body),
    booking: /\b(reserva(r)?( mesa| online| cita)?|pedir cita|cita online|cita previa|book now)\b/i.test(text),
    shop: /\b(añadir al carrito|tienda online|comprar ahora|add to cart)\b/i.test(text),
    schema: /"@type"\s*:\s*"[A-Za-z]*(LocalBusiness|Store|Restaurant|Salon|Clinic|Dentist|Bakery|Hotel)"/.test(ld),
  }
}
// Un bloque por párrafo, celda o elemento de lista.
const strip2 = (html) => html.split(/<\/?(?:p|li|h[1-6]|td|th|tr|div|section|article|br|dd|dt|blockquote|figcaption|main|header)\b[^<>]*>/gi).map(strip).filter((b) => b.length >= 3)

export function siteFindings(page, url) {
  const f = (text, seen = true) => ({ text, type: 'hecho', source: url, seen })
  return [
    page.title && f(`Título de la página: «${page.title.slice(0, 160)}»`),
    page.description && f(`Se describe así: «${page.description.slice(0, 220)}»`),
    page.headings.length > 0 && f(`Encabezados principales: ${page.headings.slice(0, 6).join(' · ')}`),
    page.socials.length ? f(`Enlaza a redes: ${page.socials.join(', ')}`) : f('No se han visto enlaces a redes sociales en esa página', false),
    page.booking ? f('Menciona reserva o cita en la página') : f('No se ha visto opción de reserva o cita en esa página', false),
    page.shop ? f('Menciona compra online') : null,
    page.blog ? f('Tiene sección de blog o noticias') : f('No se ha visto enlace a blog en esa página', false),
    page.schema ? f('Usa datos estructurados de negocio local') : null,
  ].filter(Boolean)
}
