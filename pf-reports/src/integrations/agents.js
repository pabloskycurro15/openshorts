// Lectura (solo GET) de los resultados de otros agentes y conversión al formato común de PF REPORTS.
// Regla: se copian los valores tal como los da cada agente. PF REPORTS no recalcula importes, márgenes, puntuaciones
// ni estadísticas: si un dato no viene, queda como «sin dato» (ausencia de datos, no cero).
//
// Agentes y rutas usadas (todas existen en sus repositorios):
//   PF PROJECT MANAGER  GET /v1/projects · GET /v1/projects/{id}/report · GET /v1/stats
//   PF FINANCE          GET /v1/projects · GET /v1/summary
//   PF COMMERCE         GET /v1/stats · GET /v1/summary/daily
//   PF QUALITY          GET /v1/reviews · GET /v1/stats
//   Agente de Análisis  solo se comprueba GET /agent. Envía sus resultados con POST /v1/results.
//   JARVIS              API desconocida: solo se comprueba GET /agent. Lee los eventos y los informes aprobados.
import { agentRequest } from './http.js'

export const KNOWN_AGENTS = {
  'pf-project-manager': { name: 'PF PROJECT MANAGER', pull: true },
  'pf-finance': { name: 'PF FINANCE', pull: true },
  'pf-commerce': { name: 'PF COMMERCE', pull: true },
  'pf-quality': { name: 'PF QUALITY', pull: true },
  'analysis-agent': { name: 'PF ANALYSIS (Análisis)', pull: false, note: 'Envía sus resultados con POST /v1/results; PF REPORTS no calcula estadísticas por su cuenta.' },
  jarvis: { name: 'JARVIS', pull: false, note: 'API desconocida: solo comprobación de conexión. JARVIS puede enviar resultados (POST /v1/results), pedir informes (POST /v1/tasks) y recoger los aprobados.' },
  'pf-marketing': { name: 'PF MARKETING', pull: false },
  'pf-client-support': { name: 'PF CLIENT SUPPORT', pull: false },
  'pf-email-writer': { name: 'PF EMAIL WRITER', pull: false },
  'pf-email-sender': { name: 'PF EMAIL SENDER', pull: false },
  'pf-contact-researcher': { name: 'PF CONTACT RESEARCHER', pull: false },
  citypulse: { name: 'CITYPULSE', pull: false },
  persona: { name: 'Persona', pull: false },
}
export const agentName = (id) => KNOWN_AGENTS[id]?.name ?? id

