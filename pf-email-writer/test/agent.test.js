import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fromFicha, parseBusinesses } from '../src/business.js'
import { exampleFichas } from '../src/importers.js'
import { openDb } from '../src/db.js'
import { contentHash } from '../src/agent.js'
import { fakeModel, loadExamples, makeAgent, realBusiness, runTask } from './helpers.js'

const one = async (agent, businessId, serviceId, extra = {}) => {
  const t = await runTask(agent, { businessIds: [businessId], serviceId, ...extra })
  return { task: t, draft: t.items[0].draftId ? agent.getDraft(t.items[0].draftId) : null }
}

test('lee la ficha del Contact Researcher: solo lo confirmado cuenta como verificado', () => {
  const [peluqueria, bar, cafe] = exampleFichas().map(fromFicha)
  assert.deepEqual(peluqueria.emails, { verified: ['info@peluqueria-sol.example'], unverified: [] })
  assert.deepEqual(peluqueria.web, { url: 'https://peluqueria-sol.example', verified: true })
  assert.equal(peluqueria.socials[0].network, 'instagram')
  assert.deepEqual(peluqueria.need, { label: 'Reserva de citas online', nature: 'hipótesis' })
  assert.equal(peluqueria.evidences[0].verified, true)
  assert.deepEqual(bar.emails, { verified: [], unverified: [] })
  assert.deepEqual(cafe.emails, { verified: [], unverified: ['hola@cafe-duplicado.example'] })
  assert.equal(cafe.web.verified, false)
  const { ok, errors } = parseBusinesses([{ fields: {} }, { name: 'Manual', email: 'mal' }, { name: 'Bien', email: 'a@b.test' }])
  assert.equal(ok.length, 1)
  assert.equal(ok[0].emails.verified.length, 0, 'un correo escrito a mano no cuenta como verificado')
  assert.equal(errors.length, 2)
})

test('plantilla: asunto y cuerpo personalizados, sin inventar y con baja', async () => {
  const { agent } = makeAgent()
  loadExamples(agent)
  const { draft: d } = await one(agent, 'ejemplo:1', 'web')
  assert.equal(d.status, 'pendiente_revision')
  assert.equal(d.recipient, 'info@peluqueria-sol.example')
  assert.equal(d.generator, 'plantilla')
  assert.equal(d.version, 1)
  assert.match(d.subject, /^Publi: Página web · \[EJEMPLO\] Peluquería Sol de Prueba$/)
  assert.match(d.body, /^Hola, equipo de \[EJEMPLO\] Peluquería Sol de Prueba:/)
  assert.match(d.body, /Nos hemos fijado en que vuestra web no tiene un sistema para reservar cita\./, 'menciona la evidencia verificada')
  assert.doesNotMatch(d.body, /Reserva de citas online/, 'la hipótesis de CITYPULSE no se presenta como hecho')
  assert.doesNotMatch(d.body, /€|precio/i, 'sin precio configurado no hay precio')
  assert.match(d.body, /responde a este mensaje con la palabra BAJA/)
  assert.match(d.body, /Ana Ejemplo\n.*Agencia Ficticia/)
  assert.deepEqual(d.checks.map((c) => c.code), ['ejemplo'])
  assert.ok(d.createdAt && d.businessId === 'ejemplo:1')

  // Servicio con precio configurado: aparece tal cual.
  const { draft: r } = await one(agent, 'ejemplo:1', 'reservas')
  assert.match(r.body, /el precio es desde 00 €/)
  assert.ok(!r.checks.some((c) => c.code === 'precio_no_configurado'))
  await agent.stop()
})

