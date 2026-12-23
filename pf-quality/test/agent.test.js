import test from 'node:test'
import assert from 'node:assert/strict'
import { DEMO_EXAMPLES } from '../fixtures/demo.js'
import { PASS, fakeFetch, makeAgent, review } from './helpers.js'

const BAD_EMAIL = { subject: 'Hola', body: 'Somos la mejor agencia. Te garantizamos el éxito.', recipient: '' }
const GOOD_EMAIL = { subject: 'Una web para Peluquería Luna', body: 'Hola, equipo de Peluquería Luna:\n\nOs escribo porque preparamos webs sencillas para peluquerías, con servicios, horario y un botón para pedir cita.\n\nSi os interesa, os lo enseñamos en diez minutos.\n\nUn saludo,\nPF Digital\n\nComunicación comercial. Si no quieres recibir más correos, responde BAJA.', recipient: 'hola@luna.example' }
const emailBody = (result) => ({ sourceAgent: 'pf-email-writer', workType: 'email', request: 'Correo comercial para Peluquería Luna ofreciendo una web', meta: { businessName: 'Peluquería Luna' }, result })

test('circuito de corrección: nueva versión, comparación y aprobación', async () => {
  const { agent } = makeAgent()
  const v1 = await review(agent, emailBody(BAD_EMAIL))
  assert.equal(v1.review.decision, 'NEEDS_REVISION')
  assert.equal(v1.chainStatus, 'pendiente_correccion')
  const corr = agent.corrections(v1.id)
  assert.ok(corr.byAgent['pf-email-writer'].length > 0)
  assert.equal(corr.roundsLeft, 2)
  assert.equal(corr.acceptsNewVersion, true)
  const v2 = await review(agent, { chainId: v1.chainId, result: GOOD_EMAIL })
  assert.equal(v2.version, 2)
  assert.ok(['APPROVED', 'APPROVED_WITH_NOTES'].includes(v2.review.decision), v2.review.reasons.join('; '))
  assert.ok(v2.review.comparison.resolved.length >= 3)
  assert.ok(v2.review.comparison.scoreDelta > 0)
  assert.ok(v2.review.comparison.text.added > 0)
  // Aprobado: no admite más versiones
  assert.throws(() => agent.submit({ chainId: v1.chainId, result: GOOD_EMAIL }), (e) => e.status === 409)
  // El trabajo original no se modifica: lo enviado se guarda tal cual
  assert.equal(agent.getReview(v1.id).submitted.preview, JSON.stringify(BAD_EMAIL, null, 2))
})

test('límite de rondas: se detiene y exige a una persona con su clave (el token no basta)', async () => {
  const { agent } = makeAgent({ env: { MAX_ROUNDS: '2' } })
  const v1 = await review(agent, emailBody(BAD_EMAIL))
  const v2 = await review(agent, { chainId: v1.chainId, result: BAD_EMAIL })
  assert.equal(v2.chainStatus, 'esperando_humano')
  assert.equal(v2.review.requiresHuman, true)
  assert.equal(v2.review.issues.every((i) => i.status === 'persistente'), true)
  assert.throws(() => agent.submit({ chainId: v1.chainId, result: GOOD_EMAIL }), (e) => e.status === 409 && /persona/.test(e.message))
  assert.throws(() => agent.humanDecision(v1.chainId, { action: 'ronda_extra', passphrase: PASS }), (e) => e.status === 409)
  agent.setAuthorizer('Responsable', PASS)
  assert.throws(() => agent.humanDecision(v1.chainId, { action: 'ronda_extra', passphrase: 'otra-clave-123' }), (e) => e.status === 403)
  const c = agent.humanDecision(v1.chainId, { action: 'ronda_extra', passphrase: PASS, note: 'una más' })
  assert.equal(c.extraRounds, 1)
  assert.equal(c.status, 'pendiente_correccion')
  const v3 = await review(agent, { chainId: v1.chainId, result: GOOD_EMAIL })
  assert.equal(v3.version, 3)
  assert.ok(['aprobado', 'aprobado_con_notas'].includes(v3.chainStatus))
  // Cerrar a mano un trabajo
  const w = await review(agent, emailBody(BAD_EMAIL))
  assert.equal(agent.humanDecision(w.chainId, { action: 'cerrar', passphrase: PASS }).status, 'cerrado_por_persona')
  assert.throws(() => agent.humanDecision(w.chainId, { action: 'aceptar', passphrase: PASS }), (e) => e.status === 409)
})

