import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskError } from '../src/agent.js'
import { openDb } from '../src/db.js'
import { exampleConsents, exampleDrafts } from '../src/importers.js'
import { createProvider } from '../src/providers.js'
import { Agent } from '../src/agent.js'
import { PASS, approveBoth, consentFor, fakeFetch, makeAgent, ready, setupApprovers, writerDraft } from './helpers.js'

const codes = (s) => s.reasons.map((r) => r.code)
const rejects = async (fn, status, re) => {
  try {
    await fn()
  } catch (e) {
    assert.ok(e instanceof TaskError, e.message)
    assert.equal(e.status, status, e.message)
    if (re) assert.match(e.message, re)
    return e
  }
  assert.fail('debía fallar')
}

test('flujo completo en simulación: dos aprobaciones → enviado (simulado, aceptado ≠ entregado)', async () => {
  const { agent } = makeAgent()
  const s0 = ready(agent)
  assert.equal(s0.status, 'pendiente_aprobacion')
  assert.deepEqual(s0.reasons, [])
  assert.equal(s0.permission.type, 'solicitud_expresa')
  let s = agent.approve(s0.id, { role: 'usuario', passphrase: PASS.usuario, sendHash: s0.sendHash })
  assert.equal(s.status, 'pendiente_aprobacion', 'una sola aprobación no basta')
  await rejects(() => agent.send(s0.id), 409, /faltan las aprobaciones/)
  s = agent.approve(s0.id, { role: 'adulto', passphrase: PASS.adulto, sendHash: s.sendHash })
  assert.equal(s.status, 'aprobado')
  s = await agent.send(s0.id)
  assert.equal(s.status, 'enviado')
  assert.equal(s.simulated, true)
  assert.equal(s.providerResult.accepted, true)
  assert.match(s.providerResult.detail, /SIMULACIÓN.*No se ha enviado ningún correo real/)
  assert.equal(agent.provider.sent.length, 1)
  assert.equal(agent.provider.sent[0].idempotencyKey, `pf-email-sender/${s0.id}`)
  // No se puede enviar otra vez.
  await rejects(() => agent.send(s0.id), 409)
  assert.equal(agent.provider.sent.length, 1)
})

test('bloquea sin permiso y explica por qué', async () => {
  const { agent } = makeAgent()
  setupApprovers(agent)
  agent.authorizeAccount(PASS)
  const { send: s } = agent.prepare(writerDraft(), 'test')
  assert.equal(s.status, 'bloqueado')
  assert.deepEqual(codes(s), ['sin_permiso'])
  await rejects(() => agent.approve(s.id, { role: 'usuario', passphrase: PASS.usuario, sendHash: s.sendHash }), 409, /constancia registrada del permiso/)
  await rejects(() => agent.send(s.id), 409, /permiso/)
  // Al registrar el permiso, se desbloquea (pero sigue sin aprobar).
  consentFor(agent)
  assert.equal(agent.getSend(s.id).status, 'pendiente_aprobacion')
})

test('bloquea sin aprobación del Writer y con contenido modificado (hash)', () => {
  const { agent } = makeAgent()
  setupApprovers(agent)
  consentFor(agent)
  agent.authorizeAccount(PASS)
  const d = writerDraft()
  const tampered = { ...d, body: d.body + '\nOferta especial añadida después', draftId: 'draft_x' }
  const { send: s1 } = agent.prepare(tampered, 'test')
  assert.equal(s1.status, 'bloqueado')
  assert.ok(codes(s1).includes('contenido_modificado'))
  const noApproval = writerDraft({ draftId: 'draft_y', approval: { valid: false, version: 1 } })
  const { send: s2 } = agent.prepare(noApproval, 'test')
  assert.ok(codes(s2).includes('sin_aprobacion_writer'))
  const otherRecipient = { ...writerDraft({ draftId: 'draft_z' }), recipient: 'otra@persona.example' }
  const { send: s3 } = agent.prepare(otherRecipient, 'test')
  assert.ok(codes(s3).includes('contenido_modificado'), 'cambiar el destinatario rompe el hash')
  assert.throws(() => agent.prepare({ ...d, status: 'pendiente_revision' }), /no está aprobado/)
  assert.throws(() => agent.prepare({ draftId: 'x' }), /Borrador no válido/)
})

