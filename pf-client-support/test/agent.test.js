import test from 'node:test'
import assert from 'node:assert/strict'
import { loadDemo } from '../fixtures/demo.js'
import { PASS, clock, fakeFetch, makeAgent, twoClients } from './helpers.js'

const err = (status, re) => (e) => e.status === status && (!re || re.test(e.message))

test('datos personales: cliente mínimo y mensajes con datos ocultos', () => {
  const { agent } = makeAgent({ now: clock() })
  assert.throws(() => agent.createClient({ name: 'Bar Uno', notes: 'llamar al 612 345 678' }), err(400, /teléfonos/))
  assert.throws(() => agent.createClient({ name: 'Bar Uno', contactName: 'María José García López' }), err(400, /pila/))
  const c = agent.createClient({ name: 'Bar Uno', contactName: 'Marta' }, 't')
  const t = agent.createTicket({ clientId: c.id, subject: 'No puedo entrar', message: 'Soy marta@bar.es, mi móvil 612 345 678 y mi contraseña: Secreta123 no funciona al entrar al panel' }, 't')
  assert.equal(t.maskedData, 3)
  const body = agent.getTicket(t.id).messages[0].body
  assert.doesNotMatch(body, /marta@bar\.es|612 345 678|Secreta123/)
  assert.match(body, /\[email oculto\].*\[teléfono oculto\].*\[clave oculta\]/)
  assert.equal(t.category, 'acceso')
  assert.equal(t.priority, 'alta')
})

test('separación de clientes: proyectos, documentación, borradores y exportación', async () => {
  const { agent } = makeAgent({ now: clock() })
  const { a, b, pb } = twoClients(agent)
  assert.throws(() => agent.createTicket({ clientId: a.id, projectId: pb.id, subject: 'Pedido', message: 'Un pedido no aparece' }), err(400, /no pertenece/))
  const t = agent.createTicket({ clientId: a.id, subject: 'Un pedido no aparece en el panel', message: 'Un pedido del formulario no aparece en el panel desde ayer en el ordenador' }, 't')
  const tb = agent.createTicket({ clientId: b.id, subject: 'Una cita no aparece en el panel', message: 'Una cita del formulario no aparece en el panel' }, 't')
  const d = await agent.prepareDraft(t.id, { by: 't' })
  assert.match(d.body, /^Hola, Rosa:/)
  assert.match(d.body, /filtro de estado/)
  assert.doesNotMatch(d.body, /Bravo|taller|Citas/i)
  assert.ok(d.sources.every((s) => s.type !== 'documento' || s.title === 'Formulario de pedidos'))
  assert.throws(() => agent.updateTicket(t.id, { projectId: pb.id }), err(400, /no pertenece/))
  const e = agent.editDraft(d.id, { body: `${d.body}\nComo le pasó a Taller Bravo, ya está.` }, 't')
  assert.ok(e.warnings.some((w) => w.code === 'otro_cliente'))
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS, confirmCommitments: true }), err(409, /otro cliente/))
  const ex = agent.exportClient(a.id)
  assert.deepEqual(ex.tickets.map((x) => x.id), [t.id])
  assert.ok(!JSON.stringify(ex).includes(tb.id))
  assert.ok(!JSON.stringify(ex).includes(b.id))
  assert.ok(!ex.projects.some((p) => p.clientId === b.id))
})