test('sin correo verificado: no hay destinatario y no se puede aprobar; uno sin confirmar exige confirmación', async () => {
  const { agent } = makeAgent()
  loadExamples(agent)
  const { draft: bar } = await one(agent, 'ejemplo:2', 'web')
  assert.equal(bar.recipient, '')
  assert.ok(bar.checks.some((c) => c.code === 'sin_destinatario' && c.level === 'bloqueo'))
  assert.throws(() => agent.approve(bar.id, { version: 1 }), /No se puede aprobar: Sin destinatario/)

  const { draft: cafe } = await one(agent, 'ejemplo:3', 'web')
  const edited = agent.editDraft(cafe.id, { recipient: 'hola@cafe-duplicado.example', baseVersion: 1 })
  assert.equal(edited.version, 2)
  assert.equal(edited.checks.find((c) => c.code === 'destinatario_no_verificado').level, 'confirmar')
  assert.throws(() => agent.approve(cafe.id, { version: 2 }), (e) => e.status === 409 && /confirmarlo expresamente/.test(e.message))
  const ok = agent.approve(cafe.id, { version: 2, confirmUnverifiedRecipient: true, approvedBy: 'Pat' })
  assert.equal(ok.status, 'aprobado')
  assert.ok(ok.approval.acknowledged.some((c) => c.code === 'destinatario_no_verificado'))
  await agent.stop()
})

test('editar, aprobar una versión exacta y volver a revisión si cambia el texto o el destinatario', async () => {
  const { agent } = makeAgent()
  agent.importBusinesses(parseBusinesses([realBusiness({ evidences: [{ text: 'la web no carga en el móvil', verified: true }] })]).ok)
  const { draft: d } = await one(agent, 'est:real-1', 'web')
  assert.equal(d.example, false)
  assert.deepEqual(d.checks, [])

  // La versión hay que indicarla: aprobar «a ciegas» o una versión vieja no vale.
  assert.throws(() => agent.approve(d.id, {}), (e) => e.status === 409)
  const e2 = agent.editDraft(d.id, { subject: 'Publi: Una web para Taller Real', baseVersion: 1, actor: 'Pat' })
  assert.equal(e2.version, 2)
  assert.throws(() => agent.approve(d.id, { version: 1 }), /la actual es la 2/)
  assert.throws(() => agent.editDraft(d.id, { body: 'x', baseVersion: 1 }), /ha cambiado/)

  const a = agent.approve(d.id, { version: 2, approvedBy: 'Pat' })
  assert.equal(a.status, 'aprobado')
  assert.equal(a.approval.version, 2)
  assert.equal(a.approval.hash, contentHash({ recipient: a.recipient, subject: a.subject, body: a.body }))
  assert.equal(a.approval.valid, true)
  assert.throws(() => agent.approve(d.id, { version: 2 }), /estado «aprobado»/)

  // Guardar sin cambios no anula nada.
  assert.equal(agent.editDraft(d.id, { subject: a.subject, baseVersion: 2 }).status, 'aprobado')

  // Cambiar el texto anula la aprobación.
  const e3 = agent.editDraft(d.id, { body: a.body.replace('Hola', 'Buenas'), baseVersion: 2 })
  assert.equal(e3.status, 'pendiente_revision')
  assert.equal(e3.version, 3)
  assert.equal(e3.approval.valid, false)
  assert.ok(e3.approval.revokedAt)
  const a3 = agent.approve(d.id, { version: 3 })
  assert.equal(a3.approval.version, 3)

  // Cambiar el destinatario también.
  const e4 = agent.editDraft(d.id, { recipient: 'otro@taller-real.test', baseVersion: 3 })
  assert.equal(e4.status, 'pendiente_revision')
  assert.equal(e4.checks.find((c) => c.code === 'destinatario_no_verificado').level, 'confirmar')

  // Descartar y reabrir.
  assert.equal(agent.discard(d.id, { reason: 'no encaja' }).status, 'descartado')
  assert.throws(() => agent.editDraft(d.id, { body: 'x' }), /descartado/)
  assert.equal(agent.reopen(d.id).status, 'borrador')
  assert.deepEqual(agent.getDraft(d.id).versions.map((v) => v.generator), ['plantilla', 'edicion', 'edicion', 'edicion'])
  const actions = agent.history({ draftId: d.id }).map((e) => e.action).reverse()
  assert.deepEqual(actions, ['creado', 'editado', 'aprobado', 'aprobacion_anulada', 'editado', 'aprobado', 'aprobacion_anulada', 'editado', 'descartado', 'reabierto'])
  await agent.stop()
})

