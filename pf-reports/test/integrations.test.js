import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

const NOW = '2026-12-22T12:00:00.000Z'
// Respuestas con la forma real de cada agente (copiadas de sus rutas GET), con datos inventados.
const PM_LIST = { items: [{ id: 'prj_pm1', title: 'Web Rizos', status: 'en_curso', statusLabel: 'En curso', health: 'retrasado', healthLabel: 'Retrasado', progress: 24, tasksTotal: 9, tasksDone: 3, example: false }] }
const PM_REPORT = {
  agent_id: 'pf-project-manager', project_id: 'prj_pm1', title: 'Web Rizos', type: 'web', status: 'en_curso', health: 'retrasado', progress: 24, deadline: '2026-12-19', projected_end: '2026-12-25',
  quality: { approved: false, rounds: 0, last: null },
  tasks: [{ id: 't1', title: 'Requisitos', agent: 'persona', status: 'completada', due_date: '2026-12-10', blocker: null }, { id: 't2', title: 'Analizar datos', agent: 'analysis-agent', status: 'asignada', due_date: '2026-12-19', blocker: 'Tiempo agotado' }],
  deliverables: [], alerts: [{ severity: 'alto', kind: 'retraso', text: '«Analizar datos» debía terminar el 2026-12-19', taskId: 't2' }],
  costs: { estimatedEur: 445, unknownItems: 0, actualEur: 0, budgetEur: 800, exampleRates: true, ratesConfigured: false, modelUsd: 0, overBudget: false },
  decisions: [{ kind: 'plan', title: 'Plan creado: 9 tareas', by: 'pf-project-manager', at: '2026-12-22T08:00:00Z' }], example: false, generated_at: '2026-12-22T11:59:00Z',
}
const PM_STATS = { projectsActive: 1, projectsDone: 0, byHealth: { al_dia: 0, retrasado: 1, bloqueado: 0 }, tasksByStatus: { completada: 1, asignada: 1 }, overdueTasks: 1, pendingAuthorizations: 0, estimatedCostEur: 445, exampleRatesUsed: true }
const FIN_PROJECTS = { items: [
  { id: 'prj_fin1', name: 'Web Rizos (finanzas)', status: 'abierto', statusLabel: 'Abierto', budgetIncomeCents: 120000, budgetCostCents: 80000, source: 'pf-project-manager', externalRef: 'prj_pm1', example: false, updatedAt: '2026-12-22T10:00:00Z', clientName: 'Peluquería', totals: { income: { previsto: 60000, facturado: null, cobrado: 60000 }, expense: { previsto: 20000, estimado: 8000, iaEstimada: null, pagado: 30000 }, resultCash: 30000, resultForecast: 62000, marginForecastPct: 51.7 }, budget: { costForecastPct: 72.5 } },
  { id: 'prj_fin2', name: 'Mantenimiento', status: 'cerrado', statusLabel: 'Cerrado', budgetIncomeCents: null, budgetCostCents: null, source: 'manual', externalRef: null, example: false, updatedAt: '2026-12-20T10:00:00Z', totals: { income: { previsto: null, facturado: null, cobrado: null }, expense: { pagado: null }, resultCash: null }, budget: {} },
] }
const FIN_SUMMARY = { month: '2026-12', total: { income: { cobrado: 60000 }, expense: { pagado: 30000 }, resultCash: 30000, resultForecast: 62000, pendingCollection: null }, current: { resultCash: 30000 }, alerts: [{ severity: 'alta', kind: 'cobro_vencido', text: 'Cobro vencido: Web Rizos', ref: 'prj_fin1' }, { severity: 'media', kind: 'presupuesto_categoria', text: 'Hosting por encima del presupuesto', ref: 'bud_1' }, { severity: 'baja', kind: 'sin_factura', text: 'Ingreso cobrado sin número de factura: Web', ref: 'mov_1' }], monthly: [{ month: '2026-11', cobrado: null, pagado: 10000, resultCash: -10000 }, { month: '2026-12', cobrado: 60000, pagado: 20000, resultCash: 40000 }], closedMonths: [], rateConfigured: false }
const COM_STATS = { total: 0, byStatus: { nuevo: 0 }, winRate: null, avgScore: null, examples: 0, proposals: 0, actionsPending: 0 }
const COM_DAILY = { agent: 'pf-commerce', date: '2026-12-22', created: 0, statusChanges: [], topToContact: [], nextStepsDue: [], actionsPendingAuthorization: [], tasks: [] }
const Q_REVIEWS = { items: [
  { id: 'rev_1', chainId: 'chn_1', title: 'Web Rizos', project: 'Web Rizos', sourceAgent: 'programming-agent', workTypeLabel: 'Web', version: 1, status: 'completada', decision: 'NEEDS_REVISION', decisionLabel: 'Necesita correcciones', score: 55, chainStatus: 'pendiente_correccion', chainStatusLabel: 'Pendiente de corrección', example: false, finishedAt: '2026-12-21T10:00:00Z' },
  { id: 'rev_2', chainId: 'chn_1', title: 'Web Rizos', project: 'Web Rizos', sourceAgent: 'programming-agent', workTypeLabel: 'Web', version: 2, status: 'completada', decision: 'APPROVED', decisionLabel: 'Aprobado', score: 91, chainStatus: 'aprobado', chainStatusLabel: 'Aprobado', example: false, finishedAt: '2026-12-22T09:00:00Z' },
] }
const Q_STATS = { reviewsCompleted: 2, reviewsPending: 0, avgScore: 73, byDecision: { APPROVED: 1, NEEDS_REVISION: 1 }, byAgent: [{ agent: 'programming-agent', reviews: 2, avgScore: 73 }] }

