import test from 'node:test'
import assert from 'node:assert/strict'
import { PlanError, TEMPLATES, detectType, parseModelPlan, parseRequest, validatePlan } from '../src/planner.js'
import { addWorkdays, computeSchedule, isWorkday, workdaysBetween } from '../src/schedule.js'
import { chooseAgent } from '../src/catalog.js'

test('parseRequest: tipo, cliente, fecha límite, presupuesto y requisitos deducidos', () => {
  const p = parseRequest('Desarrolla una web para la peluquería Rizos con inicio, servicios, galería y contacto. Debe tener botón de reservar. Fecha límite 30/01/2027. Presupuesto máximo 600 €.', '2027-01-04')
  assert.equal(p.type, 'web')
  assert.match(p.client, /peluquería Rizos/)
  assert.equal(p.deadline.date, '2027-01-30')
  assert.equal(p.budgetEur, 600)
  assert.ok(p.requirements.some((r) => /galer/.test(r.text)))
  assert.ok(p.requirements.some((r) => /reservar/.test(r.text)))
  assert.ok(p.requirements.every((r) => r.source === 'deducido del encargo'))
  assert.equal(parseRequest('Prepara un informe para un cliente en 2 semanas', '2027-01-04').deadline.date, '2027-01-18')
  assert.equal(parseRequest('Hazlo antes del 3 de enero por favor', '2027-01-04').deadline.date, '2028-01-03')
  assert.throws(() => parseRequest('corto', '2027-01-04'), PlanError)
})

test('detectType reconoce los tipos y deja genérico lo que no encaja', () => {
  assert.equal(detectType('Crea una app móvil de reservas'), 'app')
  assert.equal(detectType('Busca clínicas y verifica sus contactos'), 'captacion')
  assert.equal(detectType('Automatiza el envío de facturas con n8n'), 'automatizacion')
  assert.equal(detectType('Analiza las ventas del trimestre'), 'analisis')
  assert.equal(detectType('Redacta un manual de bienvenida'), 'documento')
  assert.equal(detectType('Organiza la mudanza de la oficina'), 'generico')
})

test('todas las plantillas son válidas e incluyen revisión de PF QUALITY y autorización en lo externo', () => {
  for (const [type, make] of Object.entries(TEMPLATES)) {
    const plan = validatePlan(make())
    assert.ok(plan.some((t) => t.kind === 'revision'), type)
    for (const t of plan.filter((x) => x.kind === 'externa')) assert.ok(t.requiresAuth, `${type}.${t.key}`)
  }
})

test('validatePlan rechaza ciclos, dependencias inexistentes, capacidades desconocidas y planes sin revisión', () => {
  const base = TEMPLATES.generico()
  const cyc = base.map((t) => (t.key === 'requisitos' ? { ...t, deps: ['informar'] } : t))
  assert.throws(() => validatePlan(cyc), /ciclo|circular/i)
  assert.throws(() => validatePlan([...base, { key: 'extra', title: 'Extra', capability: 'magia', hours: 1, deps: [] }]), /capacidad/i)
  assert.throws(() => validatePlan([...base, { key: 'extra', title: 'Extra', capability: 'redaccion', hours: 1, deps: ['nada'] }]), /nada/)
  assert.throws(() => validatePlan(base.filter((t) => t.kind !== 'revision' && t.kind !== 'correccion').map((t) => ({ ...t, deps: t.deps.filter((d) => !['revision', 'correcciones'].includes(d)) }))), /revisi/i)
})

