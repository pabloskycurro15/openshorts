// Borrado de un negocio (supresión + exclusión), retención, OpenAPI y límite de llamadas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeAgent, runTask } from './helpers.js'
import { examples } from '../src/importers.js'
import { createRateLimiter, createServer } from '../src/server.js'

const count = (agent, table, where = '1=1', ...args) => agent.db.prepare(`select count(*) n from ${table} where ${where}`).get(...args).n

test('borrar un negocio elimina ficha, registro y su paso por tareas, y no se vuelve a importar', async () => {
  const { agent } = makeAgent()
  const ids = agent.importBusinesses(examples())
  const target = ids[0]
  const task = await runTask(agent, ids)
  assert.equal(count(agent, 'fichas', 'business_id = ?', target), 1)
  agent.log(task.id, target, 'info', 'registro de prueba')

  const r = agent.forget(target)
  assert.deepEqual(r, { deleted: true, excluded: true, tasksAffected: 1 })
  for (const t of ['fichas', 'logs', 'task_items']) assert.equal(count(agent, t, 'business_id = ?', target), 0, t)
  assert.equal(count(agent, 'businesses', 'id = ?', target), 0)
  assert.equal(agent.getTask(task.id).progress.total, ids.length - 1)

  // La exclusión solo guarda referencias, nunca el nombre ni datos de contacto.
  const keys = agent.db.prepare('select key from exclusions').all().map((x) => x.key)
  assert.ok(keys.includes(target))
  const name = examples().find((b) => b.id === target).name
  assert.ok(!JSON.stringify(agent.db.prepare('select * from exclusions').all()).includes(name))

  // Reimportar los mismos negocios: el borrado no vuelve.
  const again = agent.importChecked(examples())
  assert.equal(again.excluded, 1)
  assert.ok(!again.ids.includes(target))
  assert.throws(() => agent.createTask({ businessIds: [target] }), /no importados/)

  // Se puede deshacer la exclusión.
  for (const k of keys) agent.unexclude(k)
  assert.ok(agent.importChecked(examples()).ids.includes(target))
  await agent.stop()
})

test('borrar el único negocio de una tarea elimina la tarea; no se borra uno que se está investigando', async () => {
  const { agent } = makeAgent()
  const [id, other] = agent.importBusinesses(examples())
  const t = await runTask(agent, [id])
  agent.forget(id, { exclude: false })
  assert.equal(count(agent, 'tasks', 'id = ?', t.id), 0)
  assert.equal(count(agent, 'exclusions'), 0)

  agent.db.prepare("insert into tasks (id, status, force, requested_by, total, created_at, updated_at) values ('task_x', 'investigando', 0, 'test', 1, ?, ?)").run(agent.now(), agent.now())
  agent.db.prepare("insert into task_items (task_id, business_id, position, status, force) values ('task_x', ?, 0, 'investigando', 0)").run(other)
  assert.throws(() => agent.forget(other), (e) => e.status === 409)
  assert.throws(() => agent.forget('no-existe'), (e) => e.status === 404)
  await agent.stop()
})

test('la retención borra fichas caducadas, registros y tareas viejas, y negocios sin uso', async () => {
  const { agent, config } = makeAgent()
  const ids = agent.importBusinesses(examples())
  const t = await runTask(agent, ids)
  assert.deepEqual(agent.purge(), { fichas: 0, tasks: 0, logs: 0, businesses: 0 })

  // Un negocio importado que nunca se investigó.
  agent.importBusinesses([{ ...examples()[0], id: 'suelto', citypulse_ref: null, osm_ref: null, name: '[EJEMPLO] Suelto' }])

  const realNow = agent.now
  const days = (n) => () => new Date(Date.parse(realNow()) + n * 86400e3).toISOString()
  // Fichas vigentes 90 días + 30 de margen: a los 100 días aún no se borran, a los 200 sí. La de un negocio cuya
  // fuente falló solo vale un día (para volver a investigarlo pronto), así que se borra antes.
  agent.now = days(100)
  assert.equal(agent.purge().fichas, 1)
  agent.now = days(config.fichaTtlDays + config.retention.expiredFichaDays + 1)
  const r = agent.purge()
  assert.equal(r.fichas, ids.length - 1)
  assert.equal(r.tasks, 0)
  assert.equal(r.businesses, 0) // el suelto aún no lleva 180 días sin uso; los demás siguen en una tarea
  agent.now = days(config.retention.taskDays + 1 + 200)
  const r2 = agent.purge()
  assert.equal(r2.tasks, 1)
  assert.equal(count(agent, 'tasks', 'id = ?', t.id), 0)
  assert.equal(count(agent, 'task_items'), 0)
  assert.equal(r2.businesses, ids.length + 1)
  await agent.stop()
})

test('límite de llamadas: ventana fija por cliente', () => {
  let t = 0
  const rl = createRateLimiter(3, 60_000, () => t)
  assert.ok(rl('a').ok && rl('a').ok && rl('a').ok)
  const blocked = rl('a')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.retryAfter, 60)
  assert.ok(rl('b').ok)
  t = 60_000
  assert.ok(rl('a').ok)
})

test('API: OpenAPI público, borrar por DELETE y 429 con Retry-After', async () => {
  const { agent, config } = makeAgent()
  config.agentToken = 'secreto'
  config.apiRateLimit = 6
  agent.start()
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = (p, method = 'GET', auth = true) => fetch(base + p, { method, headers: auth ? { authorization: 'Bearer secreto' } : {} })
  try {
    const spec = await (await call('/openapi.json', 'GET', false)).json()
    assert.equal(spec.openapi, '3.1.0')
    assert.ok(spec.paths['/v1/tasks'].post)
    assert.ok(spec.paths['/v1/businesses/{id}'].delete)
    assert.deepEqual(spec.security, [{ bearer: [] }])

    const imp = await (await fetch(`${base}/v1/businesses/import`, { method: 'POST', headers: { authorization: 'Bearer secreto', 'content-type': 'application/json' }, body: JSON.stringify({ source: 'ejemplos' }) })).json()
    const id = imp.businessIds[0]
    const del = await call(`/v1/businesses/${encodeURIComponent(id)}`, 'DELETE')
    assert.equal(del.status, 200)
    assert.equal((await del.json()).excluded, true)
    const again = await call(`/v1/businesses/${encodeURIComponent(id)}`, 'DELETE')
    assert.equal(again.status, 404)
    assert.equal((await again.json()).error.code, 'not_found')

    let last
    for (let i = 0; i < 4; i++) last = await call('/v1/tasks')
    assert.equal(last.status, 429)
    assert.ok(Number(last.headers.get('retry-after')) > 0)
    assert.equal((await call('/health', 'GET', false)).status, 200) // fuera de /v1 no se limita
  } finally {
    await agent.stop()
    server.close()
  }
})