test('duplicados: misma versión no crea otra solicitud; el mismo correo ya enviado se bloquea', async () => {
  const { agent } = makeAgent()
  const s = ready(agent)
  const again = agent.prepare(writerDraft(), 'test')
  assert.equal(again.created, false)
  assert.equal(again.send.id, s.id)
  approveBoth(agent, s.id)
  await agent.send(s.id)
  // El mismo contenido llega con otro id de borrador (p. ej. reimportado): bloqueado por duplicado.
  const { send: dup } = agent.prepare({ ...writerDraft(), draftId: 'draft_copia' }, 'test')
  assert.equal(dup.status, 'bloqueado')
  assert.deepEqual(codes(dup), ['duplicado'])
  // Una nueva versión del borrador ya enviado también se bloquea como duplicado.
  const v2 = writerDraft({ version: 2, body: 'Texto distinto, segunda versión, con BAJA' })
  const { send: s2 } = agent.prepare(v2, 'test')
  assert.ok(codes(s2).includes('duplicado'))
})

test('cualquier cambio anula la aprobación: nueva versión, permiso retirado, cuenta revocada', () => {
  const { agent } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  assert.equal(agent.getSend(s.id).status, 'aprobado')
  // Nueva versión del borrador → la solicitud anterior queda sustituida y sin aprobaciones.
  const { send: v2 } = agent.prepare(writerDraft({ version: 2, body: 'Cuerpo cambiado en la versión 2. BAJA' }), 'test')
  const old = agent.getSend(s.id)
  assert.equal(old.status, 'bloqueado')
  assert.deepEqual(codes(old), ['sustituido'])
  assert.ok(old.approvals.every((a) => !a.valid))
  assert.equal(v2.status, 'pendiente_aprobacion')
  assert.equal(v2.approvals.length, 0)
  // Retirar el permiso anula aprobaciones; volver a registrarlo (otro id) exige aprobar de nuevo.
  approveBoth(agent, v2.id)
  agent.withdrawConsent(agent.getSend(v2.id).permission.id)
  assert.equal(agent.getSend(v2.id).status, 'bloqueado')
  consentFor(agent)
  const after = agent.getSend(v2.id)
  assert.equal(after.status, 'pendiente_aprobacion')
  assert.ok(after.approvals.every((a) => !a.valid))
  // Revocar la cuenta bloquea y anula.
  approveBoth(agent, v2.id)
  agent.revokeAccount('test')
  const rev = agent.getSend(v2.id)
  assert.deepEqual(codes(rev), ['cuenta_no_autorizada'])
  agent.authorizeAccount(PASS)
  assert.equal(agent.getSend(v2.id).status, 'pendiente_aprobacion', 'misma cuenta reautorizada: el hash es igual pero hay que reaprobar porque el bloqueo pasó por medio')
})

test('aprobar exige la clave de cada persona y el hash de lo revisado; nadie se aprueba solo', async () => {
  const { agent } = makeAgent()
  const s = ready(agent)
  await rejects(() => agent.approve(s.id, { role: 'usuario', passphrase: undefined, sendHash: s.sendHash }), 403)
  await rejects(() => agent.approve(s.id, { role: 'adulto', passphrase: PASS.usuario, sendHash: s.sendHash }), 403, /Clave incorrecta de Adulto/)
  await rejects(() => agent.approve(s.id, { role: 'usuario', passphrase: PASS.usuario, sendHash: 'otro' }), 409, /ya no coincide/)
  await rejects(() => agent.approve(s.id, { role: 'jarvis', passphrase: 'x', sendHash: s.sendHash }), 400)
  // Aprobar dos veces con el mismo rol no cuenta como dos aprobaciones.
  agent.approve(s.id, { role: 'usuario', passphrase: PASS.usuario, sendHash: s.sendHash })
  const again = agent.approve(s.id, { role: 'usuario', passphrase: PASS.usuario, sendHash: s.sendHash })
  assert.equal(again.status, 'pendiente_aprobacion')
  assert.equal(again.approvals.filter((a) => a.valid).length, 1)
  // Las claves deben ser distintas y de 10+ caracteres.
  assert.throws(() => agent.setApprover('adulto', 'X', PASS.usuario), /clave distinta/)
  assert.throws(() => agent.setApprover('adulto', 'X', 'corta'), /10 caracteres/)
})

