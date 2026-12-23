import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBrand } from '../src/brand.js'
import { SIZES, creative, fit, sizeFor, width, wrap } from '../src/creative.js'
import { def } from '../src/def.js'
import { fakeAgents, run, setup } from './helpers.js'

const biz = { name: 'Panadería <Ñ>', sector: 'panadería', city: 'Villa' }

test('guía de estilo: archivos, contraste y color del cliente conservado', async () => {
  const { agent } = setup(def)
  const { work, task } = await run(agent, { type: 'identidad', input: { business: biz, color: '#FFE000', style: 'elegante' } })
  assert.equal(task.status, 'completado', task.error)
  assert.deepEqual(Object.keys(work.output.files), ['guia.html', 'tokens.css', 'tokens.json'])
  assert.equal(work.output.tests.failed, 0)
  assert.equal(work.output.data.tokens.colors.brand, '#ffe000')
  assert.notEqual(work.output.data.tokens.colors.primary, '#ffe000')
  assert.match(work.output.data.notes.join(), /no se lee bien/)
  assert.doesNotMatch(work.output.files['guia.html'], /<Ñ>/)
})

test('maqueta: lo que falta queda marcado y los enlaces existen', async () => {
  const { agent } = setup(def)
  const { work } = await run(agent, { type: 'maqueta', input: { business: biz, sections: ['servicios', 'servicios', 'horario'] } })
  const h = work.output.files['index.html']
  assert.match(work.output.warnings.join(), /titular principal/)
  assert.equal((h.match(/<h1/g) ?? []).length, 1)
  const ids = new Set([...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))
  for (const [, a] of h.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(a), a)
  assert.deepEqual(work.input.sections, ['portada', 'servicios', 'horario'])
})

test('creatividades: ningún texto se sale en ningún formato', () => {
  const { tokens } = buildBrand({ style: 'moderna', theme: 'claro' }, null)
  const heads = ['Pan', 'El pan de hoy ya está en el horno y te espera', 'Electroencefalografistas otorrinolaringológicos', 'W'.repeat(60), 'Una frase larga que sigue y sigue hasta llegar al límite de lo que se admite en un titular de una pieza para redes sociales, que son 140']
  for (const size of Object.keys(SIZES)) {
    for (const headline of heads) {
      const r = creative({ tokens, business: 'Panadería de prueba con un nombre bastante largo', headline, detail: 'Un detalle que ocupa más de una línea en casi todos los formatos', cta: 'Reserva ahora', size, example: true })
      assert.ok(r.bottom <= r.limit + 1 || r.cut, `${size}: ${headline.slice(0, 20)} ${r.bottom} > ${r.limit}`)
      assert.match(r.svg, /Aquí va una foto real/)
    }
  }
  assert.ok(wrap('palabra '.repeat(20), 40, 300).every((l) => width(l, 40) <= 300))
  assert.equal(fit('x '.repeat(400), { max: 200, height: 60, from: 40, to: 20 }).cut, true)
  assert.equal(sizeFor('post', 'linkedin'), 'horizontal')
  assert.equal(sizeFor('constructor', '__proto__'), 'cuadrado')
})

test('encargo de PF MARKETING: se recoge, se diseña y se entrega', async () => {
  const calls = []
  const h = { id: 'hof_9', kind: 'creatividades', campaignTitle: 'Navidad', example: true, payload: { business: { name: 'Mi Horno', sector: 'panadería' }, items: [{ date: '2026-12-10', channel: 'instagram', format: 'reel', topic: 'Cómo hacemos el pan' }, { channel: 'google_ads', format: 'anuncio_busqueda', topic: 'Pan' }] } }
  const { agent } = setup(def, { env: { MARKETING_URL: 'http://m' }, fetchImpl: fakeAgents({ 'GET http://m/v1/handoffs?agent=pf-design&status=pendiente': { items: [h] }, 'POST http://m/v1/handoffs/hof_9/complete': {} }, calls) })
  const { items } = await agent.inbox()
  const { work, task } = await run(agent, { type: items[0].type, input: items[0].input, example: true })
  assert.equal(task.status, 'completado', task.error)
  assert.deepEqual(Object.keys(work.output.files), ['01-instagram-reel.svg'])
  assert.match(work.output.warnings.join(), /solo se hace la portada/)
  assert.match((await agent.runAction(work.id, 'entregar-marketing', {}, 'x')).detail, /1 pieza/)
  assert.equal(calls.at(-1).body.result.pieces.length, 2)
})

test('entrada no válida', () => {
  const { agent } = setup(def)
  const bad = (type, input, re) => assert.throws(() => agent.createTask({ type, input }), (e) => e.status === 400 && re.test(e.message), JSON.stringify(input))
  bad('identidad', {}, /business\.name/)
  bad('identidad', { business: { name: 'x' }, color: 'red;}' }, /hexadecimal/)
  bad('identidad', { business: { name: 'x' }, style: 'constructor' }, /style/)
  bad('maqueta', { business: { name: 'x' }, sections: ['toString'] }, /sections/)
  bad('maqueta', { business: { name: 'x', phone: 'javascript:1' } }, /teléfono/)
  bad('creatividades', { business: { name: 'x' }, items: [] }, /vacía/)
  bad('creatividades', { business: { name: 'x' }, items: [{}] }, /topic/)
})

test('un canal con nombre raro no rompe el encargo y un nombre larguísimo se avisa', async () => {
  const { agent } = setup(def)
  const { task, work } = await run(agent, { type: 'creatividades', input: { business: { name: 'Panadería y pastelería artesana de la plaza mayor de Villa Ejemplo' }, items: [{ channel: 'constructor', format: 'post', headline: 'Hola' }] } })
  assert.equal(task.status, 'completado', task.error)
  assert.equal(work.output.tests.failed, 1)
})
