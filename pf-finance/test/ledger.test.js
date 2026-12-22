import test from 'node:test'
import assert from 'node:assert/strict'
import { alerts, budgetVsActual, findDuplicates, markSupersededAi, monthOf, monthly, normName, totals } from '../src/ledger.js'
import { fmt } from '../src/money.js'

let n = 0
const mv = (o) => ({ id: `m${++n}`, kind: 'gasto', status: 'pagado', amountCents: 1000, date: '2026-11-10', category: 'otros_gastos', concept: 'x', counterparty: null, estimate: false, voided: false, ...o })

test('totales: hechos, devengado, previsión y «sin datos»', () => {
  const ms = [
    mv({ kind: 'ingreso', status: 'cobrado', amountCents: 100000 }),
    mv({ kind: 'ingreso', status: 'facturado', amountCents: 50000 }),
    mv({ kind: 'ingreso', status: 'previsto', amountCents: 30000 }),
    mv({ status: 'pagado', amountCents: 40000 }),
    mv({ status: 'previsto', amountCents: 10000 }),
    mv({ status: 'previsto', amountCents: 5000, estimate: true }),
    mv({ status: 'pagado', amountCents: 99999, voided: true }),
  ]
  const t = totals(ms, { aiEstimates: [{ eurCents: 2000, superseded: false }, { eurCents: 7000, superseded: true }, { eurCents: null }] })
  assert.equal(t.resultCash, 60000) // 1000 − 400
  assert.equal(t.resultAccrued, 110000) // 500 + 1000 − 400
  assert.equal(t.incomeAll, 180000)
  assert.equal(t.expenseAll, 57000) // 400 + 100 + 50 + 20 (IA no sustituida)
  assert.equal(t.resultForecast, 123000)
  assert.equal(t.marginCashPct, 60)
  assert.equal(t.expense.iaEstimada, 2000)
  assert.equal(t.counts.movements, 6)
  const empty = totals([])
  assert.equal(empty.resultCash, null)
  assert.equal(empty.income.cobrado, null)
  assert.equal(empty.marginCashPct, null)
  // Solo gastos pagados: el resultado en caja es negativo y real
  assert.equal(totals([mv({ amountCents: 300 })]).resultCash, -300)
})

test('presupuesto frente a real', () => {
  const t = totals([mv({ amountCents: 90000 }), mv({ status: 'previsto', amountCents: 20000 }), mv({ kind: 'ingreso', status: 'cobrado', amountCents: 150000 })])
  const b = budgetVsActual({ budgetCostCents: 100000, budgetIncomeCents: 200000 }, t)
  assert.equal(b.costUsedPct, 90)
  assert.equal(b.costForecastPct, 110)
  assert.equal(b.costDeviation, 10000)
  assert.equal(b.toInvoice, 50000)
  assert.equal(budgetVsActual({ budgetCostCents: null }, t).costUsedPct, null)
})

test('mes contable: cobros y pagos por fecha de cobro/pago; previstos por vencimiento', () => {
  assert.equal(monthOf(mv({ status: 'pagado', date: '2026-10-30', paidDate: '2026-11-02' })), '2026-11')
  assert.equal(monthOf(mv({ status: 'previsto', date: '2026-10-01', dueDate: '2026-12-05' })), '2026-12')
  assert.equal(monthOf(mv({ kind: 'ingreso', status: 'facturado', date: '2026-10-15', dueDate: '2026-11-15' })), '2026-10')
  const rows = monthly([mv({ date: '2026-10-05' }), mv({ kind: 'ingreso', status: 'cobrado', amountCents: 5000, date: '2026-12-01' })], [{ month: '2026-11', micros: 3_000_000, eurCents: null }], { from: '2026-10', to: '2026-12' })
  assert.deepEqual(rows.map((r) => r.month), ['2026-10', '2026-11', '2026-12'])
  assert.equal(rows[0].pagado, 1000)
  assert.equal(rows[1].pagado, null)
  assert.equal(rows[1].iaEstimadaUsdMicros, 3_000_000)
  assert.equal(rows[1].iaEstimadaEur, null) // sin tipo de cambio no se convierte
  assert.equal(rows[2].resultCash, 5000)
  assert.equal(monthly([], [], { from: '2026-11', to: '2027-02' }).length, 4)
})

