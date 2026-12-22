import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawnSync } from 'node:child_process'
import { parseCsv } from '../src/csv.js'
import { createRateLimiter, createServer } from '../src/server.js'
import { PASS, makeAgent } from './helpers.js'

async function start(env = {}) {
  const { agent, config, dataDir } = makeAgent({ env })
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { method = 'GET', body, token = env.AGENT_TOKEN } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
  return { agent, server, base, call, dataDir }
}

test('API: token, manifiesto, flujo completo de una consulta con aprobación humana y exportaciones', async (t) => {
  const { agent, server, call } = await start({ AGENT_TOKEN: 'tok-123' })
  t.after(() => server.close())
  assert.equal((await call('/v1/tickets', { token: 'mal' })).status, 401)
  assert.equal((await call('/health', { token: null })).status, 200)
  const man = await call('/agent', { token: null })
  assert.equal(man.body.id, 'pf-client-support')
  assert.match(man.body.role, /NO envía respuestas/)
  assert.ok(man.body.limits.doesNot.some((x) => /Enviar respuestas/.test(x)))
  const spec = (await call('/openapi.json', { token: null })).body
  assert.equal(spec.openapi, '3.1.0')
  assert.ok(spec.paths['/v1/drafts/{id}/approve'])
  assert.equal((await call('/v1/stats')).body.times.all.firstResponseMedianH, null) // sin datos, no ceros
  assert.equal((await call('/v1/clients', { method: 'POST', body: { name: 'Bar API', notes: 'su email es x@y.es' } })).status, 400)
  const c = (await call('/v1/clients', { method: 'POST', body: { name: 'Bar API', contactName: 'Leo' } })).body
  const p = (await call('/v1/projects', { method: 'POST', body: { clientId: c.id, name: 'Web Bar', responsibleType: 'persona', responsible: 'Responsable web' } })).body
  const d = (await call('/v1/docs', { method: 'POST', body: { projectId: p.id, title: 'Carta', body: 'La carta del bar se cambia desde el panel, en la sección Carta, pulsando Editar.' } })).body
  assert.equal(d.authorized, false)
  agent.setAuthorizer('Ana', PASS)
  assert.equal((await call(`/v1/docs/${d.id}/authorize`, { method: 'POST', body: { passphrase: 'mala-clave-xx' } })).status, 403)
  assert.equal((await call(`/v1/docs/${d.id}/authorize`, { method: 'POST', body: { passphrase: PASS } })).body.authorized, true)
  const tk = await call('/v1/tickets', { method: 'POST', body: { clientId: c.id, subject: '¿Cómo cambio la carta?', message: '¿Cómo puedo cambiar la carta del bar en la web? Mi teléfono es 612 345 678', channel: 'whatsapp' } })
  assert.equal(tk.status, 201)
  assert.equal(tk.body.projectId, p.id)
  assert.equal(tk.body.maskedData, 1)
  assert.equal(tk.body.assignee, 'Responsable web')
  const dr = await call(`/v1/tickets/${tk.body.id}/draft`, { method: 'POST', body: {} })
  assert.equal(dr.status, 201)
  assert.match(dr.body.body, /^Hola, Leo:/)
  assert.match(dr.body.body, /sección Carta/)
  assert.equal((await call(`/v1/drafts/${dr.body.id}/sent`, { method: 'POST', body: {} })).status, 409)
  assert.equal((await call(`/v1/drafts/${dr.body.id}/approve`, { method: 'POST', body: { passphrase: PASS, hash: dr.body.hash } })).body.status, 'aprobada')
  assert.equal((await call('/v1/outbox')).body.items.length, 1)
  assert.equal((await call(`/v1/drafts/${dr.body.id}/sent`, { method: 'POST', body: { sentBy: 'Ana', channel: 'WhatsApp' } })).body.status, 'enviada')
  const res = await call(`/v1/tickets/${tk.body.id}/status`, { method: 'POST', body: { status: 'resuelta', resolution: 'Se le indicó la sección Carta' } })
  assert.equal(res.body.status, 'resuelta')
  assert.match((await call('/v1/summary.txt')).body, /PF CLIENT SUPPORT/)
  const csv = await call('/v1/export/tickets.csv')
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  assert.match(csv.headers.get('content-disposition'), /attachment/)
  const rows = parseCsv(csv.body)
  assert.equal(rows.length, 1)
  assert.doesNotMatch(csv.body, /612 345 678/)
  assert.equal((await call(`/v1/clients/${c.id}/export.json`)).body.tickets.length, 1)
  assert.equal((await call('/v1/export/all.json')).body.agent, 'pf-client-support')
  assert.equal((await call('/v1/export/drafts.json')).body.items[0].status, 'enviada')
  assert.ok((await call('/v1/export/tickets.json')).body.items.length === 1)
  assert.equal((await call('/v1/tickets/tkt_no')).status, 404)
  assert.equal((await call('/v1/nada')).status, 404)
  assert.equal((await call('/v1/projects/import-pm', { method: 'POST', body: {} })).status, 409)
})

test('API: eventos SSE, demo y archivos estáticos con CSP', async (t) => {
  const { server, base, call } = await start()
  t.after(() => server.close())
  const events = []
  const req = http.get(`${base}/v1/status/stream`, (res) => res.on('data', (d) => events.push(String(d))))
  await new Promise((r) => setTimeout(r, 100))
  assert.equal((await call('/v1/demo/load', { method: 'POST', body: {} })).body.loaded, true)
  await new Promise((r) => setTimeout(r, 100))
  req.destroy()
  const all = events.join('')
  assert.match(all, /event: status/)
  assert.match(all, /"agent_id":"pf-client-support"/)
  for (const f of ['task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.match(all, new RegExp(`"${f}"`))
  const page = await fetch(base + '/')
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(base + '/support.css')).status, 200)
  assert.equal((await fetch(base + '/../src/config.js')).status, 404)
  assert.equal((await call('/v1/tickets?open=1')).body.items.length, 6)
  assert.equal((await call('/v1/doc-suggestions')).body.items.length, 1)
  assert.ok((await call('/v1/assignments')).body.items.length >= 3)
})

test('límite de peticiones', () => {
  let now = 0
  const rl = createRateLimiter(2, 1000, () => now)
  assert.ok(rl('a').ok && rl('a').ok)
  assert.equal(rl('a').ok, false)
  now = 1500
  assert.ok(rl('a').ok)
})

test('el servidor no arranca expuesto sin token', () => {
  const a = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { env: { ...process.env, DATA_DIR: '/tmp/pfcs-no', AGENT_TOKEN: '', HOST: '0.0.0.0' }, encoding: 'utf8', timeout: 5000 })
  assert.equal(a.status, 1)
  assert.match(a.stderr, /AGENT_TOKEN es obligatorio/)
})

test('consola: configura a la persona responsable (clave mínima de 10)', () => {
  const { dataDir } = makeAgent()
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: 'Ana\ncorta\ncorta\n', encoding: 'utf8', timeout: 5000 })
  assert.notEqual(bad.status, 0)
  const ok = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: `Ana\n${PASS}\n${PASS}\n`, encoding: 'utf8', timeout: 5000 })
  assert.equal(ok.status, 0, ok.stderr + ok.stdout)
  assert.equal(makeAgent({ dir: dataDir }).agent.authorizer().name, 'Ana')
})
