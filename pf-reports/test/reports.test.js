import assert from 'node:assert/strict'
import test from 'node:test'
import { loadDemo } from '../fixtures/demo.js'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

const NOW = '2026-12-22T12:00:00.000Z'
function setup(env = {}, opts = {}) {
  const config = loadConfig({ DATA_DIR: ':memory:', PDF_BROWSER: '/no/existe/chromium', ...env })
  const agent = createAgent({ config, db: openDb(':memory:'), now: () => opts.now?.() ?? NOW, ...opts })
  return { agent, config }
}
const base = (over = {}) => ({
  sourceAgent: 'pf-project-manager', kind: 'estado_proyecto', externalRef: 'pm1', project: { ref: 'pm1', name: 'Web Rizos' }, title: 'Estado: Web Rizos', producedAt: '2026-12-22T10:00:00Z',
  facts: [{ key: 'pm.progreso', label: 'Progreso', value: 40, unit: '%', basis: 'hecho' }, { key: 'presupuesto_coste_eur', label: 'Presupuesto de coste', value: 1000, unit: 'EUR', basis: 'hecho' }],
  items: [{ section: 'decision', text: 'Se aprueba el diseño', at: '2026-12-22T09:00:00Z', owner: 'persona' }, { section: 'resultado', text: 'Maqueta lista', at: '2026-12-20T09:00:00Z' }, { section: 'proximo_paso', text: 'Textos', due: '2027-01-05', owner: 'persona' }],
  sources: [{ label: 'PF PROJECT MANAGER · informe', ref: 'GET /v1/projects/pm1/report' }],
  ...over,
})
const err = (fn, status, re) => assert.throws(fn, (e) => e.status === status && (!re || re.test(e.message)))

test('valida los resultados: fecha de origen, base de cada dato y fuentes obligatorias; oculta datos personales', () => {
  const { agent } = setup()
  err(() => agent.ingest(base({ producedAt: undefined })), 400, /producedAt/)
  err(() => agent.ingest(base({ facts: [{ key: 'x.y', value: 1 }] })), 400, /basis/)
  err(() => agent.ingest(base({ sources: [] })), 400, /fuente/)
  err(() => agent.ingest(base({ sourceAgent: 'otro' })), 400, /sourceAgent/)
  err(() => agent.ingest(base({ producedAt: '2027-03-01T00:00:00Z' })), 400, /futuro/)
  err(() => agent.ingest(base({ series: [{ title: 'S', points: [{ label: 'a', value: null }] }] })), 400, /no pongas 0/)
  const out = agent.ingest(base({ items: [{ section: 'problema', text: 'Llamar a ana@cliente.es o al 612 345 678' }] }))
  assert.equal(out.status, 'nuevo')
  assert.equal(out.result.items[0].text, 'Llamar a [email oculto] o al [teléfono oculto]')
  assert.ok(out.notes.some((n) => /2 dato\(s\) personales/.test(n)))
  assert.equal(agent.ingest(base({ items: [{ section: 'problema', text: 'Llamar a ana@cliente.es o al 612 345 678' }] })).status, 'sin_cambios')
})

test('versiones de un resultado: el más reciente sustituye al anterior; uno más antiguo queda como historial', () => {
  const { agent } = setup()
  const a = agent.ingest(base()).result
  const b = agent.ingest(base({ producedAt: '2026-12-22T11:00:00Z', facts: [{ key: 'pm.progreso', label: 'Progreso', value: 50, unit: '%', basis: 'hecho' }] }))
  assert.equal(b.status, 'actualizado')
  assert.equal(agent.getResult(a.id).supersededBy, b.result.id)
  const old = agent.ingest(base({ producedAt: '2026-12-21T11:00:00Z', facts: [{ key: 'pm.progreso', label: 'Progreso', value: 10, unit: '%', basis: 'hecho' }] }))
  assert.equal(old.result.current, false)
  assert.equal(agent.currentResults().length, 1)
  assert.equal(agent.currentResults()[0].facts[0].value, 50)
})