test('duplicados: se señalan y respetan los descartes', () => {
  const a = mv({ counterparty: 'Netlify, Inc.', amountCents: 1900, date: '2026-11-01' })
  const b = mv({ counterparty: 'NETLIFY INC', amountCents: 1900, date: '2026-11-03' })
  const c = mv({ counterparty: 'Netlify', amountCents: 1900, date: '2026-11-20' })
  const d = mv({ kind: 'ingreso', status: 'facturado', counterparty: 'Cliente', invoiceRef: 'F-2026/010', amountCents: 5000 })
  const e = mv({ kind: 'ingreso', status: 'cobrado', counterparty: 'cliente', invoiceRef: 'f 2026 010', amountCents: 5000, date: '2026-12-20' })
  const dup = findDuplicates([a, b, c, d, e])
  assert.equal(dup.length, 2)
  assert.match(dup.find((x) => x.kind === 'gasto').reason, /2 día/)
  assert.match(dup.find((x) => x.kind === 'ingreso').reason, /factura/)
  assert.equal(findDuplicates([a, b], { dismissed: new Set([[a.id, b.id].sort().join('|')]) }).length, 0)
  assert.equal(findDuplicates([a, { ...b, voided: true }]).length, 0)
  assert.equal(normName('Clínica Dental, S.L.'), 'clinica dental')
})

test('IA: la estimación se sustituye por la factura real del mismo proveedor y mes', () => {
  const rows = markSupersededAi([{ provider: 'anthropic', month: '2026-11', micros: 1 }, { provider: 'anthropic', month: '2026-12', micros: 1 }, { provider: 'openai', month: '2026-11', micros: 1 }], [mv({ category: 'ia', counterparty: 'Anthropic PBC', date: '2026-11-30' }), mv({ category: 'ia', counterparty: 'OpenAI', estimate: true, status: 'previsto' })])
  assert.deepEqual(rows.map((r) => r.superseded), [true, false, false])
})

test('avisos: sobrecoste, cobro vencido, presupuestos de categoría e importes inusuales', () => {
  const p = { id: 'p1', name: 'Web demo', budgetCostCents: 50000, budgetIncomeCents: 100000, status: 'cerrado' }
  const ms = [
    mv({ projectId: 'p1', amountCents: 60000, category: 'freelance' }),
    mv({ projectId: 'p1', kind: 'ingreso', status: 'facturado', amountCents: 40000, dueDate: '2026-11-01', invoiceRef: 'F1', concept: 'Web' }),
    mv({ kind: 'ingreso', status: 'cobrado', amountCents: 1000, concept: 'Sin factura' }),
    ...[1000, 1100, 900, 1000].map((c) => mv({ category: 'herramientas', amountCents: c, date: '2026-12-02' })),
    mv({ category: 'herramientas', amountCents: 9000, date: '2026-12-03', concept: 'Licencia anual' }),
  ]
  const al = alerts({ movements: ms, projects: [p], budgets: [{ id: 'b1', scope: 'categoria', ref: 'herramientas', label: 'Herramientas', month: '2026-12', amountCents: 5000 }], today: '2026-12-22', fmt })
  const kinds = al.map((a) => a.kind)
  for (const k of ['sobrecoste', 'cobro_vencido', 'sin_factura', 'presupuesto_categoria', 'importe_inusual', 'sin_facturar']) assert.ok(kinds.includes(k), k)
  assert.equal(al[0].severity, 'alta')
  assert.match(al.find((a) => a.kind === 'sobrecoste').text, /100,00 € de más/)
})