test('clasificación, información que falta, ajustes manuales y respuesta del cliente', () => {
  const { agent } = makeAgent({ now: clock() })
  const c = agent.createClient({ name: 'Clínica Uno' }, 't')
  agent.createProject({ clientId: c.id, name: 'Web' }, 't')
  agent.createProject({ clientId: c.id, name: 'Campaña' }, 't')
  const t = agent.createTicket({ clientId: c.id, subject: 'La web no carga', message: 'Es urgente, la web caída y no podemos cobrar' }, 't')
  assert.equal(t.priority, 'urgente')
  assert.deepEqual(t.missing.map((m) => m.code), ['project', 'where', 'when', 'device', 'steps', 'screenshot'])
  const u = agent.updateTicket(t.id, { priority: 'alta', projectId: agent.listProjects({ client: c.id })[0].id, version: 1 }, 'ana')
  assert.equal(u.priority, 'alta')
  assert.equal(u.priorityAuto, 'urgente')
  assert.ok(!u.missing.some((m) => m.code === 'project'))
  assert.throws(() => agent.updateTicket(t.id, { priority: 'baja', version: 1 }), err(409, /desactualizada/))
  agent.setStatus(t.id, { status: 'esperando_respuesta' }, 'ana')
  const r = agent.addClientMessage(t.id, { message: 'Pasa desde ayer en la página de inicio, con el móvil y Safari, al pulsar Reservar. Adjunto captura.' }, 'ana')
  assert.equal(r.status, 'pendiente')
  assert.equal(r.missing.length, 0)
  assert.ok(r.history.some((h) => h.action === 'respuesta_cliente' && /Ya no falta/.test(h.detail)))
})

test('estados: resolver exige resolución y reabrir exige motivo; tiempos medidos', () => {
  const now = clock()
  const { agent } = makeAgent({ now })
  const c = agent.createClient({ name: 'Bar Dos' }, 't')
  const t = agent.createTicket({ clientId: c.id, subject: '¿Cómo cambio el menú?', message: '¿Cómo puedo cambiar el menú del día en la web? Cuando puedas.' }, 't')
  assert.equal(t.priority, 'baja')
  assert.throws(() => agent.setStatus(t.id, { status: 'resuelta' }), err(400, /resolution/))
  now.add(5)
  const r = agent.setStatus(t.id, { status: 'resuelta', resolution: 'Se le indicó la sección Menú del panel' }, 'ana')
  assert.equal(r.resolutionHours, 5)
  assert.throws(() => agent.setStatus(t.id, { status: 'pendiente' }), err(400, /motivo/))
  assert.equal(agent.setStatus(t.id, { status: 'pendiente', reason: 'El cliente dice que no le funciona' }, 'ana').resolvedAt, null)
  assert.throws(() => agent.setStatus(t.id, { status: 'cerrada' }), err(400, /status/))
})

test('borradores: solo documentación autorizada; editar un documento retira la autorización; sin plazos inventados', async () => {
  const { agent } = makeAgent({ now: clock() })
  const { a, da } = twoClients(agent)
  agent.createDoc({ title: 'Plazos de cambios', body: 'Los cambios de texto se publican en un plazo de 2 días laborables desde que se reciben.' }, 't') // sin autorizar
  const t = agent.createTicket({ clientId: a.id, subject: 'Un pedido no aparece en el panel', message: 'Un pedido del formulario no aparece en el panel desde ayer, en el ordenador. ¿En cuánto tiempo lo tendréis?' }, 't')
  const d = await agent.prepareDraft(t.id, {})
  assert.doesNotMatch(d.body, /2 días|plazo de/)
  assert.deepEqual(d.warnings, [])
  assert.match(d.body, /Para poder revisarlo necesitamos/)
  agent.updateDoc(da.id, { body: 'Los pedidos del formulario llegan al panel en la sección Pedidos. Si un pedido no aparece, revisa el filtro de estado.' }, 't')
  assert.equal(agent.getDoc(da.id).authorized, false)
  const d2 = await agent.prepareDraft(t.id, {})
  assert.equal(d2.sources.length, 0)
  assert.equal(agent.getDraft(d.id).status, 'sustituida')
  assert.throws(() => agent.createDoc({ title: 'Accesos', body: 'Usuario admin, password: Hola12345 para entrar' }), err(400, /contraseñas/))
})

