import test from 'node:test'
import assert from 'node:assert/strict'
import { loadDemo } from '../fixtures/demo.js'
import { PASS, WEB, clock, fakeFetch, makeAgent, report, task } from './helpers.js'

// PF QUALITY falso: ronda 1 pide correcciones, ronda 2 aprueba. JARVIS falso: acepta avisos.
function fakeServices() {
  let n = 0
  return fakeFetch((url, init) => {
    if (url.startsWith('http://jarvis.test')) return { json: { ok: true } }
    if (url.endsWith('/v1/reviews') && init.method === 'POST') return { status: 202, json: { id: `rev_${++n}`, chainId: 'chn_1' } }
    const m = /\/v1\/reviews\/(rev_\d)(\/corrections)?$/.exec(url)
    if (m && !m[2]) return { json: { id: m[1], status: 'completada', chainId: 'chn_1', chainStatus: m[1] === 'rev_1' ? 'pendiente_correccion' : 'aprobado', review: { decision: m[1] === 'rev_1' ? 'NEEDS_REVISION' : 'APPROVED', score: m[1] === 'rev_1' ? 55 : 90 } } }
    if (m && m[2]) return { json: { chainId: 'chn_1', byAgent: m[1] === 'rev_1' ? { 'programming-agent': [{ id: 'iss_1', severity: 'alto', description: 'Falta la galería', fix: 'Añadir galeria.html' }] } : {} } }
    return { status: 404, json: { error: { message: 'no' } } }
  })
}

