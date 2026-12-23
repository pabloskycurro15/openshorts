import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRequest } from '../src/request.js'
import { fromFicha } from '../src/business.js'
import { scoreBusiness } from '../src/scoring.js'
import { validatePricing } from '../src/catalog.js'
import { DEMO, PASS, fakeFetch, makeAgent, runTask } from './helpers.js'

const PRICING = validatePricing({ currency: 'EUR', ejemplo: true, services: { web: { min: 100, max: 200, unit: 'proyecto' } } })

test('entiende encargos en lenguaje natural', () => {
  assert.deepEqual(
    (({ count, category, municipality, service, complete }) => ({ count, category, municipality, service, complete }))(parseRequest('Busca 20 peluquerías de Nerja que puedan necesitar una web')),
    { count: 20, category: 'peluquerías', municipality: 'Nerja', service: 'web', complete: true },
  )
  const r = parseRequest('Encuentra diez restaurantes en Vélez-Málaga para reservas')
  assert.deepEqual([r.count, r.category, r.municipality, r.service], [10, 'restaurantes', 'Vélez-Málaga', 'reservas'])
  assert.equal(parseRequest('busca 5 clínicas dentales de Torre del Mar').municipality, 'Torre del Mar')
  assert.equal(parseRequest('hazme algo').complete, false)
  assert.equal(parseRequest({ count: 500, category: 'bares', municipality: 'Nerja' }).count, 100, 'máximo 100')
})

test('puntuación explicada: hechos, estimaciones e hipótesis; «no encontrado» no es «no existe»', () => {
  const s = scoreBusiness(fromFicha(DEMO[0]), 'web')
  assert.ok(s.score >= 0 && s.score <= 100)
  assert.equal(s.components.reduce((a, c) => a + c.points, 0), s.score)
  assert.deepEqual(s.components.map((c) => c.max), [30, 20, 15, 20, 15])
  const all = s.components.flatMap((c) => c.reasons)
  assert.ok(all.some((r) => r.nature === 'hecho' && /Teléfono: confirmado/.test(r.text)))
  assert.ok(all.some((r) => r.nature === 'estimación' && /no prueba que no tenga/.test(r.text)))
  assert.ok(all.some((r) => r.nature === 'hipótesis' && /CITYPULSE/.test(r.text)))
  assert.ok(!all.some((r) => r.nature === 'hecho' && /no tiene web/i.test(r.text)))
  // Barbería con web y evidencia verificada de que no permite pedir cita → recomienda reservas; si se pide web, queda como alternativa.
  const barber = fromFicha(DEMO[1])
  assert.equal(scoreBusiness(barber).service.id, 'reservas')
  const asked = scoreBusiness(barber, 'web')
  assert.equal(asked.service.id, 'web')
  assert.deepEqual(asked.service.alternatives, ['reservas'])
  // Sin identidad ni datos, la puntuación es menor que la de un negocio con canales confirmados.
  assert.ok(scoreBusiness(fromFicha(DEMO[4]), 'web').score < scoreBusiness(fromFicha(DEMO[0]), 'web').score)
})

