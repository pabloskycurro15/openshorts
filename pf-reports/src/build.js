// Construcción determinista de un informe a partir de los resultados guardados.
// PF REPORTS selecciona, ordena y cita; no recalcula cifras de otros agentes ni rellena huecos. Lo único que cuenta
// son elementos de las listas (cuántos problemas, cuántas fuentes) para el resumen.
import { agentName } from './integrations/agents.js'
import { BASIS, ITEM_SECTIONS } from './results.js'
import { REPORT_TYPES, SECTIONS } from './templates.js'
import { daysBetween, fmtValue, localDate, norm } from './text.js'

const SEV_ORDER = { critico: 0, alto: 1, medio: 2, bajo: 3 }
const r2 = (v) => Math.round(v * 100) / 100
const cmpValue = (v) => (typeof v === 'number' ? r2(v) : typeof v === 'string' ? norm(v) : v)
const dateEs = (d) => (d ? d.split('-').reverse().join('/') : '')

// ---------- contradicciones y huecos ----------
// Contradicción: el mismo dato (misma clave) con valores distintos según agentes distintos. De cada agente se toma
// su valor más reciente. Las claves comunes son pocas y con el mismo significado en todos los agentes.
export function findContradictions(results) {
  const byKey = new Map()
  for (const r of results) {
    for (const fct of r.facts) {
      if (fct.value === null) continue
      const perAgent = byKey.get(fct.key) ?? new Map()
      const prev = perAgent.get(r.sourceAgent)
      if (!prev || r.producedAt > prev.at) perAgent.set(r.sourceAgent, { agent: r.sourceAgent, agentName: agentName(r.sourceAgent), value: fct.value, display: fmtValue(fct.value, fct.unit), unit: fct.unit, label: fct.label, at: r.producedAt, resultId: r.id, note: fct.note })
      byKey.set(fct.key, perAgent)
    }
  }
  const out = []
  for (const [key, perAgent] of byKey) {
    const vals = [...perAgent.values()]
    if (vals.length < 2) continue
    if (new Set(vals.map((v) => JSON.stringify(cmpValue(v.value)))).size > 1) out.push({ key, label: vals[0].label, values: vals })
  }
  return out
}

export function findGaps(results, { expectedAgents = [], keyFacts = [], now, staleDays, scopeLabel, unassigned = 0, needAnalysis = false }) {
  const incomplete = []
  const have = new Set(results.map((r) => r.sourceAgent))
  for (const a of expectedAgents) {
    if (!have.has(a)) incomplete.push({ kind: 'sin_datos_agente', agent: a, text: `Sin datos de ${agentName(a)} ${scopeLabel}. Es falta de datos recibidos, no prueba de que no haya actividad.` })
  }
  for (const k of keyFacts) {
    const found = results.flatMap((r) => r.facts.filter((x) => x.key === k).map((x) => ({ ...x, agent: r.sourceAgent })))
    if (found.length && found.every((x) => x.value === null)) incomplete.push({ kind: 'dato_vacio', key: k, text: `Dato no disponible: ${found[0].label} (${found.map((x) => agentName(x.agent)).join(', ')}).` })
  }
  if (needAnalysis && !have.has('analysis-agent')) incomplete.push({ kind: 'sin_analisis', agent: 'analysis-agent', text: 'Sin resultados del agente de Análisis (todavía no existe). PF REPORTS no calcula estadísticas por su cuenta.' })
  if (unassigned) incomplete.push({ kind: 'sin_proyecto', text: `${unassigned} resultado(s) recibidos sin proyecto asignado: no se incluyen en informes de proyecto hasta asignarlos.` })
  const stale = results.filter((r) => daysBetween(r.producedAt, now) > staleDays).map((r) => ({ resultId: r.id, agent: r.sourceAgent, title: r.title, days: daysBetween(r.producedAt, now), text: `«${r.title}» (${agentName(r.sourceAgent)}) tiene ${daysBetween(r.producedAt, now)} días.` }))
  const ex = results.filter((r) => r.example).length
  return { incomplete, stale, mixedExample: ex > 0 && ex < results.length, allExample: results.length > 0 && ex === results.length }
}