test('bloqueo temporal tras 5 claves incorrectas', async () => {
  const { agent } = makeAgent()
  const s = ready(agent)
  for (let i = 0; i < 5; i++) await rejects(() => agent.approve(s.id, { role: 'adulto', passphrase: `mala-clave-${i}`, sendHash: s.sendHash }), 403)
  await rejects(() => agent.approve(s.id, { role: 'adulto', passphrase: PASS.adulto, sendHash: s.sendHash }), 429, /15 minutos/)
})

test('bajas: bloquean, se guardan como hash y quitarlas exige a las dos personas', async () => {
  const { agent, db } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  agent.addSuppression('CLIENTE@empresa-prueba.example', 'Respondió BAJA', 'jarvis')
  const b = agent.getSend(s.id)
  assert.equal(b.status, 'bloqueado')
  assert.deepEqual(codes(b), ['baja'])
  assert.ok(b.approvals.every((a) => !a.valid) || b.status === 'bloqueado')
  const row = db.prepare('select * from suppressions').get()
  assert.doesNotMatch(JSON.stringify(row), /empresa-prueba/, 'no se guarda el correo en claro')
  await rejects(() => agent.removeSuppression('cliente@empresa-prueba.example', { usuario: PASS.usuario, adulto: 'mal' }), 403)
  agent.removeSuppression('cliente@empresa-prueba.example', PASS)
  assert.equal(agent.getSend(s.id).status, 'pendiente_aprobacion')
})

test('cuenta: sin autorizar bloquea; autorizar exige las dos claves', async () => {
  const { agent } = makeAgent()
  setupApprovers(agent)
  consentFor(agent)
  const { send: s } = agent.prepare(writerDraft(), 'test')
  assert.deepEqual(codes(s), ['cuenta_no_autorizada'])
  await rejects(() => agent.authorizeAccount({ usuario: PASS.usuario }), 403)
  agent.authorizeAccount(PASS)
  assert.equal(agent.getSend(s.id).status, 'pendiente_aprobacion')
})

test('rechazo del proveedor → error; volver a preparar exige aprobar otra vez', async () => {
  const { agent } = makeAgent()
  const d = writerDraft({ recipient: 'bar+rechazo@empresa-prueba.example' })
  const s = ready(agent, d)
  approveBoth(agent, s.id)
  const e = await agent.send(s.id)
  assert.equal(e.status, 'error')
  assert.equal(e.providerResult.outcome, 'rechazado')
  await rejects(() => agent.send(s.id), 409)
  const r = agent.retryAfterError(s.id)
  assert.equal(r.status, 'pendiente_aprobacion')
  assert.ok(r.approvals.every((a) => !a.valid))
})

test('resultado incierto: no se reenvía; se comprueba en el proveedor', async () => {
  const { agent } = makeAgent()
  const d = writerDraft({ recipient: 'hola+incierto@empresa-prueba.example' })
  const s = ready(agent, d)
  approveBoth(agent, s.id)
  const u = await agent.send(s.id)
  assert.equal(u.status, 'incierto')
  await rejects(() => agent.send(s.id), 409, /incierto/)
  await rejects(() => agent.retryAfterError(s.id), 409)
  // Otro borrador con el mismo correo no puede salir mientras tanto.
  const { send: dup } = agent.prepare({ ...d, draftId: 'draft_otro' }, 'test')
  assert.ok(codes(dup).includes('duplicado'))
  const v = await agent.verify(s.id)
  assert.equal(v.status, 'enviado')
  assert.match(v.providerResult.messageId, /^sim_/)
  assert.equal(agent.provider.sent.length, 1, 'no se envió dos veces')
})

