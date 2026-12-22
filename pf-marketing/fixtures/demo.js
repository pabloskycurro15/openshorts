// Ejemplos FICTICIOS para probar el panel. Todo lleva [DEMO]: negocios, briefings y métricas son inventados
// y las métricas se guardan con la fuente «[DEMO] datos ficticios», para que nunca se confundan con datos reales.
// Idempotente: si ya existen los clientes de ejemplo, no se duplican.
const DEMO_SOURCE = '[DEMO] datos ficticios de demostración'

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export async function loadDemo(agent) {
  if (agent.listClients().some((c) => c.example)) return agent.listCampaigns().filter((c) => c.example)
  const today = agent.today()
  const by = 'demo'
  const salon = agent.createClient({ name: '[DEMO] Peluquería Rizos', sector: 'peluquería', location: 'Getafe', website: 'https://rizos.example', source: 'ejemplo ficticio', example: true }, by)
  const clinic = agent.createClient({ name: '[DEMO] Clínica dental Sonrisa', sector: 'clínica dental', location: 'Alcorcón', website: 'https://sonrisa.example', source: 'ejemplo ficticio', example: true }, by)
  const shop = agent.createClient({ name: '[DEMO] Floristería Lirio', sector: 'floristería', location: 'Leganés', source: 'ejemplo ficticio', example: true }, by)

  // 1. Campaña en curso con métricas (ficticias) para ver la comparación con objetivos.
  const start1 = addDays(today, -20)
  const c1 = await agent.createCampaign({
    clientId: salon.id, example: true, startDate: start1, endDate: addDays(start1, 41), budgetEur: 300, drafts: 6,
    briefing: 'Peluquería de barrio en Getafe. Queremos conseguir 40 reservas nuevas en 6 semanas. Público objetivo: mujeres de 25 a 45 años que viven o trabajan en la zona. Servicios: corte, color, mechas balayage y tratamientos de keratina. Tenemos Instagram y queremos probar anuncios en Instagram y Google Ads.',
  }, by)
  const d1 = agent.listDrafts({ campaign: c1.id })
  const reviewable = d1.find((d) => d.checks.ok)
  if (reviewable) agent.applyReview(reviewable.id, { decision: 'APPROVED_WITH_NOTES', score: 86, issues: [{ severity: 'bajo', description: '[DEMO] Revisión simulada: añadir foto real del salón' }] }, 'PF QUALITY (simulado)')
  agent.db.prepare("update campaigns set approval = 'aprobada', status = 'en_curso' where id = ?").run(c1.id)
  agent.history(c1.id, 'demo', 'demo', '[DEMO] Aprobación y lanzamiento simulados para la demostración')
  const rows = []
  for (let w = 0; w < 3; w++) {
    const date = addDays(start1, w * 7 + 6)
    rows.push(
      { date, channel: 'meta_ads', metric: 'impresiones', value: 5200 + w * 600, source: DEMO_SOURCE },
      { date, channel: 'meta_ads', metric: 'clics', value: 61 + w * 9, source: DEMO_SOURCE },
      { date, channel: 'meta_ads', metric: 'gasto', value: 30, source: DEMO_SOURCE },
      { date, channel: 'google_ads', metric: 'impresiones', value: 900 + w * 80, source: DEMO_SOURCE },
      { date, channel: 'google_ads', metric: 'clics', value: 48 + w * 5, source: DEMO_SOURCE },
      { date, channel: 'google_ads', metric: 'gasto', value: 20, source: DEMO_SOURCE },
      { date, channel: 'google_ads', metric: 'conversiones', value: 4 + w, source: DEMO_SOURCE },
      { date, channel: 'general', metric: 'reservas', value: 5 + w, source: DEMO_SOURCE },
    )
  }
  agent.addMetrics(c1.id, rows, by)
  agent.addCompetitor(c1.id, { name: '[DEMO] Salón Competidor Ficticio', findings: [{ text: 'Publica reels de antes y después dos veces por semana', type: 'hecho', source: '[DEMO] observación ficticia' }, { text: 'Probablemente invierte en anuncios locales', type: 'hipótesis' }] }, by)

  // 2. Campaña preparada sin presupuesto (solo orgánico), pendiente de aprobación.
  const c2 = await agent.createCampaign({
    clientId: clinic.id, example: true, drafts: 5,
    briefing: 'Clínica dental en Alcorcón. Queremos dar a conocer el nuevo servicio de ortodoncia invisible y conseguir solicitudes de primera visita. Dirigido a familias y adultos jóvenes de la zona. Sin presupuesto para publicidad de momento; usaremos Instagram, Facebook y el perfil de Google. Durante 2 meses.',
  }, by)
  agent.requestCampaignApproval(c2.id, by)

  // 3. Campaña recién creada con oferta por confirmar (borradores con marcadores).
  const c3 = await agent.createCampaign({
    clientId: shop.id, example: true, drafts: 4, startDate: addDays(today, 30), endDate: addDays(today, 54),
    briefing: 'Floristería en Leganés. Queremos aumentar las ventas de ramos para San Valentín con una promoción y una newsletter a clientes que ya nos dieron su email. Instagram y email.',
  }, by)
  return [c1, c2, c3].map((c) => agent.getCampaign(c.id))
}