test('bloqueos: huecos sin rellenar, precio no configurado y falta de baja', async () => {
  const { agent } = makeAgent({ agency: { name: 'PF Digital', senderName: '[tu nombre]', email: '', services: [{ id: 'web', name: { es: 'Web' }, description: { es: '[descripción]' }, price: null }] } })
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  const { draft: d } = await one(agent, 'est:real-1', 'web')
  assert.ok(d.checks.some((c) => c.code === 'huecos'))
  assert.throws(() => agent.approve(d.id, { version: 1 }), /Quedan datos sin rellenar/)

  const clean = d.body.replace(/\[[^\]]+\]/g, 'algo')
  const priced = agent.editDraft(d.id, { body: `${clean}\nCuesta 99 € al mes.`, baseVersion: 1 })
  assert.ok(priced.checks.some((c) => c.code === 'precio_no_configurado' && c.level === 'bloqueo'))
  const noOptOut = agent.editDraft(d.id, { body: 'Hola, equipo de Taller Real:\n\nOs ofrecemos una web.\n\nUn saludo', baseVersion: 2 })
  assert.ok(noOptOut.checks.some((c) => c.code === 'sin_baja'))
  await agent.stop()
})

test('modelo de IA: cualquier proveedor por HTTP; firma y baja las pone el agente; lo inventado se avisa', async () => {
  const fetchImpl = fakeModel({ subject: 'Una web para Taller Real', body: 'Hola, equipo de Taller Real:\n\nComo hablamos, os garantizamos más clientes. Mirad https://inventado.test\n\n¿Lo hablamos?' })
  const { agent } = makeAgent({ fetchImpl, env: { MODEL_TOKEN_JARVIS: 'secreto-de-prueba' } })
  agent.registerModel({ id: 'jarvis', label: 'JARVIS', endpoint: 'http://jarvis.local/model', tokenEnv: 'MODEL_TOKEN_JARVIS' })
  agent.setDefaultModel('jarvis')
  agent.importBusinesses(parseBusinesses([realBusiness({ need: 'Presencia web', evidences: [{ text: 'no aparece en Google Maps', verified: false }] })]).ok)
  const { draft: d } = await one(agent, 'est:real-1', 'web')
  assert.equal(d.generator, 'modelo:jarvis')
  assert.equal(d.status, 'pendiente_revision')
  assert.match(d.subject, /^Publi: Una web para Taller Real$/)
  assert.match(d.body, /Pat Prueba\nAgencia de Pruebas/)
  assert.match(d.body, /BAJA/)
  const codes = d.checks.map((c) => c.code)
  for (const c of ['trato_previo', 'promesa', 'enlace_desconocido']) assert.ok(codes.includes(c), c)

  const call = fetchImpl.calls[0]
  assert.equal(call.headers.authorization, 'Bearer secreto-de-prueba')
  assert.equal(call.body.task, 'write_email')
  assert.deepEqual(call.body.input.business.verifiedEvidence, [])
  assert.deepEqual(call.body.input.business.hypotheses, ['Presencia web', 'no aparece en Google Maps'])
  assert.equal(call.body.input.service.price, null)
  assert.ok(!JSON.stringify(call.body).includes('info@taller-real.test'), 'el correo del destinatario no se manda al modelo')

  // El token nunca se guarda: solo el nombre de la variable.
  assert.throws(() => agent.registerModel({ id: 'x', endpoint: 'http://a.test', tokenEnv: 'sk-abc123' }), /NOMBRE/)
  assert.ok(!JSON.stringify(agent.db.prepare('select * from models').all()).includes('secreto-de-prueba'))
  await agent.stop()
})

