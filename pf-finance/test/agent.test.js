import test from 'node:test'
import assert from 'node:assert/strict'
import { loadDemo } from '../fixtures/demo.js'
import { PASS, clock, fakeFetch, makeAgent } from './helpers.js'

const err = (status, re) => (e) => e.status === status && (!re || re.test(e.message))

test('movimientos: validación, sin datos personales, estimaciones solo previstas, cliente del proyecto', () => {
  const { agent } = makeAgent({ now: clock() })
  const c = agent.createClient({ name: 'Cliente Uno' }, 'test')
  const p = agent.createProject({ name: 'Web Uno', clientId: c.id, budgetCost: '500', budgetIncome: '1.200' }, 'test')
  assert.equal(p.budgetCostCents, 50000)
  assert.equal(p.budgetIncomeCents, 120000)
  assert.throws(() => agent.createMovement({ kind: 'ingreso', amount: '-5', concept: 'Mal' }), err(400, /positivo/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', status: 'cobrado', amount: '5', concept: 'Mal' }), err(400, /status/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', amount: '5', concept: 'Pago a ana@correo.es' }), err(400, /personales/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', status: 'pagado', amount: '5', concept: 'Estimado', estimate: true, estimateBasis: 'x' }), err(400, /previsto/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', amount: '5', concept: 'Estimado', estimate: true }), err(400, /estimateBasis/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', amount: '5', concept: 'Fecha', date: '2027-02-30' }), err(400, /date/))
  const m = agent.createMovement({ kind: 'ingreso', status: 'cobrado', amount: '1.000,00', vatPct: 21, date: '2027-01-10', projectId: p.id, concept: 'Anticipo' }, 'test')
  assert.equal(m.clientId, c.id)
  assert.equal(m.paidDate, '2027-01-10')
  assert.equal(m.vatCents, 21000)
  assert.equal(m.totalCents, 121000)
  const prev = agent.createMovement({ kind: 'gasto', status: 'previsto', amount: '80', concept: 'Licencia', estimate: true, estimateBasis: 'Web del proveedor' }, 'test')
  assert.equal(prev.estimate, true)
  assert.equal(prev.paidDate, null)
})

test('historial: cada cambio guarda antes y después; cambiar importe exige motivo; control de versión; anular no borra', () => {
  const { agent } = makeAgent({ now: clock() })
  const m = agent.createMovement({ kind: 'gasto', status: 'previsto', amount: '100', concept: 'Hosting', counterparty: 'Proveedor' }, 'ana')
  assert.throws(() => agent.updateMovement(m.id, { amount: '120' }, 'ana'), err(400, /motivo/))
  assert.throws(() => agent.updateMovement(m.id, { status: 'pagado', version: 7 }, 'ana'), err(409, /Versión/))
  const u = agent.updateMovement(m.id, { amount: '120', reason: 'Subida de tarifa', version: 1 }, 'ana')
  assert.equal(u.version, 2)
  const p = agent.updateMovement(m.id, { status: 'pagado', paidDate: '2027-01-12' }, 'ana')
  assert.equal(p.status, 'pagado')
  assert.equal(p.history[0].action, 'estado: previsto → pagado')
  const change = p.history.find((h) => h.reason === 'Subida de tarifa')
  assert.deepEqual(change.diff, [{ field: 'amountCents', from: 10000, to: 12000 }])
  assert.throws(() => agent.voidMovement(m.id, {}, 'ana'), err(400, /motivo/))
  const v = agent.voidMovement(m.id, { reason: 'Registrado por error' }, 'ana')
  assert.equal(v.voided, true)
  assert.equal(agent.summary().total.expense.pagado, null) // anulado: no cuenta → sin datos
  assert.throws(() => agent.updateMovement(m.id, { concept: 'otra' }), err(409, /anulado/))
  assert.equal(agent.movements().length, 1) // sigue existiendo
})

