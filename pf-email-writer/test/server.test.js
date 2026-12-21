import test from 'node:test'
import assert from 'node:assert/strict'
import { makeAgent } from './helpers.js'
import { createServer } from '../src/server.js'
import { exampleFichas } from '../src/importers.js'

async function withServer(fn, { token = 'secreto', fetchImpl, env = {}, rate } = {}) {
  const { agent, config } = makeAgent({ env: { CONTACT_RESEARCHER_URL: 'http://cr.local', CONTACT_RESEARCHER_TOKEN: 'cr-token', ...env } })
  config.agentToken = token
  if (rate) config.apiRateLimit = rate
  agent.start()
  const server = createServer(agent, config, { fetchImpl })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (p, { method = 'GET', body, auth = true } = {}) => {
    const res = await fetch(base + p, { method, headers: { ...(auth ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
  try {
    await fn({ call, agent })
  } finally {
    await agent.stop()
    server.close()
  }
}

const waitTask = async (call, id) => {
  for (let i = 0; i < 100; i++) {
    const t = await call(`/v1/tasks/${id}`)
    if (!['pendiente', 'en_curso'].includes(t.body.status)) return t.body
    await new Promise((r) => setTimeout(r, 20))
  }
  throw new Error('la tarea no terminó')
}

test('manifiesto y OpenAPI públicos; la API exige token', () =>
  withServer(async ({ call }) => {
    const m = await call('/agent', { auth: false })
    assert.equal(m.body.id, 'pf-email-writer')
    assert.deepEqual(m.body.draftStatuses, ['borrador', 'pendiente_revision', 'aprobado', 'descartado'])
    assert.ok(m.body.limits.doesNot.includes('Enviar correos'))
    const o = await call('/openapi.json', { auth: false })
    assert.equal(o.body.openapi, '3.1.0')
    assert.ok(o.body.paths['/v1/drafts/{id}/approve'].post)
    assert.equal((await call('/v1/drafts', { auth: false })).status, 401)
    assert.equal((await call('/v1/drafts')).status, 200)
  }))

test('flujo completo por HTTP como lo usará JARVIS: tarea con fichas → editar → aprobar → exportar', () =>
  withServer(async ({ call }) => {
    const created = await call('/v1/tasks', { method: 'POST', body: { requestedBy: 'jarvis', serviceId: 'web', businesses: exampleFichas().slice(0, 2) } })
    assert.equal(created.status, 202)
    assert.match(created.body.id, /^task_[0-9a-f-]{36}$/)
    const t = await waitTask(call, created.body.id)
    assert.equal(t.status, 'completado')
    const res = await call(`/v1/tasks/${t.id}/results`)
    assert.equal(res.body.count, 2)
    const d = res.body.items.find((x) => x.businessId === 'ejemplo:1')
    assert.equal(d.status, 'pendiente_revision')

    const edited = await call(`/v1/drafts/${d.draftId}`, { method: 'PATCH', body: { subject: `${d.subject} (revisado)`, baseVersion: d.version, actor: 'Pat' } })
    assert.equal(edited.body.version, 2)
    const stale = await call(`/v1/drafts/${d.draftId}/approve`, { method: 'POST', body: { version: 1 } })
    assert.equal(stale.status, 409)
    assert.equal(stale.body.error.code, 'conflict')
    const ok = await call(`/v1/drafts/${d.draftId}/approve`, { method: 'POST', body: { version: 2, actor: 'Pat' } })
    assert.equal(ok.body.status, 'aprobado')
    assert.equal(ok.body.approval.approvedBy, 'Pat')

    const blocked = await call(`/v1/drafts/${res.body.items.find((x) => x.businessId === 'ejemplo:2').draftId}/approve`, { method: 'POST', body: { version: 1 } })
    assert.equal(blocked.status, 409)
    assert.ok(blocked.body.error.issues.some((i) => i.code === 'sin_destinatario'))

    const exp = await call('/v1/drafts/export?status=aprobado')
    assert.match(exp.headers.get('content-disposition'), /attachment; filename="borradores-/)
    assert.equal(exp.body.count, 1)
    assert.equal(exp.body.items[0].version, 2)
    assert.equal(exp.body.items[0].readyToSend, false, 'es un ejemplo ficticio')

    const v1 = await call(`/v1/drafts/${d.draftId}/versions/1`)
    assert.equal(v1.body.subject, d.subject)
    const hist = await call(`/v1/history?draftId=${d.draftId}`)
    assert.deepEqual(hist.body.items.map((e) => e.action).reverse(), ['creado', 'editado', 'aprobado'])
  }))

test('importa del Contact Researcher con su token, y avisa si no responde', async () => {
  const seen = []
  const fetchImpl = async (url, init) => {
    seen.push({ url: String(url), auth: init.headers.authorization })
    if (String(url).includes('task_mal')) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify({ agent: 'pf-contact-researcher', fichas: exampleFichas() }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  await withServer(async ({ call }) => {
    const r = await call('/v1/businesses/import', { method: 'POST', body: { source: 'contact-researcher', taskId: 'task_123' } })
    assert.equal(r.body.imported, 4)
    assert.deepEqual(seen[0], { url: 'http://cr.local/v1/tasks/task_123/results', auth: 'Bearer cr-token' })
    const bad = await call('/v1/businesses/import', { method: 'POST', body: { source: 'contact-researcher', taskId: 'task_mal' } })
    assert.equal(bad.status, 400)
    assert.match(bad.body.error.message, /HTTP 404/)
    assert.equal((await call('/v1/businesses')).body.items.length, 4)
  }, { fetchImpl })
})

test('modelos para JARVIS: registrar, elegir por defecto y quitar', () =>
  withServer(async ({ call }) => {
    const put = await call('/v1/models/jarvis', { method: 'PUT', body: { label: 'JARVIS', endpoint: 'http://jarvis.local/write', tokenEnv: 'MODEL_TOKEN_JARVIS' } })
    assert.equal(put.status, 200)
    assert.equal(put.body.tokenConfigured, false)
    await call('/v1/models/default', { method: 'PUT', body: { id: 'jarvis' } })
    assert.equal((await call('/v1/models')).body.default, 'jarvis')
    assert.equal((await call('/v1/models/jarvis', { method: 'DELETE' })).status, 200)
    assert.equal((await call('/v1/models')).body.default, null)
  }))

test('límite de llamadas con 429 y Retry-After', () =>
  withServer(async ({ call }) => {
    let last
    for (let i = 0; i < 12; i++) last = await call('/v1/drafts')
    assert.equal(last.status, 429)
    assert.ok(Number(last.headers.get('retry-after')) > 0)
  }, { rate: 10 }))