test('flujo completo del ejemplo «web para una peluquería»: plan, delegación, PF QUALITY con corrección, autorización, entrega e informe a JARVIS', async () => {
  const fetchImpl = fakeServices()
  const now = clock()
  const { agent } = makeAgent({ env: { QUALITY_URL: 'http://quality.test', QUALITY_TOKEN: 'q', JARVIS_URL: 'http://jarvis.test' }, fetchImpl, now })
  agent.setAuthorizer('Responsable', PASS)
  // 1. Crear el proyecto
  const p = await agent.createProject({ request: WEB, jarvisTaskId: 'jv-42' }, 'jarvis')
  assert.equal(p.type, 'web')
  assert.equal(p.deadline, '2027-02-26')
  assert.equal(p.budgetEur, 600)
  assert.equal(p.planOrigin, 'plantilla:web')
  // 2. Requisitos identificados automáticamente; confirmar es de una persona
  assert.equal(task(agent, p.id, 'requisitos').status, 'completada')
  assert.equal(task(agent, p.id, 'confirmar').agent, 'persona')
  assert.equal(task(agent, p.id, 'confirmar').status, 'asignada')
  assert.ok(fetchImpl.calls.some((c) => c.url === 'http://jarvis.test/v1/agent-tasks' && c.body.assigned_agent === 'persona'))
  assert.equal(task(agent, p.id, 'diseno').status, 'pendiente')
  await report(agent, p.id, 'confirmar', { status: 'completada', requirements: ['Inicio', 'Servicios', 'Galería', 'Contacto', 'Botón de reservar'] })
  assert.equal(agent.getProject(p.id).requirements[0].source, 'confirmado por una persona')
  // 3. Diseño: tarea con subtareas, asignadas a los agentes por capacidad
  const asg = agent.assignments()
  assert.deepEqual(asg.map((a) => a.agent).sort(), ['documents-agent', 'pf-design', 'pf-design'])
  assert.equal(task(agent, p.id, 'diseno').status, 'en_curso')
  for (const k of ['estructura', 'textos', 'estilo']) await report(agent, p.id, k, { status: 'completada', result: `${k} lista` })
  assert.equal(task(agent, p.id, 'diseno').status, 'completada')
  // 4. Desarrollo delegado: exige entregable
  await assert.rejects(() => report(agent, p.id, 'maquetacion', { status: 'completada' }), /result o files/)
  await report(agent, p.id, 'maquetacion', { status: 'en_curso', progress: 50 })
  assert.ok(agent.getProject(p.id).progress > 20)
  await report(agent, p.id, 'maquetacion', { status: 'completada', files: { 'index.html': '<h1>Rizos</h1>' } })
  await report(agent, p.id, 'funciones', { status: 'completada', files: { 'reservar.html': '<button>Reservar</button>' } })
  await report(agent, p.id, 'legales', { status: 'completada', files: { 'aviso.html': 'Aviso legal' } })
  // 5. Revisión solicitada a PF QUALITY con el encargo, los requisitos y los archivos
  assert.equal(task(agent, p.id, 'revision').status, 'en_revision')
  const sent = fetchImpl.calls.find((c) => c.url === 'http://quality.test/v1/reviews')
  assert.equal(sent.body.workType, 'web')
  assert.deepEqual(Object.keys(sent.body.files).sort(), ['aviso.html', 'index.html', 'reservar.html'])
  assert.equal(sent.body.request.requirements.length, 5)
  assert.equal(sent.headers.authorization, 'Bearer q')
  // 6. PF QUALITY pide correcciones: se asignan al agente que hizo el trabajo, con la lista
  await agent.tick()
  const corr = task(agent, p.id, 'correcciones')
  assert.equal(corr.status, 'asignada')
  assert.equal(corr.agent, 'programming-agent')
  assert.equal(corr.round, 1)
  assert.equal(JSON.parse(corr.review_json).corrections[0].description, 'Falta la galería')
  assert.equal(task(agent, p.id, 'revision').status, 'esperando_correcciones')
  assert.equal(agent.getProject(p.id).qualityApproved, false)
  await report(agent, p.id, 'correcciones', { status: 'completada', files: { 'index.html': '<h1>Rizos</h1><a href="galeria.html">Galería</a>', 'galeria.html': 'fotos' } })
  // La versión corregida vuelve a PF QUALITY en la misma cadena
  const second = fetchImpl.calls.filter((c) => c.url === 'http://quality.test/v1/reviews')[1]
  assert.equal(second.body.chainId, 'chn_1')
  assert.ok(second.body.files['galeria.html'])
  await agent.tick()
  const g = agent.getProject(p.id)
  assert.equal(g.qualityApproved, true)
  assert.equal(task(agent, p.id, 'revision').status, 'completada')
  assert.ok(g.decisions.some((d) => d.kind === 'correcciones') && g.decisions.some((d) => d.kind === 'calidad'))
  // 7. Entrega preparada; publicar espera autorización (acción externa con gasto)
  assert.equal(task(agent, p.id, 'entrega').status, 'completada')
  assert.ok(JSON.parse(task(agent, p.id, 'entrega').result_json).result.deliverables.length >= 2)
  assert.equal(task(agent, p.id, 'publicar').status, 'esperando_autorizacion')
  assert.equal(g.status, 'en_curso')
  const auth = agent.listAuthorizations({ status: 'pendiente' })[0]
  assert.equal(auth.kind, 'publicacion')
  await assert.rejects(() => agent.decideAuthorization(auth.id, { approve: true, passphrase: 'mala-clave-123' }), /incorrecta/)
  await agent.decideAuthorization(auth.id, { approve: true, passphrase: PASS })
  assert.equal(task(agent, p.id, 'publicar').status, 'asignada')
  await report(agent, p.id, 'publicar', { status: 'completada', result: 'Publicada en el dominio del cliente' })
  // 8. Informe final a JARVIS y proyecto terminado
  const done = agent.getProject(p.id)
  assert.equal(done.status, 'completado')
  assert.equal(done.progress, 100)
  await agent.idle()
  const final = fetchImpl.calls.find((c) => c.url === 'http://jarvis.test/v1/agent-results' && c.body.report)
  assert.equal(final.body.report.status, 'completado')
  assert.equal(final.body.report.quality.approved, true)
  assert.equal(final.body.report.quality.rounds, 2)
  assert.ok(done.history.some((h) => h.action === 'proyecto_completado'))
  assert.ok(done.decisions.some((d) => d.title.includes('JARVIS')))
})