test('margen por proyecto, presupuesto frente a real y cliente', () => {
  const { agent } = makeAgent({ now: clock() })
  const p = agent.createProject({ name: 'Campaña', budgetCost: '400', budgetIncome: '1.000' }, 't')
  const mk = (o) => agent.createMovement({ projectId: p.id, date: '2027-01-05', ...o }, 't')
  mk({ kind: 'ingreso', status: 'cobrado', amount: '600', concept: 'Primer pago', invoiceRef: 'F1' })
  mk({ kind: 'ingreso', status: 'previsto', amount: '400', concept: 'Segundo pago' })
  mk({ kind: 'gasto', status: 'pagado', amount: '300', concept: 'Anuncios', category: 'publicidad' })
  mk({ kind: 'gasto', status: 'previsto', amount: '150', concept: 'Anuncios mes 2', category: 'publicidad' })
  const g = agent.getProject(p.id)
  assert.equal(g.totals.resultCash, 30000)
  assert.equal(g.totals.marginCashPct, 50)
  assert.equal(g.totals.resultForecast, 55000)
  assert.equal(g.budget.costUsedPct, 75)
  assert.equal(g.budget.costDeviation, 5000)
  assert.equal(g.budget.toInvoice, 40000)
  assert.ok(agent.alerts().some((a) => a.kind === 'riesgo_sobrecoste' && a.ref === p.id))
  assert.throws(() => agent.updateProject(p.id, { budgetCost: '500' }, 't'), err(400, /motivo/))
  assert.equal(agent.updateProject(p.id, { budgetCost: '500', reason: 'Ampliación aprobada' }, 't').budget.costDeviation, -5000)
})

test('duplicados: aviso al crear, descarte por una persona y CSV que omite filas idénticas', () => {
  const { agent } = makeAgent({ now: clock() })
  agent.createMovement({ kind: 'gasto', status: 'pagado', amount: '19', date: '2027-01-02', counterparty: 'Hosting SL', concept: 'Plan mensual' }, 't')
  const b = agent.createMovement({ kind: 'gasto', status: 'pagado', amount: '19', date: '2027-01-03', counterparty: 'HOSTING S.L.', concept: 'Plan' }, 't')
  assert.equal(b.possibleDuplicates.length, 1)
  assert.equal(agent.duplicates().length, 1)
  agent.dismissDuplicate({ pair: agent.duplicates()[0].key, reason: 'Dos dominios distintos' }, 'ana')
  assert.equal(agent.duplicates().length, 0)
  const csv = 'fecha;tipo;estado;importe;iva;concepto;contraparte;categoria;factura\n2027-01-02;gasto;pagado;19;;Plan mensual;Hosting SL;;\n2027-01-08;ingreso;cobrado;1.500,00;21;Web nueva;Cliente SA;servicio;F-7\n2027-01-09;gasto;pagado;abc;;Mal;;;\n2027-01-10;gasto;previsto;30;;Licencia;;herramientas;\n'
  const r = agent.importMovementsCsv(csv, 't')
  assert.equal(r.rows, 4)
  assert.equal(r.created, 2)
  assert.equal(r.skippedExact, 1)
  assert.equal(r.errors.length, 1)
  assert.equal(r.errors[0].line, 4)
  assert.ok(agent.statusEvents().some((e) => e.task_id === r.jobId && e.status === 'completado' && e.progress === 100))
})

