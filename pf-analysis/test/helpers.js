// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
import { createAgent } from '../src/core/main.js'
import { loadConfig } from '../src/core/config.js'
import { openDb } from '../src/core/db.js'
import { createServer } from '../src/core/http.js'

export const PASS = 'clave-de-prueba-larga'
export function setup(def, { env = {}, now, ...opts } = {}) {
  const config = loadConfig(def, { DATA_DIR: ':memory:', ...env })
  config.dataDir = ':memory:'
  const db = opts.db ?? openDb(':memory:')
  let t = Date.parse('2026-12-01T09:00:00.000Z')
  const agent = createAgent(def, { config, db, sleep: async () => {}, now: now ?? (() => new Date((t += 1000)).toISOString()), ...opts })
  if (!opts.db) agent.setAuthorizer('Persona de Prueba', PASS)
  return { agent, db, config }
}
export async function run(agent, body) {
  const t = agent.createTask(body, 'prueba')
  await agent.idle()
  const done = agent.getTask(t.id)
  return { task: done, work: done.workId ? agent.getWork(done.workId) : null }
}
// Servidor HTTP real en un puerto libre.
export async function listen(agent) {
  const server = createServer(agent)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const req = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
    const raw = Buffer.from(await res.arrayBuffer())
    let json = null
    try {
      json = JSON.parse(raw.toString())
    } catch {
      // no es JSON
    }
    return { status: res.status, headers: res.headers, json, raw }
  }
  return { base, req, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r) }) }
}
// Otros agentes falsos: { 'GET http://q/v1/x': (body) => respuesta | [estado, respuesta] | texto }
export const fakeAgents = (map, calls = []) => async (url, init = {}) => {
  const key = `${init.method ?? 'GET'} ${url}`
  calls.push({ key, body: init.body ? JSON.parse(init.body) : null, headers: init.headers })
  const h = map[key]
  if (!h) return new Response('{"error":{"message":"no existe"}}', { status: 404 })
  const r = typeof h === 'function' ? h(init.body ? JSON.parse(init.body) : null) : h
  const [status, body] = Array.isArray(r) ? r : [200, r]
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}
// Web falsa para probar lectura de páginas: { 'https://x/ruta': {status, type, text, location} }
export const fakeWeb = (map, calls = []) => async (url) => {
  calls.push(String(url))
  const r = map[url]
  if (!r) return new Response('no', { status: 404, headers: { 'content-type': 'text/html' } })
  if (r === 'caida') throw new Error('red')
  return new Response(r.text ?? '', { status: r.status ?? 200, headers: { 'content-type': r.type ?? 'text/html; charset=utf-8', ...(r.location ? { location: r.location } : {}) } })
}
export const publicDns = async () => [{ address: '93.184.216.34' }]
