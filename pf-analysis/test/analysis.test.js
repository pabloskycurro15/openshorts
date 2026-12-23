import assert from 'node:assert/strict'
import test from 'node:test'
import { def } from '../src/def.js'
import { correlation, describe, outliers, quantile } from '../src/stats.js'
import { fromCsv, numberFormat, parseDate, parseNumber, profile } from '../src/table.js'
import { fakeAgents, run, setup } from './helpers.js'

const src = { label: 'Caja', date: '2026-11-30' }
const go = (input, more = {}, opts = {}) => run(setup(def, opts).agent, { type: 'analisis', input: { question: '¿Cuánto importe hay por servicio?', source: src, ...input }, ...more })

test('totales, grupos y evolución exactos', async () => {
  const { work, task } = await go({ csv: 'fecha;servicio;importe\n05/01/2026;Web;1.200,50\n20/01/2026;SEO;300\n10/02/2026;Web;1.000,10\n11/02/2026;SEO;\n' })
  assert.equal(task.status, 'completado', task.error)
  const d = work.output.data
  assert.equal(d.medidas[0].sum, 2500.6)
  assert.equal(d.medidas[0].n, 3)
  assert.deepEqual(d.grupos[0].groups.map((g) => [g.label, g.value, g.pct]), [['Web', 2200.6, 88], ['SEO', 300, 12]])
  assert.deepEqual(d.series[0].points.map((p) => p.value), [1500.5, 1000.1])
  assert.ok(d.hallazgos.some((f) => /−500,4 €, −33,35 %/.test(f.text)), JSON.stringify(d.hallazgos))
  assert.match(d.limites.join(), /Faltan valores: importe \(1 de 4\)/)
  assert.ok(Object.keys(work.output.files).includes('grafico-1.svg'))
})

test('no mezcla ingresos con gastos al leer PF FINANCE, y quita anulados y ficticios', async () => {
  const csv = 'fecha;tipo;estado;total;categoria;anulado;ficticio\n2026-10-01;ingreso;cobrado;1000,00;web;no;no\n2026-10-02;gasto;pagado;200,00;software;no;no\n2026-10-03;gasto;pagado;999,00;error;sí;no\n2026-11-03;ingreso;cobrado;500,00;web;no;sí\n2026-11-05;ingreso;cobrado;300,00;web;no;no\n'
  const fetchImpl = fakeAgents({ 'GET http://f/v1/export/movements.csv': csv })
  const { work, task } = await go({ dataset: 'pf-finance/movimientos', source: undefined }, {}, { env: { FINANCE_URL: 'http://f' }, fetchImpl })
  assert.equal(task.status, 'completado', task.error)
  const m = Object.fromEntries(work.output.data.medidas.map((x) => [x.segment, x.sum]))
  assert.deepEqual(m, { 'ingreso · cobrado': 1300, 'gasto · pagado': 200 })
  assert.match(work.output.data.limites.join(), /anulado = sí/)
  assert.match(work.output.data.limites.join(), /FICTICIAS/)
})

test('sin datos o solo ficticios: lo dice', async () => {
  const mk = (csv, ex) => go({ dataset: 'pf-marketing/metricas' }, { example: ex }, { env: { MARKETING_URL: 'http://m' }, fetchImpl: fakeAgents({ 'GET http://m/v1/export/metrics.csv': csv }) })
  assert.match((await mk('campana;fecha;canal;metrica;valor;fuente;ficticio\n')).task.error, /no hay datos/)
  const demo = 'campana;fecha;canal;metrica;valor;fuente;ficticio\nA;2026-10-01;instagram;alcance;100;x;sí\nA;2026-10-02;instagram;clics;5;x;sí\n'
  assert.match((await mk(demo)).task.error, /FICTICIOS/)
  assert.equal((await mk(demo, true)).work.output.data.medidas.length, 2)
  assert.match((await go({ dataset: 'pf-commerce/oportunidades' })).task.error, /COMMERCE_URL/)
})