test('compromisos: un plazo no respaldado bloquea la aprobación; si lo confirma el responsable, no', async () => {
  const { agent } = makeAgent({ now: clock() })
  const { a, pa } = twoClients(agent)
  const t = agent.createTicket({ clientId: a.id, projectId: pa.id, subject: 'Cambiar el horario', message: 'Queremos cambiar el horario de la portada por el de invierno: de lunes a viernes de 8 a 14.' }, 't')
  const d = await agent.prepareDraft(t.id, {})
  const e = agent.editDraft(d.id, { body: `${d.body}\nLo tendrás cambiado en 24 horas y sin coste.` }, 'ana')
  assert.deepEqual(e.warnings.map((w) => w.text), ['en 24 horas', 'sin coste'])
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS }), err(409, /compromisos/))
  const ok = agent.approveDraft(d.id, { passphrase: PASS, confirmCommitments: true })
  assert.equal(ok.status, 'aprobada')
  assert.ok(agent.getTicket(t.id).history.some((h) => h.action === 'aprobada' && /asumiendo/.test(h.detail)))
  agent.addUpdate(t.id, { text: 'Cambio de horario publicado; el cambio queda hecho en 24 horas como máximo.', author: 'pf-project-manager' }, 'pf-project-manager')
  const d2 = await agent.prepareDraft(t.id, {})
  assert.match(d2.body, /Te confirmamos lo siguiente/)
  const e2 = agent.editDraft(d2.id, { body: d2.body.replace('Si necesitas', 'Lo verás en 24 horas. Si necesitas') }, 'ana')
  assert.deepEqual(e2.warnings, [])
})

test('aprobación humana: clave, bloqueo, huella y registro manual del envío (nunca envía)', async () => {
  const now = clock()
  const fetchImpl = fakeFetch(() => ({ json: {} }))
  const { agent } = makeAgent({ now, fetchImpl })
  const c = agent.createClient({ name: 'Bar Tres' }, 't')
  const t = agent.createTicket({ clientId: c.id, subject: 'Error en el formulario', message: 'El formulario de contacto da error' }, 't')
  const d = await agent.prepareDraft(t.id, {})
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS }), err(409, /responsable/))
  agent.setAuthorizer('Ana', PASS)
  agent.requestApproval(d.id, 't')
  assert.ok(agent.statusEvents().some((e) => e.task_id === d.id && e.status === 'esperando_aprobacion'))
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS, hash: 'otro' }), err(409, /cambió/))
  assert.throws(() => agent.markSent(d.id, {}), err(409, /aprobada/))
  for (let i = 0; i < 5; i++) assert.throws(() => agent.approveDraft(d.id, { passphrase: 'mala-clave-xx' }), err(403))
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS }), err(429))
  now.add(0.5)
  const ap = agent.approveDraft(d.id, { passphrase: PASS, hash: d.hash })
  assert.equal(ap.approvedBy, 'Ana')
  assert.equal(agent.outbox().length, 1)
  const ed = agent.editDraft(d.id, { body: `${ap.body}\n` + 'Gracias de nuevo.' }, 'ana')
  assert.equal(ed.status, 'borrador') // editar anula la aprobación
  assert.equal(agent.outbox().length, 0)
  agent.approveDraft(d.id, { passphrase: PASS })
  now.add(2)
  const sent = agent.markSent(d.id, { sentBy: 'Ana', channel: 'email' })
  assert.equal(sent.status, 'enviada')
  const tk = agent.getTicket(t.id)
  assert.equal(tk.firstResponseHours, 2.5)
  assert.equal(tk.status, 'esperando_respuesta') // el borrador pedía datos
  assert.equal(tk.messages.at(-1).direction, 'salida')
  assert.equal(fetchImpl.calls.length, 0) // nada sale hacia fuera
  assert.throws(() => agent.rejectDraft(d.id, { passphrase: PASS, note: 'x' }), err(409))
})