test('parseModelPlan: añade gestión, fuerza la revisión y deja lo externo tras la entrega', () => {
  const raw = 'Aquí va: ' + JSON.stringify({ tasks: [
    { key: 'guion', title: 'Guion del vídeo', capability: 'redaccion', hours: 3 },
    { key: 'montaje', title: 'Montaje', capability: 'desarrollo_web', hours: 5, deps: ['guion'], workType: 'generico' },
    { key: 'qa', title: 'Revisión', capability: 'redaccion', kind: 'revision', hours: 1, deps: ['montaje'] },
    { key: 'arreglos', title: 'Arreglos', capability: 'correcciones', kind: 'correccion', hours: 2 },
    { key: 'subir', title: 'Subir a redes', capability: 'publicacion', kind: 'externa', requiresAuth: 'publicacion', hours: 1, deps: ['qa'] },
    { key: 'entrega', title: 'Entrega del modelo', capability: 'gestion', hours: 1 },
  ] })
  const plan = validatePlan(parseModelPlan(raw))
  const by = Object.fromEntries(plan.map((t) => [t.key, t]))
  assert.deepEqual(by.guion.deps, ['confirmar'])
  assert.equal(by.qa.capability, 'revision_calidad')
  assert.deepEqual(by.arreglos.deps, ['qa'])
  assert.deepEqual(by.subir.deps, ['entrega'])
  assert.deepEqual(by.informar.deps, ['subir'])
  assert.equal(by.entrega.title, 'Preparar la entrega')
  assert.throws(() => parseModelPlan('no hay json'), PlanError)
  assert.throws(() => parseModelPlan(JSON.stringify({ tasks: [{ key: 'solo', title: 'x', capability: 'redaccion', hours: 1 }] })), /revisi/i)
})

test('calendario laboral y ruta crítica', () => {
  assert.equal(isWorkday('2027-01-09'), false)
  assert.equal(addWorkdays('2027-01-08', 1), '2027-01-11')
  assert.equal(workdaysBetween('2027-01-04', '2027-01-11'), 6)
  const tasks = [
    { key: 'a', deps: [], hours: 6, status: 'pendiente' },
    { key: 'b', deps: ['a'], hours: 12, status: 'pendiente' },
    { key: 'c', deps: ['a'], hours: 3, status: 'pendiente' },
    { key: 'd', deps: ['b', 'c'], hours: 6, status: 'pendiente' },
  ]
  const s = computeSchedule(tasks, { today: '2027-01-04', startDate: '2027-01-04', deadline: '2027-01-15', hoursPerDay: 6 })
  assert.equal(s.projectedEnd, '2027-01-07')
  assert.equal(s.tasks.get('b').critical, true)
  assert.equal(s.tasks.get('c').critical, false)
  assert.ok(s.tasks.get('c').slackHours >= 9)
  assert.equal(s.atRisk, false)
  assert.equal(computeSchedule(tasks, { today: '2027-01-04', startDate: '2027-01-04', deadline: '2027-01-05', hoursPerDay: 6 }).atRisk, true)
  const done = computeSchedule(tasks.map((t) => (t.key === 'a' ? { ...t, status: 'completada' } : t)), { today: '2027-01-04', startDate: '2027-01-04', deadline: null, hoursPerDay: 6 })
  assert.equal(done.remainingHours, 21)
})

test('asignación: prefiere agentes que existen y conectados; avisa si no hay ninguno', () => {
  const r = chooseAgent('contactos', { configured: () => false, load: () => 0, maxActive: 3 })
  assert.equal(r.agent, 'pf-contact-researcher')
  assert.equal(r.warning, 'agente_no_conectado')
  const p = chooseAgent('desarrollo_web', { configured: () => false, load: () => 0, maxActive: 3 })
  assert.equal(p.agent, 'programming-agent')
  assert.equal(p.warning, 'agente_no_conectado')
  assert.equal(chooseAgent('diseno_web').agent, 'pf-design')
  assert.equal(chooseAgent('redaccion').warning, 'agente_no_existe')
  // Ningún agente hace aplicaciones: van a una persona, con aviso.
  assert.deepEqual([chooseAgent('desarrollo_app').agent, chooseAgent('desarrollo_app').warning], ['persona', 'sin_agente'])
  assert.equal(chooseAgent('decision', { configured: () => false, load: () => 0, maxActive: 3 }).agent, 'persona')
  assert.equal(chooseAgent('revision_calidad', { configured: (a) => a === 'pf-quality', load: () => 0, maxActive: 3 }).warning, null)
})
