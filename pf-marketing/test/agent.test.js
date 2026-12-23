import test from 'node:test'
import assert from 'node:assert/strict'
import { PASS, campaign, clock, fakeFetch, makeAgent } from './helpers.js'

test('campaña desde el briefing: estrategia, SEO, KPI, calendario, borradores, encargos y eventos', async () => {
  const { agent } = makeAgent({ now: clock() })
  const c = await campaign(agent)
  assert.equal(c.status, 'preparada')
  assert.equal(c.approval, 'sin_enviar')
  assert.ok(c.strategy.pillars.length && c.seo.keywords.length && c.kpis.length)
  assert.ok(c.calendar.length > 10)
  assert.equal(c.drafts.filter((d) => d.date).length, 4)
  assert.ok(c.drafts.some((d) => d.kind === 'anuncio_busqueda'))
  assert.ok(c.drafts.every((d) => d.origin === 'plantilla'))
  assert.deepEqual(c.handoffs.map((h) => h.agent).sort(), ['pf-design', 'research-agent'])
  assert.ok(c.sources.some((s) => s.kind === 'briefing'))
  const ev = agent.statusEvents()
  assert.ok(ev.length >= 3)
  for (const k of ['agent_id', 'task_id', 'status', 'current_activity', 'progress', 'started_at', 'updated_at']) assert.ok(k in ev.at(-1), k)
  assert.equal(ev.at(-1).agent_id, 'pf-marketing')
  assert.equal(ev.at(-1).task_id, c.id)
  assert.equal(agent.stats().modelCostUsd, 0)
  await assert.rejects(() => agent.createCampaign({ clientId: 'cli_no', briefing: 'x'.repeat(30) }), /Cliente no encontrado/)
  await assert.rejects(() => agent.createCampaign({ clientId: c.clientId, briefing: 'corto' }), /demasiado corto/)
  await assert.rejects(() => agent.createCampaign({ clientId: c.clientId, briefing: 'x'.repeat(30), startDate: '2027-02-01', endDate: '2027-01-01' }), /anterior/)
})

test('aprobación con clave: nunca publica; bloqueo tras 5 fallos; editar anula la aprobación pendiente', async () => {
  const now = clock()
  const jarvis = fakeFetch(() => ({ json: { ok: true } }))
  const { agent } = makeAgent({ now, fetchImpl: jarvis, env: { JARVIS_URL: 'http://jarvis.test' } })
  const c = await campaign(agent)
  const d = c.drafts.find((x) => x.kind === 'post' && x.checks.ok)
  const pend = agent.requestDraftApproval(d.id, 'test')
  assert.equal(pend.status, 'pendiente_aprobacion')
  const auth = agent.listAuthorizations({ status: 'pendiente' })[0]
  assert.equal(auth.kind, 'publicacion')
  assert.match(auth.description, /SIN revisión de PF QUALITY/)
  await agent.idle()
  assert.ok(jarvis.calls.some((x) => x.url === 'http://jarvis.test/v1/agent-results' && x.body.type === 'authorization_required'))
  assert.throws(() => agent.decideAuthorization(auth.id, { approve: true, passphrase: PASS }), /No hay persona responsable/)
  agent.setAuthorizer('Ana', PASS)
  for (let i = 0; i < 5; i++) assert.throws(() => agent.decideAuthorization(auth.id, { approve: true, passphrase: 'mala-clave-xx' }), /Clave incorrecta/)
  assert.throws(() => agent.decideAuthorization(auth.id, { approve: true, passphrase: PASS }), /Espera 15 minutos/)
  now.add(1)
  const ok = agent.decideAuthorization(auth.id, { approve: true, passphrase: PASS })
  assert.equal(ok.status, 'aprobada')
  assert.equal(ok.decided_by, 'Ana')
  const approved = agent.getDraft(d.id)
  assert.equal(approved.status, 'aprobado')
  assert.equal(approved.approvedBy, 'Ana')
  assert.throws(() => agent.markPublished(c.drafts.find((x) => x.id !== d.id).id, {}), /Solo se registra/)
  assert.equal(agent.markPublished(d.id, { url: 'https://instagram.com/p/x', by: 'persona' }).status, 'publicado')
  assert.throws(() => agent.updateDraft(d.id, { content: { text: 'otro' } }), /publicado no se modifica/)
  // Editar con una aprobación pendiente la anula.
  const d2 = c.drafts.find((x) => x.kind === 'post' && x.checks.ok && x.id !== d.id)
  agent.requestDraftApproval(d2.id, 'test')
  const edited = agent.updateDraft(d2.id, { content: { text: 'Texto nuevo sin cifras. Reserva en la web.' } }, 'test')
  assert.equal(edited.version, 2)
  assert.equal(edited.status, 'borrador')
  assert.equal(agent.db.prepare('select status from authorizations where target_id = ?').get(d2.id).status, 'anulada')
  // Un texto con problemas bloqueantes no puede pedir aprobación.
  agent.updateDraft(d2.id, { content: { text: 'Somos la mejor peluquería de Getafe con resultados garantizados.' } }, 'test')
  assert.throws(() => agent.requestDraftApproval(d2.id), /impiden pedir la aprobación/)
})