test('encargo completo con la demo: pasos reales, duplicados, propuestas e informe', async () => {
  const { agent } = makeAgent({ env: { RESEARCH_SOURCE: 'demo' }, pricing: PRICING })
  const t = await runTask(agent, { request: 'Busca 20 peluquerías de Nerja que puedan necesitar una web' })
  assert.equal(t.status, 'completado', t.error)
  assert.equal(t.progress, 100)
  assert.deepEqual(t.steps.map((s) => s.key), ['recibir', 'investigar', 'analizar', 'deduplicar', 'calificar', 'recomendar', 'propuestas', 'informe'])
  assert.ok(t.steps.every((s) => ['completado', 'omitido'].includes(s.status)))
  const rep = t.report
  assert.equal(rep.counts.received, 5)
  assert.equal(rep.counts.duplicatesInBatch, 1, 'Aurora aparece dos veces (mismo teléfono)')
  assert.equal(rep.counts.new, 4)
  assert.equal(rep.example, true)
  assert.match(rep.warnings[0], /DEMOSTRACIÓN.*Villaficticia.*No se ha buscado en ningún municipio real/)
  assert.match(rep.externalActions, /Ninguna/)
  const scores = rep.opportunities.map((o) => o.score)
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a))
  const top = agent.getOpportunity(rep.opportunities[0].id)
  assert.equal(top.status, 'pendiente_contacto')
  assert.match(top.proposal.content.budget.text, /PRECIO DE EJEMPLO.*100–200 EUR/)
  assert.ok(top.proposal.content.warnings.some((w) => /FICTICIO/.test(w)))
  assert.ok(top.proposal.content.callScript.length >= 5)
  assert.ok(top.proposal.content.objections.length >= 2)
  // Eventos de estado para JARVIS HQ: campos completos y progreso que nunca retrocede dentro del encargo.
  const evs = agent.statusEvents().filter((e) => e.task_id === t.id)
  for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in evs[0], k)
  assert.equal(evs[0].agent_id, 'pf-commerce')
  for (let i = 1; i < evs.length; i++) assert.ok(evs[i].progress >= evs[i - 1].progress, 'progreso monótono')
  assert.equal(evs.at(-1).progress, 100)
  assert.equal(evs.at(-1).status, 'completado')
  assert.ok(evs.some((e) => e.status === 'trabajando'))
})

test('no duplica entre encargos', async () => {
  const { agent } = makeAgent({ env: { RESEARCH_SOURCE: 'demo' } })
  await runTask(agent, { request: 'Busca 20 peluquerías de Nerja' })
  const t2 = await runTask(agent, { request: 'Busca 20 peluquerías de Nerja' })
  assert.equal(t2.report.counts.alreadyKnown, 4)
  assert.equal(agent.listOpportunities().length, 4)
})

test('sin fuente de investigación: error claro y ningún negocio inventado', async () => {
  const { agent } = makeAgent()
  const t = await runTask(agent, { request: 'Busca 20 peluquerías de Nerja' })
  assert.equal(t.status, 'error')
  assert.match(t.error, /No hay fuente de investigación.*No se ha inventado/)
  assert.equal(agent.listOpportunities().length, 0)
  assert.equal(agent.currentStatus().status, 'error')
})

test('encargo con fichas incluidas (JARVIS) y encargo que no se entiende', async () => {
  const { agent } = makeAgent()
  const t = await runTask(agent, { fichas: DEMO.slice(0, 3) })
  assert.equal(t.status, 'completado')
  assert.equal(t.report.source, 'encargo')
  assert.equal(t.report.counts.new, 3)
  const bad = await runTask(agent, { request: 'hazme algo' })
  assert.equal(bad.status, 'error')
  assert.match(bad.error, /No entiendo el encargo/)
})

test('PF CONTACT RESEARCHER: importa de CITYPULSE, sigue la tarea real y recoge las fichas', async () => {
  let polls = 0
  const f = fakeFetch((url, init) => {
    if (url.endsWith('/v1/businesses/import')) return { json: { businessIds: ['citypulse:1', 'citypulse:2'], candidates: 40 } }
    if (url.endsWith('/v1/tasks') && init.method === 'POST') return { status: 202, json: { id: 'task_cr1' } }
    if (url.endsWith('/v1/tasks/task_cr1')) return { json: { status: ++polls < 3 ? 'investigando' : 'completado', progress: { percent: polls * 33, done: polls, total: 2 } } }
    if (url.endsWith('/v1/tasks/task_cr1/results')) return { json: { fichas: DEMO.slice(0, 2) } }
    return { status: 404 }
  })
  const { agent } = makeAgent({ env: { CR_URL: 'http://cr.test', CR_TOKEN: 'cr-token' }, fetchImpl: f })
  const t = await runTask(agent, { request: 'Busca 20 peluquerías de Nerja que puedan necesitar una web' })
  assert.equal(t.status, 'completado', t.error)
  assert.equal(f.calls[0].body.source, 'citypulse')
  assert.deepEqual(f.calls[0].body.query, { cities: 'Nerja', sector: 'peluquerías', limit: 20 })
  assert.equal(f.calls[0].headers.authorization, 'Bearer cr-token')
  assert.equal(t.externalRef, 'task_cr1')
  assert.equal(t.report.counts.new, 2)
  assert.match(t.report.warnings[0], /40 candidato/)
  const ev = agent.statusEvents().filter((e) => /Contact Researcher: \d de 2/.test(e.current_activity))
  assert.ok(ev.length >= 2, 'el progreso refleja la tarea real del Contact Researcher')
})

