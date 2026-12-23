import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { makeAgent, fakeFetch, osmJson, runTask } from './helpers.js'
import { examples, fetchCitypulseProspects, parseRows } from '../src/importers.js'
import { parseCsv } from '../src/csv.js'
import { openDb } from '../src/db.js'
import { loadConfig } from '../src/config.js'

const OSM = (ref) => `https://api.openstreetmap.org/api/0.6/${ref}.json`
const UUID1 = '11111111-1111-4111-8111-111111111111'
const UUID2 = '22222222-2222-4222-8222-222222222222'
const cpItem = (uuid, over = {}) => ({
  position: 1, ref: `est:${uuid}`, city: 'nerja', name: 'Casa Lola', sector: 'food_drink', category: 'restaurant',
  address: { street: 'Calle Granada', number: '45', postcode: '29780' }, web: { status: 'not_listed', url: null },
  need: { code: 'restauracion', label: 'Reservas online', nature: 'hypothesis' }, score: 85, lat: 36.7545, lon: -3.8745,
  sourceRef: 'src:osm.geofabrik', originalId: 'node/101', ...over,
})
const importCp = (agent, items) => agent.importBusinesses(parseRows('citypulse', items).ok)

const CASA_LOLA_HTML = `<html><head><title>Casa Lola · Tapas en Nerja</title></head><body>
  <h1>Casa Lola</h1><p>Calle Granada 45, Nerja</p>
  <a href="tel:+34952000111">952 000 111</a> <a href="mailto:info@casalola.es">info@casalola.es</a>
  <p>Webmaster: maria.garcia@casalola.es</p>
  <a href="https://www.instagram.com/casalolanerja/">Instagram</a>
  <a href="/contacto">Contacto</a></body></html>`
const CONTACT_HTML = '<html><body><form action="/send"><input type="email" name="e"><textarea name="m"></textarea></form></body></html>'

test('recibe una lista de CITYPULSE (API) y la guarda sin duplicar', async () => {
  const f = fakeFetch({
    'https://cp.test/v1/prospects?limit=2&cities=nerja': { body: { data: { items: [cpItem(UUID1), cpItem(UUID2, { name: 'Bar Sol', originalId: 'way/202', web: { status: 'listed', url: 'https://barsol.es' } })], nextOffset: 2, candidates: 733 } } },
  })
  const config = { ...loadConfig({}), citypulse: { url: 'https://cp.test', key: 'cp_x' } }
  const r = await fetchCitypulseProspects(config, { limit: 2, cities: 'nerja' }, f)
  assert.equal(f.calls[0].headers.authorization, 'Bearer cp_x')
  assert.equal(r.nextOffset, 2)
  const { agent } = makeAgent()
  const ids = importCp(agent, r.items)
  assert.deepEqual(ids, [`citypulse:${UUID1}`, `citypulse:${UUID2}`])
  const list = agent.listBusinesses()
  const sol = list.find((b) => b.name === 'Bar Sol')
  assert.equal(sol.osmRef, 'way/202')
  assert.equal(sol.website, 'https://barsol.es')
  assert.equal(list.find((b) => b.name === 'Casa Lola').context.need.label, 'Reservas online')
  // La misma lista otra vez, ahora como CSV exportado por CITYPULSE: no se duplica.
  const csv = '\uFEFFposicion;municipio;nombre;sector;categoria;necesidad_hipotesis;puntuacion;motivos;estado_web;web;calle;numero;codigo_postal;lat;lon;fuente;id_original;referencia;seguimiento\r\n' +
    `1;Nerja;Casa Lola;Restauración;restaurant;Reservas online;85;x;Sin web anotada;;Calle Granada;45;29780;36.7545;-3.8745;OpenStreetMap;node/101;est:${UUID1};\r\n`
  agent.importBusinesses(parseRows('csv', csv).ok)
  assert.equal(agent.listBusinesses({ state: 'todos' }).length, 2)
})