test('sin PF QUALITY conectado: la revisión se bloquea, el proyecto no se cierra solo y una persona puede cerrarlo con su clave', async () => {
  const { agent } = makeAgent({ now: clock() })
  const p = await agent.createProject({ request: 'Redacta un manual de bienvenida para empleados nuevos.' })
  assert.equal(p.type, 'documento')
  await report(agent, p.id, 'confirmar', { status: 'completada' })
  await report(agent, p.id, 'investigar', { status: 'completada', result: 'notas' })
  await report(agent, p.id, 'redactar', { status: 'completada', result: 'Manual...' })
  const rev = task(agent, p.id, 'revision')
  assert.equal(rev.status, 'bloqueada')
  assert.match(rev.blocker, /PF QUALITY no está conectado/)
  assert.equal(agent.getProject(p.id).health, 'bloqueado')
  await assert.rejects(() => agent.closeProject(p.id, { action: 'completar', passphrase: PASS }), /No hay persona responsable/)
  agent.setAuthorizer('Ana', PASS)
  const closed = await agent.closeProject(p.id, { action: 'completar', passphrase: PASS, note: 'Revisado a mano' })
  assert.equal(closed.status, 'completado')
  assert.ok(closed.decisions.some((d) => /SIN la aprobación de PF QUALITY/.test(d.title)))
})

test('resultado de PF QUALITY informado a mano; rondas limitadas', async () => {
  const { agent } = makeAgent({ env: { MAX_REVIEW_ROUNDS: '2' }, now: clock() })
  const p = await agent.createProject({ request: 'Redacta un manual de bienvenida para empleados nuevos.' })
  for (const k of ['confirmar', 'investigar']) await report(agent, p.id, k, { status: 'completada', result: 'ok' })
  await report(agent, p.id, 'redactar', { status: 'completada', result: 'v1' })
  await assert.rejects(() => report(agent, p.id, 'revision', { decision: 'QUIZÁ' }), /decision debe ser/)
  await report(agent, p.id, 'revision', { decision: 'REJECTED', corrections: [{ description: 'Faltan apartados' }] }, 'pf-quality')
  assert.equal(task(agent, p.id, 'correcciones').status, 'asignada')
  await report(agent, p.id, 'correcciones', { status: 'completada', result: 'v2' })
  assert.equal(task(agent, p.id, 'revision').status, 'bloqueada')
  await report(agent, p.id, 'revision', { decision: 'NEEDS_REVISION' }, 'pf-quality')
  const rev = task(agent, p.id, 'revision')
  assert.equal(rev.status, 'bloqueada')
  assert.match(rev.blocker, /2 ronda/)
})

test('reintentos limitados: tras el máximo, la tarea falla y solo una persona concede otro intento', async () => {
  const { agent } = makeAgent({ env: { MAX_ATTEMPTS: '3' }, now: clock() })
  agent.setAuthorizer('Ana', PASS)
  const p = await agent.createProject({ request: 'Analiza las ventas del trimestre y prepara un informe.' })
  await report(agent, p.id, 'confirmar', { status: 'completada' })
  await report(agent, p.id, 'datos', { status: 'completada', result: 'datos' })
  await report(agent, p.id, 'analizar', { status: 'fallida', note: 'error 1' })
  assert.equal(task(agent, p.id, 'analizar').status, 'asignada')
  assert.match(task(agent, p.id, 'analizar').blocker, /reintento 2\/3/)
  await report(agent, p.id, 'analizar', { status: 'fallida', note: 'error 2' })
  await report(agent, p.id, 'analizar', { status: 'fallida', note: 'error 3' })
  const t = task(agent, p.id, 'analizar')
  assert.equal(t.status, 'fallida')
  assert.equal(t.attempts, 3)
  assert.equal(agent.getProject(p.id).health, 'bloqueado')
  await assert.rejects(() => agent.retryTask(t.id, { passphrase: 'otra-clave-mala' }), /incorrecta/)
  await agent.retryTask(t.id, { passphrase: PASS })
  assert.equal(task(agent, p.id, 'analizar').status, 'asignada')
  await report(agent, p.id, 'analizar', { status: 'fallida' })
  assert.equal(task(agent, p.id, 'analizar').status, 'fallida')
})