test('IA: envíos sin contar dos veces, sincronización por diferencias, sustitución por factura real', async () => {
  let cost = 2.5
  let calls = 10
  const fetchImpl = fakeFetch((url) => (url.endsWith('/v1/models') ? { json: { usage: [{ model_id: 'claude-haiku-5-5', role: 'redaccion', calls, cost_usd: cost }] } } : { status: 404 }))
  const now = clock()
  const { agent } = makeAgent({ now, fetchImpl, env: { MODEL_USAGE_SOURCES: 'pf-marketing=http://mk.local', USD_EUR_RATE: '0,90' } })
  assert.equal(agent.addAiUsage([{ agent: 'pf-quality', model: 'claude-sonnet-5-5', date: '2027-01-03', costUsd: 1.2, ref: 'r1' }], 't').created, 1)
  const again = agent.addAiUsage([{ agent: 'pf-quality', model: 'claude-sonnet-5-5', date: '2027-01-03', costUsd: 1.2, ref: 'r1' }, { agent: 'x', model: 'y', date: 'mal', costUsd: 1, ref: 'r2' }], 't')
  assert.equal(again.duplicates, 1)
  assert.equal(again.errors.length, 1)
  const s1 = await agent.syncModelUsage('t')
  assert.equal(s1.created, 1)
  assert.equal(agent.listAiUsage({ agent: 'pf-marketing' })[0].baseline, true)
  assert.equal((await agent.syncModelUsage('t')).created, 0) // sin cambios: nada nuevo
  cost = 3.75
  calls = 15
  await agent.syncModelUsage('t')
  const mk = agent.listAiUsage({ agent: 'pf-marketing' })
  assert.equal(mk.length, 2)
  assert.equal(mk[0].micros, 1_250_000) // solo la diferencia
  assert.equal(mk[0].calls, 5)
  cost = 1 // contador reiniciado: no resta ni duplica
  await agent.syncModelUsage('t')
  assert.equal(agent.listAiUsage({ agent: 'pf-marketing' }).length, 2)
  // Estimación de enero: (1,2 + 3,75) USD × 0,90 = 4,455 € → 4,46 €
  assert.equal(agent.summary().current.expense.iaEstimada, 446)
  agent.createMovement({ kind: 'gasto', status: 'pagado', amount: '5,10', date: '2027-01-14', category: 'ia', counterparty: 'Anthropic', concept: 'Factura API enero', coversMonth: '2027-01' }, 't')
  const s = agent.summary()
  assert.equal(s.current.expense.iaEstimada, null) // sustituida por la factura real
  assert.equal(s.current.expense.pagado, 510)
  assert.ok(agent.aiSummary().estimates.every((e) => e.superseded))
})

test('sin tipo de cambio, la IA estimada no se suma en euros', () => {
  const { agent } = makeAgent({ now: clock() })
  agent.addAiUsage([{ agent: 'a', model: 'gpt-x', date: '2027-01-03', costUsd: 10, ref: 'r' }], 't')
  const s = agent.summary()
  assert.equal(s.current.expense.iaEstimada, null)
  assert.equal(s.aiMonth.usdMicros, 10_000_000)
  assert.ok(agent.buildReport({}).missing.some((m) => /tipo de cambio/.test(m)))
})

test('cierre de mes con clave: bloquea cambios; reabrir exige motivo', () => {
  const now = clock()
  const { agent } = makeAgent({ now })
  const m = agent.createMovement({ kind: 'gasto', status: 'pagado', amount: '10', date: '2026-12-10', concept: 'Diciembre' }, 't')
  assert.throws(() => agent.closeMonth({ month: '2026-12', passphrase: PASS }), err(409, /responsable/))
  agent.setAuthorizer('Ana', PASS)
  assert.throws(() => agent.closeMonth({ month: '2027-01', passphrase: PASS }), err(409, /terminados/))
  assert.throws(() => agent.closeMonth({ month: '2026-12', passphrase: 'mala-clave-0' }), err(403))
  assert.equal(agent.closeMonth({ month: '2026-12', passphrase: PASS }).closedBy, 'Ana')
  assert.throws(() => agent.updateMovement(m.id, { concept: 'Cambio' }), err(409, /cerrado/))
  assert.throws(() => agent.createMovement({ kind: 'gasto', amount: '1', date: '2026-12-20', status: 'pagado', concept: 'Tarde' }), err(409, /cerrado/))
  assert.throws(() => agent.voidMovement(m.id, { reason: 'x' }), err(409, /cerrado/))
  const n = agent.createMovement({ kind: 'gasto', status: 'previsto', amount: '5', date: '2027-01-02', concept: 'Enero' }, 't')
  assert.throws(() => agent.updateMovement(n.id, { date: '2026-12-31' }), err(409, /nueva fecha/))
  assert.throws(() => agent.reopenMonth({ month: '2026-12', passphrase: PASS }), err(400, /motivo/))
  agent.reopenMonth({ month: '2026-12', passphrase: PASS, reason: 'Factura recibida tarde' })
  assert.equal(agent.updateMovement(m.id, { concept: 'Diciembre corregido' }).concept, 'Diciembre corregido')
  // 5 claves erróneas bloquean 15 minutos
  for (let i = 0; i < 5; i++) assert.throws(() => agent.verifyAuthorizer('incorrecta-xx'), err(403))
  assert.throws(() => agent.verifyAuthorizer(PASS), err(429))
  now.add(1 / 48)
  assert.equal(agent.verifyAuthorizer(PASS), 'Ana')
})

