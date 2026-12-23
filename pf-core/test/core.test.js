import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildPalette, contrastReport, ensure, contrast, normHex } from '../src/color.js'
import { openDb } from '../src/db.js'
import { selfContained } from '../src/http.js'
import { checkSummary } from '../src/summary.js'
import { TaskError, bad, maskPersonal, md, parseCsv, sha, text, zip } from '../src/util.js'
import { PASS, fakeAgents, listen, run, setup } from './helpers.js'

const def = {
  id: 'agente-x', folder: 'x', name: 'PF X', version: '0.0.1', port: 9000, tagline: 't', role: 'r', capabilities: ['x'], doesNot: [],
  integrations: { 'pf-quality': { name: 'PF QUALITY', env: 'QUALITY', role: 'q' }, jarvis: { name: 'JARVIS', env: 'JARVIS', role: 'j' } },
  types: { eco: { label: 'Eco', input: '{say}', fields: [], sample: { say: 'hola' },
    parse: (b) => ({ say: text(b.say, 'say', { max: 50, required: true }), block: b.block === true, warn: b.warn === true }),
    run: async (i, { step }) => {
      step('Pensar', 50)
      if (i.say === 'falla') throw new TaskError(409, 'fallo previsto')
      if (i.say === 'explota') throw new TypeError('secreto interno')
      return { title: `Eco ${i.say}`, summary: i.say, markdown: `# ${i.say}`, data: { say: i.say }, files: { 'index.html': `<link rel="stylesheet" href="a.css"><p>${i.say}</p><script>alert(1)</script>`, 'a.css': 'p{color:red}' }, blocking: i.block ? ['bloqueo'] : [], warnings: i.warn ? ['aviso'] : [] }
    },
    quality: (i, o) => ({ workType: 'documento', request: { text: 'eco' }, result: o.markdown }) } },
  actions: { mandar: { label: 'Mandar', needsApproval: true, run: async () => 'mandado' } },
}

test('encargo: versión, correcciones sin cambios y con cambios, idempotencia', async () => {
  const { agent } = setup(def)
  const a = await run(agent, { type: 'eco', input: { say: 'uno' }, taskId: 'j-1' })
  assert.equal(a.task.status, 'completado')
  assert.equal(a.work.version, 1)
  assert.equal(agent.createTask({ type: 'eco', input: { say: 'uno' }, taskId: 'j-1' }).duplicate, true)
  assert.equal((await run(agent, { workId: a.work.id, input: {} })).work.version, 1)
  const c = await run(agent, { workId: a.work.id, input: { say: 'dos' } })
  assert.equal(c.work.version, 2)
  assert.equal(agent.getWork(a.work.id, 1).output.data.say, 'uno')
  assert.throws(() => agent.getWork(a.work.id, 9), /Versión no encontrada/)
})

test('aprobación: clave, versión, bloqueos, avisos y nueva versión', async () => {
  const { agent } = setup(def)
  const { work } = await run(agent, { type: 'eco', input: { say: 'uno' } })
  assert.throws(() => agent.approve(work.id, { version: 2, passphrase: PASS }), /versión actual es la 1/)
  assert.throws(() => agent.approve(work.id, { version: 1, passphrase: PASS }), /avisos/)
  assert.throws(() => agent.approve(work.id, { version: 1, passphrase: 'mala', acknowledgeWarnings: true }), (e) => e.status === 403)
  await assert.rejects(agent.runAction(work.id, 'mandar', {}, 'x'), /aprobar/)
  const ok = agent.approve(work.id, { version: 1, passphrase: PASS, acknowledgeWarnings: true })
  assert.equal(ok.status, 'aprobado')
  assert.equal((await agent.runAction(work.id, 'mandar', {}, 'x')).detail, 'mandado')
  await assert.rejects(agent.runAction(work.id, 'constructor', {}, 'x'), (e) => e.status === 404)
  const v2 = await run(agent, { workId: work.id, input: { say: 'dos' } })
  assert.equal(v2.work.status, 'borrador')
  assert.equal(v2.work.approvedVersion, 1)
  await assert.rejects(agent.runAction(work.id, 'mandar', {}, 'x'), /aprobar/)
  const b = await run(agent, { type: 'eco', input: { say: 'x', block: true } })
  assert.throws(() => agent.approve(b.work.id, { version: 1, passphrase: PASS, acknowledgeWarnings: true }), /No se puede aprobar: bloqueo/)
})