// Los datos sin valor no se esconden: se agrupan por agente en una línea («Sin dato en …»).
function splitMissing(rows) {
  const missing = new Map()
  for (const x of rows) if (x.value === null) missing.set(x.agentName, [...(missing.get(x.agentName) ?? []), x.label])
  return { facts: rows.filter((x) => x.value !== null), sinDato: [...missing.entries()].map(([agentName, labels]) => ({ agentName, labels })) }
}

// ---------- construcción ----------
export function buildReport({ type, template, project = null, period = null, results, projects = [], now, tz, staleDays, unassigned = 0 }) {
  const opts = template.options
  const pname = (id) => projects.find((p) => p.id === id)?.name ?? null
  const inPeriod = (iso) => {
    if (!period) return true
    const d = localDate(iso, tz)
    return d && d >= period.from && d <= period.to
  }
  const overlaps = (r) => !period || !r.period || ((r.period.to ?? r.period.from) >= period.from && (r.period.from ?? r.period.to) <= period.to)
  const used = results.filter(overlaps)
  const byProject = new Map()
  for (const r of used) if (r.projectId) byProject.set(r.projectId, [...(byProject.get(r.projectId) ?? []), r])

  // Elementos (resultados, decisiones, problemas, próximos pasos). En informes por periodo, los fechados fuera del
  // periodo se omiten; los resultados y decisiones sin fecha no se pueden situar y se cuentan aparte.
  const sections = { resultado: [], decision: [], problema: [], proximo_paso: [] }
  let undated = 0
  for (const r of used) {
    for (const it of r.items) {
      if (period && it.at && !inPeriod(it.at)) continue
      if (period && !it.at && (it.section === 'resultado' || it.section === 'decision')) {
        undated++
        continue
      }
      sections[it.section].push({ ...it, ownerName: it.owner ? agentName(it.owner) : null, agent: r.sourceAgent, agentName: agentName(r.sourceAgent), projectId: r.projectId, project: pname(r.projectId), resultId: r.id, sourceAt: r.producedAt })
    }
  }
  sections.problema.sort((a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9))
  sections.proximo_paso.sort((a, b) => String(a.due ?? '9').localeCompare(String(b.due ?? '9')))
  for (const k of ['resultado', 'decision']) sections[k].sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
  const truncated = {}
  for (const k of Object.keys(sections)) if (sections[k].length > opts.maxItems) {
    truncated[k] = sections[k].length - opts.maxItems
    sections[k] = sections[k].slice(0, opts.maxItems)
  }

  // Estado: datos de cada proyecto (y de la agencia) tal como los dan los agentes.
  const factRow = (r, x) => ({ key: x.key, label: x.label, value: x.value, unit: x.unit, display: fmtValue(x.value, x.unit), basis: x.basis, basisLabel: BASIS[x.basis], agent: r.sourceAgent, agentName: agentName(r.sourceAgent), at: x.at ?? r.producedAt, note: x.note, resultId: r.id })
  const estado = []
  const projIds = project ? [project.id] : [...byProject.keys()]
  for (const id of projIds) {
    const rs = (byProject.get(id) ?? []).filter((r) => r.sourceAgent !== 'analysis-agent')
    if (!rs.length) continue
    estado.push({ projectId: id, project: pname(id), ...splitMissing(rs.flatMap((r) => r.facts.map((x) => factRow(r, x)))) })
  }
  const globalResults = project ? [] : used.filter((r) => r.scope === 'global' && r.sourceAgent !== 'analysis-agent')
  if (globalResults.length) estado.unshift({ projectId: null, project: 'Agencia (datos generales)', ...splitMissing(globalResults.flatMap((r) => r.facts.map((x) => factRow(r, x)))) })

  // Tablas y gráficos: solo los que dan los agentes. Un gráfico necesita al menos 2 valores.
  const nonAnalysis = used.filter((r) => r.sourceAgent !== 'analysis-agent')
  const tablas = nonAnalysis.flatMap((r) => r.tables.map((t) => ({ ...t, agent: r.sourceAgent, agentName: agentName(r.sourceAgent), project: pname(r.projectId), resultId: r.id, at: r.producedAt })))
  if (!project && byProject.size) {
    const pick = (rs, key) => {
      const hit = rs.flatMap((r) => r.facts.filter((x) => x.key === key && x.value !== null).map((x) => ({ x, at: r.producedAt }))).sort((a, b) => b.at.localeCompare(a.at))[0]
      return hit ? fmtValue(hit.x.value, hit.x.unit) : 'sin dato'
    }
    tablas.unshift({ title: 'Proyectos (valores de cada agente)', columns: ['Proyecto', 'Salud (PF PROJECT MANAGER)', 'Progreso (PF PROJECT MANAGER)', 'Resultado de caja (PF FINANCE)', 'Calidad aprobada (PF QUALITY)'], rows: [...byProject.entries()].map(([id, rs]) => [pname(id) ?? id, pick(rs, 'pm.salud'), pick(rs, 'pm.progreso'), pick(rs, 'fin.resultado_caja'), pick(rs.filter((r) => r.sourceAgent === 'pf-quality'), 'calidad_aprobada')]), agent: null, agentName: 'PF REPORTS (selección, sin cálculos)', project: null, resultId: null, at: now })
  }
  const graficos = []
  const sinGrafico = []
  if (opts.charts) for (const r of nonAnalysis) for (const s of r.series) {
    const entry = { ...s, agent: r.sourceAgent, agentName: agentName(r.sourceAgent), project: pname(r.projectId), resultId: r.id, at: r.producedAt }
    if (s.points.length >= 2) graficos.push(entry)
    else sinGrafico.push({ title: s.title, agentName: entry.agentName, points: s.points.length })
  }

  // Análisis: lo que envíe el agente de Análisis, sin tocar.
  const analisis = used.filter((r) => r.sourceAgent === 'analysis-agent').map((r) => ({ title: r.title, project: pname(r.projectId), at: r.producedAt, facts: r.facts.map((x) => factRow(r, x)), tables: r.tables, series: r.series.filter((s) => s.points.length >= 2), resultId: r.id }))

  // Calidad de los datos.
  const contradictions = project || !byProject.size ? findContradictions(used) : [...byProject.entries()].flatMap(([id, rs]) => findContradictions(rs).map((c) => ({ ...c, projectId: id, project: pname(id) })))
  const scopeLabel = project ? 'para este proyecto' : period ? 'en este periodo' : ''
  const gapResults = project ? used : used.filter((r) => r.scope === 'global' || r.projectId)
  const gaps = findGaps(gapResults, { expectedAgents: opts.expectedAgents, keyFacts: opts.keyFacts, now, staleDays, scopeLabel, unassigned: project ? 0 : unassigned, needAnalysis: template.sections.includes('analisis') })
  const notes = [...new Set(used.flatMap((r) => r.notes))]
  if (undated) notes.push(`${undated} resultado(s) o decisión(es) sin fecha no se incluyen porque no se pueden situar en el periodo.`)
  for (const [k, n] of Object.entries(truncated)) notes.push(`${ITEM_SECTIONS[k]}: se muestran ${opts.maxItems}; hay ${n} más en los resultados de origen.`)
  const sg = new Map()
  for (const x of sinGrafico) sg.set(`${x.title}|${x.agentName}`, [...(sg.get(`${x.title}|${x.agentName}`) ?? []), x])
  for (const list of sg.values()) notes.push(list.length === 1 ? `Sin datos suficientes para el gráfico «${list[0].title}» de ${list[0].agentName} (${list[0].points} valor${list[0].points === 1 ? '' : 'es'}).` : `Sin datos suficientes para el gráfico «${list[0].title}» de ${list[0].agentName} en ${list.length} casos (menos de 2 valores).`)
  if (period) notes.push('Estado, problemas y próximos pasos son la situación al generar el informe; resultados y decisiones, los fechados en el periodo.')

  // Fuentes y agentes.
  const fuentes = used.flatMap((r) => r.sources.map((s) => ({ ...s, agent: r.sourceAgent, agentName: agentName(r.sourceAgent), resultId: r.id, resultTitle: r.title, producedAt: r.producedAt, receivedAt: r.receivedAt, example: r.example })))
  const agentes = [...new Set(used.map((r) => r.sourceAgent))].map((a) => {
    const rs = used.filter((r) => r.sourceAgent === a)
    return { agent: a, name: agentName(a), results: rs.length, lastAt: rs.map((r) => r.producedAt).sort().at(-1) }
  })

  const content = {
    schema: 'pf-reports/1', type, typeLabel: REPORT_TYPES[type], generatedAt: now, period, project: project ? { id: project.id, name: project.name } : null,
    template: { id: template.id, name: template.name, version: template.version }, order: template.sections, sectionLabels: SECTIONS,
    example: gaps.allExample, mixedExample: gaps.mixedExample,
    summary: [],
    estado, resultados: sections.resultado, decisiones: sections.decision, problemas: sections.problema, proximos_pasos: sections.proximo_paso,
    tablas, graficos, analisis,
    calidad_datos: { contradictions, incomplete: gaps.incomplete, stale: gaps.stale, notes },
    fuentes, agentes,
    inputs: used.map((r) => ({ resultId: r.id, hash: r.hash })).sort((a, b) => a.resultId.localeCompare(b.resultId)),
  }
  content.title = template.title.replace('{fecha}', dateEs(period?.from)).replace('{desde}', dateEs(period?.from)).replace('{hasta}', dateEs(period?.to)).replace('{proyecto}', project?.name ?? 'todos los proyectos')
  content.summary = summarize(content, used, { project, period, byProject, pname })
  return content
}

