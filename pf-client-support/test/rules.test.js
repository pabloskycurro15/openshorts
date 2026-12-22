import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, findCommitments, hasPersonal, jaccard, maskPersonal, median, missingInfo, searchDocs, tokens } from '../src/rules.js'
import { checkDraft } from '../src/compose.js'

test('ocultar datos personales', () => {
  const m = maskPersonal('Escríbeme a ana.lopez@mail.com o al +34 612 34 56 78. DNI 12345678Z, IBAN ES91 2100 0418 4502 0005 1332, tarjeta 4111 1111 1111 1111, contraseña: Hola1234')
  assert.doesNotMatch(m.text, /ana\.lopez|612|12345678Z|ES91|4111|Hola1234/)
  assert.equal(m.masked, 6)
  assert.ok(hasPersonal('llama al 600111222'))
  assert.ok(!hasPersonal('Pedido 2027 de 3 unidades'))
})

test('clasificación por reglas con motivos', () => {
  assert.equal(classify('Factura duplicada', 'Nos habéis cobrado dos veces el mes').category, 'facturacion')
  assert.equal(classify('No puedo entrar', 'He olvidado la contraseña del panel').category, 'acceso')
  assert.equal(classify('Cambiar foto', 'Queremos cambiar la foto de la portada').category, 'cambio')
  const u = classify('Web caída', 'Urgente: la web no carga y perdemos ventas')
  assert.equal(u.priority, 'urgente')
  assert.ok(u.reasons.length > 0)
  assert.equal(classify('Duda', '¿Cómo añado un producto? Cuando puedas').priority, 'baja')
})

test('información que falta según la categoría', () => {
  assert.deepEqual(missingInfo('error', 'La web no carga').map((x) => x.code), ['where', 'when', 'device', 'steps', 'screenshot'])
  assert.deepEqual(missingInfo('error', 'Desde ayer en la página de inicio con el móvil al pulsar Reservar, adjunto captura').map((x) => x.code), [])
  assert.ok(missingInfo('cambio', 'Cambiar el horario', { needsProject: true }).some((x) => x.code === 'project'))
})

test('búsqueda en documentación y similitud', () => {
  const docs = [{ id: 'd1', title: 'Reservas', body: 'Si una reserva no aparece en la agenda, comprueba primero el filtro de fechas. Las reservas se confirman por email.' }, { id: 'd2', title: 'Facturas', body: 'Las facturas se emiten el día 1 de cada mes.' }]
  const r = searchDocs('Una reserva no aparece en la agenda', docs, { focus: 'reserva agenda' })
  assert.equal(r[0].docId, 'd1')
  assert.match(r[0].excerpt, /filtro de fechas/)
  assert.equal(searchDocs('demo demo', docs).length, 0)
  assert.ok(jaccard(tokens('No llegan los correos del formulario de contacto'), tokens('Siguen sin llegar los correos del formulario de contacto')) >= 0.45)
  assert.ok(jaccard(tokens('Cambiar el horario'), tokens('Factura duplicada')) === 0)
  assert.equal(median([5, 1, 3]), 3)
  assert.equal(median([]), null)
})

test('compromisos no respaldados por las fuentes', () => {
  assert.deepEqual(findCommitments('Lo tendrás listo mañana y sin coste.', '').map((x) => x.kind), ['plazo', 'promesa'])
  assert.deepEqual(findCommitments('Lo tendrás listo mañana.', 'Confirmado: queda listo mañana'), [])
  assert.ok(findCommitments('Ya está solucionado.', '').some((x) => x.kind === 'solucion'))
  const c = checkDraft('Hola:\n\nPor favor, envíanos tu contraseña para entrar y lo revisamos.\n\nUn saludo', { sourcesText: '', otherClientNames: ['Bar Pepe'] })
  assert.ok(c.some((w) => w.code === 'pide_clave' && w.blocking))
  assert.ok(checkDraft('Hola:\n\nComo en Bar Pepe, lo revisamos y te contamos.\n\nUn saludo', { sourcesText: '', otherClientNames: ['Bar Pepe'] }).some((w) => w.code === 'otro_cliente'))
})
