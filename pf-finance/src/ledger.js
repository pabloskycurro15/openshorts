// Análisis contable deterministas sobre movimientos ya validados (importes en céntimos).
// Separa siempre: HECHOS (cobrado/pagado), DEVENGADO (facturado), PREVISIONES (previsto) y ESTIMACIONES.
import { median, pct, sum } from './money.js'

export const KINDS = { ingreso: 'Ingreso', gasto: 'Gasto' }
export const STATUS = {
  ingreso: { previsto: 'Previsto', facturado: 'Facturado (pendiente de cobro)', cobrado: 'Cobrado' },
  gasto: { previsto: 'Previsto', pagado: 'Pagado' },
}
export const CATEGORIES = {
  ingreso: { servicio: 'Servicio / proyecto', mantenimiento: 'Mantenimiento / cuota', otros_ingresos: 'Otros ingresos' },
  gasto: { ia: 'Modelos de IA', herramientas: 'Herramientas y software', hosting: 'Hosting y dominios', freelance: 'Colaboradores', publicidad: 'Publicidad', formacion: 'Formación', oficina: 'Oficina y suministros', otros_gastos: 'Otros gastos' },
}
// Proveedores de IA reconocidos en la contraparte de un gasto real (para no contar dos veces la estimación).
export const AI_PROVIDERS = { anthropic: /anthropic|claude/i, openai: /openai|chatgpt/i, google: /google|gemini/i, local: /ollama|local/i }

export const month = (d) => (d ? String(d).slice(0, 7) : null)
export function monthOf(m) {
  if (m.kind === 'ingreso' && m.status === 'cobrado') return month(m.paidDate ?? m.date)
  if (m.kind === 'gasto' && m.status === 'pagado') return month(m.paidDate ?? m.date)
  if (m.status === 'previsto') return month(m.dueDate ?? m.date)
  return month(m.date)
}
export const normName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(s\.?l\.?u?|s\.?a\.?|sociedad limitada|inc|ltd|llc)\b\.?/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

const bucket = () => ({ cents: 0, count: 0 })
const add = (b, c) => {
  b.cents += c
  b.count++
}
const val = (b) => (b.count ? b.cents : null) // sin movimientos → null («sin datos»), nunca un 0 inventado

// Totales de un conjunto de movimientos (anulados excluidos). aiEurCents: estimaciones de IA ya convertidas y no sustituidas.
export function totals(movements, { aiEstimates = [] } = {}) {
  const b = { ip: bucket(), if: bucket(), ic: bucket(), gp: bucket(), ge: bucket(), gpag: bucket(), ai: bucket() }
  for (const m of movements) {
    if (m.voided) continue
    if (m.kind === 'ingreso') add(m.status === 'cobrado' ? b.ic : m.status === 'facturado' ? b.if : b.ip, m.amountCents)
    else if (m.status === 'pagado') add(b.gpag, m.amountCents)
    else add(m.estimate ? b.ge : b.gp, m.amountCents)
  }
  for (const a of aiEstimates) if (a.eurCents !== null && !a.superseded) add(b.ai, a.eurCents)
  const cobrado = val(b.ic)
  const pagado = val(b.gpag)
  const income = { previsto: val(b.ip), facturado: val(b.if), cobrado }
  const expense = { previsto: val(b.gp), estimado: val(b.ge), iaEstimada: val(b.ai), pagado }
  const z = (v) => v ?? 0
  const any = (...xs) => xs.some((x) => x !== null)
  const incomeAll = any(income.previsto, income.facturado, cobrado) ? z(income.previsto) + z(income.facturado) + z(cobrado) : null
  const expenseAll = any(expense.previsto, expense.estimado, expense.iaEstimada, pagado) ? z(expense.previsto) + z(expense.estimado) + z(expense.iaEstimada) + z(pagado) : null
  const caja = any(cobrado, pagado) ? z(cobrado) - z(pagado) : null
  const devengado = any(income.facturado, cobrado, pagado) ? z(income.facturado) + z(cobrado) - z(pagado) : null
  const prevision = any(incomeAll, expenseAll) ? z(incomeAll) - z(expenseAll) : null
  return {
    income, expense, incomeAll, expenseAll,
    // Resultado en caja: solo hechos (cobrado − pagado).
    resultCash: caja,
    // Resultado devengado: lo facturado (cobrado o no) − lo pagado.
    resultAccrued: devengado,
    // Previsión: todo, incluidas previsiones y estimaciones. Es una ESTIMACIÓN.
    resultForecast: prevision,
    marginCashPct: cobrado ? pct(caja, cobrado) : null,
    marginForecastPct: incomeAll ? pct(prevision, incomeAll) : null,
    pendingCollection: income.facturado,
    counts: { movements: movements.filter((m) => !m.voided).length, estimates: b.ge.count + b.ai.count },
  }
}