test('la clave se bloquea tras 5 intentos fallidos', async () => {
  const now = clock()
  const { agent } = makeAgent({ now })
  agent.setAuthorizer('Ana', PASS)
  for (let i = 0; i < 5; i++) assert.throws(() => agent.verifyAuthorizer('mal'), /incorrecta/)
  assert.throws(() => agent.verifyAuthorizer(PASS), /15 minutos/)
  now.add(0.3)
  assert.equal(agent.verifyAuthorizer(PASS), 'Ana')
})

test('presupuesto: sin presupuesto no se aprueban gastos; no se supera el máximo; ampliarlo exige clave y queda registrado', async () => {
  const { agent, dataDir } = makeAgent({ now: clock() })
  const fs = await import('node:fs')
  fs.writeFileSync(`${dataDir}/tarifas.json`, JSON.stringify({ hourly: { 'automation-agent': 30 }, external: { servicio_externo: 50 } }))
  const { agent: a2 } = makeAgent({ dir: dataDir, env: { RATES_FILE: `${dataDir}/tarifas.json` }, now: clock() })
  a2.setAuthorizer('Ana', PASS)
  const p = await a2.createProject({ request: 'Automatiza el envío de facturas con n8n.' })
  assert.equal(p.type, 'automatizacion')
  assert.equal(p.budgetEur, null)
  assert.ok(p.planNotes.some((n) => /Sin presupuesto/.test(n)))
  await report(a2, p.id, 'confirmar', { status: 'completada' })
  await report(a2, p.id, 'definir', { status: 'completada', result: 'flujo' })
  assert.equal(task(a2, p.id, 'conectar').status, 'esperando_autorizacion')
  const auth = a2.listAuthorizations({ status: 'pendiente' })[0]
  assert.equal(auth.amount_eur, 50)
  await assert.rejects(() => a2.decideAuthorization(auth.id, { approve: true, passphrase: PASS }), /no tiene presupuesto/)
  await a2.setBudget(p.id, { amountEur: 40, passphrase: PASS, reason: 'tope inicial' })
  await assert.rejects(() => a2.decideAuthorization(auth.id, { approve: true, passphrase: PASS }), /Supera el presupuesto/)
  await assert.rejects(() => a2.setBudget(p.id, { amountEur: 900, passphrase: 'no-es-la-clave' }), /incorrecta/)
  await a2.setBudget(p.id, { amountEur: 900, passphrase: PASS, reason: 'aprobado por el cliente' })
  await a2.decideAuthorization(auth.id, { approve: true, passphrase: PASS })
  const g = a2.getProject(p.id)
  assert.equal(g.costs.approvedExternalEur, 50)
  assert.ok(g.costs.estimatedEur > 0)
  assert.equal(g.costs.exampleRates, false)
  assert.ok(g.costs.unknownItems > 0, 'los agentes sin tarifa no se inventan')
  assert.equal(g.decisions.filter((d) => d.kind === 'presupuesto').length, 2)
  // Rechazar cancela la tarea
  const { agent: a3 } = makeAgent({ now: clock() })
  a3.setAuthorizer('Ana', PASS)
  const q = await a3.createProject({ request: 'Automatiza el envío de facturas con n8n.' })
  await report(a3, q.id, 'confirmar', { status: 'completada' })
  await report(a3, q.id, 'definir', { status: 'completada', result: 'flujo' })
  await a3.decideAuthorization(a3.listAuthorizations({ status: 'pendiente' })[0].id, { approve: false, passphrase: PASS, note: 'no por ahora' })
  assert.equal(task(a3, q.id, 'conectar').status, 'cancelada')
  void agent
})

