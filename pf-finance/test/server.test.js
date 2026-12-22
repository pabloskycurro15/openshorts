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
  const call = async (path, { method = 'GET', body, text, token = env.AGENT_TOKEN } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(text ? { 'content-type': 'text/csv' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : text })
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() }
  }
  return { agent, server, base, call, dataDir }
}

test('API: token, manifiesto, movimientos, proyectos, presupuestos, informes y exportaciones', async (t) => {
  const { agent, server, call } = await start({ AGENT_TOKEN: 'tok-123' })
  t.after(() => server.close())
  assert.equal((await call('/v1/summary', { token: 'mal' })).status, 401)
  assert.equal((await call('/health', { token: null })).status, 200)
  const man = await call('/agent', { token: null })
  assert.equal(man.body.id, 'pf-finance')
  assert.match(man.body.role, /NO mueve dinero/)
  assert.ok(man.body.limits.doesNot.some((x) => /bancos/.test(x)))
  assert.equal((await call('/openapi.json', { token: null })).body.openapi, '3.1.0')
  const empty = await call('/v1/summary')
  assert.equal(empty.body.total.resultCash, null)
  assert.equal(empty.body.total.income.cobrado, null)
  const prj = await call('/v1/projects', { method: 'POST', body: { name: 'Web API', budgetCost: '300', budgetIncome: 900 } })
  assert.equal(prj.status, 201)
  assert.equal((await call('/v1/movements', { method: 'POST', body: { kind: 'gasto', amount: 1.234, concept: 'Tres decimales' } })).status, 400)
  const a = await call('/v1/movements', { method: 'POST', body: { kind: 'ingreso', status: 'facturado', amount: '900,00', vatPct: 21, date: '2026-11-03', dueDate: '2026-11-20', projectId: prj.body.id, concept: 'Web', invoiceRef: 'F-1', counterparty: 'Cliente API' } })
  assert.equal(a.status, 201)
  const g = await call('/v1/movements', { method: 'POST', body: { kind: 'gasto', status: 'pagado', amount: '120', date: '2026-11-05', projectId: prj.body.id, concept: 'Freelance', category: 'freelance' } })
  const patched = await call(`/v1/movements/${a.body.id}`, { method: 'PATCH', body: { status: 'cobrado', paidDate: '2026-11-25', version: 1 } })
  assert.equal(patched.body.status, 'cobrado')
  assert.equal((await call(`/v1/movements/${a.body.id}`, { method: 'PATCH', body: { concept: 'x y z', version: 1 } })).status, 409)
  const rep = await call(`/v1/movements/${g.body.id}/repeat`, { method: 'POST', body: {} })
  assert.equal(rep.status, 201)
  assert.equal(rep.body.date, '2026-12-05')
  assert.equal(rep.body.status, 'previsto')
  const csv = await call('/v1/movements/csv', { method: 'POST', text: 'fecha;tipo;estado;importe;concepto;proyecto;categoria\n2026-12-01;gasto;pagado;45,50;Hosting;Web API;hosting\n2026-12-02;gasto;pagado;10;Otro;No existe;\n' })
  assert.equal(csv.body.created, 1)
  assert.match(csv.body.errors[0].message, /no existe/)
  const p = (await call(`/v1/projects/${prj.body.id}`)).body
  assert.equal(p.totals.resultCash, 90000 - 12000 - 4550)
  assert.equal(p.budget.costUsedPct, 55.2)
  assert.equal((await call('/v1/budgets', { method: 'POST', body: { category: 'hosting', month: '2026-12', amount: '40' } })).body.categories[0].paid, 4550)
  assert.ok((await call('/v1/alerts')).body.items.some((x) => x.kind === 'presupuesto_categoria'))
  assert.equal((await call('/v1/monthly?from=2026-10&to=2026-12')).body.rows.length, 3)
  const r = await call('/v1/reports', { method: 'POST', body: { projectId: prj.body.id } })
  assert.equal(r.status, 201)
  const txt = await call(`/v1/reports/${r.body.id}.txt`)
  assert.match(txt.headers.get('content-disposition'), /attachment/)
  assert.match(txt.body, /Resultado en caja\s+734,50 €/)
  agent.setAuthorizer('Ana', PASS)
  assert.equal((await call(`/v1/reports/${r.body.id}/review`, { method: 'POST', body: { passphrase: 'mala-clave-1' } })).status, 403)
  assert.equal((await call(`/v1/reports/${r.body.id}/review`, { method: 'POST', body: { passphrase: PASS } })).body.status, 'revisado')
  assert.equal((await call('/v1/months/close', { method: 'POST', body: { month: '2026-11', passphrase: PASS } })).body.closedBy, 'Ana')
  assert.equal((await call(`/v1/movements/${g.body.id}/void`, { method: 'POST', body: { reason: 'x' } })).status, 409)
  const mcsv = await call('/v1/export/movements.csv')
  assert.match(mcsv.headers.get('content-type'), /text\/csv/)
  const rows = parseCsv(mcsv.body)
  assert.equal(rows.find((x) => x.concepto === 'Web').importe, '900,00')
  assert.equal(rows.find((x) => x.concepto === 'Web').total, '1089,00')
  assert.match((await call('/v1/export/projects.csv')).body, /proyecto;nombre;cliente/)
  assert.match((await call('/v1/export/monthly.csv?from=2026-11&to=2026-12')).body, /2026-11;900,00/)
  assert.match((await call('/v1/export/ai-usage.csv')).body, /fecha;agente;modelo/)
  const all = (await call('/v1/export/all.json')).body
  assert.equal(all.agent, 'pf-finance')
  assert.ok(all.changes.length >= 5)
  assert.equal((await call('/v1/export/movements.json')).body.items.length, 4)
  assert.ok((await call(`/v1/changes?entity=movimiento&id=${a.body.id}`)).body.items.length >= 2)
  assert.equal((await call('/v1/movements/mov_no')).status, 404)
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
  assert.match(all, /"agent_id":"pf-finance"/)
  assert.match(all, /FICTICIOS/)
  for (const f of ['task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.match(all, new RegExp(`"${f}"`))
  const page = await fetch(base + '/')
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(base + '/fin.css')).status, 200)
  assert.equal((await fetch(base + '/../src/config.js')).status, 404)
  assert.equal((await call('/v1/stats')).body.duplicates, 1)
})