test('errores de importación y de la API de CITYPULSE', async () => {
  const bad = parseRows('manual', [{ nombre: '' }, { name: 'Ok', city: 'Nerja' }])
  assert.equal(bad.ok.length, 1)
  assert.equal(bad.errors[0].error, 'Falta el nombre del negocio')
  const config = { ...loadConfig({}), citypulse: { url: 'https://cp.test', key: 'cp_x' } }
  await assert.rejects(fetchCitypulseProspects(config, {}, fakeFetch({ 'https://cp.test/v1/prospects?limit=20': { status: 403, body: { error: {} } } })), /places:read/)
  await assert.rejects(fetchCitypulseProspects(config, {}, fakeFetch({ 'https://cp.test/v1/prospects?limit=20': { status: 429, body: {} } })), /429/)
  await assert.rejects(fetchCitypulseProspects({ ...config, citypulse: { url: '', key: '' } }, {}), /CITYPULSE_API_URL/)
  // Municipio sin cargar: se dice cuáles hay, no un error técnico.
  const madrid = { 'https://cp.test/v1/prospects?limit=20&cities=madrid': { status: 500, body: { error: {} } } }
  await assert.rejects(fetchCitypulseProspects(config, { cities: 'Madrid' }, fakeFetch({ ...madrid, 'https://cp.test/v1/cities': { body: { data: [{ id: 'nerja' }, { id: 'torrox' }] } } })), /no tiene datos de: madrid\. Municipios disponibles: nerja, torrox/)
  await assert.rejects(fetchCitypulseProspects(config, { cities: 'Madrid' }, fakeFetch({ ...madrid, 'https://cp.test/v1/cities': { status: 403, body: {} } })), /HTTP 500/)
})

test('identifica el negocio, guarda fuentes y distingue confirmado de pendiente', async () => {
  const { agent } = makeAgent({
    routes: {
      [OSM('node/101')]: osmJson({ name: 'Casa Lola', phone: '+34 952 000 111', 'contact:email': 'reservas@casalola.es', website: 'https://www.casalola.es', 'addr:street': 'Calle Granada', 'addr:housenumber': '45', 'contact:facebook': 'casalolanerja' }),
      'https://www.casalola.es/': { body: CASA_LOLA_HTML },
      'https://www.casalola.es': { body: CASA_LOLA_HTML },
      'https://www.casalola.es/contacto': { body: CONTACT_HTML },
    },
  })
  const [id] = importCp(agent, [cpItem(UUID1)])
  const task = await runTask(agent, [id])
  assert.equal(task.status, 'completado')
  const f = agent.getFicha(id)
  assert.equal(f.identity.status, 'confirmado', 'OSM (mismo elemento) + web oficial que lo menciona')
  assert.equal(f.fields.telefono.status, 'confirmado')
  assert.equal(f.fields.telefono.value, '+34952000111')
  assert.equal(f.fields.email.status, 'confirmado')
  assert.equal(f.fields.email.value, 'info@casalola.es', 'publicado en la web oficial')
  const reservas = f.fields.email.others.find((o) => o.value === 'reservas@casalola.es')
  assert.equal(reservas.status, 'pendiente', 'solo lo da OSM')
  assert.equal(f.fields.web.status, 'confirmado')
  assert.equal(f.fields.formulario.value, 'https://www.casalola.es/contacto')
  assert.equal(f.fields.direccion.status, 'confirmado', 'la web oficial muestra la misma calle y número')
  assert.equal(f.fields.sector.status, 'pendiente', 'la clasificación de CITYPULSE no es un dato verificado')
  const ig = f.fields.redes.items.find((i) => i.network === 'instagram')
  const fb = f.fields.redes.items.find((i) => i.network === 'facebook')
  assert.equal(ig.status, 'confirmado')
  assert.equal(fb.status, 'pendiente')
  assert.equal(f.discarded.possiblePersonalEmails, 1, 'maria.garcia@ se descarta y no se guarda')
  assert.ok(!JSON.stringify(f).includes('maria.garcia'))
  // Cada dato con fuente y fecha
  for (const [k, v] of Object.entries(f.fields)) {
    const all = k === 'redes' ? v.items.flatMap((i) => i.sources) : [...v.sources, ...(v.others ?? []).flatMap((o) => o.sources)]
    for (const s of all) {
      assert.ok(s.checkedAt, `${k} sin fecha`)
      assert.ok(s.url, `${k} sin URL`)
    }
  }
})