test('cambio de alcance: valida, calcula el impacto y lo registra; reabre la revisión si ya estaba aprobada', async () => {
  const { agent } = makeAgent({ now: clock() })
  const p = await agent.createProject({ request: 'Redacta un manual de bienvenida para empleados nuevos. Fecha límite 8 de enero.' })
  await assert.rejects(() => agent.changeScope(p.id, { add: [{ title: 'Traducir', capability: 'magia', hours: 2 }], reason: 'cliente' }), /Capacidad desconocida/)
  await assert.rejects(() => agent.changeScope(p.id, { add: [{ title: 'Traducir', capability: 'redaccion', hours: 2 }] }), /motivo/)
  const r = await agent.changeScope(p.id, { add: [{ key: 'traducir', title: 'Traducir al inglés', capability: 'redaccion', hours: 20, deps: ['redactar'] }], reason: 'El cliente lo pide en inglés' })
  assert.equal(r.impact.hours, 20)
  assert.ok(r.impact.projectedEndAfter > r.impact.projectedEndBefore)
  assert.equal(r.impact.atRisk, true)
  assert.ok(task(agent, p.id, 'entrega').deps_json.includes('traducir'))
  const g = agent.getProject(p.id)
  assert.ok(g.decisions.some((d) => d.kind === 'cambio_alcance' && d.impact.hours === 20))
  assert.ok(g.alertsList.some((a) => a.kind === 'riesgo'))
  const conf = task(agent, p.id, 'confirmar')
  await assert.rejects(() => agent.changeScope(p.id, { remove: [conf.id], reason: 'x quitar' }), /no se puede quitar/)
  const tr = task(agent, p.id, 'traducir')
  await agent.changeScope(p.id, { remove: [tr.id], reason: 'Al final no hace falta' })
  assert.equal(task(agent, p.id, 'traducir').status, 'cancelada')
})

test('retrasos, riesgo y tareas sin noticias se detectan con el paso del tiempo', async () => {
  const now = clock()
  const { agent } = makeAgent({ env: { STALE_HOURS: '24' }, now })
  const p = await agent.createProject({ request: 'Analiza las ventas del trimestre y prepara un informe.', deadline: '2027-01-06' })
  assert.equal(p.priority, 'urgente')
  assert.ok(p.atRisk)
  assert.equal(p.health, 'en_riesgo')
  now.add(24 * 14)
  const g = agent.getProject(p.id)
  assert.equal(g.health, 'retrasado')
  assert.ok(g.alertsList.some((a) => a.kind === 'retraso' && /fecha límite/.test(a.text)))
  assert.ok(g.alertsList.some((a) => a.kind === 'sin_noticias'))
  assert.ok(agent.stats().overdueTasks > 0)
})

test('sobrecarga de un agente y agente inexistente se avisan', async () => {
  const { agent } = makeAgent({ env: { MAX_ACTIVE_PER_AGENT: '1' }, now: clock() })
  const a = await agent.createProject({ request: 'Analiza las ventas del trimestre y prepara un informe.' })
  const b = await agent.createProject({ request: 'Analiza los gastos del año y prepara un informe.' })
  for (const p of [a, b]) {
    await report(agent, p.id, 'confirmar', { status: 'completada' })
    await report(agent, p.id, 'datos', { status: 'completada', result: 'ok' })
  }
  const g = agent.getProject(b.id)
  assert.ok(g.alertsList.some((x) => x.kind === 'recurso' && /aún no existe/.test(x.text)))
  assert.ok(g.alertsList.some((x) => x.kind === 'recurso' && /tareas activas/.test(x.text)))
  assert.ok(agent.agentsView().find((x) => x.id === 'analysis-agent').active >= 2)
})