test('informes: hechos/previsiones/estimaciones separados, trazabilidad, huella y revisión humana', () => {
  const { agent } = makeAgent({ now: clock() })
  const p = agent.createProject({ name: 'Proyecto R' }, 't')
  const a = agent.createMovement({ kind: 'ingreso', status: 'cobrado', amount: '500', projectId: p.id, concept: 'Cobro', invoiceRef: 'F1' }, 't')
  agent.createMovement({ kind: 'ingreso', status: 'facturado', amount: '200', projectId: p.id, concept: 'Sin número' }, 't')
  const r = agent.generateReport({ projectId: p.id }, 'jarvis')
  assert.equal(r.status, 'pendiente_revision')
  assert.equal(r.intact, true)
  assert.equal(r.content.facts.cobrado, 50000)
  assert.equal(r.content.facts.pendingCollection, 20000)
  assert.deepEqual(r.content.calculation.trace.cobrado, [a.id])
  assert.ok(r.content.missing.some((m) => /sin número de factura/.test(m)))
  assert.ok(r.content.missing.some((m) => /sin presupuesto de coste/.test(m)))
  assert.match(agent.reportText(r.id), /HECHOS[\s\S]*PREVISIONES[\s\S]*ESTIMACIONES[\s\S]*No es contabilidad oficial/)
  assert.throws(() => agent.reviewReport(r.id, { passphrase: PASS }), err(409, /responsable/))
  agent.setAuthorizer('Ana', PASS)
  assert.throws(() => agent.reviewReport(r.id, { passphrase: PASS, approve: false }), err(400, /corregir/))
  const done = agent.reviewReport(r.id, { passphrase: PASS, note: 'Cuadra con el banco' })
  assert.equal(done.status, 'revisado')
  assert.equal(done.reviewedBy, 'Ana')
  assert.throws(() => agent.reviewReport(r.id, { passphrase: PASS }), err(409))
  assert.ok(agent.statusEvents().some((e) => e.task_id === r.id && e.status === 'esperando_revision'))
  assert.equal(agent.buildReport({ period: '2030-01' }).facts.cobrado, null)
  assert.ok(agent.buildReport({ period: '2030-01' }).missing.some((m) => /No hay movimientos/.test(m)))
})