// Presupuesto frente a real de un proyecto.
export function budgetVsActual(project, t) {
  const out = { budgetCost: project.budgetCostCents ?? null, budgetIncome: project.budgetIncomeCents ?? null }
  const realCost = t.expense.pagado
  const committedCost = t.expenseAll
  out.realCost = realCost
  out.forecastCost = committedCost
  out.costUsedPct = out.budgetCost && realCost !== null ? pct(realCost, out.budgetCost) : null
  out.costForecastPct = out.budgetCost && committedCost !== null ? pct(committedCost, out.budgetCost) : null
  out.costDeviation = out.budgetCost && committedCost !== null ? committedCost - out.budgetCost : null
  const invoiced = (t.income.facturado ?? 0) + (t.income.cobrado ?? 0)
  out.invoiced = t.income.facturado === null && t.income.cobrado === null ? null : invoiced
  out.toInvoice = out.budgetIncome ? Math.max(0, out.budgetIncome - invoiced) : null
  return out
}

// Estimaciones de IA (registros de consumo) frente a facturas reales: si hay un gasto REAL de IA del mismo proveedor
// y mes, la estimación de ese mes y proveedor queda «sustituida» y no se suma (evita contar dos veces el mismo gasto).
export function markSupersededAi(aiRows, movements) {
  const real = new Set()
  for (const m of movements) {
    if (m.voided || m.kind !== 'gasto' || m.category !== 'ia' || m.estimate) continue
    const prov = Object.entries(AI_PROVIDERS).find(([, re]) => re.test(`${m.counterparty ?? ''} ${m.concept ?? ''}`))?.[0]
    const mo = month(m.coversMonth ?? m.paidDate ?? m.date)
    if (prov) real.add(`${prov}|${mo}`)
  }
  return aiRows.map((a) => ({ ...a, superseded: real.has(`${a.provider}|${a.month}`) }))
}

// Evolución mensual (de `from` a `to`, ambos YYYY-MM).
export function monthly(movements, aiRows, { from, to }) {
  const months = []
  for (let [y, mo] = from.split('-').map(Number); `${y}-${String(mo).padStart(2, '0')}` <= to; mo === 12 ? ((mo = 1), y++) : mo++) months.push(`${y}-${String(mo).padStart(2, '0')}`)
  return months.map((k) => {
    const ms = movements.filter((m) => monthOf(m) === k)
    const t = totals(ms, { aiEstimates: aiRows.filter((a) => a.month === k) })
    const ia = ms.filter((m) => !m.voided && m.kind === 'gasto' && m.category === 'ia' && m.status === 'pagado')
    const aiM = aiRows.filter((a) => a.month === k)
    return {
      month: k, cobrado: t.income.cobrado, facturado: t.income.facturado, ingresoPrevisto: t.income.previsto, pagado: t.expense.pagado, gastoPrevisto: t.expense.previsto, estimado: t.expense.estimado,
      resultCash: t.resultCash, iaPagada: ia.length ? sum(ia.map((m) => m.amountCents)) : null,
      iaEstimadaUsdMicros: aiM.length ? sum(aiM.map((a) => a.micros)) : null, iaEstimadaEur: t.expense.iaEstimada, movements: t.counts.movements,
    }
  })
}

// Posibles duplicados: mismo tipo e importe, misma contraparte (normalizada) y fechas a ≤ 3 días; o mismo nº de factura
// y contraparte. Se SEÑALAN; nunca se borran solos. Las parejas descartadas por una persona no se repiten.
// Solo se comparan los que comparten importe o factura (agrupados), para que importar miles de filas no bloquee el servicio.
export function findDuplicates(movements, { dismissed = new Set(), days = 3 } = {}) {
  const dayN = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000)
  const live = movements.filter((m) => !m.voided).map((m, i) => {
    const cp = normName(m.counterparty)
    return { m, i, day: dayN(m.date), who: cp ? `cp:${cp}` : `co:${normName(m.concept)}`, cp, inv: m.invoiceRef ? normName(m.invoiceRef) : '' }
  })
  const pairs = new Map() // «i|j» → motivo; el nº de factura tiene prioridad
  const group = (keyOf) => {
    const g = new Map()
    for (const x of live) {
      const k = keyOf(x)
      if (!k) continue
      if (g.has(k)) g.get(k).push(x)
      else g.set(k, [x])
    }
    return [...g.values()].filter((xs) => xs.length > 1)
  }
  for (const xs of group((x) => x.inv && `${x.m.kind}|${x.inv}|${x.cp}`)) {
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) pairs.set(`${xs[i].i}|${xs[j].i}`, [xs[i], xs[j], 'mismo número de factura y contraparte'])
  }
  for (const xs of group((x) => x.who !== 'co:' && `${x.m.kind}|${x.m.amountCents}|${x.who}`)) {
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      const gap = Math.abs(xs[i].day - xs[j].day)
      const k = `${xs[i].i}|${xs[j].i}`
      if (gap <= days && !pairs.has(k)) pairs.set(k, [xs[i], xs[j], `mismo importe y ${xs[i].cp ? 'contraparte' : 'concepto'} con ${gap} día(s) de diferencia`])
    }
  }
  return [...pairs.values()].sort((p, q) => p[0].i - q[0].i || p[1].i - q[1].i)
    .map(([a, b, reason]) => ({ key: [a.m.id, b.m.id].sort().join('|'), a: a.m.id, b: b.m.id, kind: a.m.kind, amountCents: a.m.amountCents, reason }))
    .filter((d) => !dismissed.has(d.key))
}