function fakeFetch(calls) {
  const routes = {
    'http://pm/v1/projects': PM_LIST, 'http://pm/v1/projects/prj_pm1/report': PM_REPORT, 'http://pm/v1/stats': PM_STATS,
    'http://fin/v1/projects': FIN_PROJECTS, 'http://fin/v1/summary': FIN_SUMMARY,
    'http://com/v1/stats': COM_STATS, 'http://com/v1/summary/daily?date=2026-12-22': COM_DAILY,
    'http://q/v1/reviews': Q_REVIEWS, 'http://q/v1/stats': Q_STATS,
  }
  return async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.authorization ?? null })
    const body = routes[url]
    return { ok: Boolean(body), status: body ? 200 : 404, json: async () => body ?? { error: { message: 'no' } } }
  }
}

test('lee los cuatro agentes (solo GET), unifica el proyecto y copia sus cifras sin recalcularlas', async () => {
  const calls = []
  const config = loadConfig({ DATA_DIR: ':memory:', PM_URL: 'http://pm', PM_TOKEN: 'tpm', FINANCE_URL: 'http://fin', COMMERCE_URL: 'http://com', QUALITY_URL: 'http://q' })
  const agent = createAgent({ config, db: openDb(':memory:'), now: () => NOW, fetchImpl: fakeFetch(calls), sleep: async () => {} })
  const out = await agent.sync({ by: 'test' })
  assert.ok(out.agents.every((a) => a.ok), JSON.stringify(out))
  assert.ok(calls.every((c) => c.method === 'GET'))
  assert.equal(calls.find((c) => c.url.startsWith('http://pm')).auth, 'Bearer tpm')

  const projects = agent.listProjects()
  const web = projects.find((p) => p.name === 'Web Rizos')
  assert.deepEqual(web.agents.map((a) => a.id).sort(), ['pf-finance', 'pf-project-manager', 'pf-quality'])
  assert.ok(projects.some((p) => p.name === 'Mantenimiento'))

  const res = agent.getProject(web.id).results
  const fin = res.find((r) => r.sourceAgent === 'pf-finance')
  const val = (r, k) => r.facts.find((x) => x.key === k).value
  assert.equal(val(fin, 'fin.resultado_caja'), 30000)
  assert.equal(val(fin, 'fin.margen_previsto'), 51.7)
  assert.equal(val(fin, 'fin.facturado'), null)
  assert.equal(fin.facts.find((x) => x.key === 'fin.margen_previsto').basis, 'estimacion')
  assert.deepEqual(fin.items.map((i) => i.text), ['Cobro vencido: Web Rizos'])
  const q = res.find((r) => r.sourceAgent === 'pf-quality')
  assert.equal(val(q, 'q.puntuacion'), 91)
  assert.equal(val(q, 'calidad_aprobada'), true)
  const pm = res.find((r) => r.sourceAgent === 'pf-project-manager')
  assert.equal(pm.facts.find((x) => x.key === 'pm.coste_estimado').note, 'calculado por PF PROJECT MANAGER con tarifas de EJEMPLO')
  assert.ok(pm.items.some((i) => i.section === 'proximo_paso' && /bloqueo: Tiempo agotado/.test(i.text)))

  // La serie mensual de PF FINANCE omite el mes sin cobros registrados (sin dato ≠ 0).
  const fs = agent.currentResults({ agent: 'pf-finance', scope: 'global' })[0]
  assert.deepEqual(fs.series.find((s) => s.title === 'Cobrado por mes').points, [{ label: '2026-12', value: 60000 }])
  assert.deepEqual(fs.items.map((i) => [i.text, i.severity]), [['Hosting por encima del presupuesto', 'medio'], ['Ingreso cobrado sin número de factura: Web', 'bajo']])
  // PF COMMERCE sin oportunidades: no hay gráfico con barras a cero.
  assert.equal(agent.currentResults({ agent: 'pf-commerce', scope: 'global' }).find((r) => r.kind === 'resumen_comercial').series[0].points.length, 0)

  const c = agent.generateReport({ type: 'proyecto', project: web.id }).report.content
  const contradictions = c.calidad_datos.contradictions.map((x) => x.key).sort()
  // PF PROJECT MANAGER: calidad no aprobada y presupuesto 800 €; PF FINANCE: 800 € → solo choca la calidad.
  assert.deepEqual(contradictions, ['calidad_aprobada'])
  assert.ok(c.calidad_datos.incomplete.some((x) => /agente de Análisis/.test(x.text)))

  // Segunda lectura sin cambios: nada nuevo.
  const again = await agent.sync({ by: 'test' })
  assert.ok(again.agents.every((a) => a.changed === 0))
})

test('un agente que falla no detiene a los demás y queda registrado; los no configurados se saltan', async () => {
  const config = loadConfig({ DATA_DIR: ':memory:', PM_URL: 'http://pm', FINANCE_URL: 'http://caido' })
  const agent = createAgent({ config, db: openDb(':memory:'), now: () => NOW, fetchImpl: fakeFetch([]), sleep: async () => {} })
  const out = await agent.sync({})
  const by = Object.fromEntries(out.agents.map((a) => [a.agent, a]))
  assert.equal(by['pf-project-manager'].ok, true)
  assert.equal(by['pf-finance'].ok, false)
  assert.match(by['pf-finance'].error, /PF FINANCE respondió HTTP 404/)
  assert.equal(by['pf-commerce'].skipped, true)
  assert.equal(agent.syncRuns().find((s) => s.agent === 'pf-finance').ok, false)
})