test('una web que no menciona el negocio no aporta datos', async () => {
  const { agent } = makeAgent({
    routes: {
      [OSM('node/101')]: osmJson({ name: 'Casa Lola', website: 'https://otro-sitio.es' }),
      'https://otro-sitio.es': { body: '<html><title>Inmobiliaria Pérez</title><a href="tel:600111222">llamar</a> info@otro-sitio.es</html>' },
    },
  })
  const [id] = importCp(agent, [cpItem(UUID1)])
  await runTask(agent, [id])
  const f = agent.getFicha(id)
  assert.equal(f.fields.web.status, 'pendiente')
  assert.equal(f.fields.telefono.status, 'no_encontrado')
  assert.equal(f.fields.email.status, 'no_encontrado')
  assert.equal(f.identity.status, 'pendiente')
})

test('el elemento de OSM cambió de nombre: identidad contradictoria y nada se confirma', async () => {
  const { agent } = makeAgent({ routes: { [OSM('node/101')]: osmJson({ name: 'Heladería Otra Cosa', phone: '952000999' }) } })
  const [id] = importCp(agent, [cpItem(UUID1)])
  await runTask(agent, [id])
  const f = agent.getFicha(id)
  assert.equal(f.identity.status, 'contradictorio')
  assert.equal(f.fields.telefono.status, 'pendiente')
  assert.equal(f.fields.nombre.status, 'contradictorio')
})

function googleRoute(places) {
  return { 'https://places.googleapis.com/v1/places:searchText': { body: { places }, type: 'application/json' } }
}
const gPlace = (over) => ({ id: 'g1', displayName: { text: 'Casa Lola' }, formattedAddress: 'C. Granada, 45, 29780 Nerja, Málaga', location: { latitude: 36.7546, longitude: -3.8744 }, internationalPhoneNumber: '+34 952 000 222', googleMapsUri: 'https://maps.google.com/?cid=1', ...over })

test('fuentes independientes con teléfonos distintos: datos contradictorios', async () => {
  const { agent, fetch } = makeAgent({
    env: { GOOGLE_PLACES_API_KEY: 'k', GOOGLE_PLACES_MONTHLY_LIMIT: '5' },
    routes: { [OSM('node/101')]: osmJson({ name: 'Casa Lola', phone: '952000111' }), ...googleRoute([gPlace()]) },
  })
  const [id] = importCp(agent, [cpItem(UUID1)])
  await runTask(agent, [id])
  const f = agent.getFicha(id)
  assert.equal(f.identity.status, 'confirmado')
  assert.equal(f.fields.telefono.status, 'contradictorio')
  assert.deepEqual([f.fields.telefono.value, ...f.fields.telefono.others.map((o) => o.value)].sort(), ['+34952000111', '+34952000222'])
  assert.equal(f.fields.direccion.status, 'confirmado', 'OSM y Google coinciden en calle y número')
  assert.ok(f.warnings.some((w) => /30 días/.test(w)))
  assert.ok(Date.parse(f.expiresAt) - Date.parse(f.researchedAt) <= 30 * 86400e3 + 1000)
  const g = fetch.calls.find((c) => c.url.includes('places.googleapis.com'))
  assert.equal(g.headers['x-goog-api-key'], 'k')
})

