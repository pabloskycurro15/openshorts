import test from 'node:test'
import assert from 'node:assert/strict'
import { buildContext, normalizeSubmission } from '../src/content.js'
import { extractRequirements, verifyConstraint, verifyRequirement } from '../src/requirements.js'
import { decide, scoreReview, DEFAULT_WEIGHTS } from '../src/scoring.js'
import { compareReviews, lineDiff } from '../src/diff.js'
import { parseModelReview, wantsModel } from '../src/modelReview.js'
import { contrast } from '../src/checks/web.js'
import { check, issue, makeAgent, review } from './helpers.js'

const ctxOf = (s) => buildContext(normalizeSubmission({ sourceAgent: 'xx', workType: 'generico', request: 'r', ...s }))

test('extrae requisitos, listas, esenciales y restricciones del encargo', () => {
  const { requirements, constraints } = extractRequirements({ text: 'Crea una web con: inicio, servicios y contacto. Es imprescindible un formulario de reserva. Sin precios. Máximo 200 palabras.', requirements: [], constraints: [] })
  const texts = requirements.map((r) => r.text)
  assert.ok(texts.includes('inicio') && texts.includes('servicios') && texts.includes('contacto'))
  assert.ok(requirements.find((r) => /formulario/.test(r.text)).essential)
  assert.equal(constraints.length, 2)
  // Con requisitos explícitos, el texto solo aporta restricciones
  const ex = extractRequirements({ text: 'App de citas. Sin anuncios.', requirements: [{ text: 'Calendario', essential: true }], constraints: [] })
  assert.deepEqual(ex.requirements.map((r) => r.text), ['Calendario'])
  assert.equal(ex.constraints.length, 1)
})

test('verificación estructural: adaptable, botón, página, PWA y pruebas', () => {
  const html = '<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width"><style>@media (max-width:600px){a{display:block}}</style></head><body><h1>Hola</h1><a href="/reserva">Reservar cita</a><section id="galeria"><h2>Galería</h2></section></body></html>'
  const ctx = ctxOf({ workType: 'web', result: html })
  assert.equal(verifyRequirement({ text: 'diseño adaptable a móviles' }, ctx).status, 'cumplido')
  assert.equal(verifyRequirement({ text: 'un botón de reservar cita' }, ctx).status, 'cumplido')
  assert.equal(verifyRequirement({ text: 'página de galería' }, ctx).status, 'cumplido')
  const sinViewport = ctxOf({ workType: 'web', result: '<html><body><h1>x</h1></body></html>' })
  assert.equal(verifyRequirement({ text: 'diseño adaptable a móviles' }, sinViewport).status, 'incumplido')
  const pwa = ctxOf({ workType: 'app', files: { 'index.html': '<html><link rel="manifest" href="m.json"></html>', 'm.json': '{}' } })
  assert.equal(verifyRequirement({ text: 'que funcione sin conexión (PWA)' }, pwa).status, 'incumplido')
  const tests = ctxOf({ workType: 'app', result: 'código', artifacts: { tests: { passed: 3, failed: 1 } } })
  assert.equal(verifyRequirement({ text: 'que tenga pruebas automáticas' }, tests).status, 'cumplido')
  assert.equal(verifyRequirement({ text: 'que las pruebas pasen correctamente' }, tests).status, 'incumplido')
  // Coincidencia de texto: parcial = sin verificar, nunca «cumplido» inventado
  assert.equal(verifyRequirement({ text: 'sección de testimonios de clientes reales' }, ctx).status, 'incumplido')
  assert.equal(verifyRequirement({ text: 'mapa interactivo de ubicación' }, ctx).status, 'no_encontrado')
})

test('restricciones: palabras, emojis, idioma y «sin X»', () => {
  const ctx = ctxOf({ result: 'Hola, os escribo para ofrecer una web para la peluquería de la plaza. Es una página con los servicios y el horario, y un botón para pedir cita en el momento 😀. Precio: 300 €' })
  assert.equal(verifyConstraint('Máximo 5 palabras', ctx).status, 'incumplido')
  assert.equal(verifyConstraint('Máximo 100 palabras', ctx).status, 'cumplido')
  assert.equal(verifyConstraint('Sin emojis', ctx).status, 'incumplido')
  assert.equal(verifyConstraint('Sin precios', ctx).status, 'incumplido')
  assert.equal(verifyConstraint('En español', ctx).status, 'cumplido')
})

test('contraste WCAG', () => {
  assert.ok(contrast('#000000', '#ffffff') > 20)
  assert.ok(contrast('#777777', '#888888') < 2)
})