// ---------- resumen ejecutivo (frases con su base y su fuente) ----------
function summarize(c, used, { project, period, byProject, pname }) {
  const out = []
  const s = (text, basis, agents) => out.push({ text: text.charAt(0).toUpperCase() + text.slice(1), basis, basisLabel: BASIS[basis], sources: agents.map(agentName) })
  const latest = (rs, key) => rs.flatMap((r) => r.facts.filter((x) => x.key === key && x.value !== null).map((x) => ({ ...x, at: r.producedAt, agent: r.sourceAgent }))).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null
  const v = (x) => (x ? fmtValue(x.value, x.unit) : null)
  if (!used.length) {
    s(project ? 'No hay resultados de ningún agente para este proyecto. El informe no puede decir nada de su estado.' : 'No hay resultados recibidos. Sincroniza los agentes o envía resultados antes de generar el informe.', 'hecho', [])
    return out
  }
  if (c.example) s('Informe con datos FICTICIOS de demostración ([DEMO]).', 'hecho', [])
  else if (c.mixedExample) s('Atención: mezcla datos ficticios ([DEMO]) con datos reales.', 'hecho', [])

  const projectLines = (rs, prefix = '') => {
    const st = latest(rs, 'pm.estado')
    const sal = latest(rs, 'pm.salud')
    const pr = latest(rs, 'pm.progreso')
    if (st || sal || pr) s(`${prefix}${[st && `estado ${v(st)}`, sal && `salud «${v(sal)}»`, pr && `progreso ${v(pr)}`].filter(Boolean).join(', ')} (PF PROJECT MANAGER, ${dateEs(localDate((st ?? sal ?? pr).at, 'UTC'))}).`, 'hecho', ['pf-project-manager'])
    const dl = latest(rs, 'pm.fecha_limite')
    const pe = latest(rs, 'pm.fin_previsto')
    if (dl && pe) s(`${prefix}fecha límite ${v(dl)}; fin previsto ${v(pe)} según la previsión de PF PROJECT MANAGER.`, 'estimacion', ['pf-project-manager'])
    const cob = latest(rs, 'fin.cobrado')
    const pag = latest(rs, 'fin.pagado')
    const caja = latest(rs, 'fin.resultado_caja')
    if (cob || pag || caja) s(`${prefix}${[cob && `cobrado ${v(cob)}`, pag && `pagado ${v(pag)}`, caja && `resultado de caja ${v(caja)}`].filter(Boolean).join(', ')} (PF FINANCE).`, 'hecho', ['pf-finance'])
    const finR = rs.filter((r) => r.sourceAgent === 'pf-finance')
    if (finR.length && !cob && !pag && !caja) s(`${prefix}PF FINANCE no tiene importes cobrados ni pagados registrados (sin dato; no significa cero).`, 'hecho', ['pf-finance'])
    const mg = latest(rs, 'fin.margen_previsto')
    if (mg) s(`${prefix}margen previsto ${v(mg)} (estimación de PF FINANCE).`, 'estimacion', ['pf-finance'])
    for (const r of rs.filter((x) => x.sourceAgent === 'pf-quality')) {
      const d = r.facts.find((x) => x.key === 'q.decision')
      const sc = r.facts.find((x) => x.key === 'q.puntuacion')
      s(`${prefix}PF QUALITY, «${r.title.replace(/^Revisión de calidad: /, '')}»: ${d?.value ?? 'sin decisión'}${sc?.value !== null && sc?.value !== undefined ? `, ${sc.value}/100` : ''}.`, 'hecho', ['pf-quality'])
    }
  }
  if (project) projectLines(used)
  else {
    const g = used.filter((r) => r.scope === 'global')
    const pa = latest(g, 'pm.proyectos_activos')
    const ov = latest(g, 'pm.tareas_atrasadas')
    if (pa || ov) s(`${[pa && `${v(pa)} proyecto(s) activos`, ov && `${v(ov)} tarea(s) fuera de plazo`].filter(Boolean).join(' y ')} (PF PROJECT MANAGER).`, 'hecho', ['pf-project-manager'])
    const caja = latest(g, 'fin.total_resultado_caja')
    const pend = latest(g, 'fin.total_pendiente_cobro')
    if (caja || pend) s(`${[caja && `Resultado de caja acumulado ${v(caja)}`, pend && `pendiente de cobro ${v(pend)}`].filter(Boolean).join('; ')} (PF FINANCE).`, 'hecho', ['pf-finance'])
    const opp = latest(g, 'com.oportunidades')
    const nuevas = latest(used, 'com.oportunidades_nuevas')
    if (opp) s(`${v(opp)} oportunidad(es) comerciales registradas${nuevas ? `; ${v(nuevas)} nuevas en el último resumen diario` : ''} (PF COMMERCE).`, 'hecho', ['pf-commerce'])
    const qm = latest(g, 'q.puntuacion_media')
    if (qm) s(`Puntuación media de calidad ${v(qm)} (PF QUALITY).`, 'hecho', ['pf-quality'])
    let n = 0
    for (const [id, rs] of byProject) {
      const sal = latest(rs, 'pm.salud')
      if (sal && norm(sal.value) !== 'al dia' && n < 8) {
        n++
        s(`«${pname(id)}»: salud «${v(sal)}» (PF PROJECT MANAGER).`, 'hecho', ['pf-project-manager'])
      }
    }
  }
  const high = c.problemas.filter((p) => p.severity === 'critico' || p.severity === 'alto').length
  s(`${c.problemas.length} problema(s) abiertos${high ? ` (${high} de severidad alta o crítica)` : ''}, ${c.decisiones.length} decisión(es)${period ? ' en el periodo' : ''} y ${c.proximos_pasos.length} próximo(s) paso(s) registrados por los agentes.`, 'hecho', [...new Set([...c.problemas, ...c.decisiones, ...c.proximos_pasos].map((x) => x.agent))])
  const q = c.calidad_datos
  if (q.contradictions.length || q.incomplete.length || q.stale.length) s(`Revisar antes de usar: ${q.contradictions.length} dato(s) contradictorios, ${q.incomplete.length} hueco(s) y ${q.stale.length} resultado(s) desactualizados.`, 'hecho', [])
  return out
}