test('planificador con modelo de IA: plan validado y con presupuesto; si el modelo falla o no hay presupuesto, plantilla', async () => {
  const plan = { tasks: [
    { key: 'guion', title: 'Escribir el guion del vídeo', capability: 'redaccion', hours: 3 },
    { key: 'qa', title: 'Revisión', capability: 'revision_calidad', kind: 'revision', hours: 1, deps: ['guion'] },
    { key: 'arreglos', title: 'Aplicar arreglos', capability: 'redaccion', kind: 'correccion', hours: 1 },
  ] }
  const adapters = { anthropic: async () => ({ text: JSON.stringify(plan), inputTokens: 100, outputTokens: 100 }) }
  const env = { ANTHROPIC_API_KEY: 'sk-test', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5' }
  const { agent } = makeAgent({ env, modelAdapters: adapters, now: clock() })
  const p = await agent.createProject({ request: 'Organiza la grabación de un vídeo corporativo.' })
  assert.equal(p.type, 'generico')
  assert.match(p.planOrigin, /^modelo:claude-sonnet/)
  assert.ok(p.tasks.some((t) => t.key === 'guion'))
  assert.ok(p.costs.modelUsd >= 0)
  // Sin presupuesto: no se llama al modelo
  let called = false
  const free = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test' }, modelAdapters: { anthropic: async () => { called = true; return { text: '{}' } } }, now: clock() }).agent
  const q = await free.createProject({ request: 'Organiza la grabación de un vídeo corporativo.', planner: 'modelo' })
  assert.equal(called, false)
  assert.equal(q.planOrigin, 'plantilla:generico')
  assert.ok(q.planNotes.some((n) => /Ningún modelo/.test(n)))
  // Plan inválido del modelo: plantilla
  const bad = makeAgent({ env, modelAdapters: { anthropic: async () => ({ text: '{"tasks":[]}', inputTokens: 1, outputTokens: 1 }) }, now: clock() }).agent
  const r = await bad.createProject({ request: 'Organiza la grabación de un vídeo corporativo.' })
  assert.equal(r.planOrigin, 'plantilla:generico')
  assert.ok(r.planNotes.some((n) => /no era válido/.test(n)))
})

test('eventos para JARVIS HQ: forma y progreso real; demo identificada; exportaciones', async () => {
  const { agent } = makeAgent()
  const out = await agent.loadDemo(loadDemo)
  assert.equal(out.length, 3)
  assert.ok(out.every((p) => p.example && p.title.startsWith('[DEMO]')))
  assert.equal((await agent.loadDemo(loadDemo)).length, 3, 'no se duplica')
  const evs = agent.statusEvents()
  for (const e of evs) for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in e, k)
  assert.ok(evs.every((e) => e.agent_id === 'pf-project-manager' && e.progress >= 0 && e.progress <= 100))
  const web = out.find((p) => /peluquería/.test(p.title))
  assert.equal(web.health, 'esperando_autorizacion')
  assert.equal(web.qualityApproved, true)
  assert.ok(web.history.some((h) => /simulado/.test(h.actor)))
  const last = agent.statusEvents().filter((e) => e.task_id === web.id).at(-1)
  assert.equal(last.progress, web.progress)
  assert.ok(out.find((p) => /reseñas/.test(p.title)).health === 'retrasado')
  assert.ok(out.find((p) => /dentales/.test(p.title)).health === 'bloqueado')
  const exp = agent.exportProjects()
  assert.equal(exp.length, 3)
  assert.ok(exp.every((r) => r.agent_id === 'pf-project-manager' && Array.isArray(r.tasks)))
  assert.ok(agent.calendar({ from: '2020-01-01', to: '2030-12-31' }).some((e) => e.type === 'fecha_limite_proyecto'))
  assert.equal(agent.stats().pendingAuthorizations, 1)
  assert.ok(agent.stats().exampleRatesUsed)
  // Un cambio de alcance tras la aprobación de PF QUALITY obliga a una nueva revisión
  await agent.changeScope(web.id, { add: [{ key: 'tienda', title: 'Tienda de productos', capability: 'desarrollo_web', hours: 6, deps: ['desarrollo'] }], reason: 'El cliente quiere vender champús' })
  const after = agent.getProject(web.id)
  assert.equal(after.qualityApproved, false)
  assert.ok(after.tasks.find((t) => t.key === 'revision').deps.includes('tienda'))
  assert.ok(after.decisions.some((d) => /nueva revisión/.test(d.title)))
})

