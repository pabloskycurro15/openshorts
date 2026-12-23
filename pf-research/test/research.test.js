import assert from 'node:assert/strict'
import test from 'node:test'
import { basisOf, extract, sentences } from '../src/extract.js'
import { decode, parsePage } from '../src/page.js'
import { def } from '../src/def.js'
import { fakeAgents, fakeWeb, publicDns, run, setup } from './helpers.js'

const page = (body, head = '') => ({ text: `<!doctype html><html><head><title>Escuela Ejemplo</title>${head}</head><body><nav>Menú curso de panadería precio enlace largo de relleno</nav>${body}</body></html>` })
const A = 'https://a.org/curso'
const B = 'https://b.org/curso'
const web = (extra = {}, calls) => fakeWeb({
  [A]: page('<p>El precio del curso de panadería es de 480 €. Contacto: ana@a.org.</p><script>El precio del curso de panadería es de 1 € en script</script>', '<meta property="article:published_time" content="2026-05-02T10:00:00Z">'),
  [B]: page('<p>El precio del curso de panadería es de 520 €.</p><p>El curso podría repetirse en otoño si hay demanda.</p>'),
  ...extra,
}, calls)
const opts = (w, more = {}) => ({ webFetch: w, lookup: publicDns, ...more })
const fast = (agent) => { agent.http.limiter.sleep = async () => {} }

test('cita literal con fuente, fecha, base y contradicciones; dice lo que falta', async () => {
  const { agent } = setup(def, opts(web()))
  fast(agent)
  const { work, task } = await run(agent, { type: 'investigacion', input: { question: '¿Cuánto cuesta el curso de panadería?', points: ['Precio del curso de panadería', 'Repetición del curso en otoño', 'Alojamiento para alumnos extranjeros'], sources: [A, B] } })
  assert.equal(task.status, 'completado', task.error)
  const d = work.output.data
  assert.ok(d.items.every((f) => f.source === A || f.source === B))
  assert.ok(d.items.some((f) => f.text === 'El precio del curso de panadería es de 480 €.' && f.date === '2026-05-02'))
  assert.equal(d.items.find((f) => /podría/.test(f.text)).basis, 'hipotesis')
  assert.equal(d.contradictions.length, 1)
  assert.deepEqual(d.gaps, ['Alojamiento para alumnos extranjeros'])
  assert.doesNotMatch(JSON.stringify(work.output), /ana@a\.org|1 € en script|Menú/)
  assert.match(work.output.markdown, /No se ha buscado en internet/)
  assert.match(work.checks.warnings.join(), /Alojamiento/)
})

test('respeta robots.txt, también tras una redirección, y no lee direcciones internas', async () => {
  const calls = []
  const w = web({ 'https://a.org/robots.txt': { type: 'text/plain', text: 'User-agent: *\nDisallow: /curso' }, 'https://c.org/x': { status: 302, location: 'https://a.org/curso' }, 'https://d.org/x': { status: 302, location: 'http://169.254.169.254/latest' }, 'https://e.org/robots.txt': { status: 500, type: 'text/plain' } }, calls)
  const { agent } = setup(def, opts(w))
  fast(agent)
  const { task } = await run(agent, { type: 'investigacion', input: { question: 'precio del curso', sources: [A, 'https://c.org/x', 'https://d.org/x', 'https://e.org/x', 'http://127.0.0.1/x', 'http://localhost/x', B] } })
  const w1 = agent.getWork(task.workId)
  assert.equal(w1.output.data.sources.length, 1)
  assert.equal(w1.output.data.notRead.length, 6)
  assert.ok(!calls.includes(A) || calls.indexOf(A) > calls.indexOf('https://c.org/x'))
  assert.ok(!calls.some((c) => c.includes('169.254') || c.includes('127.0.0.1') || c.includes('e.org/x')))
})

test('sin ninguna fuente legible da error y no inventa', async () => {
  const { agent } = setup(def, opts(fakeWeb({ [A]: 'caida' })))
  fast(agent)
  const { task } = await run(agent, { type: 'investigacion', input: { question: 'precio del curso', sources: [A] } })
  assert.equal(task.status, 'error')
  assert.match(task.error, /No se ha podido leer ninguna fuente/)
})

test('una fuente que no responde a la pregunta bloquea la aprobación', async () => {
  const { agent } = setup(def)
  const { work } = await run(agent, { type: 'investigacion', input: { question: 'horario de la biblioteca municipal', document: 'El precio del curso de panadería es de 480 euros este año.' } })
  assert.equal(work.output.data.items.length, 0)
  assert.deepEqual(work.checks.blocking, ['No hay ningún hallazgo'])
})

test('entrada: pide fuentes, valida direcciones y tipos', () => {
  const { agent } = setup(def)
  const bad = (input, re, type = 'investigacion') => assert.throws(() => agent.createTask({ type, input }), (e) => e.status === 400 && re.test(e.message), JSON.stringify(input))
  bad({ question: 'x' }, /al menos una fuente/)
  bad({ question: 'x', search: true }, /No hay buscador/)
  bad({ question: 'x', sources: ['ftp://a.org'] }, /http/)
  bad({ question: 'x', sources: ['https://u:p@a.org'] }, /usuario/)
  bad({ question: 'x', sources: [5] }, /sources\[0\]/)
  bad({ question: 'x', sources: [{ title: 'a', text: 'b', date: '2026-13-40' }] }, /AAAA/)
  bad({ question: ['x'], document: 'y' }, /texto/)
  bad({ business: { name: 'X' } }, /competidores/, 'competidores')
  bad({ business: { name: 'X' }, useCitypulse: true }, /city/, 'competidores')
  bad({ business: { name: 'X', city: 'Y', sector: 'zzz' }, useCitypulse: true }, /sector/, 'competidores')
  bad({ business: { name: 'X' }, competitors: [null] }, /competitors\[0\]/, 'competidores')
})