test('la clave se bloquea tras cinco intentos y se libera a los 15 minutos', async () => {
  let t = Date.parse('2026-12-01T09:00:00Z')
  const { agent } = setup(def, { now: () => new Date(t).toISOString() })
  for (let i = 0; i < 5; i++) assert.throws(() => agent.verifyAuthorizer('mala'), (e) => e.status === 403)
  assert.throws(() => agent.verifyAuthorizer(PASS), (e) => e.status === 429)
  t += 16 * 60_000
  assert.equal(agent.verifyAuthorizer(PASS), 'Persona de Prueba')
  for (const v of [undefined, null, 5, {}, '']) assert.throws(() => agent.verifyAuthorizer(v), (e) => e.status === 403)
})

test('errores: el previsto se explica, el inesperado no filtra detalles; reintento', async () => {
  const { agent } = setup(def)
  const err = console.error
  console.error = () => {}
  const a = await run(agent, { type: 'eco', input: { say: 'falla' } })
  const b = await run(agent, { type: 'eco', input: { say: 'explota' } })
  console.error = err
  assert.equal(a.task.error, 'fallo previsto')
  assert.equal(b.task.error, 'Error interno al hacer el encargo')
  assert.equal(agent.retryTask(a.task.id).status, 'pendiente')
  await agent.idle()
  assert.equal(agent.getTask(a.task.id).status, 'error')
  assert.equal((await run(agent, { type: 'eco', input: { say: 'sigue' } })).task.status, 'completado')
})

test('reanudación: un encargo a medias se termina y no duplica el trabajo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-'))
  const db = openDb(dir)
  const { agent } = setup(def, { db })
  const { task, work } = await run(agent, { type: 'eco', input: { say: 'uno' } })
  // Se apagó justo después de guardar el trabajo y antes de cerrar el encargo.
  db.prepare("update tasks set status = 'en_curso', result_json = null where id = ?").run(task.id)
  const again = setup(def, { db }).agent
  assert.equal(again.recover(), 1)
  await again.idle()
  assert.equal(again.getTask(task.id).status, 'completado')
  assert.equal(again.getTask(task.id).workId, work.id)
  assert.equal(again.listWorks().length, 1)
  db.close()
  fs.rmSync(dir, { recursive: true })
})

test('PF QUALITY: pide, recoge, y la ronda siguiente va por la misma cadena', async () => {
  const calls = []
  let done = false
  const fetchImpl = fakeAgents({
    'POST http://q/v1/reviews': () => ({ id: 'rev_1', chainId: 'ch_1' }),
    'GET http://q/v1/reviews/rev_1': () => (done ? { status: 'completada', chainStatus: 'correccion', review: { decision: 'corregir', score: 60 } } : { status: 'en_cola' }),
    'GET http://q/v1/reviews/rev_1/corrections': () => ({ byAgent: { 'agente-x': [{ severity: 'alto', description: 'mal', fix: 'arreglar' }] } }),
  }, calls)
  const { agent } = setup(def, { env: { QUALITY_URL: 'http://q', QUALITY_TOKEN: 'tk' }, fetchImpl })
  const { work, task } = await run(agent, { type: 'eco', input: { say: 'uno' }, requestQuality: true })
  assert.equal(task.report.quality, 'solicitada')
  assert.equal(work.status, 'en_revision')
  assert.equal(calls[0].headers.authorization, 'Bearer tk')
  await assert.rejects(agent.requestQuality(work.id), /ya se envió/)
  assert.equal((await agent.refreshQuality(work.id)).done, false)
  done = true
  await agent.tick()
  const w = agent.getWork(work.id)
  assert.equal(w.status, 'revisado')
  assert.equal(w.quality.last.corrections[0].fix, 'arreglar')
  assert.match(w.checks.warnings.join(), /corregir \(60\/100\)/)
  await run(agent, { workId: work.id, input: { say: 'dos' } })
  await agent.requestQuality(work.id)
  assert.equal(calls.at(-1).body.chainId, 'ch_1')
  assert.equal(calls.at(-1).body.request, undefined)
})

test('PF QUALITY o JARVIS caídos no estropean el encargo', async () => {
  const { agent } = setup(def, { env: { QUALITY_URL: 'http://q', JARVIS_URL: 'http://j' }, fetchImpl: async () => { throw new Error('caído') } })
  const { task, work } = await run(agent, { type: 'eco', input: { say: 'uno' }, requestQuality: true })
  assert.equal(task.status, 'completado')
  assert.match(task.report.quality, /no solicitada/)
  assert.equal(work.status, 'borrador')
})

