// Acceso a la red: solo URLs públicas (nada de redes internas), límites de tiempo y tamaño,
// robots.txt respetado y un ritmo máximo por fuente o dominio.
import dns from 'node:dns/promises'
import net from 'node:net'

export class SourceError extends Error {
  constructor(code, message, { retryable = false, retryAfterMs = 0, status = 0 } = {}) {
    super(message)
    this.code = code // rate_limited | budget_exceeded | network | http | robots | blocked_url | not_configured | bad_response
    this.retryable = retryable
    this.retryAfterMs = retryAfterMs
    this.status = status
  }
}

export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v = ip.toLowerCase()
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7))
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')
}

// Ritmo mínimo entre peticiones a la misma clave (fuente o dominio).
export class RateLimiter {
  constructor(now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.next = new Map()
    this.now = now
    this.sleep = sleep
  }
  async wait(key, minIntervalMs) {
    const t = this.now()
    const at = Math.max(t, this.next.get(key) ?? 0)
    this.next.set(key, at + minIntervalMs)
    if (at > t) await this.sleep(at - t)
  }
}

export function createHttp({ fetchImpl = globalThis.fetch, lookup = dns.lookup, userAgent = 'PF-Contact-Researcher/0.1', limiter = new RateLimiter(), robotsTtlMs = 24 * 3600e3 } = {}) {
  const robotsCache = new Map()

  async function assertPublic(url) {
    let u
    try {
      u = new URL(url)
    } catch {
      throw new SourceError('blocked_url', `URL no válida: ${url}`)
    }
    if (!['http:', 'https:'].includes(u.protocol)) throw new SourceError('blocked_url', `Protocolo no permitido: ${u.protocol}`)
    if (u.port && !['80', '443'].includes(u.port)) throw new SourceError('blocked_url', `Puerto no permitido: ${u.port}`)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.example') || host.endsWith('.test') || host.endsWith('.invalid')) {
      throw new SourceError('blocked_url', `Dominio no permitido: ${host}`)
    }
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
      throw new SourceError('network', `No se resuelve el dominio ${host}`)
    })
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new SourceError('blocked_url', `Dirección no pública: ${host}`)
    return u
  }

  // Descarga texto siguiendo hasta 5 redirecciones, comprobando cada salto.
  async function fetchText(url, { timeoutMs = 12000, maxBytes = 1_500_000, accept = 'text/html,application/xhtml+xml', headers = {}, method = 'GET', body } = {}) {
    let current = url
    for (let hop = 0; hop <= 5; hop++) {
      await assertPublic(current)
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), timeoutMs)
      let res
      try {
        res = await fetchImpl(current, { method, body, redirect: 'manual', signal: ctrl.signal, headers: { 'user-agent': userAgent, accept, 'accept-language': 'es-ES,es;q=0.9,en;q=0.5', ...headers } })
      } catch (e) {
        clearTimeout(timer)
        throw new SourceError('network', e?.name === 'AbortError' ? `Tiempo agotado: ${hostLabel(current)}` : `Error de red con ${hostLabel(current)}`, { retryable: true })
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        clearTimeout(timer)
        current = new URL(res.headers.get('location'), current).toString()
        method = 'GET'
        body = undefined
        continue
      }
      try {
        if (res.status === 429 || res.status === 503) {
          const ra = Number(res.headers.get('retry-after'))
          throw new SourceError('rate_limited', `Límite de peticiones en ${hostLabel(current)} (HTTP ${res.status})`, { retryable: true, retryAfterMs: Number.isFinite(ra) && ra > 0 ? Math.min(ra, 120) * 1000 : 5000, status: res.status })
        }
        const text = await readCapped(res, maxBytes)
        return { status: res.status, url: current, contentType: res.headers.get('content-type') ?? '', text }
      } finally {
        clearTimeout(timer)
      }
    }
    throw new SourceError('http', 'Demasiadas redirecciones')
  }

  async function robotsAllows(url) {
    const u = new URL(url)
    const key = u.origin
    let entry = robotsCache.get(key)
    if (!entry || entry.at + robotsTtlMs < Date.now()) {
      let rules
      try {
        const r = await fetchText(`${u.origin}/robots.txt`, { accept: 'text/plain', maxBytes: 500_000, timeoutMs: 8000 })
        if (r.status >= 500) rules = 'deny'
        else if (r.status >= 400) rules = []
        else rules = parseRobots(r.text, userAgent)
      } catch (e) {
        // RFC 9309: si robots.txt no se puede leer por un fallo del servidor, se asume que no se permite.
        if (e instanceof SourceError && e.code === 'blocked_url') throw e
        rules = 'deny'
      }
      entry = { at: Date.now(), rules }
      robotsCache.set(key, entry)
    }
    if (entry.rules === 'deny') return false
    return robotsDecision(entry.rules, u.pathname + u.search)
  }

  return { fetchText, robotsAllows, limiter, assertPublic, userAgent }
}

const hostLabel = (url) => {
  try {
    return new URL(url).hostname
  } catch {
    return 'el servidor'
  }
}

async function readCapped(res, maxBytes) {
  if (!res.body?.getReader) return (await res.text()).slice(0, maxBytes)
  const reader = res.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      chunks.push(value.subarray(0, value.byteLength - (size - maxBytes)))
      await reader.cancel().catch(() => {})
      break
    }
    chunks.push(value)
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks))
}

// ---- robots.txt (RFC 9309, versión reducida) ----
export function parseRobots(text, userAgent) {
  const token = userAgent.split('/')[0].toLowerCase()
  const groups = []
  let current = null
  let lastWasAgent = false
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line)
    if (!m) continue
    const field = m[1].toLowerCase()
    const value = m[2].trim()
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else {
      lastWasAgent = false
      if (current && (field === 'allow' || field === 'disallow')) current.rules.push({ allow: field === 'allow', path: value })
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && token.includes(a)))
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'))
  // «Disallow:» vacío significa «todo permitido»: no aporta reglas.
  return chosen.flatMap((g) => g.rules).filter((r) => r.path !== '')
}

export function robotsDecision(rules, path) {
  let best = null
  for (const r of rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r
  }
  return best ? best.allow : true
}