test('adaptadores: PF PROJECT MANAGER y PF COMMERCE (lectura, sin duplicar) y aviso a JARVIS', async () => {
  const fetchImpl = fakeFetch((url, init) => {
    if (url === 'http://pm.local/v1/projects') return { json: { items: [{ id: 'prj_pm1', title: 'Web Lirio', client: 'Floristería Lirio', budgetEur: 700, startDate: '2027-01-02', deadline: '2027-02-28', costs: { estimatedEur: 650, actualEur: 120 } }] } }
    if (url === 'http://co.local/v1/opportunities?status=ganado') return { json: { items: [{ id: 'opp_1', name: 'Bar Central', sector: 'hosteleria', municipality: 'Getafe' }] } }
    if (url === 'http://jv.local/v1/agent-results' && init.method === 'POST') return { json: { ok: true } }
    return { status: 404 }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl, env: { PM_URL: 'http://pm.local', COMMERCE_URL: 'http://co.local', JARVIS_URL: 'http://jv.local' } })
  const r1 = await agent.importFromPm('t')
  assert.equal(r1.created, 1)
  assert.equal((await agent.importFromPm('t')).updated, 1)
  const p = agent.listProjects()[0]
  assert.equal(p.budgetCostCents, 70000)
  assert.equal(p.pmRef.actualCostEur, 120)
  assert.equal(p.totals.expense.pagado, null) // el coste de PM es referencia: no se suma
  assert.equal(agent.listClients().find((c) => c.name === 'Floristería Lirio').source, 'pf-project-manager')
  assert.equal((await agent.importFromCommerce('t')).created, 1)
  assert.equal((await agent.importFromCommerce('t')).existing, 1)
  agent.generateReport({}, 't')
  await agent.idle()
  const sent = fetchImpl.calls.find((c) => c.url.endsWith('/v1/agent-results'))
  assert.equal(sent.body.agent_id, 'pf-finance')
  assert.equal(sent.body.type, 'finance_report')
  const { agent: off } = makeAgent({ now: clock() })
  await assert.rejects(off.importFromPm('t'), err(409, /PM_URL/))
  await assert.rejects(off.syncModelUsage('t'), err(409, /MODEL_USAGE_SOURCES/))
})

test('demo FICTICIA: identificada, idempotente y con los casos de prueba', () => {
  const { agent } = makeAgent({ now: clock(), env: { USD_EUR_RATE: '0,92' } })
  assert.equal(agent.loadDemo(loadDemo).loaded, true)
  assert.equal(agent.loadDemo(loadDemo).loaded, false)
  assert.ok(agent.listClients().every((c) => c.example && c.name.startsWith('[DEMO]')))
  assert.ok(agent.movements().every((m) => m.example))
  const kinds = agent.alerts().map((a) => a.kind)
  for (const k of ['cobro_vencido', 'riesgo_sobrecoste', 'presupuesto_categoria']) assert.ok(kinds.includes(k), k)
  assert.equal(agent.duplicates().length, 1)
  assert.ok(agent.aiSummary().estimates.some((e) => e.superseded))
  assert.equal(agent.summary().total.resultCash, 91660)
})

test('marcar como cobrada una factura antigua usa la fecha de hoy, no la de la factura', () => {
  const { agent } = makeAgent({ now: clock() })
  const m = agent.createMovement({ kind: 'ingreso', status: 'facturado', amount: '500', date: '2026-10-05', concept: 'Web cliente', invoiceRef: 'F-1' })
  assert.equal(agent.updateMovement(m.id, { status: 'cobrado' }).paidDate, '2027-01-15')
  assert.equal(agent.getMovement(m.id).month, '2027-01')
  assert.equal(agent.updateMovement(m.id, { notes: 'x', concept: 'Web cliente final' }).paidDate, '2027-01-15')
})

test('importar 5000 filas no bloquea el servicio y avisa de los duplicados', () => {
  const { agent } = makeAgent({ now: clock() })
  const rows = Array.from({ length: 4999 }, (_, i) => `2026-0${1 + (i % 9)}-1${i % 10};gasto;pagado;${10 + i},00;Gasto ${i};Proveedor ${i % 50}`)
  rows.push('2026-01-11;gasto;pagado;10,00;Otro concepto;Proveedor 0')
  const t0 = Date.now()
  const r = agent.importMovementsCsv(`fecha;tipo;estado;importe;concepto;contraparte\n${rows.join('\n')}`)
  assert.equal(r.created, 5000)
  assert.equal(r.possibleDuplicates, 1)
  assert.ok(Date.now() - t0 < 15_000, `${Date.now() - t0} ms`)
})

test('reinicio: una importación cortada queda en error, pero abrir la base desde la consola no toca nada', () => {
  const { agent, db, config } = makeAgent()
  const job = agent.startJob('importacion_csv', 'test')
  const other = new agent.constructor({ db, config, integrations: agent.integrations })
  const status = () => db.prepare('select status from jobs where id = ?').get(job.id).status
  assert.equal(status(), 'en_curso')
  other.recoverInterrupted()
  assert.equal(status(), 'error')
})