test('Contact Researcher: reintentos limitados y «sin datos» no es «sin negocios»', async () => {
  const down = fakeFetch(() => ({ status: 503 }))
  const { agent } = makeAgent({ env: { CR_URL: 'http://cr.test', MAX_RETRIES: '2' }, fetchImpl: down })
  const t = await runTask(agent, { request: 'Busca 20 peluquerías de Nerja' })
  assert.equal(t.status, 'error')
  assert.equal(down.calls.length, 3, '1 intento + 2 reintentos')
  assert.match(t.error, /HTTP 503/)
  const r2 = agent.retryTask(t.id)
  assert.equal(r2.status, 'pendiente')
  await agent.idle()
  const empty = fakeFetch(() => ({ json: { businessIds: [] } }))
  const { agent: a2 } = makeAgent({ env: { CR_URL: 'http://cr.test' }, fetchImpl: empty })
  const t2 = await runTask(a2, { request: 'Busca 20 peluquerías de Nerja' })
  assert.equal(t2.status, 'completado')
  assert.ok(t2.report.warnings.some((w) => /no significa que no existan negocios/.test(w)))
})

test('modelos: sin presupuesto no se gasta; alternativas; precio desconocido; consumo registrado', async () => {
  const calls = []
  const adapters = {
    ollama: async (a) => { calls.push(['ollama', a.model]); throw new Error('caído') },
    anthropic: async (a) => { calls.push(['anthropic', a.model]); return { text: 'Texto mejorado sin inventar.', inputTokens: 1000, outputTokens: 200 } },
  }
  // Presupuesto 0: Claude no se usa aunque haya clave.
  const { agent } = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test', OLLAMA_URL: 'http://ollama.test' }, modelAdapters: adapters })
  let r = await agent.models.run({ role: 'propuestas', system: 's', prompt: 'p' })
  assert.equal(r.text, null)
  assert.ok(r.tried.some((x) => x.id === 'claude-sonnet' && /fuera de presupuesto/.test(x.skipped)))
  assert.ok(r.tried.some((x) => x.id === 'gpt' && /sin nombre de modelo/.test(x.skipped)))
  assert.ok(r.tried.some((x) => x.id === 'ollama' && /sin nombre/.test(x.skipped)), 'ollama sin modelo configurado')
  assert.equal(calls.length, 0)
  // Con presupuesto: usa Sonnet y registra coste real (1000*2 + 200*10)/1e6.
  const { agent: a2 } = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5' }, modelAdapters: adapters })
  r = await a2.models.run({ role: 'propuestas', system: 's', prompt: 'p', taskId: 'task_x' })
  assert.equal(r.modelId, 'claude-sonnet')
  assert.deepEqual(calls.at(-1), ['anthropic', 'claude-sonnet-5-5'])
  const u = a2.models.status().usage[0]
  assert.equal(u.cost_usd, 0.004)
  assert.equal(a2.models.budget().spentToday, 0.004)
  // Planificación compleja → Opus primero.
  r = await a2.models.run({ role: 'planificacion', system: 's', prompt: 'p' })
  assert.deepEqual(calls.at(-1), ['anthropic', 'claude-opus-5-5'])
  // Presupuesto agotado → no llama.
  const before = calls.length
  const tiny = makeAgent({ env: { ANTHROPIC_API_KEY: 'sk-test', MODEL_BUDGET_DAILY_USD: '0.000001', MODEL_BUDGET_MONTHLY_USD: '1' }, modelAdapters: adapters }).agent
  r = await tiny.models.run({ role: 'analisis', system: 's', prompt: 'p'.repeat(1000) })
  assert.equal(r.text, null)
  assert.equal(calls.length, before)
})