test('IA opcional: sin presupuesto no se llama; texto con compromisos se descarta; texto válido se usa', async () => {
  const calls = []
  let reply = 'Hola, equipo de Bar Cuatro:\n\nLo arreglamos hoy mismo, garantizado.\n\nUn saludo,\nEquipo de PF Digital'
  const anthropic = async (o) => {
    calls.push(o)
    return { text: reply, inputTokens: 500, outputTokens: 120 }
  }
  const off = makeAgent({ now: clock(), env: { USE_MODELS: '1', ANTHROPIC_API_KEY: 'x' }, modelAdapters: { anthropic } })
  const c0 = off.agent.createClient({ name: 'Bar Cero' }, 't')
  const d0 = await off.agent.prepareDraft(off.agent.createTicket({ clientId: c0.id, subject: 'Error', message: 'La web da error' }, 't').id, {})
  assert.equal(d0.generator, 'plantilla')
  assert.match(d0.notes[0], /presupuesto/)
  assert.equal(calls.length, 0)
  const { agent } = makeAgent({ now: clock(), env: { USE_MODELS: '1', ANTHROPIC_API_KEY: 'x', MODEL_BUDGET_DAILY_USD: '1', MODEL_BUDGET_MONTHLY_USD: '5' }, modelAdapters: { anthropic } })
  const c = agent.createClient({ name: 'Bar Cuatro' }, 't')
  agent.createClient({ name: 'Bar Vecino' }, 't')
  const t = agent.createTicket({ clientId: c.id, subject: 'Error en la carta', message: 'La carta de la web da error en el móvil' }, 't')
  const d1 = await agent.prepareDraft(t.id, {})
  assert.equal(d1.generator, 'plantilla')
  assert.match(d1.notes[0], /descartó/)
  assert.match(calls[0].system, /No inventes soluciones/)
  assert.doesNotMatch(calls[0].prompt, /Bar Vecino/)
  reply = 'Hola, equipo de Bar Cuatro:\n\nGracias por avisarnos del error en la carta. Lo estamos revisando. ¿Nos dices en qué página ocurre y desde cuándo?\n\nUn saludo,\nEquipo de PF Digital'
  const d2 = await agent.prepareDraft(t.id, {})
  assert.equal(d2.generator, 'claude-sonnet')
  assert.equal(d2.body, reply.trim())
  assert.equal(agent.models.status().usage[0].calls, 2)
})

test('asignaciones a agentes o personas y confirmaciones del responsable', () => {
  const { agent } = makeAgent({ now: clock() })
  const { a, pa } = twoClients(agent)
  const t = agent.createTicket({ clientId: a.id, projectId: pa.id, subject: 'Error al pagar', message: 'Al pagar en la tienda sale error 500 desde ayer en el móvil' }, 't')
  assert.equal(t.assignee, 'pf-project-manager') // responsable del proyecto
  assert.throws(() => agent.assign(t.id, { assigneeType: 'agente', assignee: 'agente-inventado' }), err(400, /desconocido/))
  const r = agent.assign(t.id, { assigneeType: 'agente', assignee: 'pf-design' }, 'ana')
  assert.match(r.history[0].detail, /aún no existe/)
  agent.assign(t.id, { assigneeType: 'persona', assignee: 'Responsable técnico' }, 'ana')
  const as = agent.assignments({ assignee: 'Responsable técnico' })
  assert.equal(as.length, 1)
  assert.match(as[0].reportTo, /updates/)
  agent.addUpdate(t.id, { text: 'Revisión interna en curso', author: 'Responsable técnico', shareable: false }, 'x')
  const g = agent.getTicket(t.id)
  assert.equal(g.status, 'en_curso')
  assert.equal(g.updates[0].shareable, false)
  assert.throws(() => agent.assign(t.id, { assigneeType: 'persona', assignee: 'tecnico@pf.es' }), err(400, /email/))
})

test('consultas repetidas, mejoras de documentación, estadísticas y resumen', () => {
  const now = clock()
  const { agent } = makeAgent({ now, env: { TARGET_HOURS_ALTA: '4' } })
  const { a, b } = twoClients(agent)
  const t1 = agent.createTicket({ clientId: a.id, subject: 'No llegan los correos del formulario', message: 'Los correos del formulario de contacto no llegan' }, 't')
  now.add(1)
  const t2 = agent.createTicket({ clientId: a.id, subject: 'Siguen sin llegar los correos del formulario', message: 'Los correos del formulario de contacto siguen sin llegar' }, 't')
  assert.equal(t2.similarTo, t1.id)
  const t3 = agent.createTicket({ clientId: b.id, subject: 'No llegan los correos del formulario', message: 'Los correos del formulario de contacto no nos llegan' }, 't')
  assert.equal(t3.similarTo, null) // otro cliente: no se marca como repetida suya
  const sug = agent.docSuggestions()
  assert.equal(sug.length, 1)
  assert.equal(sug[0].tickets, 3)
  assert.equal(sug[0].clients, 2)
  assert.ok(sug[0].keywords.includes('formulario'))
  assert.match(sug[0].suggestion, /sin documentación general autorizada/)
  assert.ok(!JSON.stringify(sug).includes('Alba'))
  now.add(5)
  const s = agent.stats()
  assert.equal(s.open, 3)
  assert.equal(s.openByPriority.alta, 3)
  assert.equal(s.overTarget, 3)
  assert.equal(s.times.all.count, 0)
  const txt = agent.summaryText()
  assert.match(txt, /Abiertas: 3/)
  assert.match(txt, /CONSULTAS REPETIDAS/)
  assert.match(txt, /no envía respuestas/)
})

