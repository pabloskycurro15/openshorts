import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawnSync } from 'node:child_process'
import { createRateLimiter, createServer } from '../src/server.js'
import { BRIEF, PASS, makeAgent } from './helpers.js'

async function start(env = {}) {
  const { agent, config, dataDir } = makeAgent({ env })
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { method = 'GET', body, text, token = env.AGENT_TOKEN } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(text ? { 'content-type': 'text/csv' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : text })
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
  return { agent, server, base, call, dataDir }
}

test('API: token, cliente, campaña, borradores, métricas, aprobaciones, informes, exportaciones y manifiesto', async (t) => {
  const { agent, server, call } = await start({ AGENT_TOKEN: 'tok-123' })
  t.after(() => server.close())
  assert.equal((await call('/v1/status', { token: 'mal' })).status, 401)
  assert.equal((await call('/health', { token: null })).status, 200)
  const man = await call('/agent', { token: null })
  assert.equal(man.body.id, 'pf-marketing')
  assert.match(man.body.role, /NO publica/)
  assert.ok(man.body.worksWith.some((a) => a.id === 'pf-design' && !a.exists))
  assert.ok(man.body.limits.doesNot.some((x) => /Inventar métricas/.test(x)))
  assert.equal((await call('/openapi.json', { token: null })).body.openapi, '3.1.0')
  assert.equal((await call('/v1/clients', { method: 'POST', body: { name: 'A' } })).status, 400)
  const cli = await call('/v1/clients', { method: 'POST', body: { name: 'Peluquería API', location: 'Getafe', website: 'https://api.example' } })
  assert.equal(cli.status, 201)
  assert.equal((await call('/v1/campaigns', { method: 'POST', body: { clientId: cli.body.id, briefing: 'corto' } })).status, 400)
  const camp = await call('/v1/campaigns', { method: 'POST', body: { clientId: cli.body.id, briefing: BRIEF, drafts: 3, jarvisTaskId: 'jv-1', by: 'jarvis' } })
  assert.equal(camp.status, 201)
  const id = camp.body.id
  assert.equal((await call(`/v1/campaigns/${id}`)).body.history.some((h) => h.action === 'encargo_recibido'), true)
  const cal = await call(`/v1/calendar?from=2000-01-01&campaign=${id}`)
  const free = cal.body.items.find((i) => !i.draftId)
  const gen = await call(`/v1/calendar/${free.id}/draft`, { method: 'POST', body: {} })
  assert.equal(gen.status, 201)
  const drafts = (await call(`/v1/drafts?campaign=${id}`)).body.items
  const d = drafts.find((x) => x.kind === 'post' && x.checks.ok)
  const patched = await call(`/v1/drafts/${d.id}`, { method: 'PATCH', body: { content: { text: 'Nuevo texto. Reserva en la web.' } } })
  assert.equal(patched.body.version, 2)
  const rr = await call(`/v1/drafts/${d.id}/review-result`, { method: 'POST', body: { decision: 'APPROVED', score: 90 } })
  assert.equal(rr.body.status, 'revisado')
  assert.equal((await call(`/v1/drafts/${d.id}/review`, { method: 'POST', body: {} })).status, 409)
  assert.equal((await call(`/v1/drafts/${d.id}/request-approval`, { method: 'POST', body: {} })).body.status, 'pendiente_aprobacion')
  const auths = (await call('/v1/authorizations?status=pendiente')).body.items
  assert.equal((await call(`/v1/authorizations/${auths[0].id}/approve`, { method: 'POST', body: { passphrase: PASS } })).status, 409)
  agent.setAuthorizer('Ana', PASS)
  assert.equal((await call(`/v1/authorizations/${auths[0].id}/approve`, { method: 'POST', body: { passphrase: 'mala-clave-1' } })).status, 403)
  assert.equal((await call(`/v1/authorizations/${auths[0].id}/approve`, { method: 'POST', body: { passphrase: PASS } })).body.status, 'aprobada')
  assert.equal((await call(`/v1/drafts/${d.id}/published`, { method: 'POST', body: { url: 'https://instagram.com/p/1' } })).body.status, 'publicado')
  assert.equal((await call(`/v1/campaigns/${id}/metrics`, { method: 'POST', body: { items: [{ date: '2027-01-05', metric: 'reservas', value: 'x' }] } })).status, 400)
  const csvImport = await call(`/v1/campaigns/${id}/metrics/csv`, { method: 'POST', text: 'fecha;canal;metrica;valor;fuente\n2027-01-05;general;reservas;6;Agenda\n' })
  assert.equal(csvImport.body.rows, 1)
  assert.equal((await call(`/v1/campaigns/${id}/kpis`, { method: 'POST', body: { key: 'cpa', target: 5 } })).body.items.find((k) => k.key === 'cpa').target, 5)
  assert.equal((await call(`/v1/campaigns/${id}/competitors`, { method: 'POST', body: { name: 'Comp', findings: [{ text: 'x', type: 'hecho' }] } })).status, 400)
  assert.equal((await call(`/v1/campaigns/${id}/competitors/web`, { method: 'POST', body: { url: 'http://localhost/x' } })).status, 422)
  assert.equal((await call(`/v1/campaigns/${id}/pm-project`, { method: 'POST', body: {} })).status, 502)
  const rep = await call(`/v1/campaigns/${id}/report`)
  assert.equal(rep.body.agent_id, 'pf-marketing')
  assert.ok(Array.isArray(rep.body.facts) && Array.isArray(rep.body.estimates) && Array.isArray(rep.body.hypotheses))
  const txt = await call(`/v1/campaigns/${id}/report.txt`)
  assert.match(txt.headers.get('content-disposition'), /attachment/)
  assert.match(txt.body, /HIPÓTESIS/)
  for (const [path, re] of [['campaigns.csv', /campana;titulo/], ['drafts.csv', /borrador;campana/], ['calendar.csv', /fecha;campana/], ['metrics.csv', /Agenda/]]) {
    const r = await call(`/v1/export/${path}`)
    assert.match(r.headers.get('content-type'), /text\/csv/)
    assert.match(r.body, re)
  }
  assert.equal((await call('/v1/export/campaigns.json')).body.items.length, 1)
  assert.equal((await call('/v1/handoffs?agent=pf-design')).body.items.length, 1)
  assert.equal((await call('/v1/campaigns/cmp_no')).status, 404)
  assert.equal((await call('/v1/nada')).status, 404)
  const st = await call('/v1/status')
  assert.ok(st.body.integrations.some((i) => i.id === 'research-agent'))
  assert.equal(st.body.config.useModels, false)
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
  assert.match(all, /"agent_id":"pf-marketing"/)
  assert.match(all, /\[DEMO\]/)
  assert.ok((await call('/v1/status/events?since=3')).body.items.every((e) => e.id > 3))
  const page = await fetch(base + '/')
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(base + '/mk.css')).status, 200)
  assert.equal((await fetch(base + '/../src/config.js')).status, 404)
  assert.equal((await call('/v1/stats')).body.pendingAuthorizations, 1)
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
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { env: { ...process.env, HOST: '0.0.0.0', AGENT_TOKEN: '', DATA_DIR: '/tmp/pfmk-no' }, encoding: 'utf8', timeout: 5000 })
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
