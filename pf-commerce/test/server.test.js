import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer } from '../src/server.js'
import { DEMO, PASS, makeAgent } from './helpers.js'

async function start(opts = {}) {
  const ctx = makeAgent(opts)
  if (opts.token) ctx.config.agentToken = opts.token
  if (opts.rate) ctx.config.apiRateLimit = opts.rate
  const server = createServer(ctx.agent, ctx.config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (p, { method = 'GET', body, token = opts.token } = {}) => {
    const res = await fetch(base + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, json, text, headers: res.headers }
  }
  return { ...ctx, base, server, call, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r) }) }
}

test('API: manifiesto, token, panel con CSP', async () => {
  const t = await start({ token: 'tok-123' })
  try {
    const m = (await t.call('/agent', { token: null })).json
    assert.equal(m.id, 'pf-commerce')
    assert.equal(m.taskSteps.length, 8)
    assert.match(m.humanOnly[0], /token de la API no basta/)
    assert.equal((await t.call('/openapi.json', { token: null })).json.openapi, '3.1.0')
    assert.equal((await t.call('/v1/stats', { token: null })).status, 401)
    const page = await t.call('/', { token: null })
    assert.match(page.text, /Panel[\s\S]*Oportunidades[\s\S]*Propuestas[\s\S]*Tareas[\s\S]*Costes[\s\S]*Estadísticas/)
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
    const st = (await t.call('/v1/status')).json
    assert.equal(st.agent.status, 'disponible')
    assert.equal(st.integrations.length, 7)
    assert.equal(st.pricing.configured, false)
  } finally {
    await t.close()
  }
})

test('API: encargo de JARVIS, eventos de estado (también SSE), informe y exportación', async () => {
  const t = await start({ token: 'tok-123', env: { RESEARCH_SOURCE: 'demo' } })
  try {
    // Abrimos el flujo SSE antes del encargo.
    const ctrl = new AbortController()
    const sse = await fetch(`${t.base}/v1/status/stream`, { headers: { authorization: 'Bearer tok-123' }, signal: ctrl.signal })
    const reader = sse.body.getReader()
    const first = new TextDecoder().decode((await reader.read()).value)
    assert.match(first, /event: status\ndata: \{"agent_id":"pf-commerce"/)
    const post = await t.call('/v1/tasks', { method: 'POST', body: { request: 'Busca 20 peluquerías de Nerja que puedan necesitar una web', requestedBy: 'jarvis' } })
    assert.equal(post.status, 202)
    await t.agent.idle()
    let streamed = ''
    while (!/"progress":100/.test(streamed)) streamed += new TextDecoder().decode((await reader.read()).value)
    ctrl.abort()
    assert.match(streamed, /"status":"trabajando"/)
    const task = (await t.call(`/v1/tasks/${post.json.id}`)).json
    assert.equal(task.status, 'completado')
    assert.equal(task.requestedBy, 'jarvis')
    const report = (await t.call(`/v1/tasks/${post.json.id}/report`)).json
    assert.equal(report.counts.new, 4)
    const ev = (await t.call('/v1/status/events?since=0')).json
    assert.ok(ev.items.length > 5)
    assert.equal(ev.current.status, 'completado')
    const csv = await t.call('/v1/export/opportunities.csv')
    assert.match(csv.text.split('\n')[0], /id;negocio;municipio;sector;ficticio;estado;puntuacion/)
    assert.match(csv.headers.get('content-disposition'), /attachment/)
    const js = (await t.call('/v1/export/opportunities.json')).json
    assert.equal(js.items.length, 4)
    const daily = (await t.call('/v1/summary/daily')).json
    assert.match(daily.text, /Resumen comercial/)
  } finally {
    await t.close()
  }
})

test('API: el token de JARVIS no autoriza acciones; seguimiento por API', async () => {
  const t = await start({ token: 'tok-123' })
  try {
    t.agent.setAuthorizer('Pablo', PASS)
    const imp = (await t.call('/v1/opportunities/import', { method: 'POST', body: { items: [DEMO[0], DEMO[3], { name: 'Bar Manual', municipality: 'Villaficticia', phone: '600 111 222' }] } })).json
    assert.equal(imp.results.filter((r) => r.duplicate).length, 1, 'Aurora duplicada por teléfono')
    const id = imp.results[0].id
    const act = (await t.call(`/v1/opportunities/${id}/actions`, { method: 'POST', body: { type: 'llamada', requestedBy: 'jarvis' } })).json
    assert.equal(act.status, 'pendiente_autorizacion')
    assert.equal((await t.call(`/v1/actions/${act.id}/authorize`, { method: 'POST', body: {} })).status, 403)
    assert.equal((await t.call(`/v1/actions/${act.id}/authorize`, { method: 'POST', body: { passphrase: PASS } })).json.status, 'autorizada')
    assert.equal((await t.call(`/v1/opportunities/${id}/status`, { method: 'POST', body: { status: 'contactado' } })).json.status, 'contactado')
    assert.equal((await t.call(`/v1/opportunities/${id}/proposals`, { method: 'POST', body: {} })).status, 201)
    assert.equal((await t.call('/v1/proposals')).json.items.length, 1)
    const manual = t.agent.getOpportunity(imp.results[2].id)
    assert.equal(manual.status, 'nuevo', 'aportado a mano: no investigado')
    assert.equal(manual.business.contacts.phone.status, 'pendiente')
    assert.equal((await t.call(`/v1/opportunities/${id}`, { method: 'DELETE' })).json.deleted, true)
  } finally {
    await t.close()
  }
})

test('API: límite de peticiones', async () => {
  const t = await start({ rate: 10 })
  try {
    let last
    for (let i = 0; i < 12; i++) last = await t.call('/v1/stats')
    assert.equal(last.status, 429)
  } finally {
    await t.close()
  }
})

test('consola: npm run autorizador (entrada por tubería, sin mostrar la clave)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pfc-cli-'))
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { input: `Pablo\n${PASS}\n${PASS}\n`, env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.doesNotMatch(r.stdout, new RegExp(PASS))
  const { agent } = makeAgent({ dir })
  assert.equal(agent.verifyAuthorizer(PASS), 'Pablo')
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { input: 'P\nclave-uno-1234\nclave-dos-5678\n', env: { ...process.env, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pfc-cli-')) }, encoding: 'utf8' })
  assert.notEqual(bad.status, 0)
})