test('incierto comprobado como NO enviado vuelve a pendiente y exige aprobar de nuevo', async () => {
  const { agent } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  // Forzamos un incierto sin que el proveedor lo tenga registrado.
  agent.provider.send = async () => ({ outcome: 'incierto', detail: 'sin respuesta' })
  await agent.send(s.id)
  const v = await agent.verify(s.id)
  assert.equal(v.status, 'pendiente_aprobacion')
  assert.ok(v.approvals.every((a) => !a.valid))
})

test('ejemplos ficticios: solo en simulación; Tienda sin permiso queda bloqueada', async () => {
  const { agent } = makeAgent()
  setupApprovers(agent)
  agent.authorizeAccount(PASS)
  for (const c of exampleConsents()) agent.recordConsent({ ...c, example: true })
  const results = exampleDrafts().map((d) => agent.prepare(d, 'test').send)
  const byMail = Object.fromEntries(results.map((s) => [s.recipient, s]))
  assert.deepEqual(codes(byMail['tienda@sin-rastro.example']), ['sin_permiso'])
  assert.equal(byMail['info@peluqueria-sol.example'].status, 'pendiente_aprobacion')
  // Un permiso ficticio no sirve para un borrador real del mismo correo.
  const real = writerDraft({ recipient: 'info@peluqueria-sol.example', draftId: 'draft_real' })
  assert.ok(codes(agent.prepare(real, 'test').send).includes('sin_permiso'))
  // En modo real, los ejemplos se bloquean.
  const { agent: realAgent } = makeAgent({ env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_testkey123456', SENDER_FROM: 'PF <hola@pf.example>', SENDER_REPLY_TO: 'hola@pf.example' }, fetchImpl: async () => assert.fail('no debe llamar al proveedor') })
  const ex = realAgent.prepare(exampleDrafts()[2], 'test').send
  assert.ok(codes(ex).includes('ejemplo'))
})

test('límite diario de envíos reales', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ id: crypto.randomUUID() }), { status: 200 })
  const { agent } = makeAgent({ env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_testkey123456', SENDER_FROM: 'PF <hola@pf.example>', SENDER_REPLY_TO: 'hola@pf.example', MAX_SENDS_PER_DAY: '1' }, fetchImpl })
  const s = ready(agent)
  approveBoth(agent, s.id)
  assert.equal((await agent.send(s.id)).status, 'enviado')
  consentFor(agent, 'otra@empresa-prueba.example')
  const { send: s2 } = agent.prepare(writerDraft({ recipient: 'otra@empresa-prueba.example', draftId: 'draft_2' }), 'test')
  assert.ok(codes(s2).includes('limite_diario'))
})

test('registrar un permiso exige la clave del usuario y datos coherentes', async () => {
  const { agent } = makeAgent()
  setupApprovers(agent)
  await rejects(() => agent.recordConsent({ email: 'a@b.example', type: 'solicitud_expresa', evidence: 'Formulario de la web', obtainedAt: '2026-12-01', passphrase: PASS.adulto }), 403)
  await rejects(() => agent.recordConsent({ email: 'a@b.example', type: 'me_lo_invento', evidence: 'Formulario de la web', obtainedAt: '2026-12-01', passphrase: PASS.usuario }), 400)
  await rejects(() => agent.recordConsent({ email: 'a@b.example', type: 'solicitud_expresa', evidence: 'corto', obtainedAt: '2026-12-01', passphrase: PASS.usuario }), 400)
  await rejects(() => agent.recordConsent({ email: 'a@b.example', type: 'solicitud_expresa', evidence: 'Formulario de la web', obtainedAt: '2999-01-01', passphrase: PASS.usuario }), 400)
  const c = agent.recordConsent({ email: 'A@B.example', type: 'solicitud_expresa', evidence: 'Formulario de la web', obtainedAt: '2026-12-01', passphrase: PASS.usuario })
  assert.equal(c.email, 'a@b.example')
  assert.equal(c.recordedBy, 'Pablo')
})