test('API: token, errores, archivos, entregas y panel', async () => {
  const { agent } = setup(def, { env: { AGENT_TOKEN: 'tok' } })
  const s = await listen(agent)
  const auth = { authorization: 'Bearer tok' }
  try {
    assert.equal((await s.req('GET', '/v1/works')).status, 401)
    assert.equal((await s.req('GET', '/v1/works', undefined, { authorization: 'Bearer otro' })).status, 401)
    assert.equal((await s.req('GET', '/health')).status, 200)
    const m = await s.req('GET', '/agent')
    assert.equal(m.json.id, 'agente-x')
    for (const [b, st] of [['{', 400], ['[]', 400], ['null', 400], ['"x"', 400], [{}, 400], [{ type: 'constructor' }, 400], [{ type: 'eco' }, 400], [{ type: 'eco', input: [] }, 400], [{ type: 'eco', input: { say: 5 } }, 400], [{ type: 'eco', input: { say: 'x'.repeat(60) } }, 400], [{ workId: 'work_no', input: {} }, 404], [{ type: 'eco', taskId: {} }, 400]]) assert.equal((await s.req('POST', '/v1/tasks', b, auth)).status, st, JSON.stringify(b))
    assert.equal((await s.req('POST', '/v1/tasks', { type: 'eco', input: { say: 'x' }, pad: 'x'.repeat(3_100_000) }, auth)).status, 413)
    const t = await s.req('POST', '/v1/tasks', { type: 'eco', input: { say: 'hola' }, example: true }, auth)
    assert.equal(t.status, 202)
    await agent.idle()
    const id = agent.getTask(t.json.id).workId
    const W = `/v1/works/${id}`
    assert.equal((await s.req('GET', `${W}/deliverable`, undefined, auth)).status, 409)
    const mdx = (await s.req('GET', `${W}/export.md`, undefined, auth)).raw.toString()
    assert.match(mdx, /BORRADOR/)
    assert.match(mdx, /FICTICIO/)
    const z = await s.req('GET', `${W}/export.zip`, undefined, auth)
    assert.equal(z.raw.subarray(0, 2).toString(), 'PK')
    const pv = await s.req('GET', `${W}/preview/index.html`, undefined, auth)
    assert.match(pv.headers.get('content-security-policy'), /sandbox/)
    assert.doesNotMatch(pv.raw.toString(), /<script|<link/)
    assert.match(pv.raw.toString(), /<style>p\{color:red\}/)
    assert.match((await s.req('GET', `${W}/files/index.html`, undefined, auth)).headers.get('content-type'), /text\/plain/)
    for (const p of [`${W}/files/no.html`, `${W}/files/__proto__.x`, '/v1/nada', '/v1/tasks/task_no']) assert.equal((await s.req('GET', p, undefined, auth)).status, 404)
    assert.equal((await s.req('GET', `${W}?version=abc`, undefined, auth)).status, 400)
    assert.equal((await s.req('POST', `${W}/approve`, { version: 1, passphrase: PASS, acknowledgeWarnings: true }, auth)).status, 200)
    assert.doesNotMatch((await s.req('GET', `${W}/deliverable`, undefined, auth)).raw.toString(), /BORRADOR/)
    assert.equal((await s.req('GET', `${W}/deliverable?format=exe`, undefined, auth)).status, 400)
    const ev = await s.req('GET', '/v1/status/events?since=0', undefined, auth)
    assert.deepEqual(Object.keys(ev.json.items[0]).sort(), ['agent_id', 'current_activity', 'id', 'progress', 'started_at', 'status', 'task_id', 'updated_at'])
    assert.equal((await s.req('GET', '/')).status, 200)
    for (const p of ['/..%2fpackage.json', '/%2e%2e/package.json', '/../src/kernel.js', '//']) assert.notEqual((await s.req('GET', p)).status, 200, p)
    assert.equal((await s.req('POST', '/')).status, 405)
    assert.equal((await s.req('DELETE', W, undefined, auth)).status, 200)
    assert.equal((await s.req('GET', W, undefined, auth)).status, 404)
  } finally {
    await s.close()
  }
})

