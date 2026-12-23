// Investigación de competidores con fuentes autorizadas:
//  · datos que aportan el usuario o el agente de Investigación (con su fuente), o
//  · la página pública que se indique (una sola URL), solo si su robots.txt lo permite.
// No se rastrean sitios enteros, no se recogen datos personales y no se usan buscadores sin API.
import net from 'node:net'
import { SourceError, createHttp, isPrivateAddress } from './webread.js'

export const UA = 'PF-Marketing/0.1 (agente de PF Digital; una sola página, respeta robots.txt)'

export class ResearchError extends Error {}

// Comprobación rápida de la dirección; la lectura vuelve a comprobar en cada salto que el servidor es público.
export function checkUrl(raw) {
  let u
  try {
    u = new URL(String(raw))
  } catch {
    throw new ResearchError('URL no válida')
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new ResearchError('Solo se admiten direcciones http o https')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) ? isPrivateAddress(host) : !host.includes('.')) throw new ResearchError('No se admiten direcciones locales o privadas')
  return u
}

const strip = (s) => s.replace(/<[^<>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim()

export async function readCompetitorPage(raw, { fetchImpl = fetch, lookup, timeoutMs = 15000, maxKb = 800, now = new Date().toISOString() } = {}) {
  const u = checkUrl(raw)
  let page
  try {
    page = await createHttp({ fetchImpl, lookup, userAgent: UA }).fetchText(u.href, { robots: true, timeoutMs, maxBytes: maxKb * 1024 })
  } catch (e) {
    if (e instanceof SourceError) throw new ResearchError(e.message)
    throw e
  }
  if (page.status !== 200) throw new ResearchError(`La página respondió ${page.status}`)
  if (!/html/i.test(page.contentType)) throw new ResearchError('La dirección no es una página HTML')
  const h = page.text
  const title = strip(/<title[^<>]*>([^<]{0,1000})/i.exec(h)?.[1] ?? '')
  const desc = /<meta[^<>]{1,500}name=["']description["'][^<>]{0,500}content=["']([^"']*)["']/i.exec(h)?.[1] ?? /<meta[^<>]{1,500}content=["']([^"']*)["'][^<>]{0,500}name=["']description["']/i.exec(h)?.[1] ?? ''
  const headings = [...h.matchAll(/<h([12])\b[^<>]*>([\s\S]{0,600}?)<\/h\1>/gi)].map((m) => strip(m[2])).filter((x) => x && x.length < 140).slice(0, 10)
  const socials = [...new Set([...h.matchAll(/href=["']https?:\/\/(?:www\.)?(instagram|facebook|tiktok|linkedin|youtube|x|twitter)\.com\/[^"']*/gi)].map((m) => m[1].toLowerCase()))]
  const blog = /href=["'][^"'<>]{0,500}\/(blog|noticias|articulos)\b/i.test(h)
  const booking = /\b(reserva|reservar|pedir cita|book now|cita online)\b/i.test(strip(h))
  const schema = /"@type"\s*:\s*"(LocalBusiness|[A-Za-z]*(Store|Restaurant|Salon|Clinic|Dentist|Business))"/.test(h)
  const src = { kind: 'web_publica', reference: page.url, title: title || u.hostname, retrievedAt: now }
  const findings = [
    title && { text: `Título de la página: «${title}»`, type: 'hecho' },
    desc && { text: `Descripción para buscadores: «${strip(desc).slice(0, 200)}»`, type: 'hecho' },
    headings.length && { text: `Encabezados principales: ${headings.join(' · ')}`, type: 'hecho' },
    { text: socials.length ? `Enlaza a redes: ${socials.join(', ')}` : 'No se han encontrado enlaces a redes sociales en esa página', type: 'hecho' },
    { text: blog ? 'Tiene sección de blog o noticias' : 'No se ha visto enlace a blog en esa página', type: 'hecho' },
    { text: booking ? 'Ofrece reserva o cita desde la web' : 'No se ha visto opción de reserva en esa página', type: 'hecho' },
    { text: schema ? 'Usa datos estructurados de negocio local' : 'No se han detectado datos estructurados de negocio local', type: 'hecho' },
  ].filter(Boolean).map((f) => ({ ...f, source: page.url }))
  return { source: src, findings, note: 'Datos de UNA página pública, leída una vez. «No se ha visto» no significa que no exista en otra parte de la web.' }
}