test('unifica proyectos: referencia, referencia de PF PROJECT MANAGER y nombre exacto; lo dudoso queda sin asignar', () => {
  const { agent } = setup()
  const pm = agent.ingest(base()).result
  const fin = agent.ingest({ sourceAgent: 'pf-finance', kind: 'finanzas_proyecto', externalRef: 'f9', project: { ref: 'f9', pmRef: 'pm1', name: 'Rizos (finanzas)' }, title: 'Finanzas', producedAt: NOW, facts: [{ key: 'presupuesto_coste_eur', label: 'Presupuesto de coste', value: 1200, unit: 'EUR', basis: 'hecho' }], sources: [{ label: 'PF FINANCE' }] }).result
  assert.equal(fin.projectId, pm.projectId)
  assert.equal(fin.linkMethod, 'referencia_pm')
  const q = agent.ingest({ sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: 'c1', project: { name: 'web  rizos' }, title: 'Revisión', producedAt: NOW, sources: [{ label: 'PF QUALITY' }] }).result
  assert.equal(q.projectId, pm.projectId)
  assert.equal(q.linkMethod, 'nombre')
  const lost = agent.ingest({ sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: 'c2', project: { name: 'Demo Rizos' }, title: 'Otra revisión', producedAt: NOW, sources: [{ label: 'PF QUALITY' }] })
  assert.equal(lost.result.projectId, null)
  assert.ok(lost.notes.some((n) => /Sin proyecto asignado/.test(n)))
  // Una persona lo asigna; la siguiente lectura de ese resultado mantiene el proyecto.
  agent.assignResult(lost.result.id, pm.projectId, 'ana')
  const again = agent.ingest({ sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: 'c2', project: { name: 'Demo Rizos' }, title: 'Otra revisión (ronda 2)', producedAt: '2026-12-22T11:30:00Z', sources: [{ label: 'PF QUALITY' }] })
  assert.equal(again.result.projectId, pm.projectId)
  // Proyecto nuevo con nombre parecido: se avisa del posible duplicado y se puede unir.
  const dup = agent.ingest(base({ externalRef: 'pm2', project: { ref: 'pm2', name: 'Web Rizos nueva' }, title: 'Estado 2' }))
  assert.ok(dup.notes.some((n) => /Posible duplicado/.test(n)))
  agent.mergeProjects(dup.result.projectId, pm.projectId, 'ana')
  assert.equal(agent.listProjects().length, 1)
  assert.equal(agent.getProject(pm.projectId).results.length, 5)
})

test('informe de proyecto: contradicciones entre agentes, huecos, versiones y aprobación de una versión concreta', () => {
  const { agent } = setup()
  const pid = agent.ingest(base()).result.projectId
  agent.ingest({ sourceAgent: 'pf-finance', kind: 'finanzas_proyecto', externalRef: 'f9', project: { ref: 'f9', pmRef: 'pm1', name: 'Rizos' }, title: 'Finanzas', producedAt: NOW, facts: [{ key: 'presupuesto_coste_eur', label: 'Presupuesto de coste', value: 1200, unit: 'EUR', basis: 'hecho' }, { key: 'fin.cobrado', label: 'Cobrado', value: null, unit: 'EUR_cents', basis: 'hecho' }], sources: [{ label: 'PF FINANCE' }] })
  const g = agent.generateReport({ type: 'proyecto', project: pid })
  assert.equal(g.created, true)
  const c = g.report.content
  assert.equal(c.calidad_datos.contradictions.length, 1)
  assert.deepEqual(c.calidad_datos.contradictions[0].values.map((v) => v.value).sort(), [1000, 1200])
  assert.ok(c.calidad_datos.incomplete.some((x) => /Sin datos de PF QUALITY/.test(x.text) && /no prueba de que no haya actividad/.test(x.text)))
  // El cobro sin dato sigue sin dato (no se convierte en 0).
  assert.ok(c.estado[0].sinDato.some((m) => m.agentName === 'PF FINANCE' && m.labels.includes('Cobrado')))
  assert.ok(!c.estado[0].facts.some((x) => x.key === 'fin.cobrado'))
  assert.ok(c.summary.every((s) => ['hecho', 'estimacion', 'hipotesis'].includes(s.basis)))
  // Mismos datos: no hay versión nueva.
  assert.equal(agent.generateReport({ type: 'proyecto', project: pid }).changed, false)

  err(() => agent.approve(g.report.id, { passphrase: 'x', version: 1 }), 409, /acknowledgeWarnings/)
  err(() => agent.approve(g.report.id, { passphrase: 'x', version: 1, acknowledgeWarnings: true }), 409, /autorizador/)
  agent.setAuthorizer('Ana', 'clave-larga-123')
  err(() => agent.approve(g.report.id, { passphrase: 'mala-clave-0', version: 1, acknowledgeWarnings: true }), 403)
  err(() => agent.approve(g.report.id, { passphrase: 'clave-larga-123', version: 2, acknowledgeWarnings: true }), 409, /versión concreta/)
  const ok = agent.approve(g.report.id, { passphrase: 'clave-larga-123', version: 1, acknowledgeWarnings: true, note: 'revisado' })
  assert.equal(ok.status, 'aprobado')
  assert.equal(ok.approvedBy, 'Ana')

  // Cambian los datos: versión 2 en borrador; la aprobación solo cubre la 1.
  agent.ingest(base({ producedAt: '2026-12-22T11:00:00Z', facts: [{ key: 'pm.progreso', label: 'Progreso', value: 70, unit: '%', basis: 'hecho' }, { key: 'presupuesto_coste_eur', label: 'Presupuesto de coste', value: 1200, unit: 'EUR', basis: 'hecho' }] }))
  const r2 = agent.regenerate(g.report.id, 'jarvis')
  assert.equal(r2.report.version, 2)
  assert.equal(r2.report.status, 'borrador')
  assert.equal(r2.report.approvedVersion, 1)
  assert.equal(r2.report.content.calidad_datos.contradictions.length, 0)
  assert.match(r2.report.change.summary, /dato\(s\) cambiados/)
  assert.ok(r2.report.change.facts.some((f) => f.from === '40 %' && f.to === '70 %'))
  assert.equal(agent.versions(g.report.id).length, 2)
  assert.deepEqual(agent.reportHistory(g.report.id).map((h) => h.action), ['nueva_version', 'aprobado', 'creado'])
})

