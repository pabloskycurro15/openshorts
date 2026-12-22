import test from 'node:test'
import assert from 'node:assert/strict'
import { BriefError, analyzeBriefing } from '../src/briefing.js'
import { BRIEF } from './helpers.js'

const today = '2027-01-04'

test('briefing completo: objetivo, sector, zona, canales, presupuesto, periodo, objetivos y servicios', () => {
  const a = analyzeBriefing(BRIEF, { today })
  assert.deepEqual(a.objectives, ['reservas'])
  assert.equal(a.sector, 'peluqueria')
  assert.equal(a.location, 'Getafe')
  assert.deepEqual(a.channelsRequested, ['instagram', 'google_ads'])
  assert.deepEqual(a.budget, { amount: 300, monthly: false, text: a.budget.text })
  assert.deepEqual([a.period.start, a.period.end], ['2027-01-04', '2027-02-14'])
  assert.deepEqual(a.targets.map((t) => [t.metric, t.value]), [['reservas', 40]])
  assert.deepEqual(a.services, ['corte', 'color', 'mechas'])
  assert.equal(a.audience.ages, '25–45 años')
  assert.ok(a.facts.some((f) => f.text === 'Objetivo: 40 reservas' && f.source === 'deducido del briefing'))
  assert.ok(!a.questions.some((q) => /objetivo principal/.test(q)))
})

test('lo que falta se convierte en preguntas; no se inventa', () => {
  const a = analyzeBriefing('Queremos mejorar las redes sociales de nuestro negocio.', { today })
  assert.deepEqual(a.objectives, ['reconocimiento'])
  assert.match(a.objectivesSource, /hipótesis/)
  assert.equal(a.budget, null)
  assert.equal(a.period, null)
  assert.equal(a.location, null)
  assert.deepEqual(a.targets, [])
  for (const re of [/objetivo principal/, /objetivo numérico/, /cliente ideal/, /zona/, /presupuesto/, /fechas/, /servicios/]) assert.ok(a.questions.some((q) => re.test(q)), re)
})

test('fechas y presupuestos en otros formatos; mes del año siguiente', () => {
  const a = analyzeBriefing('Campaña del 01/03/2027 al 31/03/2027 para vender más en la tienda online. Presupuesto mensual de 1.200,50 euros al mes.', { today })
  assert.deepEqual([a.period.start, a.period.end], ['2027-03-01', '2027-03-31'])
  assert.equal(a.budget.amount, 1200.5)
  assert.equal(a.budget.monthly, true)
  assert.equal(analyzeBriefing('Queremos dar a conocer la marca en enero en redes sociales.', { today: '2027-02-10' }).period.start, '2028-01-01')
})

test('entradas no válidas', () => {
  assert.throws(() => analyzeBriefing('corto', { today }), BriefError)
  assert.throws(() => analyzeBriefing('x'.repeat(12001), { today }), BriefError)
})
