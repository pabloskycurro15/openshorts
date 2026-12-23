import test from 'node:test'
import assert from 'node:assert/strict'
import { ResendProvider, SimulationProvider, createProvider } from '../src/providers.js'
import { redact } from '../src/secure.js'
import { PASS, approveBoth, fakeFetch, makeAgent, ready } from './helpers.js'

const KEY = 're_FAKE_test_key_1234567890'
const resend = (fetchImpl) => new ResendProvider({ apiKey: KEY, from: 'PF Digital <hola@pf.example>', replyTo: 'hola@pf.example', fetchImpl })
const msg = { to: 'a@b.example', subject: 'Asunto', text: 'Cuerpo', idempotencyKey: 'pf-email-sender/send_1' }

test('Resend: petición oficial con clave de idempotencia y baja en cabecera', async () => {
  const f = fakeFetch(() => ({ json: { id: 'em_123' } }))
  const r = await resend(f).send(msg)
  assert.deepEqual(r, { outcome: 'aceptado', messageId: 'em_123', detail: 'Aceptado por Resend', status: 200 })
  const c = f.calls[0]
  assert.equal(c.url, 'https://api.resend.com/emails')
  assert.equal(c.init.method, 'POST')
  assert.equal(c.init.headers['idempotency-key'], 'pf-email-sender/send_1')
  assert.equal(c.init.headers.authorization, `Bearer ${KEY}`)
  assert.deepEqual(c.body.to, ['a@b.example'])
  assert.equal(c.body.text, 'Cuerpo')
  assert.equal(c.body.reply_to, 'hola@pf.example')
  assert.equal(c.body.headers['List-Unsubscribe'], '<mailto:hola@pf.example?subject=BAJA>')
})

test('Resend: 5xx y red → incierto; 4xx → rechazado; sin exponer la clave', async () => {
  assert.equal((await resend(fakeFetch(() => ({ status: 500, json: { message: 'boom' } }))).send(msg)).outcome, 'incierto')
  assert.equal((await resend(fakeFetch(() => new Error('ECONNRESET'))).send(msg)).outcome, 'incierto')
  const r = await resend(fakeFetch(() => ({ status: 403, json: { message: `domain not verified for ${KEY}` } }))).send(msg)
  assert.equal(r.outcome, 'rechazado')
  assert.doesNotMatch(r.detail, /re_FAKE/)
  assert.equal((await resend(fakeFetch(() => ({ status: 409, json: { message: 'idempotency conflict' } }))).send(msg)).outcome, 'incierto') // hubo otro intento: pudo salir
})

test('Resend: comprobar un incierto buscando en la lista de envíos', async () => {
  const attemptAt = '2026-12-21T10:00:00.000Z'
  const found = await resend(fakeFetch(() => ({ json: { has_more: false, data: [{ id: 'em_9', to: ['a@b.example'], subject: 'Asunto', created_at: '2026-12-21T10:00:01.000Z', last_event: 'delivered' }] } }))).verify({ to: 'a@b.example', subject: 'Asunto', attemptAt })
  assert.deepEqual({ found: found.found, id: found.messageId, ev: found.lastEvent }, { found: true, id: 'em_9', ev: 'delivered' })
  const none = await resend(fakeFetch(() => ({ json: { has_more: false, data: [] } }))).verify({ to: 'a@b.example', subject: 'Asunto', attemptAt })
  assert.deepEqual([none.found, none.certain], [false, true])
  // La lista no llega hasta el momento del intento: no se puede asegurar nada.
  const partial = await resend(fakeFetch(() => ({ json: { has_more: true, data: [{ id: 'x', to: ['z@z.example'], subject: 'Otro', created_at: '2026-12-21T12:00:00.000Z' }] } }))).verify({ to: 'a@b.example', subject: 'Asunto', attemptAt })
  assert.deepEqual([partial.found, partial.certain], [false, false])
  const down = await resend(fakeFetch(() => new Error('timeout'))).verify({ to: 'a@b.example', subject: 'Asunto', attemptAt })
  assert.deepEqual([down.found, down.certain], [false, false])
})

test('cuenta Resend incompleta no está lista; la huella cambia si cambia la clave', () => {
  const a = new ResendProvider({ apiKey: '', from: '', replyTo: '' }).account()
  assert.equal(a.ready, false)
  assert.match(a.problem, /RESEND_API_KEY.*SENDER_FROM.*SENDER_REPLY_TO/)
  const f1 = resend().account().fingerprint
  const f2 = new ResendProvider({ apiKey: 're_otra_clave_123456', from: 'PF Digital <hola@pf.example>', replyTo: 'hola@pf.example' }).account().fingerprint
  assert.notEqual(f1, f2)
  assert.doesNotMatch(JSON.stringify(resend().account()), /re_FAKE/)
  assert.ok(createProvider({ provider: 'simulacion' }) instanceof SimulationProvider)
  assert.throws(() => createProvider({ provider: 'gmail' }), /desconocido/)
})

test('cambiar la clave del proveedor exige volver a autorizar la cuenta', () => {
  const env = { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: KEY, SENDER_FROM: 'PF <hola@pf.example>', SENDER_REPLY_TO: 'hola@pf.example' }
  const { agent, dataDir } = makeAgent({ env, fetchImpl: fakeFetch(() => ({ json: { id: 'em_1' } })) })
  const s = ready(agent)
  approveBoth(agent, s.id)
  agent.db.close()
  const { agent: a2 } = makeAgent({ env: { ...env, RESEND_API_KEY: 're_nueva_clave_99999' }, dir: dataDir })
  assert.equal(a2.account().authorized, false)
  const s2 = a2.getSend(s.id)
  a2.evaluate(s.id)
  assert.deepEqual(a2.getSend(s.id).reasons.map((r) => r.code), ['cuenta_no_autorizada'])
  assert.ok(s2)
})

test('envío real con Resend falso: aceptado ≠ entregado; registros sin clave', async () => {
  const f = fakeFetch((url) => (url.endsWith('/emails') ? { json: { id: 'em_42' } } : { json: { last_event: 'delivered' } }))
  const { agent } = makeAgent({ env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: KEY, SENDER_FROM: 'PF <hola@pf.example>', SENDER_REPLY_TO: 'hola@pf.example' }, fetchImpl: f })
  const s = ready(agent)
  approveBoth(agent, s.id)
  const sent = await agent.send(s.id)
  assert.equal(sent.status, 'enviado')
  assert.equal(sent.simulated, false)
  assert.equal(sent.providerResult.messageId, 'em_42')
  assert.equal(sent.providerResult.lastEvent, undefined, 'tras aceptar no se sabe si se entregó')
  const ref = await agent.refreshProviderStatus(s.id)
  assert.equal(ref.providerResult.lastEvent, 'delivered')
  const all = JSON.stringify([agent.events(), agent.historyRows(), agent.listSends()])
  assert.doesNotMatch(all, /re_FAKE/)
  assert.equal(redact(`Bearer ${KEY} y ${KEY}`), 'Bearer [oculto] y [clave oculta]')
  assert.equal(PASS.usuario.length >= 10, true)
})