test('si el modelo falla no se simula nada: el negocio queda en error y no hay borrador', async () => {
  const { agent } = makeAgent({ fetchImpl: fakeModel({ status: 500, json: {} }) })
  agent.registerModel({ id: 'm', endpoint: 'http://modelo.test' })
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  const { task } = await one(agent, 'est:real-1', 'web', { generator: 'modelo', modelId: 'm' })
  assert.equal(task.status, 'error')
  assert.match(task.items[0].message, /HTTP 500/)
  assert.equal(agent.listDrafts().length, 0)

  // Sin modelo y en un idioma sin plantilla: se pide redactar a mano.
  agent.setDefaultModel(null)
  const de = await one(agent, 'est:real-1', 'web', { language: 'de' })
  assert.match(de.task.items[0].message, /Redáctalo a mano/)
  const manual = await one(agent, 'est:real-1', 'web', { language: 'de', generator: 'manual' })
  assert.equal(manual.draft.status, 'borrador')
  assert.ok(manual.draft.checks.some((c) => c.code === 'huecos'))
  await agent.stop()
})

test('lotes: no duplica borradores; force añade una versión al mismo borrador', async () => {
  const { agent } = makeAgent()
  const ids = loadExamples(agent)
  const t1 = await runTask(agent, { businessIds: ids, serviceId: 'web' })
  assert.equal(t1.status, 'completado')
  assert.equal(t1.progress.counts.completado, 4)
  const t2 = await runTask(agent, { businessIds: ids, serviceId: 'web' })
  assert.equal(t2.progress.counts.omitido, 4)
  const first = agent.getDraft(t1.items[0].draftId)
  agent.approve(first.id, { version: 1 })
  const t3 = await runTask(agent, { businessIds: [ids[0]], serviceId: 'web', force: true })
  assert.equal(t3.items[0].draftId, first.id)
  const after = agent.getDraft(first.id)
  assert.equal(after.version, 2)
  assert.equal(after.status, 'pendiente_revision', 'rehacer un aprobado lo devuelve a revisión')
  assert.equal(agent.listDrafts().length, 4)
  assert.throws(() => agent.createTask({ businessIds: ['no-existe'], serviceId: 'web' }), /no recibidos/)
  assert.throws(() => agent.createTask({ businessIds: ids, serviceId: '' }), /serviceId/)
  await agent.stop()
})

test('exportación JSON: solo lo aprobado y real está listo para enviar, con hash comprobable', async () => {
  const { agent } = makeAgent()
  loadExamples(agent)
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  await runTask(agent, { businessIds: ['ejemplo:1', 'est:real-1'], serviceId: 'web' })
  for (const d of agent.listDrafts()) agent.approve(d.id, { version: d.version })
  const out = agent.exportDrafts()
  assert.equal(out.agent, 'pf-email-writer')
  assert.equal(out.count, 2)
  const real = out.items.find((d) => d.businessId === 'est:real-1')
  const fake = out.items.find((d) => d.businessId === 'ejemplo:1')
  assert.equal(real.readyToSend, true)
  assert.equal(fake.readyToSend, false, 'un ejemplo ficticio nunca está listo para enviar')
  const recomputed = crypto.createHash('sha256').update(JSON.stringify({ recipient: real.recipient, subject: real.subject, body: real.body })).digest('hex')
  assert.equal(real.hash, recomputed)
  assert.equal(real.approval.hash, recomputed)
  for (const k of ['recipient', 'subject', 'body', 'businessId', 'status', 'createdAt']) assert.ok(k in real, k)
  assert.equal(agent.exportDrafts({ status: 'descartado' }).count, 0)
  await agent.stop()
})

test('agencia sin configurar: los negocios reales no se redactan; los ejemplos sí, con la agencia ficticia', async () => {
  const { agent } = makeAgent({ agency: null })
  loadExamples(agent)
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  const t = await runTask(agent, { businessIds: ['ejemplo:1', 'est:real-1'], serviceId: 'web' })
  assert.equal(t.status, 'parcial')
  assert.match(t.items[1].message, /Falta configurar PF Digital/)
  await agent.stop()
})

