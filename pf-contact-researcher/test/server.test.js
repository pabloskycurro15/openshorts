import test from 'node:test'
import assert from 'node:assert/strict'
import { makeAgent, osmJson } from './helpers.js'
import { createServer } from '../src/server.js'

async function withServer(fn, { token = 'secreto', routes = {} } = {}) {
  const { agent, config } = makeAgent({ routes })
  config.agentToken = token
  agent.start()
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { method = 'GET', body, auth = true } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(auth ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, type, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
  try {
    await fn({ call, agent })
  } finally {
    await agent.stop()
    server.close()
  }
}

test('manifiesto del agente para JARVIS', () =>
  withServer(async ({ call }) => {
    const r = await call('/agent', { auth: false })
    assert.equal(r.status, 200)
    assert.equal(r.body.id, 'pf-contact-researcher')
    assert.deepEqual(r.body.taskStatuses, ['pendiente', 'investigando', 'completado', 'parcial', 'error'])
    assert.ok(r.body.limits.doesNot.includes('Enviar emails'))
    assert.ok(r.body.sources.some((s) => s.id === 'google' && s.enabled === false))
  }))

test('la API exige token', () =>
  withServer(async ({ call }) => {
    assert.equal((await call('/v1/tasks', { auth: false })).status, 401)
    assert.equal((await call('/v1/tasks')).status, 200)
  }))

test('JARVIS manda una tarea con los negocios dentro, sigue el progreso y recoge JSON y CSV', () =>
  withServer(async ({ call, agent }) => {
    const created = await call('/v1/tasks', {
      method: 'POST',
      body: { requestedBy: 'jarvis', businesses: [{ name: 'Casa Lola', city: 'Nerja', osmRef: 'node/101' }, { nombre: '' }] },
    })
    assert.equal(created.status, 202)
    assert.match(created.body.id, /^task_[0-9a-f-]{36}$/)
    assert.equal(created.body.requestedBy, 'jarvis')
    assert.equal(created.body.progress.total, 1)
    await agent.idle()
    const t = await call(`/v1/tasks/${created.body.id}`)
    assert.equal(t.body.status, 'completado')
    assert.equal(t.body.progress.percent, 100)
    const res = await call(`/v1/tasks/${created.body.id}/results`)
    assert.equal(res.body.fichas[0].fields.telefono.value, '+34952000111')
    const csv = await call(`/v1/tasks/${created.body.id}/results.csv`)
    assert.match(csv.type, /text\/csv/)
    assert.match(csv.body, /Casa Lola/)
    const logs = await call(`/v1/tasks/${created.body.id}/logs`)
    assert.ok(logs.body.items.length >= 2)
    assert.equal((await call('/v1/tasks/task_no-existe')).status, 404)
  }, { routes: { 'https://api.openstreetmap.org/api/0.6/node/101.json': osmJson({ name: 'Casa Lola', phone: '952000111' }) } }))

test('importación de ejemplos, errores de entrada y reintentos desde la API', () =>
  withServer(async ({ call, agent }) => {
    const imp = await call('/v1/businesses/import', { method: 'POST', body: { source: 'ejemplos' } })
    assert.equal(imp.body.imported, 5)
    assert.equal((await call('/v1/businesses')).body.items.length, 5)
    assert.equal((await call('/v1/businesses/import', { method: 'POST', body: { source: 'otro' } })).status, 400)
    assert.equal((await call('/v1/businesses/import', { method: 'POST', body: { source: 'citypulse' } })).status, 400, 'sin clave de CITYPULSE configurada')
    const t = await call('/v1/tasks', { method: 'POST', body: { pendingLimit: 20 } })
    await agent.idle()
    const done = await call(`/v1/tasks/${t.body.id}`)
    assert.equal(done.body.status, 'parcial', 'la floristería de ejemplo simula una web caída')
    const retry = await call(`/v1/tasks/${t.body.id}/retry`, { method: 'POST' })
    assert.equal(retry.status, 200)
    await agent.idle()
    const after = await call(`/v1/tasks/${t.body.id}`)
    assert.equal(after.body.items.find((i) => i.businessId === 'ejemplo:5').attempts, 2)
    assert.equal(after.body.items.find((i) => i.businessId === 'ejemplo:1').attempts, 1)
    const fichas = await call('/v1/fichas')
    assert.equal(fichas.body.items.length, 5)
    assert.ok(fichas.body.items.every((f) => f.example === true))
  }))

test('interfaz servida con cabeceras de seguridad y sin salir de public/', () =>
  withServer(async ({ call }) => {
    const r = await call('/', { auth: false })
    assert.equal(r.status, 200)
    assert.match(r.body, /Negocios pendientes/)
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/)
    assert.equal((await call('/../package.json', { auth: false })).status, 404)
    assert.equal((await call('/%2e%2e/package.json', { auth: false })).status, 404)
  }))
