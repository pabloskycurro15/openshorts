import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer, loadExamples } from '../src/server.js'
import { PASS, makeAgent, setupApprovers, writerDraft } from './helpers.js'

async function start(opts = {}) {
  const ctx = makeAgent(opts)
  if (opts.token) ctx.config.agentToken = opts.token
  if (opts.rate) ctx.config.apiRateLimit = opts.rate
  const server = createServer(ctx.agent, ctx.config, { fetchImpl: opts.writerFetch })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (p, { method = 'GET', body, token = opts.token } = {}) => {
    const res = await fetch(base + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, json, text, headers: res.headers }
  }
  return { ...ctx, server, call, close: () => new Promise((r) => server.close(r)) }
}

test('API: manifiesto, openapi, token obligatorio y estáticos con CSP', async () => {
  const t = await start({ token: 'tok-jarvis-123' })
  try {
    const m = await t.call('/agent', { token: null })
    assert.equal(m.json.id, 'pf-email-sender')
    assert.match(m.json.humanOnly[0], /token de la API no basta/)
    assert.equal((await t.call('/openapi.json', { token: null })).json.openapi, '3.1.0')
    assert.equal((await t.call('/v1/sends', { token: null })).status, 401)
    assert.equal((await t.call('/v1/sends', { token: 'mal' })).status, 401)
    assert.equal((await t.call('/v1/sends')).status, 200)
    const page = await t.call('/', { token: null })
    assert.match(page.text, /Envíos pendientes[\s\S]*Historial de envíos[\s\S]*Configuración de la cuenta/)
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
    assert.equal((await t.call('/../src/config.js', { token: null })).status, 404)
  } finally {
    await t.close()
  }
})

test('API: JARVIS (solo token) puede preparar y consultar, pero no aprobar ni crear aprobadores', async () => {
  const t = await start({ token: 'tok-jarvis-123' })
  try {
    setupApprovers(t.agent)
    t.agent.recordConsent({ email: 'cliente@empresa-prueba.example', type: 'solicitud_expresa', evidence: 'Formulario de la web', obtainedAt: '2026-12-01', passphrase: PASS.usuario })
    t.agent.authorizeAccount(PASS)
    const task = await t.call('/v1/tasks', { method: 'POST', body: { type: 'preparar_envios', drafts: [writerDraft()], requestedBy: 'jarvis' } })
    assert.equal(task.status, 201)
    const id = task.json.results[0].sendId
    assert.equal(task.json.results[0].status, 'pendiente_aprobacion')
    const s = (await t.call(`/v1/sends/${id}`)).json
    assert.equal(s.body, writerDraft().body, 'muestra el mensaje completo')
    assert.equal(s.permission.type, 'solicitud_expresa')
    // Sin clave personal no hay aprobación, aunque tenga el token.
    const a1 = await t.call(`/v1/sends/${id}/approve`, { method: 'POST', body: { role: 'usuario', sendHash: s.sendHash } })
    assert.equal(a1.status, 403)
    assert.equal((await t.call(`/v1/sends/${id}/send`, { method: 'POST', body: {} })).status, 409)
    assert.equal((await t.call('/v1/approvers', { method: 'POST', body: { role: 'usuario', name: 'JARVIS', passphrase: 'clave-de-jarvis-1' } })).status, 404)
    assert.equal((await t.call('/v1/tasks', { method: 'POST', body: { type: 'enviar', drafts: [writerDraft()] } })).status, 400)
    // Con las dos claves (personas en la interfaz) sí.
    for (const role of ['usuario', 'adulto']) {
      const cur = (await t.call(`/v1/sends/${id}`)).json
      assert.equal((await t.call(`/v1/sends/${id}/approve`, { method: 'POST', body: { role, passphrase: PASS[role], sendHash: cur.sendHash } })).status, 200)
    }
    const sent = await t.call(`/v1/sends/${id}/send`, { method: 'POST', body: {} })
    assert.equal(sent.json.status, 'enviado')
    assert.equal(sent.json.simulated, true)
    assert.equal((await t.call(`/v1/tasks/${task.json.id}`)).json.results[0].status, 'enviado')
  } finally {
    await t.close()
  }
})

test('API: permisos no aceptan «example» desde fuera; bajas; cuenta', async () => {
  const t = await start()
  try {
    setupApprovers(t.agent)
    const noPass = await t.call('/v1/consents', { method: 'POST', body: { email: 'x@y.example', type: 'solicitud_expresa', evidence: 'Formulario web', obtainedAt: '2026-12-01', example: true } })
    assert.equal(noPass.status, 403, 'example:true no salta la clave')
    const ok = await t.call('/v1/consents', { method: 'POST', body: { email: 'x@y.example', type: 'solicitud_expresa', evidence: 'Formulario web', obtainedAt: '2026-12-01', passphrase: PASS.usuario, example: true } })
    assert.equal(ok.status, 201)
    assert.equal(ok.json.example, false)
    assert.equal((await t.call('/v1/suppressions', { method: 'POST', body: { email: 'x@y.example', reason: 'BAJA' } })).json.suppressed, true)
    assert.equal((await t.call('/v1/suppressions')).json.count, 1)
    assert.equal((await t.call('/v1/suppressions/remove', { method: 'POST', body: { email: 'x@y.example', passUsuario: PASS.usuario } })).status, 403)
    assert.equal((await t.call('/v1/suppressions/remove', { method: 'POST', body: { email: 'x@y.example', passUsuario: PASS.usuario, passAdulto: PASS.adulto } })).status, 200)
    const acc = await t.call('/v1/account/authorize', { method: 'POST', body: { passUsuario: PASS.usuario, passAdulto: PASS.adulto } })
    assert.equal(acc.json.authorized, true)
    assert.equal(acc.json.simulated, true)
    assert.equal((await t.call('/v1/account/revoke', { method: 'POST', body: {} })).json.authorized, false)
  } finally {
    await t.close()
  }
})