test('se guarda en disco y sobrevive a un reinicio, también a mitad de una tarea', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pfew-'))
  try {
    let db = openDb(dir)
    let { agent } = makeAgent({ db })
    loadExamples(agent)
    const { draft } = await one(agent, 'ejemplo:1', 'web')
    agent.approve(draft.id, { version: 1 })
    agent.db.prepare("insert into tasks (id, status, requested_by, params_json, total, created_at, updated_at) values ('task_x', 'en_curso', 't', ?, 1, 'a', 'a')").run(JSON.stringify({ serviceId: 'web', generator: 'plantilla' }))
    agent.db.prepare("insert into task_items (task_id, position, business_id, status) values ('task_x', 0, 'ejemplo:4', 'redactando')").run()
    await agent.stop()
    db.close()

    db = openDb(dir)
    ;({ agent } = makeAgent({ db }))
    const again = agent.getDraft(draft.id)
    assert.equal(again.status, 'aprobado')
    assert.equal(again.approval.valid, true)
    agent.start()
    await agent.idle()
    assert.equal(agent.getTask('task_x').status, 'completado')
    await agent.stop()
    db.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('borrar un negocio elimina sus borradores', async () => {
  const { agent } = makeAgent()
  loadExamples(agent)
  await one(agent, 'ejemplo:1', 'web')
  assert.deepEqual(agent.forgetBusiness('ejemplo:1'), { deleted: true, drafts: 1 })
  assert.equal(agent.listDrafts().length, 0)
  assert.equal(agent.db.prepare('select count(*) n from draft_versions').get().n, 0)
  await agent.stop()
})

test('evidencias añadidas a mano: solo las verificadas (con fuente) aparecen en el correo', async () => {
  const { agent } = makeAgent()
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  assert.throws(() => agent.setEvidences('est:real-1', [{ text: 'x', verified: true }]), /fuente/)
  agent.setEvidences('est:real-1', [{ text: 'la web no muestra el horario', verified: true, source: 'https://taller-real.test (revisado a mano)' }, { text: 'quizá quieran tienda online', verified: false }])
  const { draft } = await one(agent, 'est:real-1', 'web')
  assert.match(draft.body, /Nos hemos fijado en que la web no muestra el horario\./)
  assert.doesNotMatch(draft.body, /tienda online/)
  await agent.stop()
})

test('descartar, reabrir y volver a aprobar la misma versión', async () => {
  const { agent } = makeAgent()
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  const { draftId: id } = await agent.generate({ businessId: 'est:real-1', serviceId: 'web' })
  agent.approve(id, { version: 1, approvedBy: 'Pablo' })
  assert.equal(agent.discard(id).approval.valid, false)
  agent.reopen(id)
  const d = agent.approve(id, { version: 1, approvedBy: 'Pablo' })
  assert.equal(d.status, 'aprobado')
  assert.equal(d.approval.valid, true)
})

test('mientras el modelo redacta: ni borradores dobles, ni aprobación que sobreviva, ni negocio borrado que vuelva', async () => {
  let release
  const gate = () => new Promise((r) => (release = r))
  let wait = gate()
  const impl = async () => {
    await wait
    return new Response(JSON.stringify({ subject: 'Página web', body: 'Hola, hacemos páginas web para negocios locales.' }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const { agent } = makeAgent({ env: { MODEL_ENDPOINT: 'http://modelo.test/x' }, fetchImpl: impl })
  agent.importBusinesses(parseBusinesses([realBusiness()]).ok)
  const p = { businessId: 'est:real-1', serviceId: 'web' }
  const both = [agent.generate(p), agent.generate(p)]
  release()
  const r = await Promise.all(both)
  assert.deepEqual(r.map((x) => x.result).sort(), ['creado', 'omitido'])
  const id = r[0].draftId
  wait = gate()
  const again = agent.generate({ ...p, force: true })
  agent.approve(id, { version: agent.getDraft(id).version, approvedBy: 'Pablo' })
  release()
  await again
  assert.equal(agent.getDraft(id).status, 'pendiente_revision')
  wait = gate()
  const last = agent.generate({ ...p, force: true })
  agent.forgetBusiness('est:real-1')
  release()
  await assert.rejects(last, (e) => e.status === 409)
  assert.equal(agent.listDrafts().length, 0)
})