test('campaña: aprobación (gasto), en curso, finalizar e informe a JARVIS; cancelar exige clave', async () => {
  const jarvis = fakeFetch(() => ({ json: {} }))
  const { agent } = makeAgent({ now: clock(), fetchImpl: jarvis, env: { JARVIS_URL: 'http://jarvis.test' } })
  agent.setAuthorizer('Ana', PASS)
  const c = await campaign(agent)
  assert.throws(() => agent.setCampaignStatus(c.id, { status: 'en_curso' }), /aprobada antes de empezar/)
  agent.requestCampaignApproval(c.id, 'test')
  const auth = agent.listAuthorizations({ status: 'pendiente' })[0]
  assert.equal(auth.kind, 'gasto')
  assert.equal(auth.amount_eur, 300)
  agent.decideAuthorization(auth.id, { approve: true, passphrase: PASS })
  assert.equal(agent.setCampaignStatus(c.id, { status: 'en_curso' }).status, 'en_curso')
  assert.equal(agent.setCampaignStatus(c.id, { status: 'finalizada' }).status, 'finalizada')
  await agent.idle()
  assert.ok(jarvis.calls.some((x) => x.body?.type === 'campaign_report' && x.body.report.campaign_id === c.id))
  const c2 = await campaign(agent)
  assert.throws(() => agent.setCampaignStatus(c2.id, { status: 'cancelada', passphrase: 'no-es-la-clave' }), /Clave incorrecta/)
  assert.equal(agent.setCampaignStatus(c2.id, { status: 'cancelada', passphrase: PASS }).status, 'cancelada')
  assert.equal(agent.currentStatus().progress, 100)
})

test('PF QUALITY: revisión directa, sincronización y aprobación solo de la versión revisada', async () => {
  let decision = 'NEEDS_REVISION'
  const q = fakeFetch((url, init) => {
    if (init.method === 'POST') return { status: 202, json: { id: 'rev_1', chainId: 'chn_1' } }
    return { json: { status: 'completada', review: { decision, score: decision === 'APPROVED' ? 92 : 55, issues: [{ severity: 'medio', description: 'Falta foto' }] } } }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl: q, env: { QUALITY_URL: 'http://quality.test', QUALITY_TOKEN: 'tq' } })
  const c = await campaign(agent)
  const d = c.drafts.find((x) => x.kind === 'post' && x.checks.ok)
  assert.throws(() => agent.requestDraftApproval(d.id), /PF QUALITY debe aprobar/)
  await agent.submitDraftReview(d.id, 'test')
  const sent = q.calls[0]
  assert.equal(sent.url, 'http://quality.test/v1/reviews')
  assert.equal(sent.headers.authorization, 'Bearer tq')
  assert.equal(sent.body.sourceAgent, 'pf-marketing')
  assert.equal(sent.body.workType, 'diseno')
  assert.ok(sent.body.request.requirements.some((r) => r.essential))
  await agent.tick()
  assert.equal(agent.getDraft(d.id).status, 'borrador')
  assert.equal(agent.getDraft(d.id).review.decision, 'NEEDS_REVISION')
  agent.updateDraft(d.id, { content: { visual: 'Foto real del salón (aportada por el cliente)' } }, 'test')
  decision = 'APPROVED'
  await agent.submitDraftReview(d.id, 'test')
  assert.deepEqual(q.calls.at(-1).body, { chainId: 'chn_1', result: agent.getDraft(d.id).content })
  await agent.tick()
  assert.equal(agent.getDraft(d.id).status, 'revisado')
  assert.equal(agent.requestDraftApproval(d.id).status, 'pendiente_aprobacion')
  assert.doesNotMatch(agent.listAuthorizations()[0].description, /SIN revisión/)
  const mail = await agent.createAdDraft(c.id, 'meta_ads')
  assert.equal(mail.kind, 'anuncio_social')
})