test('textos, CSV, ZIP y huella', () => {
  assert.equal(maskPersonal('Llama al 612 345 678 o a ana@x.es, DNI 12345678Z'), 'Llama al [teléfono oculto] o a [correo oculto], DNI [documento oculto]')
  assert.equal(maskPersonal('Vendió 1250000 unidades en 2026'), 'Vendió 1250000 unidades en 2026')
  assert.equal(md('a|b [x](y) <i>\n# z'), 'a\\|b \\[x\\](y) \\<i\\> \\# z')
  assert.deepEqual(parseCsv('\ufeffa;b\r\n"1;2";"di ""hola"""\n\n3;'), [['a', 'b'], ['1;2', 'di "hola"'], ['3', '']])
  assert.throws(() => parseCsv('a,b\n"1,2'), (e) => e.status === 400)
  assert.equal(sha({ a: 1, b: [2, { c: 3, d: 4 }] }), sha({ b: [2, { d: 4, c: 3 }], a: 1 }))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'))
  fs.writeFileSync(path.join(dir, 'z.zip'), zip({ 'á.txt': 'hola ñ', 'b.txt': 'x'.repeat(5000) }))
  const out = execFileSync('python3', ['-c', "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist(), z.read('b.txt')==b'x'*5000)", path.join(dir, 'z.zip')], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).toString()
  assert.match(out, /á\.txt.*True/)
  fs.rmSync(dir, { recursive: true })
  assert.throws(() => { throw bad('x') }, (e) => e.status === 400)
})

test('la paleta cumple el contraste con cualquier color', () => {
  for (let i = 0; i < 400; i++) {
    const c = `#${((i * 2654435761) >>> 8).toString(16).padStart(6, '0').slice(-6)}`
    for (const theme of ['claro', 'oscuro']) assert.ok(contrastReport(buildPalette(c, { theme })).every((x) => x.ok), `${c} ${theme} ${JSON.stringify(contrastReport(buildPalette(c, { theme })).filter((x) => !x.ok))}`)
  }
  assert.ok(contrast(ensure('#ffff00', '#ffffff'), '#ffffff') >= 4.5)
  assert.equal(normHex('fff'), '#ffffff')
  assert.equal(normHex('red'), null)
})

test('el resumen de la IA se descarta si añade cifras o citas', () => {
  const f = [{ text: 'Cuesta 480 €' }, { text: 'Dura 12 semanas' }]
  assert.equal(checkSummary('Cuesta 480 € [1].', f), null)
  assert.match(checkSummary('Cuesta 500 € [1].', f), /cifras/)
  assert.match(checkSummary('Cuesta 480 € [7].', f), /no existe/)
  assert.match(checkSummary('Cuesta 480 €.', f), /no cita/)
  assert.equal(selfContained({ 'a.html': '<link rel="stylesheet" href="no.css"><b>x</b>' }, 'a.html'), '<b>x</b>')
})

test('CITYPULSE: palabras normales a códigos, filtro por categoría y páginas', async () => {
  const { citypulseFilter, cityCodes, collectProspects } = await import('../src/citypulse.js')
  assert.equal(cityCodes('Vélez-Málaga, Rincón de la Victoria'), 'velez-malaga,rincon-de-la-victoria')
  assert.deepEqual(citypulseFilter('Peluquerías'), { need: 'citas', categories: ['hairdresser'] })
  assert.deepEqual(citypulseFilter('clínicas dentales').categories, ['dentist'])
  assert.deepEqual(citypulseFilter('health'), { sector: 'health', categories: null })
  assert.equal(citypulseFilter('pizzerías'), null)
  const all = Array.from({ length: 230 }, (_, i) => ({ name: `N${i}`, category: i % 10 ? 'beauty' : 'hairdresser' }))
  const calls = []
  const page = async (p) => { calls.push(p); const o = Number(p.offset); return { items: all.slice(o, o + 100), nextOffset: o + 100 < all.length ? o + 100 : null } }
  const opts = { cities: 'nerja', filter: citypulseFilter('peluquería') }
  const a = await collectProspects(page, { ...opts, limit: 12 })
  assert.equal(a.items.length, 12)
  assert.ok(a.items.every((x) => x.category === 'hairdresser'))
  assert.deepEqual([a.nextOffset, a.complete, calls.length], [111, false, 2])
  const b = await collectProspects(page, { ...opts, limit: 50, offset: a.nextOffset })
  assert.equal(a.items.length + b.items.length, 23, 'sin repetir ni saltarse ninguno')
  assert.equal(b.complete, true)
})