test('dos negocios con el mismo nombre: distingue por distancia, y si no puede lo marca', async () => {
  const near = gPlace({ id: 'a', internationalPhoneNumber: '+34 952 000 333' })
  const far = gPlace({ id: 'b', formattedAddress: 'Av. Andalucía 1, 29770 Torrox', location: { latitude: 36.76, longitude: -3.95 }, internationalPhoneNumber: '+34 952 999 999' })
  let { agent } = makeAgent({ env: { GOOGLE_PLACES_API_KEY: 'k', GOOGLE_PLACES_MONTHLY_LIMIT: '5' }, routes: googleRoute([far, near]) })
  let [id] = agent.importBusinesses(parseRows('manual', [{ name: 'Casa Lola', city: 'Nerja', street: 'Calle Granada', number: '45', lat: 36.7545, lon: -3.8745 }]).ok)
  await runTask(agent, [id])
  assert.equal(agent.getFicha(id).fields.telefono.value, '+34952000333')

  const twin = gPlace({ id: 'c', formattedAddress: 'Calle Pintada 2, 29780 Nerja', location: undefined, internationalPhoneNumber: '+34 952 444 444' })
  const twin2 = gPlace({ id: 'd', formattedAddress: 'Calle Cristo 9, 29780 Nerja', location: undefined, internationalPhoneNumber: '+34 952 555 555' })
  ;({ agent } = makeAgent({ env: { GOOGLE_PLACES_API_KEY: 'k', GOOGLE_PLACES_MONTHLY_LIMIT: '5' }, routes: googleRoute([twin, twin2]) }))
  ;[id] = agent.importBusinesses(parseRows('manual', [{ name: 'Casa Lola', city: 'Nerja' }]).ok)
  await runTask(agent, [id])
  const f = agent.getFicha(id)
  assert.equal(f.identity.status, 'contradictorio')
  assert.equal(f.fields.telefono.status, 'no_encontrado', 'no se toma el teléfono de ninguno de los dos')
  assert.match(f.identity.reasons.join(' '), /Varios negocios parecidos/)
})

test('presupuesto de Google: se cuenta antes de llamar y al agotarse el negocio queda parcial', async () => {
  const { agent } = makeAgent({ env: { GOOGLE_PLACES_API_KEY: 'k', GOOGLE_PLACES_MONTHLY_LIMIT: '1' }, routes: googleRoute([gPlace()]) })
  const ids = agent.importBusinesses(parseRows('manual', [{ name: 'Casa Lola', city: 'Nerja', lat: 36.7545, lon: -3.8745 }, { name: 'Bar Sol', city: 'Nerja' }]).ok)
  agent.config.concurrency = 1
  const task = await runTask(agent, ids)
  assert.equal(task.status, 'parcial')
  assert.deepEqual(task.items.map((i) => i.status), ['completado', 'parcial'])
  assert.match(task.items[1].error, /Presupuesto mensual agotado/)
  assert.equal(agent.usage()[0].calls, 1)
})

test('límite de peticiones (429): reintenta y sigue; un fallo persistente se reintenta después solo para ese negocio', async () => {
  let osmDown = true
  const { agent } = makeAgent({
    routes: {
      [OSM('node/101')]: [{ status: 429, headers: { 'retry-after': '1' } }, osmJson({ name: 'Casa Lola' })],
      [OSM('node/102')]: () => (osmDown ? { status: 503 } : osmJson({ name: 'Bar Sol', phone: '952111222' })),
    },
  })
  const ids = importCp(agent, [cpItem(UUID1), cpItem(UUID2, { name: 'Bar Sol', originalId: 'node/102' })])
  let task = await runTask(agent, ids)
  assert.equal(task.status, 'parcial')
  const [lola, sol] = task.items
  assert.equal(lola.status, 'completado')
  assert.equal(sol.status, 'error')
  assert.ok(agent.logs({ taskId: task.id }).some((l) => /Reintento en 1 s/.test(l.message)))
  osmDown = false
  agent.retryFailed(task.id)
  await agent.idle()
  task = agent.getTask(task.id)
  assert.equal(task.status, 'completado')
  assert.equal(task.items[0].attempts, 1, 'el que ya estaba bien no se repite')
  assert.equal(task.items[1].attempts, 2)
  assert.equal(agent.getFicha(ids[1]).fields.telefono.value, '+34952111222')
})

test('no duplica fichas: una ficha vigente se reutiliza salvo que se fuerce', async () => {
  const { agent, fetch } = makeAgent({ routes: { [OSM('node/101')]: osmJson({ name: 'Casa Lola' }) } })
  const [id] = importCp(agent, [cpItem(UUID1)])
  await runTask(agent, [id])
  const n = fetch.calls.length
  const again = await runTask(agent, [id])
  assert.equal(again.items[0].status, 'reutilizado')
  assert.equal(again.status, 'completado')
  assert.equal(fetch.calls.length, n, 'no se vuelve a consultar ninguna fuente')
  assert.equal(agent.listFichas().length, 1)
  assert.deepEqual(agent.listBusinesses(), [], 'ya no está pendiente')
  await runTask(agent, [id], { force: true })
  assert.ok(fetch.calls.length > n)
  assert.equal(agent.listFichas().length, 1)
})

