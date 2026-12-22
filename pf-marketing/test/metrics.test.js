import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, derive, parseMetricsCsv, totals } from '../src/metrics.js'

const rows = [
  { metric: 'impresiones', value: 10000 }, { metric: 'clics', value: 200 }, { metric: 'gasto', value: 100 }, { metric: 'conversiones', value: 10 }, { metric: 'reservas', value: 12 }, { metric: 'ingresos', value: 450 },
]

test('derivados solo con los dos datos', () => {
  const d = derive(totals(rows))
  assert.deepEqual(d, { ctr: 2, cpc: 0.5, cpa: 10, conversion_rate: 5, roas: 4.5 })
  assert.deepEqual(derive({ clics: 5 }), {})
})

test('comparación con objetivos: cumplido, en camino, por debajo, sin objetivo y sin datos', () => {
  const kpis = [
    { key: 'reservas', label: 'Reservas', target: 40 }, { key: 'cpa', label: 'Coste', target: 8 }, { key: 'ctr', label: 'CTR', target: 1.5 },
    { key: 'conversion_rate', label: 'Conv', target: null }, { key: 'leads', label: 'Leads', target: 10 },
  ]
  const byKey = Object.fromEntries(compare(kpis, rows, { start: '2027-01-01', end: '2027-01-30', today: '2027-01-15' }).map((k) => [k.key, k]))
  assert.equal(byKey.reservas.status, 'por_debajo')
  assert.equal(byKey.reservas.projection, 24)
  assert.match(byKey.reservas.projectionType, /estimación/)
  assert.equal(byKey.cpa.status, 'por_debajo')
  assert.equal(byKey.ctr.status, 'cumplido')
  assert.equal(byKey.conversion_rate.status, 'sin_objetivo')
  assert.equal(byKey.leads.status, 'sin_datos')
  assert.equal(byKey.leads.actual, null)
  const early = compare([{ key: 'reservas', target: 40 }], [{ metric: 'reservas', value: 8 }], { start: '2027-01-01', end: '2027-01-30', today: '2027-01-06' })[0]
  assert.equal(early.status, 'en_camino')
})

test('importación CSV con ; o , y validación de filas', () => {
  const ok = parseMetricsCsv('\uFEFFfecha;canal;metrica;valor;fuente\n2027-01-05;meta_ads;clicks;12,5;Meta\n2027-01-05;;reservas;3;\n')
  assert.deepEqual(ok.errors, [])
  assert.deepEqual(ok.items.map((i) => [i.metric, i.value, i.channel]), [['clics', 12.5, 'meta_ads'], ['reservas', 3, 'general']])
  const bad = parseMetricsCsv('date,metric,value\n05/01/2027,clics,1\n2027-01-05,likes,2\n2027-01-05,clics,-1\n')
  assert.equal(bad.errors.length, 3)
  assert.match(parseMetricsCsv('a;b\n1;2').errors[0], /Faltan columnas/)
})