test('bloqueo tras 5 claves incorrectas', async () => {
  const { agent } = makeAgent()
  agent.setAuthorizer('Responsable', PASS)
  const v = await review(agent, emailBody(BAD_EMAIL))
  for (let k = 0; k < 5; k++) assert.throws(() => agent.humanDecision(v.chainId, { action: 'aceptar', passphrase: 'mala-clave-xx' }), (e) => e.status === 403)
  assert.throws(() => agent.humanDecision(v.chainId, { action: 'aceptar', passphrase: PASS }), (e) => e.status === 429)
})

test('eventos de estado para JARVIS HQ: forma y progreso real y creciente', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, emailBody(BAD_EMAIL))
  const evs = agent.statusEvents().filter((e) => e.task_id === r.id)
  for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in evs[0], k)
  assert.equal(evs[0].agent_id, 'pf-quality')
  assert.equal(evs[0].status, 'recibiendo')
  assert.ok(evs.some((e) => e.status === 'revisando'))
  const prog = evs.map((e) => e.progress)
  assert.deepEqual(prog, [...prog].sort((a, b) => a - b))
  assert.equal(evs.at(-1).progress, 100)
  assert.equal(evs.at(-1).status, 'esperando_correcciones')
  assert.ok(evs.filter((e) => e.status === 'revisando').length >= 8, 'un paso por comprobación')
})

test('informe JSON con la forma pedida y texto legible', async () => {
  const { agent } = makeAgent()
  const r = await review(agent, emailBody(BAD_EMAIL))
  const j = agent.reportJson(r.id)
  for (const k of ['agent_id', 'task_id', 'source_agent', 'review_version', 'quality_score', 'decision', 'issues', 'requirements_met', 'requires_human_review', 'checks_performed', 'checks_pending']) assert.ok(k in j, k)
  assert.equal(j.agent_id, 'pf-quality')
  assert.ok(['critical', 'high', 'medium', 'low'].includes(j.issues[0].severity))
  for (const k of ['description', 'evidence', 'affected_part', 'severity', 'recommended_fix', 'responsible_agent']) assert.ok(j.issues[0][k], k)
  const txt = agent.reportText(r.id)
  assert.match(txt, /DECISIÓN: Necesita correcciones/)
  assert.match(txt, /COMPROBACIONES PENDIENTES|PENDIENTES/)
})

