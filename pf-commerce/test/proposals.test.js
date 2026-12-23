// PF PROPOSALS (módulo de PF COMMERCE): necesidades, generación, versiones, avisos, aprobación, registro,
// PF QUALITY, PF PROJECT MANAGER, acción de envío vía PF EMAIL WRITER, encargos de JARVIS y exportación.
import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePricing } from '../src/catalog.js'
import { createServer } from '../src/server.js'
import { DEMO, PASS, fakeFetch, makeAgent } from './helpers.js'

const PRICING = validatePricing({
  currency: 'EUR', ejemplo: false, taxNote: 'IVA no incluido', validDays: 30, paymentTerms: '50 % al aceptar y 50 % a la entrega',
  services: {
    web: { min: 600, max: 900, unit: 'proyecto', weeks: { min: 3, max: 5 }, revisions: 2, deliverables: ['Web de 5 páginas adaptada a móvil', 'Formulario de contacto'], excluded: ['Textos y fotos'], items: [{ id: 'blog', label: 'Blog', min: 150, max: 200 }] },
    reservas: { min: 25, max: 40, unit: 'mes' },
  },
})

function setup(opts = {}) {
  const ctx = makeAgent({ pricing: PRICING, ...opts })
  ctx.agent.setAuthorizer('Persona Responsable', PASS)
  ctx.agent.importBusinesses(DEMO)
  const byName = (n) => ctx.agent.listOpportunities().find((o) => o.name.includes(n)).id
  return { ...ctx, byName }
}

