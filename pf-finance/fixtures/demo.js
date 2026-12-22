// Datos FICTICIOS de demostración. Clientes, proyectos, importes y consumos INVENTADOS, marcados [DEMO] y example=1.
// Fechas relativas a hoy para que el panel muestre los últimos 3 meses. Incluye a propósito: un cobro vencido,
// un proyecto en riesgo de sobrecoste, un posible duplicado, una estimación y una factura de IA que sustituye a su estimación.
export function loadDemo(agent) {
  const today = agent.today()
  const d = (monthsAgo, day) => {
    const [y, m] = today.split('-').map(Number)
    const t = new Date(Date.UTC(y, m - 1 - monthsAgo, 1))
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
    return `${t.toISOString().slice(0, 7)}-${String(Math.min(day, last)).padStart(2, '0')}`
  }
  const ym = (monthsAgo) => d(monthsAgo, 1).slice(0, 7)
  const by = 'demo'
  const ex = { example: true, source: 'demo' }
  const cli = (name, sector, location) => agent.createClient({ name, sector, location }, by, { source: 'demo', example: true })
  const c1 = cli('[DEMO] Peluquería Rizos', 'peluquería', 'Getafe')
  const c2 = cli('[DEMO] Clínica dental Sonrisa', 'clínica dental', 'Alcorcón')
  const c3 = cli('[DEMO] Floristería Lirio', 'floristería', 'Leganés')
  const prj = (name, clientId, budgetIncome, budgetCost, startDate) => agent.createProject({ name, clientId, budgetIncome, budgetCost, startDate, notes: 'Proyecto FICTICIO de demostración' }, by, { example: true })
  const p1 = prj('[DEMO] Web nueva · Peluquería Rizos', c1.id, '1.800', '600', d(2, 3))
  const p2 = prj('[DEMO] Campaña local · Clínica Sonrisa', c2.id, '1.200', '400', d(1, 1))
  const p3 = prj('[DEMO] Mantenimiento web · Floristería Lirio', c3.id, null, '30', d(2, 1))
  const mv = (o) => agent.createMovement({ vatPct: 21, ...o }, by, { ...ex, quiet: true })
  // Peluquería: anticipo cobrado, segundo pago facturado y VENCIDO, colaborador pagado y un gasto previsto.
  mv({ kind: 'ingreso', status: 'cobrado', amount: '900', date: d(2, 5), paidDate: d(2, 9), projectId: p1.id, counterparty: '[DEMO] Peluquería Rizos', concept: 'Anticipo 50 % web', invoiceRef: 'DEMO-2026-001', category: 'servicio' })
  mv({ kind: 'ingreso', status: 'facturado', amount: '900', date: d(1, 2), dueDate: d(1, 20), projectId: p1.id, counterparty: '[DEMO] Peluquería Rizos', concept: 'Pago final web', invoiceRef: 'DEMO-2026-004', category: 'servicio' })
  mv({ kind: 'gasto', status: 'pagado', amount: '350', date: d(2, 20), projectId: p1.id, counterparty: '[DEMO] Diseñadora freelance', concept: 'Diseño de la web', category: 'freelance', invoiceRef: 'DEMO-F-17' })
  mv({ kind: 'gasto', status: 'previsto', amount: '150', date: d(0, 1), dueDate: d(0, 28), projectId: p1.id, counterparty: '[DEMO] Fotógrafo', concept: 'Sesión de fotos del local', category: 'freelance' })
  // Clínica: publicidad pagada + prevista (riesgo de sobrecoste) y un gasto ESTIMADO.
  mv({ kind: 'ingreso', status: 'cobrado', amount: '600', date: d(1, 3), paidDate: d(1, 10), projectId: p2.id, counterparty: '[DEMO] Clínica dental Sonrisa', concept: 'Campaña local · primer pago', invoiceRef: 'DEMO-2026-003' })
  mv({ kind: 'ingreso', status: 'previsto', amount: '600', date: d(0, 1), dueDate: d(0, 30), projectId: p2.id, counterparty: '[DEMO] Clínica dental Sonrisa', concept: 'Campaña local · segundo pago' })
  mv({ kind: 'gasto', status: 'pagado', amount: '300', vatPct: 0, date: d(1, 12), projectId: p2.id, counterparty: '[DEMO] Plataforma de anuncios', concept: 'Anuncios locales (mes 1)', category: 'publicidad' })
  mv({ kind: 'gasto', status: 'previsto', amount: '200', vatPct: 0, date: d(0, 1), dueDate: d(0, 25), projectId: p2.id, counterparty: '[DEMO] Plataforma de anuncios', concept: 'Anuncios locales (mes 2)', category: 'publicidad' })
  mv({ kind: 'gasto', status: 'previsto', amount: '80', date: d(0, 1), projectId: p2.id, concept: 'Banco de imágenes', category: 'herramientas', estimate: true, estimateBasis: '[DEMO] precio orientativo de la web del proveedor; falta confirmar el plan' })
  // Floristería: cuota mensual de mantenimiento cobrada 3 meses.
  for (const m of [2, 1, 0]) mv({ kind: 'ingreso', status: 'cobrado', amount: '60', date: d(m, 1), paidDate: d(m, 4), projectId: p3.id, counterparty: '[DEMO] Floristería Lirio', concept: `Cuota de mantenimiento ${ym(m)}`, invoiceRef: `DEMO-M-${ym(m)}`, category: 'mantenimiento' })
  // Gastos generales: hosting mensual (con un POSIBLE DUPLICADO este mes), factura de IA del mes pasado.
  for (const m of [2, 1, 0]) mv({ kind: 'gasto', status: 'pagado', amount: '19', date: d(m, 2), counterparty: '[DEMO] Proveedor de hosting', concept: 'Plan de hosting mensual', category: 'hosting' })
  mv({ kind: 'gasto', status: 'pagado', amount: '19', date: d(0, 3), counterparty: '[DEMO] proveedor de hosting', concept: 'Plan hosting', category: 'hosting' })
  mv({ kind: 'gasto', status: 'pagado', amount: '12,40', vatPct: 0, date: d(1, 28), coversMonth: ym(1), counterparty: 'Anthropic (factura [DEMO])', concept: 'Uso de API de modelos', category: 'ia' })
  mv({ kind: 'gasto', status: 'pagado', amount: '25', date: d(0, 5), counterparty: '[DEMO] Herramienta de diseño', concept: 'Suscripción mensual', category: 'herramientas' })
  // Consumos de modelos (estimaciones). Los del mes pasado quedan sustituidos por la factura real de arriba.
  agent.addAiUsage([
    { agent: 'pf-marketing', model: 'claude-haiku-5-5', date: d(1, 15), costUsd: 9.8, calls: 1200, inputTokens: 60_000_000, outputTokens: 7_600_000, ref: `demo-${ym(1)}-mk` },
    { agent: 'pf-quality', model: 'claude-sonnet-5-5', date: d(1, 18), costUsd: 3.1, calls: 90, ref: `demo-${ym(1)}-q` },
    { agent: 'pf-marketing', model: 'claude-haiku-5-5', date: d(0, 6), costUsd: 4.25, calls: 520, projectId: p2.id, ref: `demo-${ym(0)}-mk` },
    { agent: 'pf-quality', model: 'claude-sonnet-5-5', date: d(0, 7), costUsd: 1.9, calls: 41, ref: `demo-${ym(0)}-q` },
  ], by, { example: true })
  // Presupuestos del mes (ficticios).
  agent.setBudget({ category: 'hosting', month: ym(0), amount: '25' }, by, { example: true })
  agent.setBudget({ category: 'ia', month: ym(0), amount: '20' }, by, { example: true })
  return { clients: 3, projects: 3, note: 'Datos FICTICIOS ([DEMO]): importes inventados para la demostración.' }
}