test('informe diario: filtra por fecha lo fechado, avisa de lo que no se puede situar y de los gráficos sin datos suficientes', () => {
  const { agent } = setup()
  agent.ingest(base({ series: [{ title: 'Un solo punto', points: [{ label: 'a', value: 3 }] }, { title: 'Dos puntos', points: [{ label: 'a', value: 3 }, { label: 'b', value: 5 }] }] }))
  agent.ingest({ sourceAgent: 'pf-commerce', kind: 'actividad_comercial', externalRef: '2026-12-20', period: { from: '2026-12-20', to: '2026-12-20' }, title: 'Actividad del 20', producedAt: '2026-12-20T20:00:00Z', items: [{ section: 'resultado', text: 'Cliente X interesado', at: '2026-12-20T10:00:00Z' }], sources: [{ label: 'PF COMMERCE' }] })
  const c = agent.generateReport({ type: 'diario', date: '2026-12-22' }).report.content
  assert.deepEqual(c.period, { from: '2026-12-22', to: '2026-12-22' })
  assert.deepEqual(c.decisiones.map((d) => d.text), ['Se aprueba el diseño'])
  assert.equal(c.resultados.length, 0)
  assert.ok(!c.agentes.some((a) => a.agent === 'pf-commerce'))
  assert.deepEqual(c.graficos.map((g) => g.title), ['Dos puntos'])
  assert.ok(c.calidad_datos.notes.some((n) => /Un solo punto/.test(n)))
  assert.ok(c.calidad_datos.incomplete.some((x) => /PF FINANCE/.test(x.text)))
  assert.equal(c.title, 'Informe diario · 22/12/2026')
  const w = agent.generateReport({ type: 'semanal', date: '2026-12-22' }).report.content
  assert.deepEqual(w.period, { from: '2026-12-21', to: '2026-12-27' })
  assert.ok(w.resultados.some((r) => r.text === 'Cliente X interesado') === false)
  err(() => agent.generateReport({ type: 'proyecto' }), 400, /project/)
  err(() => agent.generateReport({ type: 'semanal', from: '2026-11-01', to: '2026-12-22' }), 400, /31 días/)
})

test('exportación: Markdown, CSV y HTML marcados como borrador; PDF sin herramienta → 501; entrega solo de versiones aprobadas', async () => {
  const { agent } = setup()
  loadDemo(agent)
  const pid = agent.listProjects().find((p) => /Rizos/.test(p.name)).id
  const rep = agent.generateReport({ type: 'proyecto', project: pid }).report
  const md = await agent.render(rep.id, 'md')
  assert.match(md.body, /BORRADOR · versión 1 sin aprobar/)
  assert.match(md.body, /FICTICIO/)
  assert.match(md.name, /-borrador\.md$/)
  const csv = await agent.render(rep.id, 'csv')
  assert.match(csv.body, /^\uFEFFseccion;proyecto;concepto/)
  assert.match(csv.body, /contradiccion;/)
  const html = await agent.render(rep.id, 'html')
  assert.match(html.body, /<svg/)
  assert.doesNotMatch(html.body, /<script/)
  await assert.rejects(agent.render(rep.id, 'pdf'), (e) => e.status === 501 && /HTML/.test(e.message))
  await assert.rejects(agent.render(rep.id, 'md', { deliverable: true }), (e) => e.status === 409)
  agent.setAuthorizer('Ana', 'clave-larga-123')
  agent.requestApproval(rep.id, 'jarvis')
  agent.approve(rep.id, { passphrase: 'clave-larga-123', version: 1, acknowledgeWarnings: true })
  const del = await agent.render(rep.id, 'md', { deliverable: true })
  assert.doesNotMatch(del.body, /BORRADOR/)
  assert.match(del.body, /aprobado por Ana/)
  const j = JSON.parse((await agent.render(rep.id, 'json', { deliverable: true })).body)
  assert.equal(j.approved, true)
  assert.equal(j.version, 1)
})