// PF FINANCE escribe la gravedad en femenino; aquí se guarda como en el resto de los agentes.
const FIN_SEVERITY = { alta: 'alto', media: 'medio', baja: 'bajo' }
const f = (key, label, value, unit, basis, note = null) => ({ key, label, value: value === undefined ? null : value, unit: unit ?? null, basis, note })
const label = (k) => String(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
const points = (obj, labels = {}) => Object.entries(obj ?? {}).filter(([, v]) => typeof v === 'number' && v > 0).map(([k, v]) => ({ label: labels[k] ?? label(k), value: v }))
const QUALITY_OK = new Set(['aprobado', 'aprobado_con_notas', 'aceptado_por_persona'])
const OPEN_TASK = new Set(['pendiente', 'lista', 'asignada', 'en_curso', 'en_revision', 'esperando_correcciones', 'bloqueada', 'esperando_autorizacion'])

// ---------- PF PROJECT MANAGER ----------
export function fromPmReport(p, r) {
  const costs = r.costs ?? {}
  const rateNote = costs.exampleRates ? 'calculado por PF PROJECT MANAGER con tarifas de EJEMPLO' : costs.ratesConfigured === false ? 'calculado por PF PROJECT MANAGER sin tarifas configuradas' : 'calculado por PF PROJECT MANAGER'
  const tasks = Array.isArray(r.tasks) ? r.tasks : []
  const items = [
    ...(r.decisions ?? []).map((d) => ({ section: 'decision', text: d.title, at: d.at ?? null, owner: d.by ?? null })),
    ...(r.alerts ?? []).map((a) => ({ section: 'problema', text: a.text, severity: a.severity ?? null })),
    ...(r.deliverables ?? []).map((d) => ({ section: 'resultado', text: `Entregable: ${d.title ?? d.name ?? d.url ?? 'sin título'}`, at: d.at ?? d.createdAt ?? null })),
    ...tasks.filter((t) => t.status === 'completada').slice(0, 15).map((t) => ({ section: 'resultado', text: `Tarea completada: ${t.title}`, owner: t.agent })),
    ...tasks.filter((t) => OPEN_TASK.has(t.status)).sort((a, b) => String(a.due_date ?? '9').localeCompare(String(b.due_date ?? '9'))).slice(0, 6)
      .map((t) => ({ section: 'proximo_paso', text: t.title + (t.blocker ? ` (bloqueo: ${t.blocker})` : ''), owner: t.agent, due: t.due_date ?? null })),
  ]
  return {
    sourceAgent: 'pf-project-manager', kind: 'estado_proyecto', externalRef: r.project_id ?? p.id,
    project: { ref: r.project_id ?? p.id, name: r.title ?? p.title },
    title: `Estado del proyecto: ${r.title ?? p.title}`, producedAt: r.generated_at,
    facts: [
      f('estado_abierto', 'Proyecto abierto', r.status ? r.status === 'en_curso' : null, null, 'hecho', `estado «${p.statusLabel ?? r.status}» en PF PROJECT MANAGER`),
      f('pm.estado', 'Estado', p.statusLabel ?? r.status, null, 'hecho'),
      f('pm.salud', 'Salud', p.healthLabel ?? r.health, null, 'hecho', 'valoración calculada por PF PROJECT MANAGER'),
      f('pm.progreso', 'Progreso', r.progress, '%', 'hecho', 'calculado por PF PROJECT MANAGER'),
      f('pm.tareas', 'Tareas completadas', p.tasksTotal !== undefined ? `${p.tasksDone} de ${p.tasksTotal}` : null, null, 'hecho'),
      f('pm.fecha_limite', 'Fecha límite', r.deadline, 'fecha', 'hecho'),
      f('pm.fin_previsto', 'Fin previsto', r.projected_end, 'fecha', 'estimacion', 'previsión de PF PROJECT MANAGER'),
      f('presupuesto_coste_eur', 'Presupuesto de coste', costs.budgetEur ?? null, 'EUR', 'hecho', 'fijado en PF PROJECT MANAGER'),
      f('pm.coste_estimado', 'Coste estimado (PF PROJECT MANAGER)', costs.estimatedEur ?? null, 'EUR', 'estimacion', rateNote),
      f('pm.coste_real', 'Coste real registrado (PF PROJECT MANAGER)', costs.actualEur ?? null, 'EUR', 'hecho'),
      f('calidad_aprobada', 'Calidad aprobada', r.quality ? Boolean(r.quality.approved) : null, null, 'hecho', 'según PF PROJECT MANAGER'),
    ],
    items,
    tables: tasks.length ? [{ title: 'Tareas (PF PROJECT MANAGER)', columns: ['Tarea', 'Responsable', 'Estado', 'Fecha límite', 'Bloqueo'], rows: tasks.map((t) => [t.title, t.agent, t.status, t.due_date ?? '', t.blocker ?? '']) }] : [],
    series: [],
    sources: [{ label: 'PF PROJECT MANAGER · informe del proyecto', ref: `GET /v1/projects/${r.project_id ?? p.id}/report`, at: r.generated_at }],
    notes: costs.exampleRates ? ['Los costes estimados usan tarifas de EJEMPLO de PF PROJECT MANAGER.'] : [],
    example: Boolean(r.example ?? p.example),
  }
}

export function fromPmStats(s, at, projects) {
  const ex = projects.length > 0 && projects.every((p) => p.example)
  const mixed = projects.some((p) => p.example) && !ex
  return {
    sourceAgent: 'pf-project-manager', kind: 'resumen_proyectos', externalRef: 'global', title: 'Resumen de proyectos (PF PROJECT MANAGER)', producedAt: at,
    facts: [
      f('pm.proyectos_activos', 'Proyectos activos', s.projectsActive, null, 'hecho'),
      f('pm.proyectos_terminados', 'Proyectos terminados', s.projectsDone, null, 'hecho'),
      f('pm.tareas_atrasadas', 'Tareas fuera de plazo', s.overdueTasks, null, 'hecho'),
      f('pm.autorizaciones_pendientes', 'Autorizaciones pendientes', s.pendingAuthorizations, null, 'hecho'),
      f('pm.coste_estimado_total', 'Coste estimado de los proyectos', s.estimatedCostEur, 'EUR', 'estimacion', s.exampleRatesUsed ? 'con tarifas de EJEMPLO' : 'calculado por PF PROJECT MANAGER'),
    ],
    items: [], tables: [],
    series: [
      { title: 'Proyectos por salud', unit: null, basis: 'hecho', points: points(s.byHealth) },
      { title: 'Tareas por estado', unit: null, basis: 'hecho', points: points(s.tasksByStatus) },
    ],
    sources: [{ label: 'PF PROJECT MANAGER · estadísticas', ref: 'GET /v1/stats', at }],
    notes: mixed ? ['Incluye proyectos ficticios ([DEMO]) junto a proyectos reales.'] : [],
    example: ex,
  }
}

// ---------- PF FINANCE ----------
export function fromFinanceProject(p, alerts, at) {
  const t = p.totals ?? {}
  const inc = t.income ?? {}
  const exp = t.expense ?? {}
  const b = p.budget ?? {}
  const pmRef = p.source === 'pf-project-manager' && p.externalRef ? p.externalRef : null
  const mine = alerts.filter((a) => a.ref === p.id)
  return {
    sourceAgent: 'pf-finance', kind: 'finanzas_proyecto', externalRef: p.id,
    project: { ref: p.id, pmRef, name: p.name },
    title: `Finanzas del proyecto: ${p.name}`, producedAt: p.updatedAt ?? at,
    facts: [
      f('estado_abierto', 'Proyecto abierto', p.status ? p.status === 'abierto' : null, null, 'hecho', `estado «${p.statusLabel ?? p.status}» en PF FINANCE`),
      f('fin.cliente', 'Cliente', p.clientName ?? null, null, 'hecho'),
      f('presupuesto_coste_eur', 'Presupuesto de coste', typeof p.budgetCostCents === 'number' ? p.budgetCostCents / 100 : null, 'EUR', 'hecho', 'fijado en PF FINANCE'),
      f('fin.presupuesto_ingresos', 'Presupuesto de ingresos', p.budgetIncomeCents ?? null, 'EUR_cents', 'hecho'),
      f('fin.cobrado', 'Cobrado', inc.cobrado ?? null, 'EUR_cents', 'hecho'),
      f('fin.facturado', 'Facturado pendiente de cobro', inc.facturado ?? null, 'EUR_cents', 'hecho'),
      f('fin.ingreso_previsto', 'Ingresos previstos', inc.previsto ?? null, 'EUR_cents', 'estimacion'),
      f('fin.pagado', 'Pagado', exp.pagado ?? null, 'EUR_cents', 'hecho'),
      f('fin.gasto_previsto', 'Gastos previstos', exp.previsto ?? null, 'EUR_cents', 'estimacion'),
      f('fin.gasto_estimado', 'Gastos estimados', exp.estimado ?? null, 'EUR_cents', 'estimacion'),
      f('fin.resultado_caja', 'Resultado de caja', t.resultCash ?? null, 'EUR_cents', 'hecho', 'calculado por PF FINANCE con lo cobrado y pagado'),
      f('fin.resultado_previsto', 'Resultado previsto', t.resultForecast ?? null, 'EUR_cents', 'estimacion', 'calculado por PF FINANCE con lo previsto y estimado'),
      f('fin.margen_previsto', 'Margen previsto', t.marginForecastPct ?? null, '%', 'estimacion', 'calculado por PF FINANCE'),
      f('fin.coste_previsto_pct', 'Coste previsto sobre presupuesto', b.costForecastPct ?? null, '%', 'estimacion', 'calculado por PF FINANCE'),
    ],
    items: mine.map((a) => ({ section: 'problema', text: a.text, severity: FIN_SEVERITY[a.severity] ?? null })),
    tables: [],
    series: [{ title: 'Cobrado y pagado (PF FINANCE)', unit: 'EUR_cents', basis: 'hecho', points: [{ label: 'Cobrado', value: inc.cobrado }, { label: 'Pagado', value: exp.pagado }].filter((x) => typeof x.value === 'number') }],
    sources: [{ label: 'PF FINANCE · proyectos', ref: 'GET /v1/projects', at }],
    notes: [],
    example: Boolean(p.example),
  }
}

export function fromFinanceSummary(s, projects, at) {
  const t = s.total ?? {}
  const ids = new Set(projects.map((p) => p.id))
  const monthly = Array.isArray(s.monthly) ? s.monthly : []
  const ser = (title, key) => ({ title, unit: 'EUR_cents', basis: 'hecho', points: monthly.filter((m) => typeof m[key] === 'number').map((m) => ({ label: m.month, value: m[key] })) })
  const ex = projects.length > 0 && projects.every((p) => p.example)
  return {
    sourceAgent: 'pf-finance', kind: 'resumen_finanzas', externalRef: 'global', title: 'Resumen financiero (PF FINANCE)', producedAt: at,
    facts: [
      f('fin.total_cobrado', 'Cobrado (total)', t.income?.cobrado ?? null, 'EUR_cents', 'hecho'),
      f('fin.total_pagado', 'Pagado (total)', t.expense?.pagado ?? null, 'EUR_cents', 'hecho'),
      f('fin.total_resultado_caja', 'Resultado de caja (total)', t.resultCash ?? null, 'EUR_cents', 'hecho', 'calculado por PF FINANCE'),
      f('fin.total_pendiente_cobro', 'Pendiente de cobro', t.pendingCollection ?? null, 'EUR_cents', 'hecho'),
      f('fin.total_resultado_previsto', 'Resultado previsto (total)', t.resultForecast ?? null, 'EUR_cents', 'estimacion', 'calculado por PF FINANCE'),
      f('fin.mes_resultado_caja', `Resultado de caja de ${s.month ?? 'este mes'}`, s.current?.resultCash ?? null, 'EUR_cents', 'hecho', 'calculado por PF FINANCE'),
      f('fin.meses_cerrados', 'Meses cerrados', Array.isArray(s.closedMonths) ? s.closedMonths.length : null, null, 'hecho'),
    ],
    items: (s.alerts ?? []).filter((a) => !ids.has(a.ref)).map((a) => ({ section: 'problema', text: a.text, severity: FIN_SEVERITY[a.severity] ?? null })),
    tables: monthly.length ? [{ title: 'Meses (PF FINANCE, importes en €)', columns: ['Mes', 'Cobrado', 'Pagado', 'Resultado de caja'], rows: monthly.map((m) => [m.month, cents(m.cobrado), cents(m.pagado), cents(m.resultCash)]) }] : [],
    series: [ser('Cobrado por mes', 'cobrado'), ser('Pagado por mes', 'pagado')],
    sources: [{ label: 'PF FINANCE · resumen', ref: 'GET /v1/summary', at }],
    notes: s.rateConfigured === false ? ['PF FINANCE no tiene tipo de cambio USD→EUR: el gasto estimado en IA no se incluye en euros.'] : [],
    example: ex,
  }
}
const cents = (v) => (typeof v === 'number' ? (v / 100).toFixed(2).replace('.', ',') : 'sin dato')

// ---------- PF COMMERCE ----------
export function fromCommerceStats(s, at) {
  return {
    sourceAgent: 'pf-commerce', kind: 'resumen_comercial', externalRef: 'global', title: 'Resumen comercial (PF COMMERCE)', producedAt: at,
    facts: [
      f('com.oportunidades', 'Oportunidades registradas', s.total, null, 'hecho'),
      f('com.tasa_cierre', 'Tasa de cierre', s.winRate ?? null, '%', 'hecho', 'calculada por PF COMMERCE'),
      f('com.puntuacion_media', 'Puntuación media de oportunidades', s.avgScore ?? null, '/100', 'estimacion', 'puntuación orientativa de PF COMMERCE'),
      f('com.propuestas', 'Propuestas preparadas', s.proposals ?? null, null, 'hecho'),
      f('com.acciones_pendientes', 'Acciones esperando autorización', s.actionsPending ?? null, null, 'hecho'),
    ],
    items: [], tables: [],
    series: [{ title: 'Oportunidades por estado', unit: null, basis: 'hecho', points: points(s.byStatus) }],
    sources: [{ label: 'PF COMMERCE · estadísticas', ref: 'GET /v1/stats', at }],
    notes: s.examples ? [`${s.examples} oportunidad(es) son ficticias ([DEMO]).`] : [],
    example: Boolean(s.total) && s.examples === s.total,
  }
}

export function fromCommerceDaily(d, at) {
  const nm = (x) => x?.name ?? x?.title ?? 'oportunidad'
  return {
    sourceAgent: 'pf-commerce', kind: 'actividad_comercial', externalRef: d.date, title: `Actividad comercial del ${d.date}`, producedAt: at, period: { from: d.date, to: d.date },
    facts: [f('com.oportunidades_nuevas', 'Oportunidades nuevas del día', d.created, null, 'hecho')],
    items: [
      ...(d.statusChanges ?? []).map((c) => ({ section: 'resultado', text: `${nm(c)}: ${c.from} → ${c.to}`, at: c.at ?? null, owner: c.actor ?? null })),
      ...(d.nextStepsDue ?? []).map((n) => ({ section: 'proximo_paso', text: `${nm(n)}: ${n.next_step}`, due: n.next_step_at ? String(n.next_step_at).slice(0, 10) : null, owner: 'pf-commerce' })),
      ...(d.actionsPendingAuthorization ?? []).map((a) => ({ section: 'decision', text: `Pendiente de autorización: ${a.title ?? a.kind ?? a.type ?? 'acción comercial'}`, at: a.createdAt ?? null, owner: 'persona' })),
    ],
    tables: [], series: [],
    sources: [{ label: 'PF COMMERCE · resumen diario', ref: `GET /v1/summary/daily?date=${d.date}`, at }],
    notes: [], example: false,
  }
}

// ---------- PF QUALITY ----------
// Una cadena de revisión = un trabajo revisado en varias rondas. Se toma la última ronda de cada cadena.
export function fromQualityReviews(reviews, at) {
  const last = new Map()
  for (const r of reviews) if (r.chainId && r.status === 'completada' && (!last.has(r.chainId) || r.version > last.get(r.chainId).version)) last.set(r.chainId, r)
  return [...last.values()].map((r) => {
    const items = []
    if (r.chainStatus === 'pendiente_correccion') items.push({ section: 'proximo_paso', text: `Aplicar las correcciones de PF QUALITY a «${r.title}» (ronda ${r.version})`, owner: r.sourceAgent ?? null })
    if (r.chainStatus === 'esperando_humano') items.push({ section: 'decision', text: `Pendiente de decisión humana en PF QUALITY: «${r.title}»`, owner: 'persona' })
    if (r.decision === 'REJECTED') items.push({ section: 'problema', text: `PF QUALITY rechazó «${r.title}»`, severity: 'alto' })
    if (QUALITY_OK.has(r.chainStatus)) items.push({ section: 'resultado', text: `«${r.title}»: ${r.chainStatusLabel ?? r.chainStatus} en PF QUALITY`, at: r.finishedAt ?? null })
    return {
      sourceAgent: 'pf-quality', kind: 'revision_calidad', externalRef: r.chainId,
      project: r.project ? { name: r.project } : null,
      title: `Revisión de calidad: ${r.title}`, producedAt: r.finishedAt ?? r.createdAt ?? at,
      facts: [
        f('calidad_aprobada', 'Calidad aprobada', r.chainStatus ? QUALITY_OK.has(r.chainStatus) : null, null, 'hecho', 'según PF QUALITY (última ronda)'),
        f('q.decision', 'Decisión de PF QUALITY', r.decisionLabel ?? r.decision ?? null, null, 'hecho'),
        f('q.puntuacion', 'Puntuación', r.score ?? null, '/100', 'hecho', 'puntuación de PF QUALITY'),
        f('q.ronda', 'Ronda de revisión', r.version ?? null, null, 'hecho'),
        f('q.trabajo', 'Trabajo revisado', `${r.workTypeLabel ?? r.workType ?? ''} de ${r.sourceAgent ?? 'agente desconocido'}`.trim(), null, 'hecho'),
      ],
      items, tables: [], series: [],
      sources: [{ label: 'PF QUALITY · revisiones', ref: `GET /v1/reviews/${r.id}`, at: r.finishedAt ?? at }],
      notes: [], example: Boolean(r.example),
    }
  })
}

export function fromQualityStats(s, at, reviews) {
  return {
    sourceAgent: 'pf-quality', kind: 'resumen_calidad', externalRef: 'global', title: 'Resumen de calidad (PF QUALITY)', producedAt: at,
    facts: [
      f('q.revisiones', 'Revisiones completadas', s.reviewsCompleted ?? null, null, 'hecho'),
      f('q.pendientes', 'Revisiones pendientes', s.reviewsPending ?? null, null, 'hecho'),
      f('q.puntuacion_media', 'Puntuación media', s.avgScore ?? null, '/100', 'hecho', 'calculada por PF QUALITY'),
    ],
    items: [], tables: [],
    series: [
      { title: 'Revisiones por decisión', unit: null, basis: 'hecho', points: points(s.byDecision, { APPROVED: 'Aprobado', APPROVED_WITH_NOTES: 'Aprobado con notas', NEEDS_REVISION: 'Necesita correcciones', REJECTED: 'Rechazado', INSUFFICIENT_EVIDENCE: 'Evidencia insuficiente' }) },
      { title: 'Puntuación media por agente (PF QUALITY)', unit: '/100', basis: 'hecho', points: (s.byAgent ?? []).filter((a) => typeof a.avgScore === 'number').map((a) => ({ label: a.agent, value: a.avgScore })) },
    ],
    sources: [{ label: 'PF QUALITY · estadísticas', ref: 'GET /v1/stats', at }],
    notes: [], example: reviews.length > 0 && reviews.every((r) => r.example),
  }
}

export class Integrations {
  constructor(config, { fetchImpl, sleep } = {}) {
    Object.assign(this, { config, fetchImpl, sleep })
  }

  configured(id) {
    return Boolean(this.config.integrations[id]?.url)
  }

  get(id, path) {
    return agentRequest(this.config.integrations[id], path, { fetchImpl: this.fetchImpl, sleep: this.sleep, retries: this.config.retries, label: agentName(id) })
  }

  async status({ probe = false } = {}) {
    const out = []
    for (const [id, cfg] of Object.entries(this.config.integrations)) {
      const row = { id, name: agentName(id), configured: Boolean(cfg.url), reads: KNOWN_AGENTS[id]?.pull ?? false, note: KNOWN_AGENTS[id]?.note ?? null, reachable: null, error: null }
      if (probe && cfg.url) {
        try {
          const m = await agentRequest(cfg, '/agent', { fetchImpl: this.fetchImpl, sleep: this.sleep, retries: 0, timeoutMs: 8000, label: row.name })
          row.reachable = true
          row.agentId = m?.id ?? m?.agent_id ?? null
        } catch (e) {
          row.reachable = false
          row.error = e.message
        }
      }
      out.push(row)
    }
    return out
  }

  // Devuelve los resultados normalizados de un agente. `now` y `today` los da el agente (reloj inyectable en pruebas).
  async pull(id, { now, today }) {
    if (id === 'pf-project-manager') {
      const list = (await this.get(id, '/v1/projects'))?.items ?? []
      const out = []
      for (const p of list) out.push(fromPmReport(p, await this.get(id, `/v1/projects/${encodeURIComponent(p.id)}/report`)))
      out.push(fromPmStats(await this.get(id, '/v1/stats'), now, list))
      return out
    }
    if (id === 'pf-finance') {
      const list = (await this.get(id, '/v1/projects'))?.items ?? []
      const summary = await this.get(id, '/v1/summary')
      return [...list.map((p) => fromFinanceProject(p, summary?.alerts ?? [], now)), fromFinanceSummary(summary ?? {}, list, now)]
    }
    if (id === 'pf-commerce') {
      return [fromCommerceStats(await this.get(id, '/v1/stats'), now), fromCommerceDaily(await this.get(id, `/v1/summary/daily?date=${today}`), now)]
    }
    if (id === 'pf-quality') {
      const reviews = (await this.get(id, '/v1/reviews'))?.items ?? []
      return [...fromQualityReviews(reviews, now), fromQualityStats(await this.get(id, '/v1/stats'), now, reviews)]
    }
    throw new Error(`${agentName(id)}: PF REPORTS no lee resultados de este agente (puede enviarlos con POST /v1/results)`)
  }
}