test('necesidades: solo se verifican las confirmadas por el negocio; datos personales ocultos', () => {
  const { agent, byName } = setup()
  const id = byName('Aurora')
  assert.throws(() => agent.proposals.addNeed(id, { text: 'Quiere web', source: 'investigacion', verified: true, verifiedBy: 'Ana' }), /Solo se verifica/)
  assert.throws(() => agent.proposals.addNeed(id, { text: 'Quiere web', source: 'cliente_llamada', verified: true }), /verifiedBy/)
  agent.proposals.addNeed(id, { text: 'Quiere una web para que la encuentren; escribir a dueña@aurora.es o al 612 345 678', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' })
  const list = agent.proposals.addNeed(id, { text: 'Puede que quiera reservas online', source: 'investigacion' })
  assert.equal(list.length, 2)
  assert.equal(list[0].status, 'verificada')
  assert.equal(list[0].service, 'web')
  assert.doesNotMatch(list[0].text, /@|612/)
  assert.match(list[0].text, /\[correo oculto\].*\[teléfono oculto\]/)
  assert.equal(list[1].status, 'pendiente')
  assert.throws(() => agent.proposals.verifyNeed(list[1].id, { verifiedBy: 'Ana' }), /cómo la confirmó/)
  assert.equal(agent.proposals.verifyNeed(list[1].id, { verifiedBy: 'Ana', source: 'cliente_reunion' })[1].status, 'verificada')
})

test('generar: solo oportunidades cualificadas; servicios, alcance, presupuesto por unidad y versiones sin duplicados', async () => {
  const { agent, byName } = setup()
  const id = byName('Aurora')
  agent.setStatus(id, 'investigado', 'test')
  await assert.rejects(agent.proposals.generate(id), /cualificadas/)
  agent.setStatus(id, 'interesado', 'test')
  agent.proposals.addNeed(id, { text: 'Necesita una web nueva', source: 'cliente_reunion', verified: true, verifiedBy: 'Ana' })
  agent.proposals.addNeed(id, { text: 'Quieren reservas por internet', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' })
  agent.proposals.addNeed(id, { text: 'Quizá una app', source: 'investigacion' })
  const rec = agent.proposals.recommend(id)
  assert.deepEqual(rec.filter((r) => r.fromNeeds).map((r) => r.id).sort(), ['reservas', 'web'])
  const out = await agent.proposals.generate(id, { services: ['web', 'reservas'], overrides: { web: { items: ['blog'] } } }, 'test')
  assert.equal(out.changed, true)
  const d = out.proposal.doc
  assert.equal(out.proposal.status, 'borrador')
  assert.equal(d.needs.length, 2, 'solo las verificadas')
  assert.equal(d.internal.pendingNeeds.length, 1)
  assert.ok(!JSON.stringify(d.needs).includes('app'))
  const web = d.services.find((s) => s.id === 'web')
  assert.equal(web.scope.deliverablesOrigin, 'configurado')
  assert.equal(web.scope.weeksText, '3 a 5 semanas')
  assert.equal(web.scope.revisionsText, '2 ronda(s) de revisión incluidas')
  const res = d.services.find((s) => s.id === 'reservas')
  assert.equal(res.scope.deliverablesOrigin, 'plantilla')
  assert.equal(res.scope.weeksText, 'A concretar')
  // 600–900 + blog 150–200 por proyecto; 25–40 por mes: sumas por unidad, sin mezclar.
  assert.deepEqual(d.budget.totals.map((t) => [t.unit, t.min, t.max]), [['proyecto', 75000, 110000], ['mes', 2500, 4000]])
  assert.match(d.budget.text, /750 EUR – 1100 EUR por proyecto \+ 25 EUR – 40 EUR por mes/)
  assert.equal(d.terms.tax, 'IVA no incluido')
  assert.ok(!JSON.stringify(d).includes('@'), 'sin datos de contacto del cliente')
  // Mismos datos: no crea versión. Cambio: v2 con resumen del cambio.
  assert.equal((await agent.proposals.generate(id, { services: ['web', 'reservas'], overrides: { web: { items: ['blog'] } } }, 'test')).changed, false)
  const v2 = await agent.proposals.generate(id, { services: ['web'] }, 'test')
  assert.equal(v2.proposal.version, 2)
  assert.match(agent.proposals.historyOf(id)[0].detail, /servicios: Creación de página web · presupuesto cambiado/)
  assert.equal(agent.proposals.versions(id).length, 2)
  // Ajuste de precio de una persona: exige motivo y queda registrado.
  await assert.rejects(agent.proposals.generate(id, { services: ['web'], overrides: { web: { price: { min: 500 } } } }), /price.reason/)
  const v3 = await agent.proposals.generate(id, { services: ['web'], overrides: { web: { price: { min: 500, max: 500, reason: 'Cliente de un conocido' } } } }, 'Ana')
  assert.equal(v3.proposal.doc.budget.lines[0].origin, 'persona')
  assert.match(v3.proposal.doc.internal.edits[0], /Cliente de un conocido/)
})

test('sin tarifas no hay presupuesto inventado; las promesas garantizadas bloquean la aprobación', async () => {
  const { agent, byName } = setup({ pricing: null })
  const id = byName('Restaurante')
  const p = (await agent.proposals.generate(id, { services: ['web'], intro: 'Os garantizamos el primer puesto en Google.' })).proposal
  assert.equal(p.doc.budget.configured, false)
  assert.match(p.doc.budget.text, /a concretar/)
  assert.ok(p.checks.blocking.length >= 1)
  assert.throws(() => agent.proposals.approve(id, { passphrase: PASS, version: 1, acknowledgeWarnings: true }), /Promesa no permitida/)
  const ok = (await agent.proposals.generate(id, { services: ['web'], intro: 'No garantizamos posiciones, pero cuidaremos lo básico.' })).proposal
  assert.equal(ok.checks.blocking.length, 0)
  assert.ok(ok.checks.warnings.some((w) => /Sin presupuesto/.test(w)))
  assert.ok(ok.checks.warnings.some((w) => /FICTICIO/.test(w)))
})

test('aprobación ligada a versión y avisos; envío y decisión registrados por una persona; acción de envío solo con propuesta aprobada', async () => {
  const { agent, byName } = setup()
  const id = byName('Aurora')
  agent.proposals.addNeed(id, { text: 'Necesita una web', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' })
  await agent.proposals.generate(id, { services: ['web'] })
  assert.throws(() => agent.requestAction(id, { type: 'propuesta' }), /está «borrador»/)
  assert.throws(() => agent.proposals.markSent(id, { passphrase: PASS, version: 1, channel: 'correo' }), /No se puede registrar el envío/)
  assert.equal(agent.proposals.requestApproval(id).status, 'pendiente_aprobacion')
  assert.equal(agent.currentStatus().status, 'esperando')
  assert.throws(() => agent.proposals.approve(id, { passphrase: PASS, version: 2, acknowledgeWarnings: true }), /versión actual/)
  assert.throws(() => agent.proposals.approve(id, { passphrase: PASS, version: 1 }), /acknowledgeWarnings.*Sin revisión de PF QUALITY/)
  assert.throws(() => agent.proposals.approve(id, { passphrase: 'mala-clave-123', version: 1, acknowledgeWarnings: true }), /incorrecta/)
  const ap = agent.proposals.approve(id, { passphrase: PASS, version: 1, acknowledgeWarnings: true })
  assert.equal(ap.status, 'aprobada')
  assert.equal(ap.approvedBy, 'Persona Responsable')
  // La acción «propuesta» (PF EMAIL WRITER) ya se puede pedir y lleva la versión aprobada; sigue necesitando autorización.
  const act = agent.requestAction(id, { type: 'propuesta' })
  assert.equal(act.status, 'pendiente_autorizacion')
  assert.match(act.detail, /Propuesta formal v1 aprobada/)
  assert.throws(() => agent.proposals.markSent(id, { passphrase: PASS, version: 1, channel: 'paloma' }), /channel/)
  const sent = agent.proposals.markSent(id, { passphrase: PASS, version: 1, channel: 'correo' })
  assert.equal(sent.status, 'enviada')
  assert.equal(agent.getOpportunity(id).status, 'propuesta_enviada')
  await assert.rejects(agent.proposals.generate(id, { services: ['web', 'reservas'] }), /no se cambia una propuesta enviada/)
  const acc = agent.proposals.recordDecision(id, { passphrase: PASS, decision: 'aceptada', note: 'Firmado por escrito' })
  assert.equal(acc.status, 'aceptada')
  assert.equal(agent.getOpportunity(id).status, 'ganado')
  assert.deepEqual(agent.proposals.historyOf(id).map((h) => h.action), ['aceptada_por_cliente', 'envio_registrado', 'aprobada', 'aprobacion_pedida', 'creada'])
  // Un cambio después de aprobar (antes de enviar) vuelve a borrador: la aprobación no pasa a la nueva versión.
  const id2 = byName('Brisa')
  await agent.proposals.generate(id2, { services: ['web'] })
  agent.proposals.approve(id2, { passphrase: PASS, version: 1, acknowledgeWarnings: true })
  const v2 = (await agent.proposals.generate(id2, { services: ['web'], overrides: { web: { revisions: 3 } } })).proposal
  assert.equal(v2.status, 'borrador')
  assert.equal(v2.approvedShown, false)
  assert.equal(v2.approvedVersion, 1)
})

test('PF QUALITY: revisión, consulta, segunda ronda en la misma cadena; PF PROJECT MANAGER tras la aceptación', async () => {
  const fetchImpl = fakeFetch((url, init) => {
    if (url.endsWith('/v1/reviews') && init.method === 'POST') return { status: 202, json: { id: `rev_${fetchImpl.calls.length}`, chainId: 'chain_1' } }
    if (/\/v1\/reviews\/rev_\d+$/.test(url)) return { json: { status: 'completada', chainStatus: 'aprobado_con_notas', review: { decision: 'aprobado_con_notas', score: 88 } } }
    if (/\/corrections$/.test(url)) return { json: { byAgent: { 'pf-commerce': [{ severity: 'baja', description: 'Aclarar el plazo', fix: 'Indicar semanas' }] } } }
    if (url.endsWith('/v1/projects')) return { status: 201, json: { id: 'prj_99' } }
    return { status: 404, json: {} }
  })
  const { agent, byName } = setup({ fetchImpl, env: { QUALITY_URL: 'http://q.local', QUALITY_TOKEN: 'tq', PM_URL: 'http://pm.local' } })
  const id = byName('Aurora')
  agent.proposals.addNeed(id, { text: 'Necesita una web', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' })
  await agent.proposals.generate(id, { services: ['web'] })
  const q1 = await agent.proposals.requestQuality(id)
  assert.equal(q1.status, 'en_revision')
  const sent = fetchImpl.calls[0]
  assert.equal(sent.body.workType, 'propuesta')
  assert.equal(sent.body.sourceAgent, 'pf-commerce')
  assert.ok(sent.body.request.requirements.some((r) => /garantizados/.test(r.text) && r.essential))
  assert.match(sent.body.result, /## Servicios y alcance/)
  assert.equal(sent.headers.authorization, 'Bearer tq')
  await assert.rejects(agent.proposals.requestQuality(id), /No se puede pedir la revisión|ya se envió/)
  await agent.proposals.tick()
  const r1 = agent.proposals.get(id)
  assert.equal(r1.status, 'revisada')
  assert.equal(r1.quality.last.score, 88)
  assert.equal(r1.quality.last.corrections[0].fix, 'Indicar semanas')
  assert.ok(!r1.checks.warnings.some((w) => /PF QUALITY/.test(w)), 'revisión correcta de esta versión: sin aviso')
  // Nueva versión: la revisión anterior ya no vale; la segunda ronda va por la misma cadena.
  await agent.proposals.generate(id, { services: ['web'], overrides: { web: { weeks: { min: 4, max: 6 } } } })
  assert.ok(agent.proposals.get(id).checks.warnings.some((w) => /revisión de PF QUALITY es de la versión 1/.test(w)))
  await agent.proposals.requestQuality(id)
  const second = fetchImpl.calls.filter((c) => c.url.endsWith('/v1/reviews')).at(-1)
  assert.equal(second.body.chainId, 'chain_1')
  assert.equal(second.body.workType, undefined)
  await agent.proposals.refreshQuality(id)
  agent.proposals.approve(id, { passphrase: PASS, version: 2, acknowledgeWarnings: true })
  await assert.rejects(agent.proposals.createPmProject(id, { passphrase: PASS }), /No se puede crear el proyecto/)
  agent.proposals.markSent(id, { passphrase: PASS, version: 2, channel: 'en_persona' })
  agent.proposals.recordDecision(id, { passphrase: PASS, decision: 'aceptada' })
  const done = await agent.proposals.createPmProject(id, { passphrase: PASS })
  assert.equal(done.pmProject.projectId, 'prj_99')
  const pmCall = fetchImpl.calls.find((c) => c.url === 'http://pm.local/v1/projects')
  assert.equal(pmCall.body.type, 'web')
  assert.equal(pmCall.body.budgetEur, undefined, 'el precio de venta no es el presupuesto de coste del PM')
  assert.match(pmCall.body.request, /4 a 6 semanas/)
  await assert.rejects(agent.proposals.createPmProject(id, { passphrase: PASS }), /ya se creó/)
})

test('encargo de JARVIS: task_id propio, pasos y eventos con los 7 campos; termina esperando aprobación', async () => {
  const { agent, byName } = setup()
  const id = byName('Barbería')
  agent.proposals.addNeed(id, { text: 'Quiere reservas online', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' })
  assert.throws(() => agent.proposals.createTask({}), /opportunityId/)
  const t = agent.proposals.createTask({ opportunityId: id, taskId: 'jarvis-77', requestedBy: 'jarvis' })
  await agent.idle()
  const done = agent.getTask(t.id)
  assert.equal(done.status, 'completado')
  assert.equal(done.type, 'preparar_propuesta')
  assert.equal(done.steps.length, 8)
  assert.equal(done.steps.find((s) => s.key === 'calidad').status, 'omitido')
  assert.equal(done.report.status, 'pendiente_aprobacion')
  assert.equal(done.report.externalTaskId, 'jarvis-77')
  const evs = agent.statusEvents().filter((e) => e.task_id === 'jarvis-77')
  assert.ok(evs.length >= 6)
  for (const e of evs) for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in e, k)
  assert.equal(evs.at(-1).progress, 100)
  assert.equal(evs.at(-1).status, 'esperando')
  assert.equal(agent.proposals.get(id).doc.services[0].id, 'reservas')
})

test('API: rutas, exportación breve/detallada, borrador marcado, PDF 501 sin navegador, entregable solo aprobado', async () => {
  const ctx = setup({ env: { PDF_BROWSER: '/no/existe/chromium' } })
  ctx.config.agentToken = 'tok'
  const server = createServer(ctx.agent, ctx.config)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = async (p, { method = 'GET', body } = {}) => {
    const res = await fetch(base + p, { method, headers: { authorization: 'Bearer tok', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, json, text, headers: res.headers }
  }
  try {
    const id = ctx.byName('Aurora')
    assert.equal((await call(`/v1/opportunities/${id}/needs`, { method: 'POST', body: { text: 'Quiere web', source: 'cliente_llamada', verified: true, verifiedBy: 'Ana' } })).status, 201)
    assert.equal((await call(`/v1/opportunities/${id}/proposal`)).status, 404)
    assert.equal((await call(`/v1/opportunities/${id}/proposal`, { method: 'POST', body: { services: ['web'] } })).status, 201)
    assert.equal((await call(`/v1/opportunities/${id}/proposal`, { method: 'POST', body: { services: ['web'] } })).status, 200)
    const md = await call(`/v1/opportunities/${id}/proposal/export.md?variant=breve`)
    assert.match(md.headers.get('content-disposition'), /-v1-breve-borrador\.md/)
    assert.match(md.text, /BORRADOR/)
    assert.match(md.text, /Qué os proponemos/)
    assert.doesNotMatch(md.text, /Servicios y alcance/)
    const det = await call(`/v1/opportunities/${id}/proposal/export.md`)
    assert.match(det.text, /Entregables[\s\S]*Plazo orientativo: \*\*|Plazo orientativo:\*\* 3 a 5 semanas/)
    const html = await call(`/v1/opportunities/${id}/proposal/export.html?inline=1`)
    assert.match(html.headers.get('content-security-policy'), /default-src 'none'/)
    assert.equal(html.headers.get('content-disposition'), null)
    const json = (await call(`/v1/opportunities/${id}/proposal/export.json`)).json
    assert.equal(json.approved, false)
    assert.ok(json.internal && json.checks)
    assert.equal((await call(`/v1/opportunities/${id}/proposal/export.pdf`)).status, 501)
    assert.equal((await call(`/v1/opportunities/${id}/proposal/deliverable?format=md`)).status, 409)
    assert.equal((await call(`/v1/opportunities/${id}/proposal/approve`, { method: 'POST', body: { passphrase: PASS, version: 1 } })).status, 409)
    assert.equal((await call(`/v1/opportunities/${id}/proposal/approve`, { method: 'POST', body: { passphrase: PASS, version: 1, acknowledgeWarnings: true } })).status, 200)
    const del = await call(`/v1/opportunities/${id}/proposal/deliverable?format=json&variant=breve`)
    assert.equal(del.status, 200)
    assert.equal(del.json.approved, true)
    assert.equal(del.json.internal, undefined, 'el entregable no lleva notas internas')
    const list = (await call('/v1/formal-proposals')).json
    assert.equal(list.items.length, 1)
    assert.equal(list.stats.byStatus.aprobada, 1)
    const task = await call('/v1/tasks', { method: 'POST', body: { type: 'preparar_propuesta', opportunityId: ctx.byName('Brisa'), taskId: 'jarvis-9' } })
    assert.equal(task.status, 202)
    await ctx.agent.idle()
    assert.equal((await call(`/v1/tasks/${task.json.id}`)).json.report.externalTaskId, 'jarvis-9')
    const st = (await call('/v1/status')).json
    assert.equal(st.proposalStatuses.aprobada.startsWith('Aprobada'), true)
    assert.equal(st.pdf.available, false)
    const api = (await call('/openapi.json')).json
    assert.ok(api.paths['/v1/opportunities/{id}/proposal/approve'])
    assert.equal((await call(`/v1/opportunities/${id}`, { method: 'DELETE' })).status, 200)
    assert.equal(ctx.db.prepare('select count(*) n from needs where opportunity_id = ?').get(id).n, 0)
  } finally {
    server.closeAllConnections()
    await new Promise((r) => server.close(r))
  }
})

test('el documento no lleva datos de contacto del negocio', async () => {
  const { agent, byName } = setup()
  for (const o of agent.listOpportunities()) {
    const p = (await agent.proposals.generate(o.id, { services: ['web'] })).proposal
    assert.doesNotMatch(JSON.stringify({ c: p.doc.context, a: p.doc.assumptions }), /\+34|\d{3} ?\d{3} ?\d{3}|@|https?:/, o.name)
  }
})

test('propuestas rápidas y formales no se mezclan: numeración y listados separados', async () => {
  const { agent, byName } = setup()
  const id = byName('Aurora')
  await agent.createProposal(id)
  const f = (await agent.proposals.generate(id, { services: ['web'] })).proposal
  assert.equal(f.version, 1, 'la formal empieza en v1 aunque haya propuesta rápida')
  assert.ok(agent.listProposals().every((p) => p.generator !== 'pf-proposals'))
  assert.notEqual(agent.getOpportunity(id).proposal.generator, 'pf-proposals')
  assert.equal(agent.getOpportunity(id).proposalVersions, 1)
})

test('la autorización de envío muere si la propuesta cambia; dos pulsaciones no crean dos proyectos', async () => {
  const fetchImpl = fakeFetch((url) => (url.endsWith('/v1/projects') ? { status: 201, json: { id: 'prj_1' } } : { status: 404, json: {} }))
  const { agent, byName } = setup({ fetchImpl, env: { PM_URL: 'http://pm.local' } })
  const id = byName('Brisa')
  await agent.proposals.generate(id, { services: ['web'] })
  agent.proposals.approve(id, { passphrase: PASS, version: 1, acknowledgeWarnings: true })
  const act = agent.requestAction(id, { type: 'propuesta' })
  await agent.proposals.generate(id, { services: ['web'], overrides: { web: { revisions: 3 } } })
  await assert.rejects(agent.authorizeAction(act.id, PASS), /cambió desde que se pidió/)
  agent.proposals.approve(id, { passphrase: PASS, version: 2, acknowledgeWarnings: true })
  await assert.rejects(agent.authorizeAction(act.id, PASS), /cambió desde que se pidió/)
  agent.proposals.markSent(id, { passphrase: PASS, version: 2, channel: 'en_persona' })
  agent.proposals.recordDecision(id, { passphrase: PASS, decision: 'aceptada' })
  const r = await Promise.allSettled([agent.proposals.createPmProject(id, { passphrase: PASS }), agent.proposals.createPmProject(id, { passphrase: PASS })])
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(fetchImpl.calls.filter((c) => c.url.endsWith('/v1/projects')).length, 1)
})
