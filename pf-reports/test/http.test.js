import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent, createServer } from '../src/server.js'

async function start(env = {}) {
  const config = loadConfig({ DATA_DIR: ':memory:', AGENT_TOKEN: 'tok', PDF_BROWSER: '/no/existe', ...env })
  const agent = createAgent({ config, db: openDb(':memory:') })
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (path, { method = 'GET', body, token = 'tok' } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const text = await res.text()
    let data = text
    try {
      data = JSON.parse(text)
    } catch {
      // no es JSON
    }
    return { status: res.status, data, headers: res.headers }
  }
  return { agent, server, call, close: () => new Promise((r) => server.close(r)) }
}

test('API: token, resultados, encargo de JARVIS con eventos, aprobación y entrega', async () => {
  const { agent, call, close } = await start()
  try {
    assert.equal((await call('/v1/status', { token: null })).status, 401)
    const man = await call('/agent', { token: null })
    assert.equal(man.data.id, 'pf-reports')
    assert.ok(man.data.limits.doesNot.includes('Publicar o enviar informes'))
    assert.equal((await call('/openapi.json', { token: null })).data.info.title, 'PF REPORTS')

    assert.equal((await call('/v1/demo/load', { method: 'POST', body: {} })).status, 201)
    const r = await call('/v1/results', { method: 'POST', body: { sourceAgent: 'jarvis', kind: 'nota', title: 'Nota de JARVIS', producedAt: '2026-12-22T09:00:00Z', items: [{ section: 'decision', text: 'Priorizar Rizos', at: '2026-12-22T09:00:00Z' }], sources: [{ label: 'JARVIS · conversación' }] } })
    assert.equal(r.status, 201)
    assert.equal((await call('/v1/results', { method: 'POST', body: { sourceAgent: 'jarvis', kind: 'nota', title: 'x' } })).status, 400)

    const pid = (await call('/v1/projects')).data.items.find((p) => /Rizos/.test(p.name)).id
    const t = await call('/v1/tasks', { method: 'POST', body: { type: 'generar_informe', task_id: 'jarvis-42', input: { type: 'proyecto', project: pid } } })
    assert.equal(t.status, 202)
    await agent.idle()
    const done = (await call(`/v1/tasks/${t.data.id}`)).data
    assert.equal(done.status, 'completada')
    assert.equal(done.task_id, 'jarvis-42')
    const repId = done.result.report.id
    const ev = (await call('/v1/status/events')).data.items.filter((e) => e.task_id === 'jarvis-42')
    assert.ok(ev.length >= 2)
    for (const e of ev) for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in e, k)
    assert.equal(ev.at(-1).status, 'esperando_aprobacion')

    const md = await call(`/v1/reports/${repId}/export.md`)
    assert.equal(md.status, 200)
    assert.match(md.headers.get('content-disposition'), /attachment; filename=".*-borrador\.md"/)
    const html = await call(`/v1/reports/${repId}/export.html?inline=1`)
    assert.match(html.headers.get('content-security-policy'), /default-src 'none'/)
    assert.match(html.headers.get('content-disposition'), /^inline/)
    assert.equal((await call(`/v1/reports/${repId}/export.pdf`)).status, 501)
    assert.equal((await call(`/v1/reports/${repId}/deliverable?format=json`)).status, 409)

    agent.setAuthorizer('Ana', 'clave-larga-123')
    assert.equal((await call(`/v1/reports/${repId}/approve`, { method: 'POST', body: { passphrase: 'clave-larga-123', version: 1 } })).status, 409)
    const ok = await call(`/v1/reports/${repId}/approve`, { method: 'POST', body: { passphrase: 'clave-larga-123', version: 1, acknowledgeWarnings: true } })
    assert.equal(ok.data.status, 'aprobado')
    const del = await call(`/v1/reports/${repId}/deliverable?format=json`)
    assert.equal(del.status, 200)
    assert.equal(del.data.approved, true)

    const list = await call(`/v1/reports?project=${pid}`)
    assert.equal(list.data.items.length, 1)
    assert.equal(list.data.items[0].counts.contradictions, 2)
    assert.equal((await call('/v1/export/reports.csv')).status, 200)
    const cleared = await call('/v1/demo/clear', { method: 'POST', body: {} })
    assert.ok(cleared.data.results >= 9)
    assert.equal((await call('/v1/results')).data.items.length, 1)
  } finally {
    await close()
  }
})

test('panel servido con CSP estricta y sin dependencias externas', async () => {
  const { call, close } = await start()
  try {
    const page = await call('/', { token: null })
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
    assert.doesNotMatch(page.data, /https?:\/\//)
    assert.equal((await call('/app.js', { token: null })).status, 200)
  } finally {
    await close()
  }
})
