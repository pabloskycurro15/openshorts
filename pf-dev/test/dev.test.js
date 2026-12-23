import assert from 'node:assert/strict'
import test from 'node:test'
import { checkSite, toTests } from '../src/check.js'
import { def } from '../src/def.js'
import { PASS, fakeAgents, run, setup } from './helpers.js'

const full = { ...def.types.web.sample, legal: { holder: 'Ana Ejemplo', nif: '12345678Z', address: 'Calle Inventada 1', email: 'legal@panaderia.example' } }
const failing = (files) => toTests(checkSite(files)).failures.map((f) => f.name)

test('web completa: sin fallos, sin huecos y se puede aprobar', async () => {
  const { agent } = setup(def)
  const { work, task } = await run(agent, { type: 'web', input: full })
  assert.equal(task.status, 'completado', task.error)
  assert.deepEqual(work.output.tests.failures, [])
  assert.ok(work.output.tests.passed > 90)
  assert.deepEqual(work.checks.blocking, [])
  const f = work.output.files
  for (const n of ['index.html', 'servicios.html', 'nosotros.html', 'contacto.html', 'aviso-legal.html', 'privacidad.html', 'cookies.html', '404.html', 'styles.css', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest', 'sw.js', 'app.js', 'icon.svg']) assert.ok(f[n], n)
  assert.match(f['sitemap.xml'], /https:\/\/panaderia\.example\/contacto\.html/)
  assert.doesNotMatch(f['sitemap.xml'], /404/)
  assert.equal(agent.approve(work.id, { version: 1, passphrase: PASS, acknowledgeWarnings: true }).status, 'aprobado')
})

test('lo que falta se marca y bloquea la aprobación; completarlo crea otra versión', async () => {
  const { agent } = setup(def)
  const { work } = await run(agent, { type: 'web', input: { business: { name: 'X' } } })
  assert.match(work.checks.blocking.join(), /NIF/)
  assert.match(work.checks.blocking.join(), /titular principal/)
  assert.deepEqual(work.output.tests.failures, [])
  assert.throws(() => agent.approve(work.id, { version: 1, passphrase: PASS, acknowledgeWarnings: true }), /Faltan datos/)
  const v2 = await run(agent, { workId: work.id, input: full })
  assert.equal(v2.work.version, 2)
  assert.deepEqual(v2.work.checks.blocking, [])
})

test('todo texto del cliente se escapa', async () => {
  const { agent } = setup(def)
  const x = '"><script>alert(1)</script>'
  const { work } = await run(agent, { type: 'web', input: { ...full, headline: x, intro: x, about: x, cta: x, business: { ...full.business, name: x, city: x, address: x, hours: [x] }, services: [{ name: x, description: x, price: x }], legal: { ...full.legal, holder: x, address: x, registry: x } } })
  for (const [n, h] of Object.entries(work.output.files)) if (/html|svg|xml/.test(n)) assert.doesNotMatch(h, /<script>alert/, n)
  assert.doesNotMatch(work.output.files['index.html'], /<\/script>alert|alert\(1\)<\/script>/)
  assert.deepEqual(work.output.tests.failures, [])
})

test('usa el diseño aprobado de PF DESIGN y sus textos; rechaza uno manipulado', async () => {
  const { def: design } = await import('../../pf-design/src/def.js')
  const { createAgent } = await import('../../pf-design/src/core/main.js')
  const { openDb } = await import('../../pf-design/src/core/db.js')
  const { loadConfig } = await import('../../pf-design/src/core/config.js')
  const d = createAgent(design, { config: loadConfig(design, {}), db: openDb(':memory:') })
  const t = d.createTask({ type: 'maqueta', input: { ...design.types.maqueta.sample, color: '#0f766e' } })
  await d.idle()
  const id = d.getTask(t.id).workId
  const w = d.getWork(id)
  const mk = (work) => setup(def, { env: { DESIGN_URL: 'http://d' }, fetchImpl: fakeAgents({ [`GET http://d/v1/works/${id}`]: work }) }).agent
  const ok = await run(mk(w), { type: 'web', input: { business: full.business, designWorkId: id, legal: full.legal } })
  assert.equal(ok.task.status, 'completado', ok.task.error)
  assert.match(ok.work.output.files['index.html'], /Pan de masa madre, hecho cada mañana/)
  assert.match(ok.work.output.files['styles.css'], new RegExp(w.output.data.tokens.colors.primary))
  assert.match(ok.work.output.warnings.join(), /todavía no está aprobado/)
  const evil = structuredClone(w)
  evil.output.data.tokens.fonts.body = 'x;} body{display:none'
  assert.match((await run(mk(evil), { type: 'web', input: { business: full.business, designWorkId: id } })).task.error, /no trae unos colores/)
  assert.match((await run(mk({ id }), { type: 'web', input: { business: full.business, designWorkId: id } })).task.error, /no trae/)
})

test('las comprobaciones detectan los fallos de verdad', () => {
  const ok = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Hola mundo</title><meta name="description" content="Una página de prueba"></head><body><h1>Hola</h1>BODY</body></html>'
  const mk = (body, more = {}) => ({ 'index.html': ok.replace('BODY', body), ...more })
  assert.deepEqual(failing(mk('')), [])
  const has = (files, re) => assert.ok(failing(files).some((n) => re.test(n)), JSON.stringify(failing(files)))
  has(mk('<a href="no.html">x</a>'), /existen/)
  has(mk('<a href="#no">x</a>'), /existen/)
  has(mk('<a href="#">x</a>'), /destino/)
  has(mk('<a href="javascript:alert(1)">x</a>'), /destino/)
  has(mk('<img src="data:,">'), /alternativo/)
  has(mk('<script src="http://x.es/a.js"></script>'), /https/)
  has(mk('<input name="a">'), /etiqueta/)
  has(mk('<h1>otro</h1>'), /un solo título/)
  has(mk('<p id="a"></p><p id="a"></p>'), /repetir/)
  has(mk('<script>if (</script>'), /sintaxis/)
  has(mk('<script type="application/ld+json">{a}</script>'), /estructurados/)
  has(mk('', { 'a.css': 'p{color:#777;background:#888}' }), /contraste/)
  has(mk('', { 'a.css': ':root{--a:#fff;--b:#eee}p{color:var(--a);background:var(--b)}' }), /contraste/)
  has(mk('', { 'a.css': 'p{color:var(--no)}' }), /variables/)
  has(mk('', { 'a.css': 'p{color:red' }), /llaves/)
  has(mk('', { 'a.js': 'const a = ;' }), /sintaxis/)
  has(mk('', { 'manifest.json': '{"name":"x"}' }), /manifiesto/)
  has(mk('', { 'a.js': `const k = "sk-${'a'.repeat(30)}"` }), /claves/)
  assert.deepEqual(failing(mk('<a href="sub/">s</a><a href="/index.html">i</a><a href="tel:+34">t</a>', { 'sub/index.html': ok.replace('BODY', '<a href="../index.html">v</a>').replace('Hola mundo', 'Otra página') })), [])
  assert.deepEqual(failing(mk('', { 'm.mjs': "import a from './b.js'\nexport default function x() { return a }\nexport const y = 1\n" })), [])
  globalThis.pwned = false
  checkSite(mk('<script>globalThis.pwned = true</script>', { 'x.js': 'globalThis.pwned = true' }))
  assert.equal(globalThis.pwned, false)
  const t = Date.now()
  checkSite({ 'index.html': '<script>'.repeat(40_000) + '<a '.repeat(40_000) + '<!--'.repeat(20_000), 'a.css': '{'.repeat(50_000) + 'a'.repeat(50_000) })
  assert.ok(Date.now() - t < 3000, `tarda ${Date.now() - t} ms`)
})

test('revisión y entrada no válida', async () => {
  const { agent } = setup(def)
  const r = await run(agent, { type: 'revision', input: { title: 'Vieja', html: '<html><body><a href="#">x</a></body></html>' } })
  assert.equal(r.task.status, 'completado', r.task.error)
  assert.ok(r.work.output.data.problems.length > 3)
  const fixed = await run(agent, { workId: r.work.id, input: { html: '<html lang="es"><body><p>x</p></body></html>' } })
  assert.equal(fixed.work.version, 2)
  const bad = (type, input, re) => assert.throws(() => agent.createTask({ type, input }), (e) => e.status === 400 && re.test(e.message), JSON.stringify(input))
  bad('revision', {}, /files/)
  bad('revision', { files: { '../x.html': 'a' } }, /no válido/)
  bad('revision', { files: { 'a.html': 5 } }, /texto/)
  bad('revision', { files: { 'a.css': 'a' } }, /HTML/)
  bad('web', { business: { name: 'x' }, legal: { nif: '123' } }, /NIF/)
  bad('web', { business: { name: 'x', email: 'a"b@c.es' } }, /correo/)
  bad('web', { business: { name: 'x' }, domain: 'ht!tp://' }, /domain/)
  bad('web', { business: { name: 'x' }, services: ['a'] }, /services\[0\]/)
})

test('la revisión no da por malo lo que es correcto: módulos, importmap e imágenes que no puede ver', async () => {
  const { agent } = setup(def)
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Web</title><meta name="description" content="Una web de prueba correcta"><script type="importmap">{"imports":{"a":"./a.js"}}</script><script type="text/x-plantilla">{{ nada }}</script><script type="module">import {\n  uno,\n  dos\n} from "./a.js"\nconst x = import.meta.url\nexport { x as y }\n</script></head><body><h1>Hola</h1><img src="foto.jpg" alt="Foto"></body></html>'
  const { work } = await run(agent, { type: 'revision', input: { files: { 'index.html': html, 'a.js': 'export const uno = 1\nexport { uno as dos }\nexport default function () {}\n' } } })
  assert.deepEqual(work.output.tests.failures, [])
  assert.match(work.output.warnings.join(), /foto\.jpg/)
  assert.ok(failing({ 'index.html': html, 'a.js': 'export const = 1' }).some((n) => /a\.js/.test(n)))
})
