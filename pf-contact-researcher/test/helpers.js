// Utilidades de prueba: red falsa (solo en pruebas) y agente en memoria.
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createHttp, RateLimiter } from '../src/http.js'
import { createAgent } from '../src/server.js'

// routes: { [url]: respuesta | [respuestas en orden] | (req) => respuesta }
// respuesta: { status = 200, body = '', headers = {} }
export function fakeFetch(routes) {
  const calls = []
  const counters = new Map()
  const impl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body })
    let r = routes[String(url)]
    if (r === undefined) {
      const host = new URL(url).origin
      r = String(url).endsWith('/robots.txt') ? { status: 404 } : routes[`${host}/*`] ?? { status: 404, body: 'no encontrado' }
    }
    if (Array.isArray(r)) {
      const i = counters.get(url) ?? 0
      counters.set(url, i + 1)
      r = r[Math.min(i, r.length - 1)]
    }
    if (typeof r === 'function') r = r({ url, init })
    const headers = new Headers({ 'content-type': r.type ?? (typeof r.body === 'object' ? 'application/json' : 'text/html; charset=utf-8'), ...(r.headers ?? {}) })
    const body = typeof r.body === 'object' && r.body !== null ? JSON.stringify(r.body) : r.body ?? ''
    return new Response(r.status === 204 || r.status === 304 ? null : body, { status: r.status ?? 200, headers })
  }
  impl.calls = calls
  return impl
}

export function makeAgent({ routes = {}, env = {}, db, providers, fetchImpl } = {}) {
  const config = { ...loadConfig({ GOOGLE_PLACES_MONTHLY_LIMIT: '0', ...env }), dataDir: ':memory:', concurrency: 2 }
  const f = fetchImpl ?? fakeFetch(routes)
  const http = createHttp({
    fetchImpl: f,
    lookup: async (host) => (host === 'intranet.empresa.es' ? [{ address: '10.0.0.5' }] : [{ address: '93.184.216.34' }]),
    limiter: new RateLimiter(() => 0, async () => {}),
  })
  const agent = createAgent({ config, db: db ?? openDb(':memory:'), http, sleep: async () => {}, ...(providers ? { providers } : {}) })
  return { agent, config, fetch: f }
}

export const osmJson = (tags) => ({ body: { elements: [{ type: 'node', id: 1, lat: 36.75, lon: -3.87, tags }] }, type: 'application/json' })

export async function runTask(agent, ids, opts = {}) {
  if (!agent.running) agent.start()
  const t = agent.createTask({ businessIds: ids, ...opts })
  await agent.idle()
  return agent.getTask(t.id)
}
