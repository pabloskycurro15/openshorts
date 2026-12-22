import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawnSync } from 'node:child_process'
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

test('API: token, envío, informe, correcciones, exportaciones y manifiesto', async (t) => {
  const { agent, server, call } = await start({ AGENT_TOKEN: 'tok-123' })
  t.after(() => server.close())
  assert.equal((await call('/v1/status', { token: 'mal' })).status, 401)
  assert.equal((await call('/health', { token: null })).status, 200)
  const man = await call('/agent', { token: null })
  assert.equal(man.body.id, 'pf-quality')
  assert.ok(man.body.limits.doesNot.length >= 4)
  assert.equal((await call('/openapi.json', { token: null })).body.openapi, '3.1.0')
  const bad = await call('/v1/reviews', { method: 'POST', body: { workType: 'email' } })
  assert.equal(bad.status, 400)
  const sent = await call('/v1/reviews', { method: 'POST', body: { sourceAgent: 'pf-email-writer', workType: 'email', request: 'Correo para Bar Sol', result: { subject: 'Hola Bar Sol', body: 'Somos la mejor agencia.' } } })
  assert.equal(sent.status, 202)
  await agent.idle()
  const rep = await call(`/v1/reviews/${sent.body.id}/report`)
  assert.equal(rep.body.agent_id, 'pf-quality')
  assert.equal(rep.body.decision, 'NEEDS_REVISION')
  const txt = await call(`/v1/reviews/${sent.body.id}/report.txt`)
  assert.match(txt.body, /INFORME DE CALIDAD/)
  const corr = await call(`/v1/reviews/${sent.body.id}/corrections`)
  assert.ok(corr.body.byAgent['pf-email-writer'])
  const list = await call('/v1/reviews?agent=pf-email-writer&decision=NEEDS_REVISION')
  assert.equal(list.body.items.length, 1)
  assert.equal((await call('/v1/reviews?agent=otro')).body.items.length, 0)
  const csv = await call('/v1/export/reviews.csv')
  assert.match(csv.headers.get('content-disposition'), /attachment/)
  assert.match(csv.body, /NEEDS_REVISION/)
  const json = await call('/v1/export/reviews.json')
  assert.equal(json.body.items.length, 1)
  // La API no permite decidir sin la clave de la persona, aunque tenga el token
  const dec = await call(`/v1/chains/${sent.body.chainId}/decision`, { method: 'POST', body: { action: 'aceptar', passphrase: 'x' } })
  assert.equal(dec.status, 409)
  agent.setAuthorizer('Responsable', PASS)
  assert.equal((await call(`/v1/chains/${sent.body.chainId}/decision`, { method: 'POST', body: { action: 'aceptar', passphrase: 'incorrecta-1234' } })).status, 403)
  assert.equal((await call(`/v1/chains/${sent.body.chainId}/decision`, { method: 'POST', body: { action: 'aceptar', passphrase: PASS } })).body.status, 'aceptado_por_persona')
  assert.equal((await call('/v1/reviews/rev_no')).status, 404)
  assert.equal((await call('/v1/nada')).status, 404)
  const st = await call('/v1/status')
  assert.equal(st.body.integrations.length, 13)
  assert.ok(st.body.models.models.every((m) => !m.available || m.provider === 'ollama'))
})

test('API: eventos SSE, demo y archivos estáticos con CSP', async (t) => {
  const { server, base, call } = await start()
  t.after(() => server.close())
  const events = []
  const req = http.get(`${base}/v1/status/stream`, (res) => res.on('data', (d) => events.push(String(d))))
  await new Promise((r) => setTimeout(r, 100))
  const demo = await call('/v1/demo/load', { method: 'POST', body: {} })
  assert.equal(demo.body.loaded, 5)
  await new Promise((r) => setTimeout(r, 100))
  req.destroy()
  const all = events.join('')
  assert.match(all, /event: status/)
  assert.match(all, /"status":"revisando"/)
  const since = (await call('/v1/status/events?since=5')).body.items
  assert.ok(since.every((e) => e.id > 5))
  const page = await fetch(base + '/')
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(base + '/../src/config.js')).status, 404)
  assert.equal((await call('/v1/stats')).body.chainsByStatus.esperando_humano, 1)
})

test('límite de peticiones', () => {
  let now = 0
  const rl = createRateLimiter(2, 1000, () => now)
  assert.ok(rl('a').ok && rl('a').ok)
  assert.equal(rl('a').ok, false)
  assert.ok(rl('b').ok)
  now = 1500
  assert.ok(rl('a').ok)
})

test('el servidor no arranca expuesto sin token', () => {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { env: { ...process.env, HOST: '0.0.0.0', AGENT_TOKEN: '', DATA_DIR: '/tmp/pfq-no' }, encoding: 'utf8', timeout: 5000 })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /AGENT_TOKEN es obligatorio/)
})

test('consola: configura a la persona responsable (clave mínima de 10)', () => {
  const { dataDir } = makeAgent()
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: 'Ana\ncorta\ncorta\n', encoding: 'utf8', timeout: 5000 })
  assert.notEqual(bad.status, 0)
  const ok = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: `Ana\n${PASS}\n${PASS}\n`, encoding: 'utf8', timeout: 5000 })
  assert.equal(ok.status, 0, ok.stderr + ok.stdout)
  const { agent } = makeAgent({ dir: dataDir })
  assert.equal(agent.authorizer().name, 'Ana')
})