test('pausa y reanudación', async () => {
  const { agent } = makeAgent({ routes: { [OSM('node/101')]: osmJson({ name: 'Casa Lola' }) } })
  const [id] = importCp(agent, [cpItem(UUID1)])
  const t = agent.createTask({ businessIds: [id] }) // el agente aún no está arrancado
  agent.pause(t.id)
  agent.start()
  await agent.idle()
  assert.equal(agent.getTask(t.id).status, 'pendiente')
  assert.equal(agent.getTask(t.id).paused, true)
  agent.resume(t.id)
  await agent.idle()
  assert.equal(agent.getTask(t.id).status, 'completado')
  await agent.stop()
})

test('recupera una tarea interrumpida (corte a mitad) al volver a arrancar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pfcr-'))
  const routes = { [OSM('node/101')]: osmJson({ name: 'Casa Lola' }), [OSM('node/102')]: osmJson({ name: 'Bar Sol' }) }
  let db = openDb(dir)
  let { agent } = makeAgent({ db, routes })
  const ids = importCp(agent, [cpItem(UUID1), cpItem(UUID2, { name: 'Bar Sol', originalId: 'node/102' })])
  const t = agent.createTask({ businessIds: ids })
  // Simula el corte: un negocio quedó «investigando» y el proceso murió.
  db.prepare("update task_items set status = 'investigando', attempts = 1 where task_id = ? and position = 0").run(t.id)
  db.close()

  db = openDb(dir)
  ;({ agent } = makeAgent({ db, routes }))
  agent.start()
  await agent.idle()
  const task = agent.getTask(t.id)
  assert.equal(task.status, 'completado')
  assert.equal(task.items[0].attempts, 2)
  assert.ok(agent.logs({ taskId: t.id }).some((l) => /Recuperada tras una interrupción/.test(l.message)))
  assert.equal(agent.listFichas({ taskId: t.id }).length, 2)
  await agent.stop()
  db.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('exporta JSON y CSV', async () => {
  const { agent } = makeAgent({ routes: { [OSM('node/101')]: osmJson({ name: 'Casa Lola', phone: '952000111' }) } })
  const [id] = importCp(agent, [cpItem(UUID1)])
  const task = await runTask(agent, [id])
  const json = agent.results(task.id)
  assert.equal(json.agent, 'pf-contact-researcher')
  assert.equal(json.fichas.length, 1)
  assert.equal(json.fichas[0].fields.telefono.status, 'pendiente')
  const rows = parseCsv(agent.fichasCsv(json.fichas))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].nombre, 'Casa Lola')
  assert.equal(rows[0].telefono, '+34 952 00 01 11')
  assert.equal(rows[0].telefono_estado, 'Pendiente de verificar')
  assert.equal(rows[0].telefono_fuente, 'https://www.openstreetmap.org/node/101')
  assert.equal(rows[0].ficticio, 'no')
})

test('no inventa: sin fuentes aplicables todo queda «no encontrado» y se avisa', async () => {
  const { agent, fetch } = makeAgent()
  const [id] = agent.importBusinesses(parseRows('manual', [{ name: 'Negocio Sin Pistas', city: 'Nerja' }]).ok)
  const task = await runTask(agent, [id])
  assert.equal(task.items[0].status, 'parcial')
  const f = agent.getFicha(id)
  for (const k of ['telefono', 'email', 'web', 'formulario', 'redes']) assert.equal(f.fields[k].status, 'no_encontrado', k)
  assert.equal(fetch.calls.length, 0)
  assert.ok(agent.logs({ taskId: task.id }).some((l) => /Ninguna fuente activa/.test(l.message)))
})