test('las tareas solo preparan: nunca envían ni aprueban', async () => {
  const { agent } = makeAgent()
  ready(agent, writerDraft({ draftId: 'draft_a' }))
  const t = agent.runTask({ drafts: [writerDraft({ draftId: 'draft_b', recipient: 'b@empresa-prueba.example' }), { draftId: 'roto' }], requestedBy: 'jarvis' })
  assert.equal(t.status, 'parcial')
  assert.equal(t.results[0].status, 'bloqueado')
  assert.equal(t.results[1].status, 'rechazado')
  assert.throws(() => agent.runTask({ type: 'enviar', drafts: [writerDraft()] }), /no permite enviar ni aprobar/)
  assert.equal(agent.provider.sent.length, 0)
  assert.deepEqual(agent.getTask(t.id).results.map((r) => r.status), ['bloqueado', 'rechazado'])
})

test('historial sin cuerpo ni credenciales; persistencia tras reiniciar', async () => {
  const { agent, dataDir, db } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  await agent.send(s.id)
  const rows = agent.historyRows()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 'enviado')
  assert.equal(rows[0].permission.id, s.permission.id)
  assert.equal(rows[0].approvals.filter((a) => a.valid).length, 2)
  assert.equal(rows[0].providerResult.acceptedByProvider, true)
  assert.doesNotMatch(JSON.stringify(rows), /Os escribo|clave-del|salt|re_/)
  db.close()
  const db2 = openDb(dataDir)
  const a2 = new Agent({ db: db2, config: agent.config, provider: createProvider(agent.config) })
  assert.equal(a2.getSend(s.id).status, 'enviado')
  assert.equal(a2.account().authorized, true)
  assert.equal(a2.approvers().filter((x) => x.configured).length, 2)
})

test('envío interrumpido al apagarse el servicio: queda incierto, no bloqueado ni reenviado', async () => {
  const { agent, db } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  db.prepare("update sends set status = 'enviando', attempt_at = ?, simulated = 1 where id = ?").run(agent.now(), s.id)
  assert.equal(agent.recoverInterrupted(), 1)
  assert.equal(agent.getSend(s.id).status, 'incierto')
  assert.equal(agent.recoverInterrupted(), 0)
  const v = await agent.verify(s.id) // no consta en el proveedor → hay que aprobar de nuevo
  assert.equal(v.status, 'pendiente_aprobacion')
  assert.ok(v.approvals.every((a) => !a.valid))
})

test('una versión anterior del borrador no sustituye a otra más nueva', () => {
  const { agent } = makeAgent()
  ready(agent, writerDraft({ version: 2, body: 'Versión dos. Si no queréis recibir más correos, responded BAJA.' }))
  assert.throws(() => agent.prepare(writerDraft({ version: 1 }), 't'), (e) => e.status === 409 && /anticuada/.test(e.message))
})

test('lo probado en simulación se puede enviar después con la cuenta real (con aprobaciones nuevas)', async () => {
  const { agent, db, dataDir } = makeAgent()
  const s = ready(agent)
  approveBoth(agent, s.id)
  assert.equal((await agent.send(s.id)).status, 'enviado')
  db.close()
  const env = { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_FAKE_1234567890', SENDER_FROM: 'PF <hola@pf.example>', SENDER_REPLY_TO: 'hola@pf.example' }
  const { agent: a2 } = makeAgent({ env, dir: dataDir, fetchImpl: fakeFetch(() => ({ json: { id: 'em_1' } })) })
  a2.authorizeAccount(PASS)
  const r = a2.prepare(writerDraft(), 't')
  assert.equal(r.created, true)
  assert.equal(r.send.status, 'pendiente_aprobacion')
  approveBoth(a2, r.send.id)
  const sent = await a2.send(r.send.id)
  assert.deepEqual([sent.status, sent.simulated], ['enviado', false])
  assert.equal(a2.prepare(writerDraft(), 't').created, false) // ya enviado de verdad: no se repite
})