const MANUAL = 'Redacta un manual de bienvenida para empleados nuevos.'
async function upToReview(agent, result = 'v1') {
  agent.setAuthorizer('Ana', PASS)
  const p = await agent.createProject({ request: MANUAL })
  for (const k of ['confirmar', 'investigar']) await report(agent, p.id, k, { status: 'completada', result: 'ok' })
  await report(agent, p.id, 'redactar', { status: 'completada', result })
  return p
}

test('rondas agotadas: una persona concede otra con su clave y el trabajo vuelve a corregirse', async () => {
  const { agent } = makeAgent({ env: { MAX_REVIEW_ROUNDS: '1' }, now: clock() })
  const p = await upToReview(agent)
  await report(agent, p.id, 'revision', { decision: 'NEEDS_REVISION', corrections: [{ description: 'Falta el índice' }] })
  const id = task(agent, p.id, 'revision').id
  assert.equal(task(agent, p.id, 'revision').status, 'bloqueada')
  await assert.rejects(() => agent.retryTask(id, { passphrase: 'incorrecta-1' }), /incorrecta/)
  await agent.retryTask(id, { passphrase: PASS })
  assert.equal(task(agent, p.id, 'correcciones').status, 'asignada')
  assert.match(task(agent, p.id, 'correcciones').review_json, /Falta el índice/)
  await report(agent, p.id, 'correcciones', { status: 'completada', result: 'v2' })
  await report(agent, p.id, 'revision', { decision: 'APPROVED' })
  assert.equal(agent.getProject(p.id).qualityApproved ?? agent.requireProject(p.id).quality_approved === 1, true)
})

test('trabajo añadido: también pasa por PF QUALITY, junto con el entregable; tras una aprobación se abre otra revisión', async () => {
  const f = fakeFetch((url, init) => (init.method === 'POST' ? { status: 202, json: { id: `rev_${f.calls.length}`, chainId: `chn_${f.calls.length}` } } : { json: { status: 'revisando' } }))
  const { agent } = makeAgent({ now: clock(), fetchImpl: f, env: { QUALITY_URL: 'http://quality.test' } })
  const p = await agent.createProject({ request: MANUAL })
  await agent.changeScope(p.id, { add: [{ key: 'traducir', title: 'Traducir al inglés', capability: 'redaccion', hours: 2, deps: ['redactar'] }], reason: 'cliente' })
  for (const k of ['confirmar', 'investigar', 'redactar']) await report(agent, p.id, k, { status: 'completada', result: `res ${k}` })
  assert.equal(f.calls.length, 0, 'espera a la traducción')
  await report(agent, p.id, 'traducir', { status: 'completada', result: 'translated text' })
  assert.match(f.calls[0].body.result, /res redactar[\s\S]*translated text/)
  await report(agent, p.id, 'revision', { decision: 'APPROVED' })
  await agent.changeScope(p.id, { add: [{ key: 'anexo', title: 'Añadir un anexo', capability: 'redaccion', hours: 1, deps: ['revision'] }], reason: 'cliente' }).catch((e) => assert.match(e.message, /no está en curso/))
})