test('buscador opcional: usa la clave solo con el buscador, límite diario y lectura con robots', async () => {
  const seen = []
  const S = 'https://api.search.brave.com/res/v1/web/search?q=precio%20del%20curso%20de%20panader%C3%ADa&count=5&country=es&search_lang=es'
  const base = web({ [S]: { type: 'application/json', text: JSON.stringify({ web: { results: [{ url: A }, { url: 'javascript:1' }, {}] } }) } })
  const w = async (url, init) => {
    seen.push([String(url), init.headers['x-subscription-token']])
    return base(url, init)
  }
  const { agent } = setup(def, opts(w, { env: { SEARCH_PROVIDER: 'brave', SEARCH_API_KEY: 'clave', SEARCH_DAILY_LIMIT: '1' } }))
  fast(agent)
  const a = await run(agent, { type: 'investigacion', input: { question: 'precio del curso de panadería', search: true } })
  assert.equal(a.task.status, 'completado', a.task.error)
  assert.equal(a.work.output.data.searched.found, 1)
  assert.ok(seen.every(([u, k]) => (k === 'clave') === u.startsWith('https://api.search.brave.com/')))
  const b = await run(agent, { type: 'investigacion', input: { question: 'precio del curso de panadería', search: true, sources: [B] } })
  assert.match(b.work.checks.warnings.join(), /límite diario/)
})

test('competidores: señales de la web, CITYPULSE como hipótesis y entrega a PF MARKETING', async () => {
  const calls = []
  const hand = { id: 'hof_1', kind: 'investigacion_competidores', campaignTitle: 'C', example: false, payload: { request: 'r', business: { name: 'Mi Horno', city: 'Villa', sector: 'Panadería' } } }
  const fetchImpl = fakeAgents({
    'GET http://m/v1/handoffs?agent=research-agent&status=pendiente': { items: [hand] },
    'POST http://m/v1/handoffs/hof_1/complete': { ok: true },
    'GET http://c/v1/prospects?limit=100&cities=villa&offset=0&need=pedidos': { data: { items: [{ category: 'bakery', name: 'MI HORNO', ref: 'est:1' }, { category: 'bakery', name: 'Horno Dos', ref: 'est:2', sector: 'retail_food', web: { status: 'listed', url: 'https://dos.org/' } }] } },
  }, calls)
  const w = fakeWeb({ 'https://dos.org/': page('<h1>Horno Dos</h1><a href="https://www.instagram.com/dos">ig</a><p>Reserva online tu tarta, llama al 612 345 678</p>') })
  const { agent } = setup(def, opts(w, { fetchImpl, env: { MARKETING_URL: 'http://m', CITYPULSE_API_URL: 'http://c' } }))
  fast(agent)
  const inbox = await agent.inbox()
  assert.equal(inbox.items[0].input.business.name, 'Mi Horno')
  const { work, task } = await run(agent, { type: 'competidores', input: { ...inbox.items[0].input, useCitypulse: true } })
  assert.equal(task.status, 'completado', task.error)
  const [c] = work.output.data.items
  assert.equal(work.output.data.items.length, 1)
  assert.ok(c.findings.some((f) => f.type === 'hipótesis'))
  assert.ok(c.findings.some((f) => f.text === 'Enlaza a redes: instagram'))
  assert.doesNotMatch(JSON.stringify(work.output), /612 345 678/)
  assert.match((await agent.runAction(work.id, 'entregar-marketing', {}, 'x')).detail, /1 competidor/)
  assert.equal(calls.at(-1).body.result.competitors[0].name, 'Horno Dos')
  const demo = await run(agent, { type: 'competidores', input: { ...inbox.items[0].input, competitors: [{ category: 'bakery', name: 'Z', website: 'dos.org' }] }, example: true })
  await assert.rejects(agent.runAction(demo.work.id, 'entregar-marketing', {}, 'x'), /ficticios/)
})

test('piezas: entidades, frases, base y páginas raras', () => {
  assert.equal(decode('caf&eacute; &#8364; &#x1F600; &nada; &#99999999; &constructor;'), 'café € 😀 &nada; &#99999999; &constructor;')
  assert.equal(sentences('La Sra. García abrió el horno en la calle Mayor. Vende pan de centeno todos los días.').length, 2)
  assert.equal(basisOf('Se estima que habrá 40 plazas'), 'estimacion')
  assert.equal(basisOf('Hay 40 plazas'), 'hecho')
  for (const h of ['', '<', '<p', '<title>', '<html><head><title>x', '<meta name="description" content=>']) assert.ok(parsePage(h))
  const t = Date.now()
  parsePage('<p>'.repeat(200_000))
  parsePage('<script>'.repeat(50_000))
  parsePage('<!--'.repeat(50_000))
  assert.ok(Date.now() - t < 3000, `tarda ${Date.now() - t} ms`)
  assert.equal(extract(['de la y'], [{ id: 1, ref: 'r', blocks: ['Una frase cualquiera que tiene bastantes palabras.'], origin: 'x' }]).findings.length, 0)
})

test('si la web de un competidor no se puede leer, se dice y el resto sigue', async () => {
  const { agent } = setup(def, { fetchImpl: async () => new Response('no', { status: 500 }) })
  const { task } = await run(agent, { type: 'competidores', input: { business: { name: 'A' }, competitors: [{ name: 'B', website: 'https://b.example' }] } })
  assert.equal(task.status, 'completado', task.error)
  assert.throws(() => agent.createTask({ type: 'investigacion', input: { question: 'q', sources: [{ title: 't', text: 'x', date: '2026-02-31' }] } }), /AAAA-MM-DD/)
})