// Desviaciones y avisos. Cada aviso lleva gravedad, tipo, texto y referencia; los importes vienen de los datos.
export function alerts({ movements, projects, budgets = [], aiRows = [], today, fmt }) {
  const out = []
  const push = (severity, kind, text, ref = null) => out.push({ severity, kind, text, ref })
  const live = movements.filter((m) => !m.voided)
  for (const p of projects) {
    const ms = live.filter((m) => m.projectId === p.id)
    const t = totals(ms, { aiEstimates: aiRows.filter((a) => a.projectId === p.id) })
    const bva = budgetVsActual(p, t)
    if (bva.budgetCost) {
      if (bva.realCost !== null && bva.realCost > bva.budgetCost) push('alta', 'sobrecoste', `${p.name}: gasto pagado ${fmt(bva.realCost)} supera el presupuesto de coste ${fmt(bva.budgetCost)} (${fmt(bva.realCost - bva.budgetCost)} de más)`, p.id)
      else if (bva.forecastCost !== null && bva.forecastCost > bva.budgetCost) push('media', 'riesgo_sobrecoste', `${p.name}: con lo previsto y estimado, el coste (${fmt(bva.forecastCost)}) superaría el presupuesto (${fmt(bva.budgetCost)}) · estimación`, p.id)
      else if (bva.realCost !== null && bva.realCost * 10 >= bva.budgetCost * 9) push('media', 'presupuesto_90', `${p.name}: gastado el ${String(bva.costUsedPct).replace('.', ',')} % del presupuesto de coste`, p.id)
    }
    if (t.resultCash !== null && t.income.cobrado !== null && t.resultCash < 0 && p.status === 'cerrado') push('alta', 'margen_negativo', `${p.name} (cerrado): resultado en caja negativo ${fmt(t.resultCash)}`, p.id)
    if (p.status === 'cerrado' && bva.toInvoice) push('media', 'sin_facturar', `${p.name} (cerrado): quedan ${fmt(bva.toInvoice)} del presupuesto de venta sin facturar`, p.id)
  }
  for (const m of live) {
    if (m.kind === 'ingreso' && m.status === 'facturado' && m.dueDate && m.dueDate < today) push('alta', 'cobro_vencido', `Cobro vencido desde ${m.dueDate}: ${m.concept} · ${m.counterparty ?? 'sin cliente'} · ${fmt(m.amountCents)}`, m.id)
    if (m.kind === 'gasto' && m.status === 'previsto' && !m.estimate && m.dueDate && m.dueDate < today) push('media', 'pago_previsto_vencido', `Pago previsto vencido (${m.dueDate}) sin marcar como pagado: ${m.concept} · ${fmt(m.amountCents)}`, m.id)
    if (m.kind === 'ingreso' && m.status !== 'previsto' && !m.invoiceRef) push('baja', 'sin_factura', `Ingreso ${m.status} sin número de factura: ${m.concept}`, m.id)
  }
  // Presupuestos por categoría y mes (solo gastos pagados = hechos; lo previsto se avisa aparte como estimación).
  for (const b of budgets) {
    if (b.scope !== 'categoria') continue
    const ms = live.filter((m) => m.kind === 'gasto' && m.category === b.ref && monthOf(m) === b.month)
    const paid = sum(ms.filter((m) => m.status === 'pagado').map((m) => m.amountCents))
    const fc = sum(ms.map((m) => m.amountCents))
    const aiEur = b.ref === 'ia' ? sum(aiRows.filter((a) => a.month === b.month && !a.superseded && a.eurCents !== null).map((a) => a.eurCents)) : 0
    if (paid > b.amountCents) push('alta', 'presupuesto_categoria', `${b.label} ${b.month}: pagado ${fmt(paid)} supera el presupuesto ${fmt(b.amountCents)}`, b.id)
    else if (fc + aiEur > b.amountCents) push('media', 'presupuesto_categoria_prevision', `${b.label} ${b.month}: con lo previsto y estimado (${fmt(fc + aiEur)}) se superaría el presupuesto ${fmt(b.amountCents)} · estimación`, b.id)
  }
  // Importes inusuales: más del triple de la mediana de su categoría (mín. 4 movimientos pagados de esa categoría).
  const byCat = new Map()
  for (const m of live.filter((x) => x.kind === 'gasto' && x.status === 'pagado')) byCat.set(m.category, [...(byCat.get(m.category) ?? []), m])
  for (const [cat, ms] of byCat) {
    if (ms.length < 4) continue
    const med = median(ms.map((m) => m.amountCents))
    for (const m of ms) if (m.amountCents > med * 3) push('baja', 'importe_inusual', `Importe inusual en ${cat}: ${m.concept} ${fmt(m.amountCents)} (mediana ${fmt(med)})`, m.id)
  }
  const order = { alta: 0, media: 1, baja: 2 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}