test('integraciones: PF PROJECT MANAGER, PF QUALITY y aviso a JARVIS', async () => {
  const fetchImpl = fakeFetch((url, init) => {
    if (url === 'http://pm.local/v1/projects') return { json: { items: [{ id: 'prj_pm1', title: 'Web Lirio', client: 'Floristería Lirio' }, { id: 'prj_pm2', title: 'Sin cliente' }] } }
    if (url === 'http://q.local/v1/reviews' && init.method === 'POST') return { json: { id: 'rev_1', chainId: 'chn_1', status: 'en_revision' } }
    if (url === 'http://q.local/v1/reviews/rev_1') return { json: { id: 'rev_1', status: 'completada', chainId: 'chn_1', review: { decision: 'aprobado', score: 88, issues: [] } } }
    if (url === 'http://jv.local/v1/agent-results') return { json: { ok: true } }
    return { status: 404 }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl, env: { PM_URL: 'http://pm.local', QUALITY_URL: 'http://q.local', JARVIS_URL: 'http://jv.local' } })
  const r = await agent.importFromPm('t')
  assert.deepEqual([r.created, r.skipped], [1, 1])
  assert.equal((await agent.importFromPm('t')).existing, 1)
  const p = agent.listProjects()[0]
  assert.equal(p.responsible, 'pf-project-manager')
  const t = agent.createTicket({ clientId: p.clientId, projectId: p.id, subject: 'Error en la tienda', message: 'La tienda da error al pagar' }, 't')
  const d = await agent.prepareDraft(t.id, {})
  await agent.submitQuality(d.id, 't')
  const sentReview = fetchImpl.calls.find((c) => c.url.endsWith('/v1/reviews') && c.method === 'POST').body
  assert.equal(sentReview.sourceAgent, 'pf-client-support')
  assert.equal(sentReview.workType, 'email')
  await agent.tick()
  assert.equal(agent.getDraft(d.id).quality.decision, 'aprobado')
  agent.requestApproval(d.id, 't')
  await agent.idle()
  const j = fetchImpl.calls.find((c) => c.url.endsWith('/v1/agent-results'))
  assert.equal(j.body.agent_id, 'pf-client-support')
  assert.equal(j.body.type, 'support_draft_pending_approval')
  const { agent: off } = makeAgent({ now: clock() })
  await assert.rejects(off.importFromPm('t'), err(409, /PM_URL/))
})

test('demo FICTICIA: identificada, idempotente y con los casos de prueba', async () => {
  const { agent } = makeAgent({ now: clock() })
  assert.equal(agent.loadDemo(loadDemo).loaded, true)
  assert.equal(agent.loadDemo(loadDemo).loaded, false)
  assert.ok(agent.listClients().every((c) => c.example && c.name.startsWith('[DEMO]')))
  const ts = agent.listTickets()
  assert.equal(ts.length, 8)
  assert.ok(ts.every((t) => t.example))
  assert.ok(ts.some((t) => t.similarTo))
  assert.ok(ts.some((t) => t.priority === 'urgente'))
  assert.ok(!JSON.stringify(agent.exportAll()).includes('Lirio2024'))
  assert.equal(agent.docSuggestions().length, 1)
  assert.equal(agent.stats().resolved, 2)
})

