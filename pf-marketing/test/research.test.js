import test from 'node:test'
import assert from 'node:assert/strict'
import { ResearchError, checkUrl, readCompetitorPage, robotsAllows } from '../src/research.js'
import { fakeFetch } from './helpers.js'

const HTML = `<html><head><title>Salón Ejemplo · Peluquería</title><meta name="description" content="Cortes y color en el centro"></head>
<body><h1>Tu peluquería</h1><h2>Servicios</h2><a href="https://www.instagram.com/salon">IG</a><a href="/blog/post">Blog</a><a href="/reservar">Reservar cita</a>
<script type="application/ld+json">{"@type":"HairSalon"}</script></body></html>`

test('robots.txt: grupo propio, comodín, allow más largo y $', () => {
  const txt = 'User-agent: *\nDisallow: /privado\nAllow: /privado/publico\n\nUser-agent: OtroBot\nDisallow: /'
  assert.equal(robotsAllows(txt, '/'), true)
  assert.equal(robotsAllows(txt, '/privado/x'), false)
  assert.equal(robotsAllows(txt, '/privado/publico/y'), true)
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', '/cualquier'), false)
  assert.equal(robotsAllows('User-agent: pf-marketing\nDisallow: /\nUser-agent: *\nAllow: /', '/x'), false)
  assert.equal(robotsAllows('User-agent: *\nDisallow: /*.pdf$', '/doc.pdf'), false)
  assert.equal(robotsAllows('User-agent: *\nDisallow: /*.pdf$', '/doc.pdf.html'), true)
  assert.equal(robotsAllows('', '/x'), true)
})

test('URL: solo http(s) públicas', () => {
  for (const u of ['ftp://a.com', 'http://localhost/x', 'http://192.168.1.1', 'http://10.0.0.1', 'nada', 'http://intranet']) assert.throws(() => checkUrl(u), ResearchError, u)
  assert.equal(checkUrl('https://ejemplo.com/a').hostname, 'ejemplo.com')
})

test('lee una página permitida y devuelve hechos con fuente', async () => {
  const f = fakeFetch((url) => (url.endsWith('/robots.txt') ? { text: 'User-agent: *\nDisallow: /admin', type: 'text/plain' } : { text: HTML }))
  const r = await readCompetitorPage('https://salon.example/', { fetchImpl: f, now: '2027-01-04T10:00:00Z' })
  assert.equal(f.calls.length, 2)
  assert.match(f.calls[0].headers['user-agent'], /PF-Marketing/)
  assert.equal(r.source.reference, 'https://salon.example/')
  const text = r.findings.map((x) => x.text).join('\n')
  for (const re of [/Salón Ejemplo/, /Cortes y color/, /Tu peluquería · Servicios/, /instagram/, /blog/, /reserva/, /datos estructurados/]) assert.match(text, re)
  assert.ok(r.findings.every((x) => x.type === 'hecho' && x.source === 'https://salon.example/'))
  assert.match(r.note, /UNA página/)
})

test('no lee si robots.txt lo prohíbe, si falla robots o si no es HTML', async () => {
  const deny = fakeFetch((url) => (url.endsWith('/robots.txt') ? { text: 'User-agent: *\nDisallow: /', type: 'text/plain' } : { text: HTML }))
  await assert.rejects(() => readCompetitorPage('https://salon.example/precios', { fetchImpl: deny }), /no permite/)
  assert.equal(deny.calls.length, 1)
  await assert.rejects(() => readCompetitorPage('https://salon.example/', { fetchImpl: fakeFetch(() => ({ text: 'x', status: 503 })) }), /robots.txt/)
  const noRobots = fakeFetch((url) => (url.endsWith('/robots.txt') ? { text: '', status: 404 } : { text: '{}', type: 'application/json' }))
  await assert.rejects(() => readCompetitorPage('https://salon.example/', { fetchImpl: noRobots }), /no es una página HTML/)
})