test('modelos: alternativa cuando uno falla y municipio inventado rechazado', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { dataDir } = makeAgent()
  const file = path.join(dataDir, 'modelos.json')
  fs.writeFileSync(file, JSON.stringify({ models: [{ id: 'ollama', model: 'llama-test' }] }))
  const adapters = {
    ollama: async () => { throw new (await import('../src/models/adapters.js')).ModelError('Ollama: sin respuesta') },
    anthropic: async () => ({ text: '{"count": 7, "category": "bares", "municipality": "Málaga", "service": null}', inputTokens: 10, outputTokens: 10 }),
  }
  const { agent } = makeAgent({ env: { MODELS_FILE: file, OLLAMA_URL: 'http://o.test', ANTHROPIC_API_KEY: 'k', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '1', RESEARCH_SOURCE: 'demo' }, modelAdapters: adapters })
  const r = await agent.models.run({ role: 'clasificacion', system: 's', prompt: 'p' })
  assert.equal(r.modelId, 'claude-haiku')
  assert.equal(r.tried[0].id, 'ollama')
  assert.equal(agent.models.status().usage.find((u) => u.model_id === 'ollama').ok, 0)
  // El modelo «entiende» un municipio que no aparece en el texto: se descarta.
  const req = await agent.interpret('quiero 7 bares cerca de la playa')
  assert.equal(req.municipality, null)
  assert.equal(req.complete, false)
})

test('acciones externas: siempre con autorización humana', async () => {
  const writer = fakeFetch((url, init) => (url === 'http://writer.test/v1/tasks' ? { status: 202, json: { id: 'task_w1' } } : { status: 404 }))
  const { agent } = makeAgent({ env: { WRITER_URL: 'http://writer.test', WRITER_TOKEN: 'w' }, fetchImpl: writer })
  const t = await runTask(agent, { fichas: DEMO.slice(0, 2) })
  const id = t.report.opportunities[0].id
  const a = agent.requestAction(id, { type: 'email', detail: 'Enviar la propuesta' }, 'jarvis')
  assert.equal(a.status, 'pendiente_autorizacion')
  assert.equal(agent.currentStatus().status, 'esperando')
  await assert.rejects(() => agent.authorizeAction(a.id, PASS), /No hay autorizador/)
  agent.setAuthorizer('Pablo', PASS)
  await assert.rejects(() => agent.authorizeAction(a.id, undefined), /incorrecta/)
  await assert.rejects(() => agent.authorizeAction(a.id, 'otra-clave-mala'), /incorrecta/)
  assert.equal(writer.calls.length, 0, 'nada sale sin autorización')
  const done = await agent.authorizeAction(a.id, PASS)
  assert.equal(done.status, 'entregada')
  assert.equal(done.authorizedBy, 'Pablo')
  assert.match(done.result.message, /BORRADOR.*No se ha enviado nada/)
  assert.equal(writer.calls[0].body.businesses.length, 1)
  assert.equal(writer.calls[0].body.businesses[0].agent, 'pf-contact-researcher', 'se entrega la ficha original')
  await assert.rejects(() => agent.authorizeAction(a.id, PASS), /ya está/)
  const call = await agent.authorizeAction(agent.requestAction(id, { type: 'llamada' }).id, PASS)
  assert.match(call.result.message, /no realiza llamadas/)
  const auto = await agent.authorizeAction(agent.requestAction(id, { type: 'automatizacion' }).id, PASS)
  assert.match(auto.result.message, /no está conectado.*No se ha ejecutado nada/)
  const rej = agent.rejectAction(agent.requestAction(id, { type: 'email' }).id)
  assert.equal(rej.status, 'rechazada')
  assert.throws(() => agent.requestAction(id, { type: 'whatsapp_masivo' }), /type debe ser/)
})

test('bloqueo tras 5 claves incorrectas', async () => {
  const { agent } = makeAgent()
  agent.setAuthorizer('Pablo', PASS)
  const t = await runTask(agent, { fichas: DEMO.slice(0, 1) })
  const a = agent.requestAction(t.report.opportunities[0].id, { type: 'llamada' })
  for (let i = 0; i < 5; i++) await assert.rejects(() => agent.authorizeAction(a.id, `mala-${i}-xxxxx`), /incorrecta/)
  await assert.rejects(() => agent.authorizeAction(a.id, PASS), /15 minutos/)
})