test('PF PROJECT MANAGER y PF COMMERCE: llamadas directas con sus APIs conocidas', async () => {
  const f = fakeFetch((url) => {
    if (url.startsWith('http://pm.test')) return { status: 201, json: { id: 'prj_99' } }
    return { json: { items: [{ id: 'opp_7', name: 'Bar Ficticio', municipality: 'Móstoles', sector: 'restaurante', example: true }, { id: 'opp_8', name: 'Otro' }] } }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl: f, env: { PM_URL: 'http://pm.test', COMMERCE_URL: 'http://commerce.test' } })
  const cli = await agent.importClientFromCommerce({ opportunityId: 'opp_7', name: 'Bar Ficticio' }, 'test')
  assert.deepEqual([cli.name, cli.location, cli.sector, cli.source, cli.example], ['Bar Ficticio', 'Móstoles', 'restaurante', 'PF COMMERCE (opp_7)', true])
  assert.match(f.calls[0].url, /\/v1\/opportunities\?q=Bar%20Ficticio$/)
  await assert.rejects(() => agent.importClientFromCommerce({ opportunityId: 'opp_1', name: 'x' }), /no tiene esa oportunidad/)
  const c = await agent.createCampaign({ clientId: cli.id, briefing: 'Bar en Móstoles: queremos más reservas para cenas de grupo con Instagram.', drafts: 1 }, 'test')
  const withPm = await agent.createPmProject(c.id, 'test')
  assert.equal(withPm.pmProjectId, 'prj_99')
  const pmCall = f.calls.find((x) => x.url === 'http://pm.test/v1/projects')
  assert.match(pmCall.body.request, /requiere autorización/)
  await assert.rejects(() => agent.createPmProject(c.id), /Ya tiene proyecto/)
  const { agent: off } = makeAgent()
  const c2 = await campaign(off)
  await assert.rejects(() => off.createPmProject(c2.id), /no está configurado/)
})

