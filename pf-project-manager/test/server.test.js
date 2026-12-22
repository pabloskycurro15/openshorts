import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawnSync } from 'node:child_process'
import { createRateLimiter, createServer } from '../src/server.js'
import { PASS, WEB, makeAgent } from './helpers.js'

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

test('API: token, encargo de JARVIS, asignaciones, informes, autorizaciones, exportaciones y manifiesto', async (t) => {
  const { agent, server, call } = await start({ AGENT_TOKEN: 'tok-123' })
  t.after(() => server.close())
  assert.equal((await call('/v1/status', { token: 'mal' })).status, 401)
  assert.equal((await call('/health', { token: null })).status, 200)
  const man = await call('/agent', { token: null })
  assert.equal(man.body.id, 'pf-project-manager')
  assert.match(man.body.role, /JARVIS sigue siendo el coordinador principal/)
  assert.ok(man.body.delegatesTo.some((a) => a.id === 'pf-quality' && a.exists))
  assert.equal((await call('/openapi.json', { token: null })).body.openapi, '3.1.0')
  assert.equal((await call('/v1/projects', { method: 'POST', body: { request: 'corto' } })).status, 400)
  assert.equal((await call('/v1/projects', { method: 'POST', body: { request: WEB, deadline: '30/01/2027' } })).status, 400)
  const created = await call('/v1/projects', { method: 'POST', body: { request: WEB, jarvisTaskId: 'jv-1', by: 'jarvis' } })
  assert.equal(created.status, 201)
  const pid = created.body.id
  const asg = await call('/v1/assignments?agent=persona')
  assert.equal(asg.body.items.length, 1)
  assert.match(asg.body.items[0].reportTo, /^POST \/v1\/tasks\/tsk_/)
  assert.ok(asg.body.items[0].instructions.requirements.length > 0)
  const tid = asg.body.items[0].taskId
  assert.equal((await call(`/v1/tasks/${tid}/report`, { method: 'POST', body: { status: 'hecha' } })).status, 400)
  const rep = await call(`/v1/tasks/${tid}/report`, { method: 'POST', body: { status: 'completada', note: 'ok', by: 'jarvis' } })
  assert.equal(rep.body.status, 'completada')
  assert.equal((await call(`/v1/tasks/${tid}/report`, { method: 'POST', body: { status: 'completada' } })).status, 409)
  assert.equal((await call('/v1/tasks?open=1&agent=programming-agent')).body.items.length >= 2, true)
  const one = await call(`/v1/projects/${pid}`)
  assert.ok(one.body.tasks.length > 10)
  assert.ok(one.body.decisions.some((d) => /JARVIS/.test(d.title)))
  const dec = await call(`/v1/projects/${pid}/decisions`, { method: 'POST', body: { title: 'Usar fotos del cliente', by: 'jarvis' } })
  assert.equal(dec.status, 201)
  const tk = one.body.tasks.find((x) => x.key === 'diseno')
  assert.equal((await call(`/v1/tasks/${tk.id}/update`, { method: 'POST', body: { priority: 'urgente' } })).body.priority, 'urgente')
  assert.equal((await call(`/v1/tasks/${tk.id}/reassign`, { method: 'POST', body: { agent: 'nadie' } })).status, 400)
  const scope = await call(`/v1/projects/${pid}/scope`, { method: 'POST', body: { reason: 'Añadir blog', add: [{ key: 'blog', title: 'Sección de blog', capability: 'desarrollo_web', hours: 6, deps: ['diseno'] }] } })
  assert.equal(scope.body.impact.hours, 6)
  assert.equal((await call(`/v1/projects/${pid}/budget`, { method: 'POST', body: { amountEur: 900, passphrase: 'x' } })).status, 409)
  agent.setAuthorizer('Ana', PASS)
  assert.equal((await call(`/v1/projects/${pid}/budget`, { method: 'POST', body: { amountEur: 900, passphrase: 'mala-mala-1' } })).status, 403)
  assert.equal((await call(`/v1/projects/${pid}/budget`, { method: 'POST', body: { amountEur: 900, passphrase: PASS } })).body.budgetEur, 900)
  assert.equal((await call('/v1/calendar?from=2020-01-01&to=2035-01-01')).body.items.length > 5, true)
  assert.ok((await call('/v1/agents')).body.items.some((a) => a.id === 'programming-agent' && !a.implemented))
  const csv = await call('/v1/export/tasks.csv')
  assert.match(csv.headers.get('content-disposition'), /attachment/)
  assert.match(csv.body, /Sección de blog/)
  assert.match((await call('/v1/export/projects.csv')).body, /proyecto;titulo/)
  assert.equal((await call('/v1/export/projects.json')).body.items.length, 1)
  assert.equal((await call(`/v1/projects/${pid}/report`)).body.agent_id, 'pf-project-manager')
  assert.equal((await call(`/v1/projects/${pid}/close`, { method: 'POST', body: { action: 'cancelar', passphrase: PASS, note: 'El cliente se echa atrás' } })).body.status, 'cancelado')
  assert.equal((await call('/v1/projects/prj_no')).status, 404)
  assert.equal((await call('/v1/nada')).status, 404)
  const st = await call('/v1/status')
  assert.ok(st.body.integrations.some((i) => i.id === 'jarvis'))
  assert.equal(st.body.config.maxAttempts, 3)
})

test('API: eventos SSE, demo y archivos estáticos con CSP', async (t) => {
  const { server, base, call } = await start()
  t.after(() => server.close())
  const events = []
  const req = http.get(`${base}/v1/status/stream`, (res) => res.on('data', (d) => events.push(String(d))))
  await new Promise((r) => setTimeout(r, 100))
  const demo = await call('/v1/demo/load', { method: 'POST', body: {} })
  assert.equal(demo.body.loaded, 3)
  await new Promise((r) => setTimeout(r, 100))
  req.destroy()
  const all = events.join('')
  assert.match(all, /event: status/)
  assert.match(all, /"agent_id":"pf-project-manager"/)
  assert.match(all, /\[DEMO\]/)
  const since = (await call('/v1/status/events?since=5')).body.items
  assert.ok(since.every((e) => e.id > 5))
  const page = await fetch(base + '/')
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(base + '/pm.css')).status, 200)
  assert.equal((await fetch(base + '/../src/config.js')).status, 404)
  assert.equal((await call('/v1/stats')).body.pendingAuthorizations, 1)
  assert.equal((await call('/v1/authorizations?status=pendiente')).body.items[0].example, 1)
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
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { env: { ...process.env, HOST: '0.0.0.0', AGENT_TOKEN: '', DATA_DIR: '/tmp/pfpm-no' }, encoding: 'utf8', timeout: 5000 })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /AGENT_TOKEN es obligatorio/)
})

test('consola: configura a la persona que autoriza (clave mínima de 10)', () => {
  const { dataDir } = makeAgent()
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: 'Ana\ncorta\ncorta\n', encoding: 'utf8', timeout: 5000 })
  assert.notEqual(bad.status, 0)
  const ok = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: `Ana\n${PASS}\n${PASS}\n`, encoding: 'utf8', timeout: 5000 })
  assert.equal(ok.status, 0, ok.stderr + ok.stdout)
  const { agent } = makeAgent({ dir: dataDir })
  assert.equal(agent.authorizer().name, 'Ana')
})
