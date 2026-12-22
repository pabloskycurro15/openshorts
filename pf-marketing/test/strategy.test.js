import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeBriefing } from '../src/briefing.js'
import { checkDraft, draftFromTemplate, parseModelDraft } from '../src/copy.js'
import { buildCalendar, buildSeo, buildStrategy, defineKpis } from '../src/strategy.js'
import { BRIEF } from './helpers.js'

const client = { name: 'Peluquería Prueba', sector: 'peluquería', location: 'Getafe', website: 'https://prueba.example' }
const a = analyzeBriefing(BRIEF, { today: '2027-01-04', client })

test('estrategia justificada y etiquetada; sin presupuesto no hay anuncios', () => {
  const s = buildStrategy(a, client)
  assert.equal(s.pillars.length, 5)
  assert.ok(s.pillars.every((p) => p.why && p.type === 'recomendación'))
  assert.ok(s.channels.some((c) => c.channel === 'google_ads'))
  assert.deepEqual(s.budgetSplit.map((b) => [b.channel, b.share, b.amountEur, b.type]), [['google_ads', 100, 300, 'estimación']])
  assert.equal(s.positioning.type, 'hipótesis')
  const free = analyzeBriefing('Peluquería en Getafe. Queremos más reservas con Instagram y Google Ads.', { today: '2027-01-04', client })
  const s2 = buildStrategy(free, client)
  assert.ok(!s2.channels.some((c) => ['google_ads', 'meta_ads'].includes(c.channel)))
  assert.ok(s2.discarded.some((d) => d.channel === 'google_ads' && /Sin presupuesto/.test(d.why)))
  assert.ok(!defineKpis(free).some((k) => ['cpa', 'cpl', 'ctr'].includes(k.key)))
})

test('SEO: palabras clave como hipótesis SIN volumen; KPI con objetivo solo si lo da el cliente', () => {
  const seo = buildSeo(a, client)
  assert.ok(seo.keywords.length >= 6)
  assert.ok(seo.keywords.every((k) => k.volume === null && k.type === 'hipótesis' && /SIN VERIFICAR/.test(k.note)))
  assert.ok(seo.local.some((x) => /Perfil de Empresa de Google/.test(x.action)))
  const kpis = defineKpis(a)
  assert.equal(kpis.find((k) => k.key === 'reservas').target, 40)
  assert.equal(kpis.find((k) => k.key === 'cpa').target, null)
})

test('calendario editorial: dentro del periodo, rotando pilares, con límite', () => {
  const s = buildStrategy(a, client)
  const items = buildCalendar(s, { start: '2027-01-04', end: '2027-01-31' })
  assert.ok(items.length >= 12)
  assert.ok(items.every((i) => i.date >= '2027-01-04' && i.date <= '2027-01-31'))
  assert.ok(new Set(items.map((i) => i.pillar)).size === 5)
  assert.ok(!items.some((i) => i.channel === 'google_ads'))
  assert.equal(buildCalendar(s, { start: '2027-01-04', end: '2028-01-04', max: 20 }).length, 20)
})

test('textos: plantillas por canal y comprobaciones', () => {
  const s = buildStrategy(a, client)
  const ad = draftFromTemplate({ client, analysis: a, strategy: s, item: { channel: 'google_ads', format: 'anuncio_busqueda', pillar: 'Anuncio', topic: 'x' } })
  assert.equal(ad.kind, 'anuncio_busqueda')
  assert.ok(checkDraft({ ...ad, channel: 'google_ads' }).ok)
  const long = checkDraft({ kind: 'anuncio_busqueda', channel: 'google_ads', content: { headlines: ['Uno', 'Dos', 'Un título que claramente supera los treinta'], descriptions: ['ok'] } })
  assert.ok(long.issues.some((i) => i.code === 'longitud'))
  const bad = checkDraft({ kind: 'post', channel: 'instagram', content: { text: 'Somos la mejor peluquería de Getafe, resultados garantizados. «Me encantó, volveré» - Laura. Más de 500 clientes y 20 años.' } }, { facts: ['Getafe'] })
  const codes = bad.issues.map((i) => i.code)
  for (const c of ['afirmacion', 'testimonio', 'cifra_sin_fuente']) assert.ok(codes.includes(c), c)
  assert.equal(bad.ok, false)
  const sourced = checkDraft({ kind: 'post', channel: 'instagram', content: { text: 'Llevamos 20 años en el barrio.' } }, { facts: ['Abrimos hace 20 años'] })
  assert.ok(!sourced.issues.some((i) => i.code === 'cifra_sin_fuente'))
  const mail = checkDraft({ kind: 'newsletter', channel: 'email', content: { subject: 'Hola', body: 'Texto del correo sin opción para dejar de recibirlo, bastante largo para no estar vacío.' } })
  assert.ok(mail.issues.some((i) => i.code === 'lssi' && i.severity === 'critico'))
  assert.ok(checkDraft({ kind: 'post', channel: 'x', content: { text: 'a'.repeat(281) } }).issues.some((i) => i.code === 'longitud' && i.severity === 'alto'))
  const marker = checkDraft({ kind: 'post', channel: 'instagram', content: { text: 'Reserva aquí: [ENLACE DE RESERVA] [DEMO]' } })
  assert.deepEqual(marker.issues.filter((i) => i.code === 'marcador').length, 1)
})

test('salida de un modelo: solo JSON con los campos del formato', () => {
  assert.deepEqual(parseModelDraft('Aquí va: {"text":"Hola"}', 'post'), { text: 'Hola' })
  assert.equal(parseModelDraft('{"primary":"x"}', 'anuncio_social'), null)
  assert.equal(parseModelDraft('sin json', 'post'), null)
})
