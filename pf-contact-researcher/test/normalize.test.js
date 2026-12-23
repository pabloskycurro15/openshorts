import test from 'node:test'
import assert from 'node:assert/strict'
import { emailKind, extractEmails, nameSimilarity, normalizePhone, normalizeUrl, socialFromTag, socialProfile, textMentions, addressMatches, isDirectoryHost } from '../src/normalize.js'
import { parseRobots, robotsDecision, isPrivateAddress } from '../src/http.js'
import { parseHtml } from '../src/providers/website.js'
import { parseCsv, toCsv } from '../src/csv.js'

test('teléfonos españoles a E.164', () => {
  assert.equal(normalizePhone('952 52 15 55'), '+34952521555')
  assert.equal(normalizePhone('+34 600-000-001'), '+34600000001')
  assert.equal(normalizePhone('0034 952521555'), '+34952521555')
  assert.equal(normalizePhone('tel:+34600000001'), '+34600000001')
  assert.equal(normalizePhone('12345'), null)
  assert.equal(normalizePhone('+44 20 7946 0958'), '+442079460958')
  assert.equal(normalizePhone('500 000 000'), null, 'no es un prefijo español de teléfono')
})

test('correos: genéricos sí, posibles personales no', () => {
  assert.equal(emailKind('info@negocio.es', 'Bar Pepe', 'negocio.es'), 'role')
  assert.equal(emailKind('reservas.nerja@gmail.com', 'Bar Pepe', null), 'role')
  assert.equal(emailKind('barpepe@gmail.com', 'Bar Pepe', null), 'brand', 'lleva el nombre del negocio')
  assert.equal(emailKind('mlopez@gmail.com', 'Bar Sol', null), 'personal')
  assert.equal(emailKind('bamboonerja@gmail.com', 'Bamboo', null), 'brand')
  assert.equal(emailKind('laura.martinez@negocio.es', 'Peluquería Sol', 'negocio.es'), 'personal')
  assert.deepEqual(extractEmails('foto logo@2x.png y info@sitio.es, x@example.com'), ['info@sitio.es'])
})

test('redes sociales: perfiles sí, enlaces de compartir y perfiles personales de LinkedIn no', () => {
  assert.deepEqual(socialProfile('https://www.instagram.com/Mi.Negocio/?hl=es'), { network: 'instagram', url: 'https://www.instagram.com/mi.negocio' })
  assert.equal(socialProfile('https://www.facebook.com/sharer/sharer.php?u=x'), null)
  assert.equal(socialProfile('https://twitter.com/intent/tweet?text=hola'), null)
  assert.equal(socialProfile('https://www.linkedin.com/in/juan-perez'), null)
  assert.equal(socialProfile('https://www.linkedin.com/company/acme')?.network, 'linkedin')
  assert.equal(socialFromTag('instagram', '@minegocio')?.url, 'https://www.instagram.com/minegocio')
})

test('URLs y directorios', () => {
  assert.equal(normalizeUrl('www.Negocio.es/'), 'https://www.negocio.es')
  assert.equal(normalizeUrl('javascript:alert(1)'), null)
  assert.ok(isDirectoryHost('tripadvisor.es'))
  assert.ok(isDirectoryHost('m.facebook.com'))
  assert.ok(!isDirectoryHost('restaurantebamboo.es'))
})

test('nombres parecidos: palabras distintivas, ignorando genéricas y el municipio', () => {
  assert.equal(nameSimilarity('Restaurante Bamboo', 'Bamboo Nerja', 'Nerja'), 1)
  assert.ok(nameSimilarity('Bar La Plaza', 'Bar El Puerto') < 0.66)
  assert.equal(nameSimilarity('Peluquería Rosi', 'Peluqueria Rossi'), 0, 'palabras de menos de 5 letras deben coincidir exactas')
  assert.equal(nameSimilarity('Hostal Marissa', 'Hostal Marisa'), 1, 'una errata en palabras largas se tolera')
  assert.ok(textMentions('Bienvenidos a Casa Lola, tapas en Nerja', 'Casa Lola') >= 0.66)
})

test('direcciones', () => {
  assert.ok(addressMatches({ street: 'Calle Pintada', number: '12' }, 'Estamos en C/ Pintada, 12 - Nerja'))
  assert.ok(!addressMatches({ street: 'Calle Pintada', number: '12' }, 'Calle Pintada 14, Nerja'))
})

test('robots.txt', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /privado\nAllow: /privado/publico\n\nUser-agent: OtroBot\nDisallow: /', 'PF-Contact-Researcher/0.1')
  assert.equal(robotsDecision(rules, '/contacto'), true)
  assert.equal(robotsDecision(rules, '/privado/x'), false)
  assert.equal(robotsDecision(rules, '/privado/publico/x'), true)
  const mine = parseRobots('User-agent: *\nDisallow:\n\nUser-agent: pf-contact-researcher\nDisallow: /', 'PF-Contact-Researcher/0.1')
  assert.equal(robotsDecision(mine, '/'), false, 'un grupo para nuestro agente manda sobre el general')
})

test('direcciones privadas bloqueadas', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', 'ff02::1', '::7f00:1']) assert.ok(isPrivateAddress(ip), ip)
  for (const ip of ['93.184.216.34', '::ffff:93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946']) assert.ok(!isPrivateAddress(ip), ip)
})

test('CSV: ida y vuelta con fórmulas neutralizadas', () => {
  const csv = toCsv(['a', 'b'], [['=HACK()', 'x;y'], ['línea\nnueva', '"comillas"']])
  assert.ok(csv.startsWith('\uFEFF'))
  assert.deepEqual(parseCsv(csv), [{ a: '=HACK()', b: 'x;y' }, { a: 'línea\nnueva', b: '"comillas"' }])
})

test('páginas raras: enlaces mal escritos, comentarios y HTML malicioso', () => {
  const p = parseHtml('<title>Bar</title><a href="mailto:%">x</a><a href="tel:%E0%">y</a><!-- tel. 952 11 22 33 --><p>Tel. 952 52 15 55</p><form action="/x"><textarea></textarea></form>', 'https://a.org/')
  assert.deepEqual(p.phones, ['+34952521555'])
  assert.equal(p.hasContactForm, true)
  for (const x of ['<a href="', '<form>', '<script>', '<!--', '<title>', '<a href="a">', '<', '<meta ']) {
    const t = Date.now()
    parseHtml(x.repeat(60_000), 'https://a.org/')
    assert.ok(Date.now() - t < 2500, `${x} tarda ${Date.now() - t} ms`)
  }
})