test('límite de peticiones', () => {
  let now = 0
  const rl = createRateLimiter(2, 1000, () => now)
  assert.ok(rl('a').ok && rl('a').ok)
  assert.equal(rl('a').ok, false)
  now = 1500
  assert.ok(rl('a').ok)
})

test('el servidor no arranca expuesto sin token ni con fuentes mal escritas', () => {
  const run = (env) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], { env: { ...process.env, DATA_DIR: '/tmp/pffin-no', AGENT_TOKEN: '', ...env }, encoding: 'utf8', timeout: 5000 })
  const a = run({ HOST: '0.0.0.0' })
  assert.equal(a.status, 1)
  assert.match(a.stderr, /AGENT_TOKEN es obligatorio/)
  const b = run({ MODEL_USAGE_SOURCES: 'sin-url' })
  assert.equal(b.status, 1)
  assert.match(b.stderr, /MODEL_USAGE_SOURCES/)
})

test('consola: configura a la persona responsable (clave mínima de 10)', () => {
  const { dataDir } = makeAgent()
  const bad = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: 'Ana\ncorta\ncorta\n', encoding: 'utf8', timeout: 5000 })
  assert.notEqual(bad.status, 0)
  const ok = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.js', 'autorizador'], { env: { ...process.env, DATA_DIR: dataDir }, input: `Ana\n${PASS}\n${PASS}\n`, encoding: 'utf8', timeout: 5000 })
  assert.equal(ok.status, 0, ok.stderr + ok.stdout)
  assert.equal(makeAgent({ dir: dataDir }).agent.authorizer().name, 'Ana')
})