test('alcance tras la aprobación: nueva cadena de revisión y sin bloqueos circulares', async () => {
  const f = fakeFetch((url, init) => (init.method === 'POST' ? { status: 202, json: { id: `rev_${f.calls.length}`, chainId: `chn_${f.calls.length}` } } : { json: { status: 'revisando' } }))
  const { agent } = makeAgent({ now: clock(), fetchImpl: f, env: { QUALITY_URL: 'http://quality.test' } })
  const p = await agent.createProject({ request: 'Desarrolla una web para una peluquería con inicio y contacto.' })
  for (let i = 0; i < 20 && !f.calls.length; i++) {
    const t = agent.tasksOf(p.id).find((x) => x.status === 'asignada')
    if (!t) break
    await agent.reportTask(t.id, { status: 'completada', result: `hecho ${t.key}` })
  }
  await report(agent, p.id, 'revision', { decision: 'APPROVED' })
  assert.equal(agent.requireProject(p.id).status, 'en_curso', 'queda la publicación por autorizar')
  await agent.changeScope(p.id, { add: [{ key: 'blog', title: 'Añadir un blog', capability: 'desarrollo_web', hours: 4, deps: ['revision'] }], reason: 'cliente' })
  assert.equal(task(agent, p.id, 'revision').status, 'en_revision')
  assert.equal(f.calls.at(-1).body.chainId, undefined, 'la cadena aprobada está cerrada: se abre otra')
  await agent.changeScope(p.id, { add: [{ key: 'faq', title: 'Añadir preguntas frecuentes', capability: 'desarrollo_web', hours: 1 }], reason: 'cliente' })
  assert.equal(task(agent, p.id, 'faq').status, 'asignada')
})

test('reasignar: ni a quien coordina, ni la revisión, ni una tarea con subtareas; JARVIS recibe el nuevo encargo', async () => {
  const f = fakeFetch(() => ({ json: { ok: true } }))
  const { agent } = makeAgent({ now: clock(), fetchImpl: f, env: { JARVIS_URL: 'http://jarvis.test' } })
  const p = await agent.createProject({ request: MANUAL })
  await report(agent, p.id, 'confirmar', { status: 'completada', result: 'ok' })
  const t = task(agent, p.id, 'investigar')
  await assert.rejects(() => agent.reassignTask(t.id, { agent: 'pf-project-manager' }), /coordina/)
  await assert.rejects(() => agent.reassignTask(task(agent, p.id, 'revision').id, { agent: 'persona' }), /no se puede reasignar/)
  await agent.reassignTask(t.id, { agent: 'persona' })
  await agent.idle()
  assert.equal(task(agent, p.id, 'investigar').status, 'asignada')
  assert.ok(f.calls.some((c) => c.body?.task_id === t.id && c.body.assigned_agent === 'persona'))
  const w = await agent.createProject({ request: 'Desarrolla una web para un bar con inicio y contacto.' })
  await assert.rejects(() => agent.reassignTask(task(agent, w.id, 'desarrollo').id, { agent: 'persona' }), /subtarea/)
})

test('costes: lo gastado de un importe autorizado no cuenta dos veces; al cerrar no quedan autorizaciones vivas', async () => {
  const { agent, db } = makeAgent({ now: clock() })
  agent.setAuthorizer('Ana', PASS)
  const p = await agent.createProject({ request: MANUAL, budgetEur: 100 })
  const t = task(agent, p.id, 'investigar')
  const ins = db.prepare("insert into authorizations (id, project_id, task_id, kind, description, amount_eur, status, created_at) values (?, ?, ?, 'gasto', 'x', 60, ?, '2027-01-04')")
  ins.run('aut_1', p.id, t.id, 'aprobada')
  ins.run('aut_2', p.id, null, 'pendiente')
  assert.equal(agent.costs(agent.requireProject(p.id)).committedEur, 60)
  agent.setTask(t.id, { actual_cost_eur: 50 })
  assert.equal(agent.costs(agent.requireProject(p.id)).committedEur, 60)
  await agent.closeProject(p.id, { action: 'cancelar', passphrase: PASS })
  assert.equal(agent.listAuthorizations({ status: 'pendiente' }).length, 0)
})