test('plantillas: secciones y título configurables; cada cambio sube la versión y se refleja en el informe', () => {
  const { agent } = setup()
  agent.ingest(base())
  const t = agent.updateTemplate('tpl_diario', { title: 'Parte del día {fecha}', sections: ['resumen', 'problemas', 'fuentes'] }, 'ana')
  assert.equal(t.version, 2)
  err(() => agent.updateTemplate('tpl_diario', { sections: ['inventada'] }, 'ana'), 400, /no existen/)
  err(() => agent.updateTemplate('tpl_diario', { type: 'semanal' }, 'ana'), 400)
  const c = agent.generateReport({ type: 'diario' }).report.content
  assert.equal(c.title, 'Parte del día 22/12/2026')
  assert.deepEqual(c.order, ['resumen', 'problemas', 'fuentes'])
  const custom = agent.createTemplate({ name: 'Proyecto breve', type: 'proyecto', title: 'Breve · {proyecto}', sections: ['resumen', 'estado'] }, 'ana')
  const pid = agent.listProjects()[0].id
  assert.equal(agent.generateReport({ type: 'proyecto', project: pid, templateId: custom.id }).report.content.title, 'Breve · Web Rizos')
  err(() => agent.generateReport({ type: 'diario', templateId: custom.id }), 400, /tipo/)
})

test('reinicio: un encargo que se quedó a medias se vuelve a lanzar al arrancar el servidor', async () => {
  const { agent } = setup()
  agent.ingest(base())
  const t = agent.createTask({ type: 'generar_informe', input: { type: 'proyecto', project: agent.listProjects()[0].id } })
  await agent.idle()
  const before = agent.getTask(t.id)
  assert.equal(before.status, 'completada', JSON.stringify(before.error))
  agent.db.prepare("update tasks set status = 'en_curso', progress = 40 where id = ?").run(t.id)
  agent.recoverInterrupted()
  await agent.idle()
  assert.equal(agent.getTask(t.id).status, 'completada')
})

test('unir proyectos: las lecturas siguientes y los informes van al proyecto unido; dos de PM con igual nombre no se mezclan', () => {
  const { agent } = setup()
  const a = agent.ingest(base()).result.projectId
  const twin = agent.ingest(base({ externalRef: 'pm9', project: { ref: 'pm9', name: 'Web Rizos' } }))
  assert.notEqual(twin.result.projectId, a)
  assert.ok(twin.notes.some((n) => /Posible duplicado/.test(n)))
  const rep = agent.generateReport({ type: 'proyecto', project: twin.result.projectId }).report
  agent.mergeProjects(twin.result.projectId, a, 'ana')
  const next = agent.ingest(base({ externalRef: 'pm9', project: { ref: 'pm9', name: 'Web Rizos' }, title: 'Estado nuevo', producedAt: '2026-12-22T11:00:00Z' }))
  assert.equal(next.result.projectId, a)
  assert.equal(agent.listProjects().length, 1)
  assert.equal(agent.getReport(rep.id).projectId, a)
})

test('un resultado mal formado no detiene la lectura de los demás', async () => {
  const integrations = { configured: (a) => a === 'pf-project-manager', pull: async () => [base({ producedAt: '2099-01-01T00:00:00Z' }), base()] }
  const { config } = setup()
  const agent = new (setup().agent.constructor)({ db: openDb(':memory:'), config, integrations, now: () => NOW })
  const out = (await agent.sync({})).agents.find((x) => x.agent === 'pf-project-manager')
  assert.deepEqual([out.ok, out.changed, out.rejected], [true, 1, 1])
})

test('fechas que no existen: 400, no un error interno', () => {
  const { agent } = setup()
  for (const date of ['2026-13-45', '2026-02-31']) for (const type of ['diario', 'semanal']) assert.throws(() => agent.generateReport({ type, date }), (e) => e.status === 400)
})