test('los ejemplos ficticios nunca tocan la red, y los negocios reales nunca reciben datos de ejemplo', async () => {
  const { agent, fetch } = makeAgent({ routes: { [OSM('node/101')]: osmJson({ name: 'Casa Lola' }) } })
  const ex = agent.importBusinesses(examples())
  const [real] = importCp(agent, [cpItem(UUID1)])
  await runTask(agent, [...ex, real])
  assert.ok(fetch.calls.every((c) => !c.url.includes('.example')), 'ninguna petición real a webs de ejemplo')
  assert.equal(fetch.calls.length, 1, 'solo OSM para el negocio real')
  const realF = agent.getFicha(real)
  assert.equal(realF.example, false)
  assert.ok(realF.sources.every((s) => !s.provider.startsWith('ejemplo')))
  const sol = agent.getFicha('ejemplo:1')
  assert.equal(sol.example, true)
  assert.equal(sol.fields.telefono.status, 'confirmado')
  assert.equal(sol.discarded.possiblePersonalEmails, 1)
  assert.equal(agent.getFicha('ejemplo:3').identity.status, 'contradictorio')
  assert.equal(agent.getFicha('ejemplo:2').fields.telefono.value, '+34600000021', 'elige el Bar La Plaza de Villaficticia, no el de otro pueblo')
})

test('seguridad: no se leen webs en redes internas', async () => {
  const { agent, fetch } = makeAgent()
  const [id] = agent.importBusinesses(parseRows('manual', [{ name: 'Casa Lola', city: 'Nerja', web: 'http://intranet.empresa.es/admin' }, { name: 'Otra', city: 'Nerja', web: 'http://127.0.0.1:8080/' }]).ok)
  await runTask(agent, [id])
  assert.equal(fetch.calls.length, 0)
  const f = agent.getFicha(id)
  assert.equal(f.sources.find((s) => s.provider === 'website').status, 'fallo')
  assert.match(f.sources.find((s) => s.provider === 'website').note, /no pública/)
})

test('robots.txt que prohíbe la web: no se lee y se anota', async () => {
  const { agent, fetch } = makeAgent({
    routes: {
      [OSM('node/101')]: osmJson({ name: 'Casa Lola', website: 'https://www.casalola.es' }),
      'https://www.casalola.es/robots.txt': { body: 'User-agent: *\nDisallow: /', type: 'text/plain' },
      'https://www.casalola.es': { body: CASA_LOLA_HTML },
    },
  })
  const [id] = importCp(agent, [cpItem(UUID1)])
  const task = await runTask(agent, [id])
  assert.ok(!fetch.calls.some((c) => c.url === 'https://www.casalola.es'))
  assert.equal(task.items[0].status, 'completado')
  assert.match(agent.getFicha(id).sources.find((s) => s.provider === 'website').note, /robots\.txt no permite/)
})

test('si ninguna fuente responde, no se pisa la ficha buena ni se da por buena la vacía', async () => {
  let down = false
  const { agent } = makeAgent({ routes: { [OSM('node/102')]: () => (down ? { status: 503 } : osmJson({ name: 'Bar Sol', phone: '952111222' })), [OSM('node/101')]: { status: 503 } } })
  const [sol, lola] = importCp(agent, [cpItem(UUID2, { name: 'Bar Sol', originalId: 'node/102' }), cpItem(UUID1)])
  await runTask(agent, [sol, lola])
  down = true
  const t = await runTask(agent, [sol, lola], { force: true })
  assert.equal(t.status, 'error')
  assert.equal(agent.getFicha(sol).fields.telefono.value, '+34952111222', 'se conserva la anterior')
  // La que nunca respondió no cuenta como vigente: el siguiente encargo la vuelve a buscar.
  assert.notEqual((await runTask(agent, [lola])).items[0].status, 'reutilizado')
})

test('CITYPULSE: «peluquerías» y «Nerja» se traducen a códigos y se filtra por categoría', async () => {
  const cfg = { citypulse: { url: 'https://cp.test', key: 'k' } }
  const seen = []
  const f = async (url) => { seen.push(url); return { status: 200, json: async () => ({ data: { items: [{ name: 'A', category: 'hairdresser' }, { name: 'B', category: 'dentist' }], nextOffset: null, candidates: 2 } }) } }
  const r = await fetchCitypulseProspects(cfg, { cities: 'Nerja', sector: 'peluquerías', limit: 20 }, f)
  assert.deepEqual(seen, ['https://cp.test/v1/prospects?limit=100&cities=nerja&offset=0&need=citas'])
  assert.deepEqual([r.items.map((x) => x.name), r.candidates], [['A'], 1])
  await assert.rejects(fetchCitypulseProspects(cfg, { sector: 'pizzerías' }, f), /no distingue ese tipo/)
})