test('API: ejemplos, historial JSON/CSV sin cuerpo e importación desde el Writer', async () => {
  const exported = JSON.parse(fs.readFileSync(new URL('../fixtures/borradores-ficticios.json', import.meta.url)))
  let empty = false
  const writerFetch = async (url, init) => {
    assert.match(url, /^http:\/\/writer\.test\/v1\/drafts\/export\?status=aprobado$/)
    assert.equal(init.headers.authorization, 'Bearer w-token')
    return new Response(JSON.stringify(empty ? { ...exported, items: [], count: 0 } : exported), { status: 200 })
  }
  const t = await start({ env: { WRITER_URL: 'http://writer.test/', WRITER_TOKEN: 'w-token' }, writerFetch })
  try {
    setupApprovers(t.agent)
    t.agent.authorizeAccount(PASS)
    const ex = await t.call('/v1/sends/import', { method: 'POST', body: { source: 'ejemplos' } })
    assert.equal(ex.json.results.length, 4)
    assert.equal(ex.json.results.filter((r) => r.status === 'bloqueado').length, 1, 'solo la Tienda (sin permiso) queda bloqueada')
    const again = await t.call('/v1/sends/import', { method: 'POST', body: { source: 'writer' } })
    assert.ok(again.json.results.every((r) => r.created === false), 'el Writer devuelve los mismos: no duplica')
    empty = true
    const none = await t.call('/v1/sends/import', { method: 'POST', body: { source: 'writer' } })
    assert.equal(none.status, 400)
    assert.match(JSON.stringify(none.json), /Todavía no hay ningún borrador aprobado/)
    empty = false
    // Aprobar y enviar uno para que el historial tenga datos.
    const peluqueria = ex.json.results.find((r) => r.status === 'pendiente_aprobacion' && !/rechazo|incierto/.test(t.agent.getSend(r.sendId).recipient))
    for (const role of ['usuario', 'adulto']) t.agent.approve(peluqueria.sendId, { role, passphrase: PASS[role], sendHash: t.agent.getSend(peluqueria.sendId).sendHash })
    await t.call(`/v1/sends/${peluqueria.sendId}/send`, { method: 'POST', body: {} })
    const hj = await t.call('/v1/history.json')
    assert.match(hj.headers.get('content-disposition'), /attachment/)
    assert.match(hj.json.note, /No significa entregado ni leído/)
    const csv = await t.call('/v1/history.csv')
    assert.match(csv.text.split('\n')[0], /envio_id;negocio_id;destinatario;asunto;estado/)
    assert.match(csv.text, /aceptado/)
    const body = t.agent.getSend(peluqueria.sendId).body
    assert.ok(!csv.text.includes(body.split('\n')[2]) && !hj.text.includes(body.split('\n')[2]), 'sin cuerpo del mensaje')
    assert.doesNotMatch(csv.text + hj.text, /w-token|clave-del/)
    assert.equal(loadExamples(t.agent).every((r) => r.created === false), true)
  } finally {
    await t.close()
  }
})

test('API: límite de peticiones por IP', async () => {
  const t = await start({ rate: 10 })
  try {
    let last
    for (let i = 0; i < 12; i++) last = await t.call('/v1/sends')
    assert.equal(last.status, 429)
    assert.ok(Number(last.headers.get('retry-after')) > 0)
  } finally {
    await t.close()
  }
})

test('consola: npm run aprobadores configura las dos personas (entrada por tubería)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pfes-cli-'))
  const input = ['Pablo', PASS.usuario, PASS.usuario, 'Adulto', PASS.adulto, PASS.adulto, ''].join('\n')
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'aprobadores'], { input, env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.doesNotMatch(r.stdout, new RegExp(PASS.usuario), 'no muestra la clave')
  const { agent } = makeAgent({ dir })
  assert.deepEqual(agent.approvers().map((a) => a.name), ['Pablo', 'Adulto'])
  assert.equal(agent.verifyApprover('adulto', PASS.adulto), 'Adulto')
  // Claves que no coinciden: no guarda y termina con error.
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'pfes-cli-'))
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'aprobadores'], { input: ['P', 'clave-uno-123', 'clave-dos-456', 'A', PASS.adulto, PASS.adulto, ''].join('\n'), env: { ...process.env, DATA_DIR: dir2 }, encoding: 'utf8' })
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /no coinciden/)
})