test('datos personales fuera; el mes en curso no se compara; tendencia y relación con cautela', async () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, '0')}-10`, ventas: 100 + i * 10, visitas: 50 + i * 5, correo: `a${i}@x.es` })).concat({ mes: '2026-12-01', ventas: 1, visitas: 1, correo: 'z@x.es' })
  const { work } = await go({ rows, question: '¿Cómo van las ventas?' })
  const text = work.output.data.hallazgos.map((f) => `${f.basis}: ${f.text}`).join('\n')
  assert.match(text, /diciembre de 2026 todavía no ha terminado/)
  assert.match(text, /noviembre de 2026 200/)
  assert.match(text, /estimacion: .*tiende a subir/)
  assert.match(text, /hipotesis: .*No demuestra/)
  assert.doesNotMatch(JSON.stringify(work.output), /@x\.es/)
})

test('envío a PF REPORTS con el formato que valida ese agente', async () => {
  const { parseResult } = await import('../../pf-reports/src/results.js')
  let got
  const { agent } = setup(def, { env: { REPORTS_URL: 'http://r' }, fetchImpl: fakeAgents({ 'POST http://r/v1/results': (b) => { got = b; return [201, { id: 'res_1' }] } }) })
  const { work } = await run(agent, { type: 'analisis', input: def.types.analisis.sample, example: true })
  assert.match((await agent.runAction(work.id, 'enviar-reports', {}, 'x')).detail, /res_1/)
  const r = parseResult(got, { now: '2026-12-01T10:00:00Z' })
  assert.equal(r.example, true)
  assert.ok(r.facts.length && r.tables.length && r.series.length && r.items.length)
})

test('números: formatos español e inglés, ambiguos y no válidos', () => {
  for (const [v, d, n] of [['1.234,56 €', ',', 1234.56], ['-12,5%', ',', -12.5], ['1,234.56', '.', 1234.56], ['0,5', ',', 0.5], ['1.234', ',', 1234], ['12.34', ',', null], ['abc', ',', null], ['1,2,3', ',', null], ['', ',', null], ['3-4', ',', null], ['1 234,5', ',', 1234.5]]) assert.equal(parseNumber(v, d), n, v)
  assert.equal(numberFormat(['1.5', '2.25']).decimal, '.')
  assert.equal(numberFormat(['1.234', '5.678']).ambiguous, true)
  assert.equal(parseDate('31/02/2026'), null)
  assert.equal(parseDate('1/3/2026'), '2026-03-01')
  assert.equal(parseDate('2026-03-01T10:00:00Z'), '2026-03-01')
  const c = profile(fromCsv('id,nota,activo\n1,5,sí\n2,7,no\n3,9,sí\n4,1,no\n5,4,sí\n6,6,no'))
  assert.deepEqual(c.map((x) => x.kind), ['identificador', 'numero', 'categoria'])
  assert.equal(c[1].additive, false)
})

test('estadística contra valores conocidos', () => {
  const d = describe([2, 4, 4, 4, 5, 5, 7, 9])
  assert.equal(d.mean, 5)
  assert.equal(d.sd, 2.13809)
  assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75)
  assert.equal(correlation([1, 2, 3], [2, 4, 6]).toFixed(6), '1.000000')
  assert.equal(correlation([1, 1, 1], [2, 4, 6]), null)
  const p = [1, 2, 3, 4, 5, 6, 7, 8, 100].map((value, i) => ({ i, value }))
  assert.deepEqual(outliers(p, describe(p.map((x) => x.value))).map((x) => x.value), [100])
  assert.equal(describe([0.1, 0.2, 0.3]).sum, 0.6)
})

test('entrada no válida', () => {
  const { agent } = setup(def)
  const bad = (input, re) => assert.throws(() => agent.createTask({ type: 'analisis', input: { question: 'q', source: src, ...input } }), (e) => e.status === 400 && re.test(e.message), JSON.stringify(input))
  bad({}, /una sola forma/)
  bad({ csv: 'a;b\n1;2', rows: [{ a: 1 }] }, /una sola forma/)
  bad({ csv: 'a;b' }, /cabecera/)
  bad({ csv: 'a;b\n1;2;3' }, /fila 2/)
  bad({ rows: [1] }, /rows\[0\]/)
  bad({ rows: [{}] }, /columnas/)
  bad({ csv: 'a;b\n1;2', source: {} }, /source\.label/)
  bad({ dataset: 'constructor' }, /dataset/)
})

test('columnas que no existen, celdas raras y tablas sin nada que medir', async () => {
  assert.match((await go({ csv: 'a;b\n1;2\n3;4', measures: ['zzz'] })).task.error, /no hay ninguna columna «zzz»/)
  const odd = await go({ rows: [{ __x: { a: 1 }, n: 1 }, { __x: null, n: 2 }, { __x: [1], n: 'x' }, { n: true }] })
  assert.equal(odd.task.status, 'completado', odd.task.error)
  const none = await go({ csv: 'comentario;otro\nhola que tal estamos;\nbien y tú qué tal;\nmuy bien gracias señor;' })
  assert.equal(none.task.status, 'completado', none.task.error)
  const xss = await go({ csv: 'g;v\n<img src=x>|a;1\n<img src=x>|a;2\nb;3\nb;4' })
  assert.doesNotMatch(xss.work.output.markdown, /[^\\]<img/)
})

test('un año agrupa pero no se suma, y las filas señaladas llevan su número original', async () => {
  const { agent } = setup(def)
  const rows = Array.from({ length: 12 }, (_, i) => ({ ficticio: i === 0 ? 'sí' : 'no', año: 2024 + (i % 2), importe: i === 11 ? 900 : 10 + (i % 4) }))
  const { work } = await run(agent, { type: 'analisis', input: { question: '¿Qué importe hay por año?', source: { label: 'Prueba' }, rows } })
  const d = work.output.data
  assert.deepEqual(d.medidas.map((m) => m.column), ['importe'])
  assert.ok(d.grupos.some((g) => g.by === 'año'))
  assert.deepEqual(d.medidas[0].outliers.map((o) => o.row), [12])
})
