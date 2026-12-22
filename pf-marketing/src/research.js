// Investigación de competidores con fuentes autorizadas:
//  · datos que aportan el usuario o el agente de Investigación (con su fuente), o
//  · la página pública que se indique (una sola URL), solo si su robots.txt lo permite.
// No se rastrean sitios enteros, no se recogen datos personales y no se usan buscadores sin API.
export const UA = 'PF-Marketing/0.1 (agente de PF Digital; una sola página, respeta robots.txt)'

export class ResearchError extends Error {}

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?|\[?f[cd])/i

export function checkUrl(raw) {
  let u
  try {
    u = new URL(String(raw))
  } catch {
    throw new ResearchError('URL no válida')
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new ResearchError('Solo se admiten direcciones http o https')
  if (PRIVATE.test(u.hostname) || !u.hostname.includes('.')) throw new ResearchError('No se admiten direcciones locales o privadas')
  return u
}

// Reglas de robots.txt para nuestro agente o para «*». Devuelve true si la ruta está permitida.
export function robotsAllows(txt, path, agent = 'pf-marketing') {
  const groups = []
  let cur = null
  for (const line of String(txt ?? '').split(/\r?\n/)) {
    const l = line.replace(/#.*/, '').trim()
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(l)
    if (!m) continue
    const [, k, v] = m
    if (k.toLowerCase() === 'user-agent') {
      if (!cur || cur.rules.length) groups.push((cur = { agents: [], rules: [] }))
      cur.agents.push(v.toLowerCase())
    } else if (cur && ['allow', 'disallow'].includes(k.toLowerCase())) cur.rules.push({ allow: k.toLowerCase() === 'allow', path: v })
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules).filter((r) => r.path)
  let best = null
  for (const r of rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r
  }
  return !best || best.allow
}

async function get(url, { fetchImpl, timeoutMs, maxKb }) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { headers: { 'user-agent': UA, accept: 'text/html,text/plain' }, redirect: 'follow', signal: ctrl.signal })
    const text = (await res.text()).slice(0, maxKb * 1024)
    return { status: res.status, text, type: res.headers.get('content-type') ?? '' }
  } finally {
    clearTimeout(t)
  }
}

const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim()

export async function readCompetitorPage(raw, { fetchImpl = fetch, timeoutMs = 15000, maxKb = 800, now = new Date().toISOString() } = {}) {
  const u = checkUrl(raw)
  const robots = await get(`${u.origin}/robots.txt`, { fetchImpl, timeoutMs, maxKb: 200 }).catch(() => ({ status: 0, text: '' }))
  if (robots.status >= 500) throw new ResearchError('No se pudo leer robots.txt (error del servidor): por prudencia no se lee la página')
  if (robots.status === 200 && !robotsAllows(robots.text, u.pathname || '/')) throw new ResearchError('El robots.txt de esa web no permite leer esa página: no se lee')
  const page = await get(u.href, { fetchImpl, timeoutMs, maxKb })
  if (page.status !== 200) throw new ResearchError(`La página respondió ${page.status}`)
  if (!/html/i.test(page.type)) throw new ResearchError('La dirección no es una página HTML')
  const h = page.text
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] ?? '')
  const desc = /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(h)?.[1] ?? /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i.exec(h)?.[1] ?? ''
  const headings = [...h.matchAll(/<h([12])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => strip(m[2])).filter((x) => x && x.length < 140).slice(0, 10)
  const socials = [...new Set([...h.matchAll(/href=["']https?:\/\/(?:www\.)?(instagram|facebook|tiktok|linkedin|youtube|x|twitter)\.com\/[^"']*/gi)].map((m) => m[1].toLowerCase()))]
  const blog = /href=["'][^"']*\/(blog|noticias|articulos)\b/i.test(h)
  const booking = /\b(reserva|reservar|pedir cita|book now|cita online)\b/i.test(strip(h))
  const schema = /"@type"\s*:\s*"(LocalBusiness|[A-Za-z]*(Store|Restaurant|Salon|Clinic|Dentist|Business))"/.test(h)
  const src = { kind: 'web_publica', reference: u.href, title: title || u.hostname, retrievedAt: now }
  const findings = [
    title && { text: `Título de la página: «${title}»`, type: 'hecho' },
    desc && { text: `Descripción para buscadores: «${strip(desc).slice(0, 200)}»`, type: 'hecho' },
    headings.length && { text: `Encabezados principales: ${headings.join(' · ')}`, type: 'hecho' },
    { text: socials.length ? `Enlaza a redes: ${socials.join(', ')}` : 'No se han encontrado enlaces a redes sociales en esa página', type: 'hecho' },
    { text: blog ? 'Tiene sección de blog o noticias' : 'No se ha visto enlace a blog en esa página', type: 'hecho' },
    { text: booking ? 'Ofrece reserva o cita desde la web' : 'No se ha visto opción de reserva en esa página', type: 'hecho' },
    { text: schema ? 'Usa datos estructurados de negocio local' : 'No se han detectado datos estructurados de negocio local', type: 'hecho' },
  ].filter(Boolean).map((f) => ({ ...f, source: u.href }))
  return { source: src, findings, note: 'Datos de UNA página pública, leída una vez. «No se ha visto» no significa que no exista en otra parte de la web.' }
}
