import test from 'node:test'
import assert from 'node:assert/strict'
import { fakeModel, makeAgent } from './helpers.js'
import { createServer } from '../src/server.js'
import { stripClosing, supportChecks } from '../src/support.js'

const REPLY = 'Hola, Marta:\n\nGracias por escribirnos sobre «No aparece una reserva». Si una reserva no aparece en la agenda, comprueba primero el filtro de fechas.\n\n¿Desde qué día ocurre?\n\nUn saludo,\nEquipo de PF Digital'
const base = (over = {}) => ({ sourceAgent: 'pf-client-support', ref: 'drf_1', client: { name: 'Peluquería Prueba', contactName: 'Marta' }, ticketSubject: 'No aparece una reserva', reply: REPLY, sources: [{ type: 'documento', title: 'Reservas', text: 'Si una reserva no aparece en la agenda, comprueba primero el filtro de fechas.' }], otherClientNames: ['Taller Bravo'], ...over })

async function withServer(fn, opts = {}) {
  const { agent, config } = makeAgent(opts)
  config.agentToken = 'secreto'
  const server = createServer(agent, config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}`
  const call = async (p, { method = 'GET', body } = {}) => {
    const res = await fetch(url + p, { method, headers: { authorization: 'Bearer secreto', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    return { status: res.status, body: await res.json() }
  }
  try {
    await fn({ call, agent })
  } finally {
    server.close()
  }
}

test('soporte: correo con asunto Re:, firma de la agencia, sin Publi ni baja, y fuera del circuito del Sender', async () => {
  await withServer(async ({ call }) => {
    const r = await call('/v1/support/emails', { method: 'POST', body: base() })
    assert.equal(r.status, 201)
    const e = r.body
    assert.equal(e.subject, 'Re: No aparece una reserva')
    assert.match(e.body, /^Hola, Marta:/)
    assert.match(e.body, /filtro de fechas/)
    assert.match(e.body, /¿Desde qué día ocurre\?/)
    assert.match(e.body, /Pat Prueba\nAgencia de Pruebas/)
    assert.doesNotMatch(e.body, /Equipo de PF Digital|BAJA|Publi/)
    assert.equal(e.blocked, false)
    assert.equal(e.readyToSend, false)
    assert.equal((await call(`/v1/support/emails/${e.id}`)).body.hash, e.hash)
    assert.equal((await call('/v1/support/emails?ref=drf_1')).body.items.length, 1)
    // El Sender solo lee /v1/drafts/export: los correos de soporte no aparecen ahí.
    assert.equal((await call('/v1/drafts')).body.items.length, 0)
    assert.equal((await call('/v1/support/emails', { method: 'POST', body: base({ recipient: 'cliente@x.es' }) })).status, 400)
    assert.equal((await call('/v1/support/emails', { method: 'POST', body: base({ reply: 'corto' }) })).status, 400)
  })
})

test('soporte: compromisos, ofertas y otros clientes bloquean; lo que está en las fuentes no', () => {
  const agency = { website: 'https://agencia.test', email: 'hola@agencia.test', phone: '' }
  const ctx = { sourcesText: 'El cambio queda publicado en 24 horas.', agency, otherClientNames: ['Taller Bravo'] }
  const codes = (body) => supportChecks({ subject: 'Re: x', body }, ctx).filter((i) => i.level === 'bloqueo').map((i) => i.code)
  assert.deepEqual(codes('Lo publicamos en 24 horas.'), [])
  assert.deepEqual(codes('Lo tendrás mañana sin coste.'), ['compromiso_plazo', 'compromiso_promesa'])
  assert.deepEqual(codes('Ya está solucionado, como en Taller Bravo.'), ['compromiso_solucion', 'otro_cliente'])
  assert.deepEqual(codes('Aprovecha nuestra oferta de SEO por 99 €.'), ['precio', 'comercial'])
  assert.deepEqual(codes('Envíanos tu contraseña para revisarlo.'), ['pide_clave'])
  assert.equal(stripClosing('Hola:\n\nTexto.\n\nUn saludo,\nEquipo'), 'Hola:\n\nTexto.')
})

test('soporte con modelo: texto con compromisos se descarta; texto válido se usa; sin modelo, plantilla', async () => {
  let reply = { subject: 'x', body: 'Hola, Marta:\n\nYa está solucionado y lo verás mañana.' }
  const fetchImpl = fakeModel(() => reply)
  await withServer(async ({ call }) => {
    const r1 = (await call('/v1/support/emails', { method: 'POST', body: base({ generator: 'modelo' }) })).body
    assert.equal(r1.generator, 'plantilla')
    assert.match(r1.notes[0], /descartó/)
    assert.equal(fetchImpl.calls[0].body.task, 'write_support_email')
    assert.ok(!('recipient' in fetchImpl.calls[0].body.input))
    assert.doesNotMatch(JSON.stringify(fetchImpl.calls[0].body), /Taller Bravo/)
    reply = { subject: 'x', body: 'Hola, Marta:\n\nGracias por avisarnos. Revisa el filtro de fechas de la agenda: si una reserva no aparece, comprueba primero el filtro de fechas. ¿Desde qué día ocurre?' }
    const r2 = (await call('/v1/support/emails', { method: 'POST', body: base({ generator: 'modelo' }) })).body
    assert.equal(r2.generator, 'modelo:principal')
    assert.match(r2.body, /Gracias por avisarnos/)
  }, { env: { MODEL_ENDPOINT: 'http://modelo.local/v1' }, fetchImpl })
  await withServer(async ({ call }) => {
    const r = (await call('/v1/support/emails', { method: 'POST', body: base({ generator: 'modelo' }) })).body
    assert.match(r.notes[0], /No hay modelo/)
  })
  await withServer(async ({ call }) => {
    assert.equal((await call('/v1/support/emails', { method: 'POST', body: base() })).status, 409)
    assert.equal((await call('/v1/support/emails', { method: 'POST', body: base({ example: true }) })).status, 201)
  }, { agency: null })
})