test('modelos: solo con USE_MODELS, clave y presupuesto; su salida pasa las mismas comprobaciones', async () => {
  const calls = []
  const anthropic = async ({ model, prompt }) => {
    calls.push({ model, prompt })
    return { text: '{"text":"Más de 500 clientas felices nos avalan. Reserva ya."}', inputTokens: 400, outputTokens: 60 }
  }
  const env = { USE_MODELS: 'true', ANTHROPIC_API_KEY: 'k', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5', MKT_MODEL_PRIMARY: 'claude-haiku' }
  const { agent } = makeAgent({ now: clock(), env, modelAdapters: { anthropic } })
  const c = await campaign(agent, { drafts: 1 })
  const d = c.drafts.find((x) => x.date)
  assert.equal(d.origin, 'modelo:claude-haiku')
  assert.equal(calls[0].model, 'claude-haiku-5-5')
  assert.ok(d.checks.issues.some((i) => i.code === 'cifra_sin_fuente'))
  assert.ok(agent.stats().modelCostUsd > 0)
  const { agent: noBudget } = makeAgent({ now: clock(), env: { ...env, MODEL_BUDGET_DAILY_USD: '0' }, modelAdapters: { anthropic } })
  calls.length = 0
  const c2 = await campaign(noBudget, { drafts: 1 })
  assert.equal(c2.drafts.find((x) => x.date).origin, 'plantilla')
  assert.equal(calls.length, 0)
  assert.ok(noBudget.logs().some((l) => /fuera de presupuesto/.test(l.message)))
})

test('datos: sin datos personales, hechos con fuente, métricas solo aportadas e informe separado', async () => {
  const { agent } = makeAgent({ now: clock() })
  assert.throws(() => agent.createClient({ name: 'Xy', notes: 'Llamar a Juan al 612 345 678' }), /datos personales/)
  assert.throws(() => agent.createClient({ name: 'Xy', notes: 'juan@correo.es' }), /datos personales/)
  const c = await campaign(agent)
  assert.throws(() => agent.addCompetitor(c.id, { name: 'Comp', findings: [{ text: 'Tiene 3 locales', type: 'hecho' }] }), /necesita fuente/)
  agent.addCompetitor(c.id, { name: 'Comp', findings: [{ text: 'Tiene web con reservas', type: 'hecho', source: 'https://comp.org' }, { text: 'Invierte en anuncios', type: 'invento' }] })
  assert.equal(agent.competitors(c.id)[0].findings[1].type, 'hipótesis')
  assert.throws(() => agent.addMetrics(c.id, [{ date: '04/01/2027', metric: 'clics', value: 3 }]), /AAAA-MM-DD/)
  assert.throws(() => agent.addMetrics(c.id, [{ date: '2027-01-05', metric: 'likes', value: 3 }]), /desconocida/)
  const r = agent.importMetricsCsv(c.id, 'fecha;canal;metrica;valor;fuente\n2027-01-10;google_ads;impresiones;1000;Google Ads\n2027-01-10;google_ads;clics;50;Google Ads\n2027-01-10;google_ads;gasto;40;Google Ads\n2027-01-10;general;reservas;8;Agenda del salón\n', 'test')
  assert.equal(r.rows, 4)
  assert.equal(r.derived.ctr, 5)
  assert.equal(r.kpis.find((k) => k.key === 'reservas').status, 'en_camino')
  const rep = agent.report(c.id)
  assert.ok(rep.facts.some((f) => f.text === 'Reservas: 8' && /Agenda del salón/.test(f.source)))
  assert.ok(rep.facts.some((f) => /Comp: Tiene web/.test(f.text)))
  assert.ok(rep.estimates.some((e) => /CTR/.test(e.text) && /calculado/.test(e.basis)))
  assert.ok(rep.hypotheses.some((h) => /Palabra clave/.test(h.text) && /SIN VERIFICAR/.test(h.why)))
  assert.ok(rep.hypotheses.some((h) => /Comp: Invierte/.test(h.text)))
  const txt = agent.reportText(c.id)
  for (const s of ['HECHOS', 'ESTIMACIONES', 'HIPÓTESIS', 'FUENTES', 'no publica']) assert.match(txt, new RegExp(s))
  agent.setKpiTarget(c.id, { key: 'cpa', target: 4 }, 'test')
  assert.equal(agent.results(c.id).kpis.find((k) => k.key === 'cpa').status, 'por_debajo')
})

test('encargos: el agente de Investigación entrega competidores con fuentes', async () => {
  const { agent } = makeAgent({ now: clock() })
  const c = await campaign(agent)
  const h = agent.listHandoffs({ agent: 'research-agent' })[0]
  assert.equal(h.agentExists, true)
  assert.ok(h.payload.business.name)
  assert.throws(() => agent.completeHandoff(h.id, { result: {} }), /competitors/)
  assert.throws(() => agent.completeHandoff(h.id, { result: { competitors: [{ name: 'Bueno' }, { name: 'Malo', findings: [null] }] } }), /Cada dato/)
  assert.equal(agent.competitors(c.id).length, 0)
  const done = agent.completeHandoff(h.id, { result: { competitors: [{ name: 'Salón X', website: 'https://x.example', findings: [{ text: 'Abre domingos', type: 'hecho', source: 'https://x.example/horario' }] }] } }, 'research-agent')
  assert.equal(done.status, 'completado')
  assert.equal(agent.competitors(c.id)[0].name, 'Salón X')
  assert.throws(() => agent.completeHandoff(h.id, {}), /ya está/)
})

test('lectura de la web de un competidor desde la campaña (respeta robots.txt)', async () => {
  const f = fakeFetch((url) => (url.endsWith('/robots.txt') ? { text: 'User-agent: *\nDisallow: /privado', type: 'text/plain' } : { text: '<title>Comp</title><h1>Hola</h1>' }))
  const { agent } = makeAgent({ now: clock(), fetchImpl: f })
  agent.lookup = async () => [{ address: '93.184.216.34' }]
  const c = await campaign(agent)
  const r = await agent.readCompetitorWeb(c.id, { name: 'Comp', url: 'https://comp.org/' }, 'test')
  assert.equal(r.competitors[0].website, 'https://comp.org/')
  assert.ok(agent.getCampaign(c.id).sources.some((s) => s.kind === 'web_publica'))
  await assert.rejects(() => agent.readCompetitorWeb(c.id, { url: 'https://comp.org/privado/x' }), /no permite/)
  const { agent: off } = makeAgent({ env: { ALLOW_WEB_FETCH: 'false' } })
  const c2 = await campaign(off)
  await assert.rejects(() => off.readCompetitorWeb(c2.id, { url: 'https://comp.org/' }), /desactivada/)
})

test('demo: ejemplos FICTICIOS identificados e idempotentes', async () => {
  const { agent } = makeAgent()
  const { loadDemo } = await import('../fixtures/demo.js')
  const out = await agent.loadDemo(loadDemo)
  assert.equal(out.length, 3)
  assert.ok(out.every((c) => c.example && /\[DEMO\]/.test(c.clientName)))
  assert.ok(agent.exportMetrics().every((m) => /\[DEMO\]/.test(m.source)))
  assert.equal((await agent.loadDemo(loadDemo)).length, 3)
  assert.equal(agent.listClients().length, 3)
})

test('métricas: volver a subir el mismo CSV sustituye, no duplica; varias filas del mismo envío sí suman', async () => {
  const { agent } = makeAgent({ now: clock() })
  const c = await campaign(agent)
  const csv = 'fecha;canal;metrica;valor;fuente\n2027-01-05;google_ads;clics;10;Google Ads\n2027-01-05;google_ads;clics;5;Google Ads\n'
  assert.equal(agent.importMetricsCsv(c.id, csv).totals.clics, 15)
  assert.equal(agent.importMetricsCsv(c.id, csv).totals.clics, 15)
  assert.equal(agent.addMetrics(c.id, [{ date: '2027-01-05', channel: 'google_ads', metric: 'clics', value: 3, source: 'llamadas' }]).totals.clics, 18)
})

test('PF QUALITY: un borrador editado durante la revisión no queda aprobado; un solo proyecto en PM', async () => {
  let onReview = () => {}
  const f = fakeFetch((url, init) => {
    if (url.startsWith('http://pm.test')) return { status: 201, json: { id: 'prj_1' } }
    if (init.method === 'POST') return { status: 202, json: { id: 'rev_1', chainId: 'chn_1' } }
    onReview()
    return { json: { status: 'completada', review: { decision: 'APPROVED', score: 95, issues: [] } } }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl: f, env: { QUALITY_URL: 'http://quality.test', PM_URL: 'http://pm.test' } })
  const c = await campaign(agent)
  const d = c.drafts.find((x) => x.kind === 'post' && x.checks.ok)
  await agent.submitDraftReview(d.id, 'test')
  onReview = () => agent.updateDraft(d.id, { content: { visual: 'Otra foto' } }, 'test')
  await agent.tick()
  assert.equal(agent.getDraft(d.id).status, 'borrador')
  assert.equal(agent.getDraft(d.id).review.decision, undefined)
  const [a, b] = await Promise.allSettled([agent.createPmProject(c.id), agent.createPmProject(c.id)])
  assert.equal(a.status, 'fulfilled')
  assert.match(b.reason.message, /se está creando/)
  assert.equal(f.calls.filter((x) => x.url.startsWith('http://pm.test')).length, 1)
})

test('campaña cancelada: sus autorizaciones pendientes se anulan y no se piden más', async () => {
  const { agent } = makeAgent({ now: clock() })
  agent.setAuthorizer('Ana', PASS)
  const c = await campaign(agent)
  agent.requestCampaignApproval(c.id)
  const d = c.drafts.find((x) => x.checks.ok)
  agent.requestDraftApproval(d.id)
  agent.setCampaignStatus(c.id, { status: 'cancelada', passphrase: PASS })
  assert.equal(agent.listAuthorizations({ status: 'pendiente' }).length, 0)
  assert.throws(() => agent.requestCampaignApproval(c.id), /cerrada/)
  assert.throws(() => agent.requestDraftApproval(d.id), /cancelada/)
})
