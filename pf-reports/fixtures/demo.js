// Datos FICTICIOS de demostración ([DEMO]). Todos los resultados llevan example: true y se pueden borrar
// con POST /v1/demo/clear. Incluyen a propósito dos contradicciones, un proyecto sin datos de finanzas y una revisión
// sin proyecto asignado, para ver cómo los señala PF REPORTS. No hay resultados del agente de Análisis porque aún no existe.
const DEMO_NOTE = 'Datos FICTICIOS de demostración ([DEMO]).'

export function loadDemo(agent, by = 'demo') {
  const now = agent.now()
  const day = (n) => new Date(Date.parse(now) - n * 86_400_000).toISOString()
  const d = (n) => day(n).slice(0, 10)
  const src = (label, ref, at) => [{ label: `${label} (demostración)`, ref, at }]
  const fact = (key, label, value, unit, basis, note) => ({ key, label, value, unit, basis, ...(note ? { note } : {}) })
  const A = '[DEMO] Web para la Peluquería Rizos'
  const B = '[DEMO] Campaña local · Clínica Sonrisa'
  const results = [
    {
      sourceAgent: 'pf-project-manager', kind: 'estado_proyecto', externalRef: 'demo_pm_a', project: { ref: 'demo_pm_a', name: A }, title: `Estado del proyecto: ${A}`, producedAt: day(0),
      facts: [
        fact('estado_abierto', 'Proyecto abierto', true, null, 'hecho'), fact('pm.estado', 'Estado', 'En curso', null, 'hecho'), fact('pm.salud', 'Salud', 'Retrasado', null, 'hecho', 'valoración calculada por PF PROJECT MANAGER'),
        fact('pm.progreso', 'Progreso', 60, '%', 'hecho'), fact('pm.fecha_limite', 'Fecha límite', d(-3), 'fecha', 'hecho'), fact('pm.fin_previsto', 'Fin previsto', d(-6), 'fecha', 'estimacion', 'previsión de PF PROJECT MANAGER'),
        fact('presupuesto_coste_eur', 'Presupuesto de coste', 1200, 'EUR', 'hecho', 'fijado en PF PROJECT MANAGER'), fact('pm.coste_estimado', 'Coste estimado (PF PROJECT MANAGER)', 950, 'EUR', 'estimacion', 'con tarifas de EJEMPLO'),
        fact('calidad_aprobada', 'Calidad aprobada', true, null, 'hecho', 'según PF PROJECT MANAGER'),
      ],
      items: [
        { section: 'decision', text: 'Se amplía el alcance con un formulario de reservas', at: day(0), owner: 'persona' },
        { section: 'resultado', text: 'Maqueta de la página de inicio terminada', at: day(1), owner: 'pf-project-manager' },
        { section: 'problema', text: '«Textos de la web» debía terminar ayer', severity: 'alto' },
        { section: 'proximo_paso', text: 'Redactar los textos de la web', owner: 'persona', due: d(-1) },
        { section: 'proximo_paso', text: 'Aplicar las correcciones de PF QUALITY', owner: 'pf-project-manager', due: d(-2) },
      ],
      tables: [{ title: 'Tareas (PF PROJECT MANAGER)', columns: ['Tarea', 'Responsable', 'Estado', 'Fecha límite'], rows: [['Maqueta de inicio', 'persona', 'completada', d(1)], ['Textos de la web', 'persona', 'en_curso', d(1)], ['Formulario de reservas', 'persona', 'pendiente', d(-3)]] }],
      sources: src('PF PROJECT MANAGER · informe del proyecto', 'GET /v1/projects/demo_pm_a/report', day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-finance', kind: 'finanzas_proyecto', externalRef: 'demo_fin_a', project: { ref: 'demo_fin_a', pmRef: 'demo_pm_a', name: A }, title: `Finanzas del proyecto: ${A}`, producedAt: day(0),
      facts: [
        fact('estado_abierto', 'Proyecto abierto', true, null, 'hecho'), fact('presupuesto_coste_eur', 'Presupuesto de coste', 1500, 'EUR', 'hecho', 'fijado en PF FINANCE'),
        fact('fin.cobrado', 'Cobrado', 90000, 'EUR_cents', 'hecho'), fact('fin.pagado', 'Pagado', 30000, 'EUR_cents', 'hecho'),
        fact('fin.resultado_caja', 'Resultado de caja', 60000, 'EUR_cents', 'hecho', 'calculado por PF FINANCE'), fact('fin.margen_previsto', 'Margen previsto', 55, '%', 'estimacion', 'calculado por PF FINANCE'),
      ],
      items: [{ section: 'problema', text: 'Cobro final pendiente desde hace 10 días', severity: 'medio' }],
      series: [{ title: 'Cobrado y pagado (PF FINANCE)', unit: 'EUR_cents', basis: 'hecho', points: [{ label: 'Cobrado', value: 90000 }, { label: 'Pagado', value: 30000 }] }],
      sources: src('PF FINANCE · proyectos', 'GET /v1/projects', day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: 'demo_chain_a', project: { name: A }, title: 'Revisión de calidad: Web de la peluquería', producedAt: day(1),
      facts: [fact('calidad_aprobada', 'Calidad aprobada', false, null, 'hecho', 'según PF QUALITY (última ronda)'), fact('q.decision', 'Decisión de PF QUALITY', 'Necesita correcciones', null, 'hecho'), fact('q.puntuacion', 'Puntuación', 64, '/100', 'hecho'), fact('q.ronda', 'Ronda de revisión', 2, null, 'hecho')],
      items: [{ section: 'proximo_paso', text: 'Aplicar las correcciones de PF QUALITY a «Web de la peluquería» (ronda 2)', owner: 'pf-project-manager' }],
      sources: src('PF QUALITY · revisiones', 'GET /v1/reviews/demo_rev_a2', day(1)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-project-manager', kind: 'estado_proyecto', externalRef: 'demo_pm_b', project: { ref: 'demo_pm_b', name: B }, title: `Estado del proyecto: ${B}`, producedAt: day(0),
      facts: [fact('estado_abierto', 'Proyecto abierto', true, null, 'hecho'), fact('pm.estado', 'Estado', 'En curso', null, 'hecho'), fact('pm.salud', 'Salud', 'Al día', null, 'hecho'), fact('pm.progreso', 'Progreso', 35, '%', 'hecho'), fact('pm.fecha_limite', 'Fecha límite', d(-20), 'fecha', 'hecho'), fact('presupuesto_coste_eur', 'Presupuesto de coste', null, 'EUR', 'hecho', 'sin fijar en PF PROJECT MANAGER')],
      items: [{ section: 'decision', text: 'Campaña aprobada para enero', at: day(3), owner: 'persona' }, { section: 'proximo_paso', text: 'Preparar las piezas de la campaña', owner: 'pf-marketing', due: d(-7) }],
      sources: src('PF PROJECT MANAGER · informe del proyecto', 'GET /v1/projects/demo_pm_b/report', day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: 'demo_chain_x', project: { name: 'Demo Rizos presupuesto' }, title: 'Revisión de calidad: Presupuesto', producedAt: day(2),
      facts: [fact('calidad_aprobada', 'Calidad aprobada', true, null, 'hecho'), fact('q.decision', 'Decisión de PF QUALITY', 'Aprobado con recomendaciones', null, 'hecho'), fact('q.puntuacion', 'Puntuación', 88, '/100', 'hecho')],
      sources: src('PF QUALITY · revisiones', 'GET /v1/reviews/demo_rev_x1', day(2)), notes: [DEMO_NOTE, 'Sin proyecto asignado a propósito: el nombre no coincide con ningún proyecto.'], example: true,
    },
    {
      sourceAgent: 'pf-project-manager', kind: 'resumen_proyectos', externalRef: 'global', title: 'Resumen de proyectos (PF PROJECT MANAGER)', producedAt: day(0),
      facts: [fact('pm.proyectos_activos', 'Proyectos activos', 2, null, 'hecho'), fact('pm.tareas_atrasadas', 'Tareas fuera de plazo', 1, null, 'hecho'), fact('pm.coste_estimado_total', 'Coste estimado de los proyectos', 1450, 'EUR', 'estimacion', 'con tarifas de EJEMPLO')],
      series: [{ title: 'Proyectos por salud', basis: 'hecho', points: [{ label: 'Al día', value: 1 }, { label: 'Retrasado', value: 1 }] }],
      sources: src('PF PROJECT MANAGER · estadísticas', 'GET /v1/stats', day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-finance', kind: 'resumen_finanzas', externalRef: 'global', title: 'Resumen financiero (PF FINANCE)', producedAt: day(0),
      facts: [fact('fin.total_cobrado', 'Cobrado (total)', 240000, 'EUR_cents', 'hecho'), fact('fin.total_pagado', 'Pagado (total)', 91000, 'EUR_cents', 'hecho'), fact('fin.total_resultado_caja', 'Resultado de caja (total)', 149000, 'EUR_cents', 'hecho', 'calculado por PF FINANCE'), fact('fin.total_pendiente_cobro', 'Pendiente de cobro', 60000, 'EUR_cents', 'hecho')],
      items: [{ section: 'problema', text: 'Hosting y dominios: pagado por encima del presupuesto del mes', severity: 'medio' }],
      series: [{ title: 'Cobrado por mes', unit: 'EUR_cents', basis: 'hecho', points: [{ label: d(60).slice(0, 7), value: 60000 }, { label: d(30).slice(0, 7), value: 90000 }, { label: d(0).slice(0, 7), value: 90000 }] }, { title: 'Pagado por mes', unit: 'EUR_cents', basis: 'hecho', points: [{ label: d(0).slice(0, 7), value: 91000 }] }],
      sources: src('PF FINANCE · resumen', 'GET /v1/summary', day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-commerce', kind: 'actividad_comercial', externalRef: d(0), title: `Actividad comercial del ${d(0)}`, producedAt: day(0), period: { from: d(0), to: d(0) },
      facts: [fact('com.oportunidades_nuevas', 'Oportunidades nuevas del día', 3, null, 'hecho')],
      items: [{ section: 'resultado', text: '[DEMO] Taller Rueda: cualificado → interesado', at: day(0), owner: 'pf-commerce' }, { section: 'decision', text: 'Pendiente de autorización: enviar propuesta a [DEMO] Taller Rueda', at: day(0), owner: 'persona' }],
      sources: src('PF COMMERCE · resumen diario', `GET /v1/summary/daily?date=${d(0)}`, day(0)), notes: [DEMO_NOTE], example: true,
    },
    {
      sourceAgent: 'pf-commerce', kind: 'resumen_comercial', externalRef: 'global', title: 'Resumen comercial (PF COMMERCE)', producedAt: day(0),
      facts: [fact('com.oportunidades', 'Oportunidades registradas', 14, null, 'hecho'), fact('com.tasa_cierre', 'Tasa de cierre', 25, '%', 'hecho', 'calculada por PF COMMERCE')],
      series: [{ title: 'Oportunidades por estado', basis: 'hecho', points: [{ label: 'Nuevo', value: 6 }, { label: 'Cualificado', value: 4 }, { label: 'Interesado', value: 2 }, { label: 'Ganado', value: 2 }] }],
      sources: src('PF COMMERCE · estadísticas', 'GET /v1/stats', day(0)), notes: [DEMO_NOTE], example: true,
    },
  ]
  let n = 0
  for (const r of results) if (agent.ingest(r, { origin: 'push', by }).status !== 'sin_cambios') n++
  return { loaded: n, note: 'Datos FICTICIOS de demostración ([DEMO]): proyectos, importes y revisiones inventados. Se borran con POST /v1/demo/clear.' }
}