test('seguimiento: estados, notas, próximos pasos, resumen diario, estadísticas y borrado', async () => {
  const { agent } = makeAgent()
  const t = await runTask(agent, { fichas: DEMO.slice(0, 3) })
  const id = t.report.opportunities[0].id
  assert.throws(() => agent.setStatus(id, 'descartado'), /motivo/)
  assert.throws(() => agent.setStatus(id, 'vendido'), /Estado no válido/)
  agent.setStatus(id, 'contactado', 'Pablo', 'Llamada hecha')
  agent.setStatus(id, 'interesado', 'Pablo')
  agent.addNote(id, 'Quieren ver ejemplos de webs', 'Pablo')
  agent.setNextStep(id, { text: 'Enviar ejemplos', dueAt: '2026-01-01' })
  const o = agent.getOpportunity(id)
  assert.equal(o.status, 'interesado')
  assert.equal(o.notes[0].text, 'Quieren ver ejemplos de webs')
  assert.equal(o.history[0].to_status, 'interesado')
  const d = agent.dailySummary()
  assert.match(d.text, /Oportunidades nuevas: 3/)
  assert.equal(d.nextStepsDue.length, 1)
  agent.setStatus(id, 'ganado', 'Pablo')
  agent.setStatus(t.report.opportunities[1].id, 'descartado', 'Pablo', 'No le interesa')
  const s = agent.stats()
  assert.equal(s.winRate, 50)
  assert.equal(s.byStatus.ganado, 1)
  const rows = agent.exportRows()
  assert.equal(rows.length, 3)
  assert.ok(rows[0].scoreReasons.some((r) => /\[hecho\]|\[estimación\]/.test(r)))
  assert.doesNotMatch(JSON.stringify(rows), /"raw"|"fields"/)
  agent.forget(id)
  assert.equal(agent.listOpportunities().length, 2)
  assert.throws(() => agent.getOpportunity(id), /no encontrada/)
})

test('propuesta: sin precios no hay cifras; con modelo y presupuesto se mejora el texto', async () => {
  const { agent } = makeAgent()
  const t = await runTask(agent, { fichas: DEMO.slice(0, 1) })
  const id = t.report.opportunities[0].id
  const p = agent.getOpportunity(id).proposal.content
  assert.equal(p.budget.configured, false)
  assert.doesNotMatch(p.proposalText, /€|EUR|\d+\s*(euros|EUR)/)
  const { agent: a2 } = makeAgent({ env: { ANTHROPIC_API_KEY: 'k', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '1', MODELS_FOR_PROPOSALS: 'true' }, modelAdapters: { anthropic: async (a) => ({ text: 'Propuesta pulida.', inputTokens: 100, outputTokens: 50, seen: a }) } })
  const t2 = await runTask(a2, { fichas: DEMO.slice(0, 1) })
  const p2 = a2.getOpportunity(t2.report.opportunities[0].id).proposal
  assert.equal(p2.generator, 'claude-sonnet')
  assert.equal(p2.content.proposalText, 'Propuesta pulida.')
  assert.ok(p2.content.warnings.some((w) => /revísalo/.test(w)))
  assert.ok(a2.getTask(t2.id).cost.c > 0)
})

test('encargos: cifras antes que «una», minúsculas, sin número y sin inventar municipio', () => {
  const p = (t) => (({ count, category, municipality, service }) => [count, category, municipality, service])(parseRequest(t))
  assert.deepEqual(p('Necesito una web para 20 peluquerías de Nerja'), [20, 'peluquerías', 'Nerja', 'web'])
  assert.deepEqual(p('busca 20 bares en nerja que necesiten una web'), [20, 'bares', 'Nerja', 'web'])
  assert.deepEqual(p('Busca peluquerías en Nerja que necesiten una web'), [20, 'peluquerías', 'Nerja', 'web'])
  assert.deepEqual(p('dame 5 talleres en torre del mar'), [5, 'talleres', 'Torre del Mar', null])
  assert.deepEqual(p('Busca 10 talleres de coches de Vélez-Málaga').slice(0, 3), [10, 'talleres de coches', 'Vélez-Málaga'])
  assert.equal(parseRequest('20 talleres de coches').complete, false)
  assert.equal(parseRequest('hola, qué tal').complete, false)
})