test('decisión: nunca aprueba con críticos, rechaza si es esencial, evidencia insuficiente si no se pudo evaluar', () => {
  const base = { score: 95, coverage: 90, requirements: [], pendingChecks: [], approveMin: 70, minCoverage: 50 }
  assert.equal(decide({ ...base, issues: [{ severity: 'critico', essential: true }] }).decision, 'REJECTED')
  assert.equal(decide({ ...base, issues: [{ severity: 'critico' }] }).decision, 'NEEDS_REVISION')
  assert.equal(decide({ ...base, coverage: 20, issues: [] }).decision, 'INSUFFICIENT_EVIDENCE')
  assert.equal(decide({ ...base, score: null, issues: [] }).decision, 'INSUFFICIENT_EVIDENCE')
  assert.equal(decide({ ...base, issues: [], requirements: [{ essential: true, status: 'no_verificable', text: 'x' }] }).decision, 'INSUFFICIENT_EVIDENCE')
  assert.equal(decide({ ...base, issues: [{ severity: 'alto' }] }).decision, 'NEEDS_REVISION')
  assert.equal(decide({ ...base, score: 60, issues: [] }).decision, 'NEEDS_REVISION')
  assert.equal(decide({ ...base, issues: [{ severity: 'bajo' }] }).decision, 'APPROVED_WITH_NOTES')
  assert.equal(decide({ ...base, issues: [], pendingChecks: [{ id: 'x' }] }).decision, 'APPROVED_WITH_NOTES')
  assert.equal(decide({ ...base, issues: [] }).decision, 'APPROVED')
})

test('puntuación: solo cuentan los criterios evaluados y los pesos suman 100', () => {
  for (const [t, w] of Object.entries(DEFAULT_WEIGHTS)) assert.equal(Object.values(w).reduce((a, b) => a + b, 0), 100, t)
  const checks = [{ status: 'superada', criterion: 'cumplimiento' }, { status: 'fallida', criterion: 'exactitud' }, { status: 'no_verificable', criterion: 'funcionalidad' }]
  const s = scoreReview({ type: 'generico', weights: DEFAULT_WEIGHTS, checks, issues: [{ severity: 'alto', criterion: 'exactitud' }] })
  assert.ok(s.score < 100 && s.score > 0)
  assert.ok(s.unevaluated.length > 0)
  assert.ok(s.coverage < 100)
})

test('comparación de versiones y diferencias de texto', () => {
  const prev = { issues: [{ check: 'a', key: '1', description: 'uno', severity: 'alto' }, { check: 'b', key: '2', description: 'dos', severity: 'bajo' }], score: 50, decision: 'NEEDS_REVISION', requirements: [] }
  const cur = { issues: [{ check: 'b', key: '2', description: 'dos', severity: 'bajo' }, { check: 'c', key: '3', description: 'tres', severity: 'medio' }], score: 80, decision: 'APPROVED_WITH_NOTES', requirements: [] }
  const c = compareReviews(prev, cur)
  assert.equal(c.resolved.length, 1)
  assert.equal(c.new.length, 1)
  assert.equal(c.persisting.length, 1)
  assert.equal(c.scoreDelta, 30)
  const d = lineDiff('a\nb\nc', 'a\nB\nc')
  assert.equal(d.added, 1)
  assert.equal(d.removed, 1)
})

test('modelo: profundidad y citas literales obligatorias', () => {
  assert.equal(wantsModel('basica', { pendingChecks: 5, pendingRequirements: 5, unevaluated: 3 }), false)
  assert.equal(wantsModel('profunda', { pendingChecks: 0, pendingRequirements: 0, unevaluated: 0 }), true)
  assert.equal(wantsModel('estandar', { pendingChecks: 0, pendingRequirements: 0, unevaluated: 0 }), false)
  assert.equal(wantsModel('estandar', { pendingChecks: 1, pendingRequirements: 0, unevaluated: 0 }), true)
  const ctx = ctxOf({ result: 'Somos expertos en webs para peluquerías desde hace años.' })
  const reqs = [{ index: 1, text: 'webs', status: 'no_verificable' }, { index: 2, text: 'x', status: 'no_verificable' }]
  const out = parseModelReview(JSON.stringify({
    issues: [
      { severity: 'medio', criterion: 'exactitud', description: 'Afirmación vaga', quote: 'desde hace años', fix: 'Concretar' },
      { severity: 'critico', criterion: 'exactitud', description: 'Inventado', quote: 'esta frase no aparece', fix: '-' },
    ],
    requirements: [{ index: 1, status: 'cumplido', quote: 'webs para peluquerías' }, { index: 2, status: 'cumplido', quote: 'no está en el texto' }],
  }), ctx, reqs, 'Claude Sonnet')
  assert.equal(out.issues.length, 1)
  assert.equal(out.discarded, 2, 'una observación y una confirmación de requisito sin cita')
  assert.deepEqual(out.requirementUpdates.map((u) => u.index), [1])
  assert.equal(parseModelReview('no es json', ctx, reqs, 'x').invalid, true)
})