test('obtiene el resultado de PF COMMERCE y de PF EMAIL WRITER por su API (sin datos inventados)', async () => {
  const fetchImpl = fakeFetch((url) => {
    if (url === 'http://commerce.test/v1/tasks/task_1/report') return { json: { agent: 'pf-commerce', taskId: 'task_1', request: { count: 3, category: 'bares', municipality: 'Villa' }, counts: { scored: 2 }, opportunities: [{ id: 'o1', name: 'Bar A', municipality: 'Villa', score: 60, service: 'web' }, { id: 'o2', name: 'Bar B', municipality: 'Villa', score: 50, service: 'web' }] } }
    if (url === 'http://commerce.test/v1/export/opportunities.json') return { json: { items: [{ id: 'o1', source: 'cr', scoreReasons: ['[hecho] x'] }, { id: 'o2', source: 'cr', scoreReasons: ['[hecho] y'] }] } }
    if (url === 'http://writer.test/v1/drafts/d1') return { json: { subject: 'Una web para Bar A', body: 'Hola', recipient: 'a@bar.example', businessName: 'Bar A' } }
    if (url === 'http://jarvis.test/v1/agent-results') return { json: { ok: true } }
    return { status: 404, json: { error: { message: 'no' } } }
  })
  const { agent } = makeAgent({ fetchImpl, env: { COMMERCE_URL: 'http://commerce.test', WRITER_URL: 'http://writer.test', JARVIS_URL: 'http://jarvis.test', JARVIS_TOKEN: 'j' } })
  const c = await review(agent, { sourceAgent: 'pf-commerce', sourceTaskId: 'task_1' })
  assert.equal(c.status, 'completada', c.error)
  assert.equal(c.review.workType, 'investigacion')
  assert.ok(c.review.issues.some((i) => /Se pidieron 3/.test(i.description)))
  assert.ok(!c.review.issues.some((i) => /sin fuente/.test(i.description)))
  const w = await review(agent, { sourceAgent: 'pf-email-writer', sourceTaskId: 'd1', request: 'Correo para Bar A' })
  assert.equal(w.status, 'completada', w.error)
  assert.equal(w.review.workType, 'email')
  // JARVIS recibe cada informe; nunca se llama a nada más que a estas tres APIs
  const jarvis = fetchImpl.calls.filter((k) => k.url.startsWith('http://jarvis.test'))
  assert.equal(jarvis.length, 2)
  assert.equal(jarvis[0].body.report.agent_id, 'pf-quality')
  assert.ok(fetchImpl.calls.every((k) => /^http:\/\/(commerce|writer|jarvis)\.test\//.test(k.url)))
  // Agente no configurado: error claro y la revisión se puede repetir
  const x = await review(agent, { sourceAgent: 'research-agent', sourceTaskId: 't9', workType: 'investigacion', request: 'x' })
  assert.equal(x.status, 'error')
  assert.match(x.error, /no está configurad|RESEARCH_AGENT_URL/i)
  assert.equal(agent.retry(x.id).status, 'pendiente')
  await agent.idle()
})

test('modelos: no se usan sin presupuesto; con presupuesto respetan llamadas y coste por revisión; citas obligatorias', async () => {
  let calls = 0
  const adapters = {
    anthropic: async () => {
      calls++
      return { text: JSON.stringify({ issues: [{ severity: 'medio', criterion: 'claridad', description: 'Frase confusa', quote: 'Te garantizamos el éxito', fix: 'Concretar' }, { severity: 'critico', criterion: 'exactitud', description: 'Inventado', quote: 'texto que no existe en el correo', fix: '-' }] }), inputTokens: 1000, outputTokens: 200 }
    },
  }
  const free = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test' }, modelAdapters: adapters }).agent
  const r0 = await review(free, { ...emailBody(BAD_EMAIL), depth: 'profunda' })
  assert.equal(calls, 0, 'presupuesto 0 = ninguna llamada de pago')
  assert.equal(r0.review.model.calls, 0)

  const { agent } = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5', MODEL_MAX_CALLS_TASK: '1' }, modelAdapters: adapters })
  const basica = await review(agent, { ...emailBody(BAD_EMAIL), depth: 'basica' })
  assert.equal(calls, 0, 'profundidad básica: sin modelo')
  assert.equal(basica.review.model.calls, 0)
  const r = await review(agent, { ...emailBody(BAD_EMAIL), depth: 'profunda' })
  assert.equal(calls, 1, 'máximo 1 llamada por revisión aunque la profunda pida dos')
  const m = r.review.issues.filter((i) => i.check === 'modelo')
  assert.equal(m.length, 1)
  assert.match(m[0].origin, /^modelo:/)
  assert.ok(r.review.model.discarded >= 1)
  assert.ok(r.review.model.costUsd > 0)

  calls = 0
  const tiny = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5', MODEL_BUDGET_TASK_USD: '0.000001' }, modelAdapters: adapters }).agent
  await review(tiny, { ...emailBody(BAD_EMAIL), depth: 'profunda' })
  assert.equal(calls, 0, 'una llamada que superaría el máximo por revisión no se hace')
})

test('un crítico propuesto solo por un modelo exige revisión humana', async () => {
  const adapters = { anthropic: async () => ({ text: JSON.stringify({ issues: [{ severity: 'critico', criterion: 'exactitud', description: 'Promesa falsa', quote: 'Te garantizamos el éxito', fix: 'Quitar' }] }), inputTokens: 10, outputTokens: 10 }) }
  const { agent } = makeAgent({ env: { ANTHROPIC_API_KEY: 'k', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '1' }, modelAdapters: adapters })
  const r = await review(agent, { ...emailBody(BAD_EMAIL), depth: 'profunda' })
  assert.ok(r.review.issues.some((i) => i.severity === 'critico' && i.check === 'modelo'))
  assert.equal(r.review.requiresHuman, true)
  assert.notEqual(r.review.decision, 'APPROVED')
})

test('ejemplos ficticios A–E: resultado esperado de cada uno', async () => {
  const { agent } = makeAgent()
  const chains = await agent.loadDemo(DEMO_EXAMPLES)
  const by = Object.fromEntries(chains.map((c) => [c.title.match(/Ejemplo (\w)/)[1], c]))
  assert.equal(by.A.status, 'aprobado_con_notas')
  assert.equal(by.A.versions[0].decision, 'REJECTED')
  assert.equal(by.B.status, 'pendiente_correccion')
  assert.equal(by.C.status, 'pendiente_correccion')
  assert.equal(by.D.status, 'esperando_humano')
  assert.equal(by.D.versions.length, 3)
  assert.equal(by.E.versions[0].decision, 'NEEDS_REVISION')
  assert.equal(by.E.status, 'aprobado_con_notas')
  assert.ok(chains.every((c) => c.example && c.title.startsWith('[DEMO]')))
  assert.ok(agent.exportRows().every((r) => r.example === true))
  assert.equal(agent.stats().modelCostUsd, 0)
})

test('entrada no válida y límites', () => {
  const { agent } = makeAgent({ env: { MAX_RESULT_KB: '10' } })
  assert.throws(() => agent.submit({ workType: 'web', request: 'x', result: 'y' }), (e) => e.status === 400)
  assert.throws(() => agent.submit({ sourceAgent: 'aa', workType: 'nada', request: 'x', result: 'y' }), (e) => e.status === 400)
  assert.throws(() => agent.submit({ sourceAgent: 'aa', workType: 'web', result: 'y' }), (e) => e.status === 400)
  assert.throws(() => agent.submit({ sourceAgent: 'aa', workType: 'web', request: 'x', result: 'y'.repeat(20000) }), (e) => e.status === 400 || e.status === 413)
  assert.throws(() => agent.submit({ chainId: 'chn_no', result: 'y' }), (e) => e.status === 404)
})

test('un error técnico no gasta ronda y el reinicio solo se recupera desde el servidor', async () => {
  const { agent, db } = makeAgent({ env: { MAX_ROUNDS: '3' } })
  const v1 = await review(agent, emailBody(BAD_EMAIL))
  for (const v of [2, 3]) {
    const r = agent.submit({ chainId: v1.chainId, result: BAD_EMAIL })
    await agent.idle()
    db.prepare("update reviews set status = 'error' where id = ?").run(r.id)
    db.prepare("update chains set status = 'pendiente_correccion' where id = ?").run(v1.chainId)
    assert.equal(r.version, v)
  }
  const v4 = await review(agent, { chainId: v1.chainId, result: GOOD_EMAIL })
  assert.equal(v4.review.roundsUsed, 2)
  assert.match(v4.chainStatus, /^aprobado/)
  // Abrir la base desde la consola (npm run autorizador) no toca una revisión en marcha; el servidor, al arrancar, sí.
  db.prepare("update reviews set status = 'revisando' where id = ?").run(v4.id)
  const other = new agent.constructor({ db, config: agent.config, models: agent.models, integrations: agent.integrations, weights: agent.weights })
  assert.equal(agent.getReview(v4.id).status, 'revisando')
  other.recoverInterrupted()
  assert.notEqual(agent.getReview(v4.id).status, 'revisando')
})