test('PF EMAIL WRITER (modo soporte): da forma de correo, entra como versión nueva y la aprobación sigue aquí', async () => {
  let writerReply = null
  const fetchImpl = fakeFetch((url, init) => {
    if (url === 'http://w.local/v1/support/emails' && init.method === 'POST') {
      const b = JSON.parse(init.body)
      writerReply = b
      return { status: 201, json: { id: 'sup_1', subject: `Re: ${b.ticketSubject}`, body: `${b.reply.replace(/\n\nUn saludo,[\s\S]*$/, '')}\n\nUn saludo,\nPat Prueba\nAgencia de Pruebas`, generator: 'plantilla', checks: [], notes: [], readyToSend: false } }
    }
    return { status: 404 }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl, env: { WRITER_URL: 'http://w.local' } })
  const { a, pa } = twoClients(agent)
  const t = agent.createTicket({ clientId: a.id, projectId: pa.id, subject: 'Un pedido no aparece en el panel', message: 'Un pedido del formulario no aparece en el panel desde ayer, en el ordenador. Llamadme al 612 345 678' }, 't')
  const d = await agent.prepareDraft(t.id, {})
  agent.approveDraft(d.id, { passphrase: PASS })
  await assert.rejects(agent.emailWithWriter(d.id, {}), err(409, /aprobada/))
  agent.editDraft(d.id, { body: `${d.body}\n` }, 'ana')
  const w = await agent.emailWithWriter(d.id, { by: 'ana' })
  assert.equal(w.emailSubject, 'Re: Un pedido no aparece en el panel')
  assert.match(w.body, /Pat Prueba/)
  assert.equal(w.status, 'borrador')
  assert.equal(w.generator, 'pf-email-writer')
  assert.equal(w.writer.id, 'sup_1')
  // Al Writer no le llega ningún dato de contacto ni nombres de otros clientes en el texto
  assert.ok(!('recipient' in writerReply))
  assert.doesNotMatch(JSON.stringify(writerReply), /612 345 678/)
  assert.deepEqual(writerReply.otherClientNames, ['Taller Bravo'])
  assert.ok(writerReply.sources.some((s) => s.type === 'documento'))
  assert.ok(agent.getTicket(t.id).history.some((h) => h.action === 'correo_writer'))
  const ap = agent.approveDraft(d.id, { passphrase: PASS, hash: w.hash })
  assert.equal(ap.emailSubject, w.emailSubject)
  assert.equal(agent.outbox()[0].emailSubject, w.emailSubject)
  const { agent: off } = makeAgent({ now: clock() })
  const c = off.createClient({ name: 'Bar Sin Writer' }, 't')
  const d2 = await off.prepareDraft(off.createTicket({ clientId: c.id, subject: 'Error', message: 'La web da error' }, 't').id, {})
  await assert.rejects(off.emailWithWriter(d2.id, {}), err(409, /WRITER_URL/))
})

test('PF EMAIL WRITER: un bloqueo del Writer impide aprobar hasta que una persona corrija el texto', async () => {
  const fetchImpl = fakeFetch((url, init) => {
    const b = JSON.parse(init.body)
    return { status: 201, json: { id: 'sup_2', subject: `Re: ${b.ticketSubject}`, body: b.reply, generator: 'plantilla', checks: [{ level: 'bloqueo', code: 'huecos', message: 'Quedan [huecos] sin rellenar' }, { level: 'aviso', code: 'asunto_largo', message: 'Asunto largo' }], notes: [] } }
  })
  const { agent } = makeAgent({ now: clock(), fetchImpl, env: { WRITER_URL: 'http://w.local' } })
  agent.setAuthorizer('Ana', PASS)
  const c = agent.createClient({ name: 'Bar Bloqueo' }, 't')
  const d = await agent.prepareDraft(agent.createTicket({ clientId: c.id, subject: 'Error en la web', message: 'La web da error' }, 't').id, {})
  const w = await agent.emailWithWriter(d.id, {})
  assert.deepEqual(w.warnings.map((x) => x.code), ['writer_huecos'])
  assert.throws(() => agent.approveDraft(d.id, { passphrase: PASS, confirmCommitments: true }), err(409, /pf email writer/i))
  agent.editDraft(d.id, { body: `${w.body}\nGracias.` }, 'ana')
  assert.equal(agent.approveDraft(d.id, { passphrase: PASS }).status, 'aprobada')
})