test('ejemplo A: web con problemas típicos', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, {
    sourceAgent: 'programming-agent', workType: 'web', request: 'Web para una peluquería con inicio y contacto. Sin precios.',
    files: { 'index.html': '<html><head><title>X</title></head><body><h1>Peluquería</h1><p>Lorem ipsum dolor</p><img src="a.jpg"><a href="#">Reservar</a><p>Corte 20 €</p><section id="contacto"><h2>Contacto</h2></section><a href="servicios.html">Servicios</a></body></html>' },
  })
  assert.ok(issue(r, /relleno/))
  assert.ok(issue(r, /texto alternativo/))
  assert.ok(issue(r, /sin destino/))
  assert.ok(issue(r, /restricción «Sin precios/))
  assert.ok(issue(r, /móviles/))
  assert.ok(issue(r, /legales/))
  assert.ok(issue(r, /no se han entregado/), 'enlace a página no entregada')
  assert.ok(issue(r, /requisito «inicio»/))
  assert.equal(check(r, 'pruebas').status, 'no_verificable')
  assert.notEqual(r.review.decision, 'APPROVED')
  for (const i of r.review.issues) for (const k of ['description', 'evidence', 'location', 'severity', 'fix', 'responsible']) assert.ok(i[k], `${i.description}: falta ${k}`)
})

test('ejemplo B: listado comercial con duplicados, sin fuentes y sin justificar', async () => {
  const { agent } = makeAgent()
  const items = [
    { name: 'Bar Uno', municipality: 'Villa', phone: '+34 600 000 001', source: 'cr', score: 70, scoreReasons: ['x'], service: 'web' },
    { name: 'Bar Uno', municipality: 'Villa', phone: '600000001', source: 'cr', score: 70, scoreReasons: ['x'], service: 'web' },
    { name: 'Bar Dos', municipality: 'Villa', phone: '+34 600 000 002', score: 60, scoreReasons: [], service: 'web' },
  ]
  const r = await review(agent, { sourceAgent: 'pf-commerce', workType: 'investigacion', request: 'Lista de 20 bares de Villa', result: { opportunities: items } })
  assert.ok(issue(r, /repetido/))
  assert.ok(issue(r, /sin fuente/))
  assert.ok(issue(r, /sin justificar/))
  assert.ok(issue(r, /Se pidieron 20/))
  assert.equal(issue(r, /sin fuente/).responsible, 'pf-contact-researcher')
  assert.equal(r.review.decision, 'NEEDS_REVISION')
})

test('ejemplo C: correo comercial (no lo envía, solo revisa)', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, {
    sourceAgent: 'pf-email-writer', workType: 'email', request: 'Correo para Peluquería Luna. Máximo 80 palabras.', meta: { businessName: 'Peluquería Luna' },
    result: { subject: 'Hola', body: 'Estimado cliente: somos la mejor agencia y triplicamos tus ventas un 300% garantizado.', recipient: '' },
  })
  assert.ok(issue(r, /no recibir más correos/))
  assert.ok(r.review.issues.filter((i) => /sin fuente/.test(i.description)).length >= 3)
  assert.ok(issue(r, /No menciona al negocio/))
  assert.ok(!issue(r, /requisito «Correo para/))
  assert.ok(issue(r, /saludo/i))
  assert.ok(r.review.issues.every((i) => i.responsible === 'pf-email-writer'))
})

test('presupuesto: detecta cálculos incorrectos', async () => {
  const { agent } = makeAgent()
  const bad = await review(agent, { sourceAgent: 'pf-commerce', workType: 'presupuesto', request: 'Presupuesto con IVA', result: { items: [{ concepto: 'A', cantidad: 2, precio: 100, total: 200 }, { concepto: 'B', cantidad: 1, precio: 50, total: 60 }], subtotal: 250, taxRate: 21, iva: 52.5, total: 302.5 } })
  assert.ok(bad.review.issues.some((i) => i.severity === 'critico'))
  assert.notEqual(bad.review.decision, 'APPROVED')
})

test('automatización: pasos externos sin autorización y bucles sin límite', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, { sourceAgent: 'automation-agent', workType: 'automatizacion', request: 'Flujo que avise a los clientes', result: { trigger: 'cron', steps: [{ type: 'send_email', to: 'clientes' }], retries: -1 } })
  assert.ok(r.review.issues.some((i) => i.severity === 'critico' && /autoriza/i.test(i.description)))
  assert.ok(issue(r, /reintent|límite|infinit/i))
})

test('credenciales y datos personales: se detectan y se ocultan en el informe', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, { sourceAgent: 'documents-agent', workType: 'documento', request: 'Informe', result: 'Clave: sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789. IBAN ES9121000418450200051332.' })
  const cred = r.review.issues.find((i) => i.check === 'credenciales')
  assert.equal(cred.severity, 'critico')
  assert.ok(!JSON.stringify(r.review).includes('abcdefghijklmnopqrstuvwxyz0123456789'))
  assert.ok(r.review.requiresHuman)
})
