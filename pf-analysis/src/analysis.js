// Análisis determinista de una tabla: calidad de los datos, medidas, grupos, evolución, valores raros y relaciones.
// Hecho = calculado con los datos; estimación = tendencia; hipótesis = relación que habría que comprobar.
import { aiSummary } from './core/summary.js'
import { TaskError, bad, esc, fold, isDay, isObj, list, md, oneOf, text } from './core/util.js'
import { correlation, describe, outliers, round, sum } from './stats.js'
import { fromCsv, fromRows, profile } from './table.js'

const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })
const fmt = (v, unit) => (v === null ? 'sin dato' : `${nf.format(v)}${unit ? ` ${unit}` : ''}`)
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const label = (b) => (b.length === 7 ? `${MONTHS[Number(b.slice(5)) - 1]} de ${b.slice(0, 4)}` : b)

// Datos que se pueden leer directamente de otros agentes (exportaciones CSV de solo lectura).
export const DATASETS = {
  'pf-finance/movimientos': { agent: 'pf-finance', path: '/v1/export/movements.csv', label: 'Movimientos de PF FINANCE', options: { dateColumn: 'fecha', measures: ['total'], separateBy: ['tipo', 'estado'], groupBy: ['categoria', 'proyecto', 'cliente'] }, drop: { anulado: 'sí' } },
  'pf-commerce/oportunidades': { agent: 'pf-commerce', path: '/v1/export/opportunities.csv', label: 'Oportunidades de PF COMMERCE', options: { dateColumn: 'creado', measures: ['puntuacion'], groupBy: ['estado', 'municipio', 'sector', 'servicio'] } },
  'pf-marketing/metricas': { agent: 'pf-marketing', path: '/v1/export/metrics.csv', label: 'Métricas de PF MARKETING', options: { dateColumn: 'fecha', measures: ['valor'], separateBy: ['metrica'], groupBy: ['canal', 'campana'] } },
  'pf-client-support/consultas': { agent: 'pf-client-support', path: '/v1/export/tickets.csv', label: 'Consultas de PF CLIENT SUPPORT', options: { dateColumn: 'fecha', measures: ['horas_primera_respuesta', 'horas_resolucion'], groupBy: ['categoria', 'prioridad', 'estado', 'canal'] } },
}

export function parseAnalysis(b) {
  const cols = (v, f) => list(v, f, { max: 10 }).map((c, i) => text(c, `${f}[${i}]`, { max: 120, required: true }))
  const s = isObj(b.source) ? b.source : {}
  const day = (v, f) => {
    const d = text(v, f, { max: 10 })
    if (d && !isDay(d)) throw bad(`${f}: usa AAAA-MM-DD`)
    return d
  }
  const out = {
    question: text(b.question, 'question', { max: 600, required: true }), dataset: oneOf(b.dataset, 'dataset', Object.keys(DATASETS)),
    csv: text(b.csv, 'csv', { max: 2_500_000 }), rows: b.rows === undefined || b.rows === null ? null : list(b.rows, 'rows', { max: 20_000, required: true }),
    source: { label: text(s.label, 'source.label', { max: 160 }), url: text(s.url, 'source.url', { max: 400 }), date: day(s.date, 'source.date') },
    dateColumn: text(b.dateColumn, 'dateColumn', { max: 120 }), measures: cols(b.measures, 'measures'), groupBy: cols(b.groupBy, 'groupBy'), separateBy: cols(b.separateBy, 'separateBy'),
  }
  const given = [out.dataset, out.csv, out.rows].filter((x) => x !== null).length
  if (given !== 1) throw bad('Indica los datos de una sola forma: csv, rows o dataset (datos de otro agente)')
  if (!out.dataset && !out.source.label) throw bad('Falta source.label: de dónde salen los datos')
  // Los errores de formato se dicen al recibir el encargo, no al final.
  if (out.csv) fromCsv(out.csv)
  if (out.rows) fromRows(out.rows)
  return out
}

const pick = (cols, names, kinds, field) => names.map((n) => {
  const c = cols.find((x) => x.name === n) ?? cols.find((x) => fold(x.name) === fold(n))
  if (!c) throw new TaskError(409, `${field}: no hay ninguna columna «${n}». Columnas: ${cols.map((x) => x.name).join(', ')}`)
  if (!kinds.includes(c.kind)) {
    if (c.kind === 'vacia') return null
    if (kinds.includes('categoria') && ['texto', 'numero', 'identificador'].includes(c.kind) && c.distinct <= 40) return { ...c, kind: 'categoria', values: null, raw: true }
    if (kinds.includes('categoria') && c.kind === 'texto') return null // demasiados valores distintos para agrupar
    throw new TaskError(409, `${field}: la columna «${c.name}» no sirve (es ${c.kind})`)
  }
  return c
}).filter(Boolean)

const SVG = { w: 760, h: 300, l: 62, r: 16, t: 40, b: 46 }
export function lineChart(title, unit, points) {
  const { w, h, l, r, t, b } = SVG
  const vals = points.map((p) => p.value)
  const min = Math.min(0, ...vals)
  const max = Math.max(0, ...vals)
  const span = max - min || 1
  const x = (i) => (points.length === 1 ? (l + w - r) / 2 : l + ((w - l - r) * i) / (points.length - 1))
  const y = (v) => t + (h - t - b) * (1 - (v - min) / span)
  const ticks = [min, min + span / 2, max]
  const every = Math.ceil(points.length / 9)
  const last = points.length - 1
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}" font-family="system-ui, sans-serif" font-size="12"><rect width="${w}" height="${h}" fill="#ffffff"/><text x="${l}" y="22" font-size="14" font-weight="600" fill="#1f2328">${esc(title)}</text>${ticks.map((v) => `<line x1="${l}" x2="${w - r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#d9dde2"/><text x="${l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" fill="#57606a">${esc(new Intl.NumberFormat('es-ES', { notation: Math.abs(max) >= 1e5 ? 'compact' : 'standard', maximumFractionDigits: span < 10 ? 1 : 0 }).format(v))}</text>`).join('')}<polyline fill="none" stroke="#b45309" stroke-width="2.5" stroke-linejoin="round" points="${points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}"/>${points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="#b45309"><title>${esc(`${p.label}: ${fmt(p.value, unit)}`)}</title></circle>${(i % every === 0 && last - i >= every / 2) || i === last ? `<text x="${x(i).toFixed(1)}" y="${h - 18}" text-anchor="${i === last && last > 0 ? 'end' : i === 0 && last > 0 ? 'start' : 'middle'}" fill="#57606a">${esc(p.label)}</text>` : ''}`).join('')}</svg>`
}

export async function runAnalysis(input, ctx) {
  const { step, integrations, now, today, example } = ctx
  const ds = input.dataset ? DATASETS[input.dataset] : null
  let csv = input.csv
  let source = { ...input.source }
  if (ds) {
    step(`Leer ${ds.label}`, 12)
    csv = await integrations.req(ds.agent, ds.path, { raw: true })
    if (typeof csv !== 'string' || csv.replace(/^\ufeff/, '').trim().split(/\r?\n/).length < 2) throw new TaskError(409, `${ds.label}: no hay datos todavía`)
    source = { label: ds.label, url: null, date: now().slice(0, 10) }
  }
  step('Entender las columnas', 25)
  const table = input.rows ? fromRows(input.rows) : fromCsv(csv)
  const warnings = []
  const total = table.rows.length
  let rowNo = table.rows.map((_, i) => i + 1) // número de fila en los datos recibidos, aunque luego se quiten algunas
  const dropWhere = (test, msg) => {
    const keep = table.rows.map((r, i) => !test(r, i))
    const n = keep.filter((k) => !k).length
    if (!n) return
    if (table.native) table.native = table.native.filter((_, i) => keep[i])
    table.rows = table.rows.filter((_, i) => keep[i])
    rowNo = rowNo.filter((_, i) => keep[i])
    warnings.push(`${n} fila(s) ${msg}`)
  }
  for (const [c, v] of Object.entries(ds?.drop ?? {})) {
    const i = table.cols.indexOf(c)
    if (i >= 0) dropWhere((r) => fold(r[i]) === fold(v), `con ${c} = ${v} no se cuentan`)
  }
  const fi = table.cols.indexOf('ficticio')
  if (fi >= 0) {
    const fict = (r) => fold(r[fi]) === 'si'
    if (table.rows.length && table.rows.every(fict)) {
      if (!example) throw new TaskError(409, 'Todos los datos están marcados como FICTICIOS. Repite el encargo con example: true si es una demostración')
    } else dropWhere(fict, 'marcadas como FICTICIAS no se cuentan')
  }
  if (!table.rows.length) throw new TaskError(409, 'No queda ninguna fila que analizar')
  const cols = profile(table)
  const opt = (k) => (input[k].length ? input[k] : (ds?.options[k] ?? []).filter((c) => table.cols.includes(c)))
  const val = (c, i) => (c.values ? c.values[i] : table.rows[i][c.index] || null)
  const dateName = input.dateColumn ?? (table.cols.includes(ds?.options.dateColumn) ? ds.options.dateColumn : null)
  const date = dateName ? pick(cols, [dateName], ['fecha'], 'dateColumn')[0] ?? null : cols.find((c) => c.kind === 'fecha') ?? null
  let measures = opt('measures').length ? pick(cols, opt('measures'), ['numero'], 'measures') : cols.filter((c) => c.kind === 'numero')
  const sep = pick(cols, opt('separateBy'), ['categoria'], 'separateBy')
  const groups = (opt('groupBy').length ? pick(cols, opt('groupBy'), ['categoria'], 'groupBy') : cols.filter((c) => c.kind === 'categoria')).filter((g) => g.name !== 'ficticio' && !sep.some((s) => s.name === g.name))
  if (measures.length > 8) {
    warnings.push(`Hay ${measures.length} columnas numéricas; se analizan las 8 primeras. Indica «measures» para elegir`)
    measures = measures.slice(0, 8)
  }
  const n = table.rows.length

  step('Calcular', 45)
  const idx = table.rows.map((_, i) => i)
  const segs = new Map()
  for (const i of idx) {
    const k = sep.map((s) => val(s, i) ?? 'sin dato').join(' · ')
    if (!segs.has(k)) segs.set(k, [])
    segs.get(k).push(i)
  }
  let segments = [...segs].sort((a, b) => b[1].length - a[1].length)
  if (segments.length > 12) {
    warnings.push(`${segments.length} combinaciones de «${sep.map((s) => s.name).join(' + ')}»; se detallan las 12 con más filas`)
    segments = segments.slice(0, 12)
  }
  const dates = date ? date.values.filter(Boolean).sort() : []
  const byDay = dates.length > 0 && (Date.parse(dates.at(-1)) - Date.parse(dates[0])) / 864e5 <= 31 && !/\bmes(es)?\b|mensual/.test(fold(input.question))
  const bucket = (d) => (byDay ? d : d.slice(0, 7))
  const findings = []
  const add = (textValue, basis, about, extra = {}) => findings.push({ id: findings.length + 1, text: textValue, basis, about: about.filter(Boolean), ...extra })
  const measureData = []
  const series = []
  const groupData = []
  add(`${nf.format(n)} fila(s) analizadas${dates.length ? `, del ${dates[0]} al ${dates.at(-1)}` : ''}.`, 'hecho', [date?.name])

  const targets = measures.length ? measures : [null]
  for (const [segName, rowsOf] of segments) {
    const inSeg = segName ? ` (${segName})` : ''
    for (const m of targets) {
      const pairs = m ? rowsOf.map((i) => ({ i, value: m.values[i] })).filter((p) => p.value !== null) : rowsOf.map((i) => ({ i, value: 1 }))
      if (!pairs.length) continue
      const d = describe(pairs.map((p) => p.value))
      const additive = m ? m.additive : true
      const unit = m ? m.unit : 'filas'
      const name = m ? m.name : 'filas'
      if (m) {
        const odd = outliers(pairs, d)
        measureData.push({ column: m.name, segment: segName || null, unit, additive, ...d, outliers: odd.slice(0, 10).map((p) => ({ row: rowNo[p.i], value: p.value })), outlierCount: odd.length })
        add(`«${m.name}»${inSeg}: ${additive ? `suma ${fmt(d.sum, unit)}; ` : ''}media ${fmt(d.mean, unit)}, mediana ${fmt(d.median, unit)}, entre ${fmt(d.min, unit)} y ${fmt(d.max, unit)} (${d.n} dato(s)).`, 'hecho', [m.name, ...sep.map((s) => s.name)])
        if (odd.length) add(`«${m.name}»${inSeg}: ${odd.length} valor(es) muy alejados del resto (fila(s) ${odd.slice(0, 5).map((p) => `${rowNo[p.i]}: ${fmt(p.value, unit)}`).join('; ')}). Conviene comprobar si son correctos.`, 'hecho', [m.name])
        if (d.n >= 8 && d.median > 0 && d.mean > d.median * 1.5) add(`«${m.name}»${inSeg}: la media supera mucho a la mediana; unos pocos valores altos la suben, así que la mediana representa mejor el caso normal.`, 'hecho', [m.name])
      }
      for (const g of groups) {
        const acc = new Map()
        for (const p of pairs) {
          const k = val(g, p.i) ?? 'sin dato'
          if (!acc.has(k)) acc.set(k, [])
          acc.get(k).push(p.value)
        }
        if (acc.size < 2) continue
        let list = [...acc].map(([k, v]) => ({ label: k, count: v.length, value: round(additive ? sum(v) : sum(v) / v.length) })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
        const positive = additive && list.every((x) => x.value >= 0) && d.sum > 0
        if (list.length > 12 && additive) {
          const rest = list.slice(11)
          list = [...list.slice(0, 11), { label: `Resto (${rest.length})`, count: sum(rest.map((x) => x.count)), value: round(sum(rest.map((x) => x.value))), rest: true }]
        }
        if (positive) for (const x of list) x.pct = round((x.value / d.sum) * 100, 1)
        groupData.push({ by: g.name, measure: name, segment: segName || null, unit, kind: additive ? 'suma' : 'media', ...(additive ? { total: d.sum } : {}), groups: list })
        const top = list.find((x) => !x.rest)
        const tie = list.filter((x) => !x.rest && x.value === top.value).length > 1
        if (!tie) add(additive ? `Por «${g.name}», ${m ? `«${m.name}»` : 'el número de filas'}${inSeg} se concentra sobre todo en «${top.label}»: ${fmt(top.value, unit)}${positive ? ` (${nf.format(top.pct)} % del total)` : ''}.` : `Por «${g.name}», la media más alta de «${m.name}»${inSeg} es la de «${top.label}»: ${fmt(top.value, unit)} (${top.count} dato(s)).`, 'hecho', [g.name, m?.name])
      }
      if (date) {
        const acc = new Map()
        for (const p of pairs) {
          const dd = date.values[p.i]
          if (!dd) continue
          const k = bucket(dd)
          if (!acc.has(k)) acc.set(k, [])
          acc.get(k).push(p.value)
        }
        const pts = [...acc].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ key: k, label: byDay ? `${k.slice(8)}/${k.slice(5, 7)}` : `${k.slice(5)}/${k.slice(0, 4)}`, value: round(additive ? sum(v) : sum(v) / v.length), count: v.length }))
        if (pts.length >= 2) {
          const open = bucket(today)
          const closed = pts.filter((p) => p.key < open)
          const title = `${m ? m.name : 'Filas'}${inSeg} por ${byDay ? 'día' : 'mes'}${additive ? '' : ' (media)'}`
          series.push({ title, unit, segment: segName || null, measure: name, points: pts.slice(-60) })
          if (closed.length >= 2) {
            const [a, z] = closed.slice(-2)
            const diff = z.value - a.value
            add(`${m ? `«${m.name}»` : 'El número de filas'}${inSeg}: ${label(z.key)} ${fmt(z.value, unit)}, frente a ${fmt(a.value, unit)} de ${label(a.key)} (${diff === 0 ? 'sin cambio' : `${diff > 0 ? '+' : '−'}${fmt(Math.abs(round(diff)), unit)}${a.value > 0 ? `, ${diff > 0 ? '+' : '−'}${nf.format(Math.abs((diff / a.value) * 100))} %` : ''}`}).`, 'hecho', [m?.name, date.name])
          }
          if (pts.some((p) => p.key === open)) add(`${label(open)} todavía no ha terminado${inSeg}: su dato es parcial y no se compara.`, 'hecho', [date.name])
          if (closed.length >= 6) {
            const xs = closed.map((_, i) => i)
            const ys = closed.map((p) => p.value)
            const r = correlation(xs, ys)
            if (r !== null && r * r >= 0.5) add(`${m ? `«${m.name}»` : 'El número de filas'}${inSeg} tiende a ${r > 0 ? 'subir' : 'bajar'} en los ${closed.length} ${byDay ? 'días' : 'meses'} con datos (R² ${nf.format(r * r)}). Es una tendencia pasada, no una previsión.`, 'estimacion', [m?.name, date.name])
          }
        }
      }
    }
  }
  const relations = []
  // Con grupos que no se deben mezclar no se buscan relaciones en el conjunto: saldrían de la mezcla.
  for (let a = 0; a < measures.length && segs.size < 2; a++) {
    for (let b = a + 1; b < measures.length; b++) {
      const both = idx.filter((i) => measures[a].values[i] !== null && measures[b].values[i] !== null)
      if (both.length < 10) continue
      const r = correlation(both.map((i) => measures[a].values[i]), both.map((i) => measures[b].values[i]))
      if (r === null || Math.abs(r) < 0.5) continue
      relations.push({ a: measures[a].name, b: measures[b].name, r: round(r, 2), n: both.length })
      add(`«${measures[a].name}» y «${measures[b].name}» ${r > 0 ? 'suben y bajan a la vez' : 'se mueven al contrario'} (correlación ${nf.format(r)} en ${both.length} filas). No demuestra que una cause la otra.`, 'hipotesis', [measures[a].name, measures[b].name])
    }
  }

  step('Revisar la calidad de los datos', 70)
  const quality = cols.map((c) => ({ column: c.name, kind: c.kind, filled: c.filled, missing: c.missing, invalid: c.invalid, distinct: c.kind === 'personal' ? null : c.distinct, notes: c.notes }))
  const holes = cols.filter((c) => c.missing && [...measures, ...groups, date].some((x) => x?.name === c.name))
  if (holes.length) warnings.push(`Faltan valores: ${holes.map((c) => `${c.name} (${c.missing} de ${n})`).join(', ')}. No se rellenan: se calcula con los que hay`)
  const wrong = cols.filter((c) => c.invalid)
  if (wrong.length) warnings.push(`Valores que no se entienden y no se cuentan: ${wrong.map((c) => `${c.name} (${c.invalid})`).join(', ')}`)
  const dup = n - new Set(table.rows.map((r) => JSON.stringify(r))).size
  if (dup) warnings.push(`${dup} fila(s) repetidas exactas; se han contado. Comprueba si son un error`)
  if (n < 30) warnings.push(`Solo ${n} fila(s): sirve para describir estos datos, no para generalizar`)
  for (const c of cols) for (const note of c.notes) warnings.push(`${c.name}: ${note}`)
  if (!source.date && !dates.length) warnings.push('No se sabe de qué fecha son los datos')
  const words = fold(input.question)
  const asked = cols.filter((c) => fold(c.name).split(/[^a-z0-9]+/).some((w) => w.length >= 4 && words.includes(w.replace(/(es|s)$/, '')))).map((c) => c.name)
  const main = asked.length ? findings.filter((f) => f.about.some((a) => asked.includes(a))) : []
  if (!main.length) warnings.push('La pregunta no menciona ninguna columna: comprueba que los hallazgos la respondan')

  step('Redactar', 85)
  const ai = await aiSummary(ctx, input.question, [...main, ...findings.filter((f) => !main.includes(f))].map((f) => ({ text: f.text, basis: f.basis })))
  if (ai.note?.startsWith('Se descartó')) warnings.push(ai.note)
  const lead = main.slice(0, 5).length ? main.slice(0, 5) : findings.slice(0, 5)
  const summary = `${nf.format(n)} fila(s) de «${source.label}»${dates.length ? ` (${dates[0]} a ${dates.at(-1)})` : ''}. ${lead.find((f) => f.id !== 1)?.text ?? ''}`.trim()
  const next = [
    findings.some((f) => /muy alejados/.test(f.text)) && 'Comprobar los valores muy alejados del resto antes de decidir con ellos.',
    holes.length && `Completar los datos que faltan en ${holes.map((c) => c.name).join(', ')}.`,
    wrong.length && 'Corregir en el origen los valores que no se entienden.',
    relations.length && 'Comprobar con más datos las relaciones marcadas como hipótesis.',
    n < 30 && 'Reunir más datos antes de sacar conclusiones generales.',
  ].filter(Boolean)
  const B = { hecho: 'Hecho', estimacion: 'Estimación', hipotesis: 'Hipótesis' }
  const L = [`# ${md(input.question)}`, '', '## Resumen', '', ...(ai.text ? [md(ai.text), '', `> ${md(ai.note)}`] : lead.map((f) => `- **${B[f.basis]}**: ${md(f.text)}`)), '', '## Datos', '',
    `Fuente: ${md(source.label)}${source.url ? ` (${md(source.url)})` : ''}. ${dates.length ? `Periodo de los datos: ${dates[0]} a ${dates.at(-1)}. ` : ''}${source.date ? `Fecha de la fuente: ${source.date}. ` : ''}Filas: ${n}${n === total ? '' : ` de ${total}`}.`, '',
    '## Hallazgos', '', ...findings.map((f) => `- **${f.id}. ${B[f.basis]}**: ${md(f.text)}`), '']
  if (measureData.length) L.push('## Medidas', '', '| Columna | Datos | Suma | Media | Mediana | Mínimo | Máximo |', '|---|---|---|---|---|---|---|', ...measureData.map((m) => `| ${md(`${m.column}${m.segment ? ` (${m.segment})` : ''}`)} | ${m.n} | ${m.additive ? fmt(m.sum, m.unit) : 'no procede'} | ${fmt(m.mean, m.unit)} | ${fmt(m.median, m.unit)} | ${fmt(m.min, m.unit)} | ${fmt(m.max, m.unit)} |`), '')
  for (const g of groupData.slice(0, 12)) L.push(`### ${md(`${g.measure}${g.segment ? ` (${g.segment})` : ''} por ${g.by}`)}`, '', `| ${md(g.by)} | Datos | ${g.kind === 'suma' ? 'Suma' : 'Media'} |${g.groups[0].pct === undefined ? '' : ' % |'}`, `|---|---|---|${g.groups[0].pct === undefined ? '' : '---|'}`, ...g.groups.map((x) => `| ${md(x.label)} | ${x.count} | ${fmt(x.value, g.unit)} |${x.pct === undefined ? '' : ` ${nf.format(x.pct)} |`}`), '')
  if (groupData.length > 12) L.push(`Hay ${groupData.length - 12} tabla(s) más en la exportación JSON.`, '')
  L.push('## Calidad de los datos', '', '| Columna | Tipo | Con dato | Sin dato | No se entiende |', '|---|---|---|---|---|', ...quality.map((q) => `| ${md(q.column)} | ${q.kind} | ${q.filled} | ${q.missing} | ${q.invalid} |`), '')
  if (warnings.length) L.push('## Límites', '', ...warnings.map((w) => `- ${md(w)}`), '')
  if (next.length) L.push('## Próximos pasos', '', ...next.map((x) => `- ${x}`), '')
  return {
    title: input.question, summary, markdown: L.join('\n'), warnings, blocking: measureData.length || groupData.length || series.length ? [] : ['Con estas columnas no hay nada que medir'],
    files: Object.fromEntries(series.slice(0, 6).map((s, i) => [`grafico-${i + 1}.svg`, lineChart(s.title, s.unit, s.points)])),
    data: { question: input.question, resumen: ai.text ?? summary, source, period: dates.length ? { from: dates[0], to: dates.at(-1) } : null, rows: n, hallazgos: findings, medidas: measureData, grupos: groupData, series, relaciones: relations, calidad: quality, limites: warnings, proximosPasos: next },
  }
}

// Formato de PF REPORTS (POST /v1/results).
export function toReports(work, version) {
  const d = version.output.data
  const slugKey = (s, i) => `m${i + 1}_${fold(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'dato'}`
  return {
    sourceAgent: 'analysis-agent', kind: 'analisis_datos', externalRef: work.id, title: work.title, producedAt: version.createdAt, example: work.example, period: d.period ?? undefined,
    sources: [{ label: d.source.label, ref: `${work.id} v${version.version}`, url: d.source.url ?? undefined, at: d.source.date ?? undefined }],
    facts: d.medidas.slice(0, 100).flatMap((m, i) => {
      const name = `${m.column}${m.segment ? ` (${m.segment})` : ''}`
      return [...(m.additive ? [{ key: `${slugKey(name, i)}_suma`, label: `${name}: suma`, value: m.sum, unit: m.unit ?? undefined, basis: 'hecho' }] : []), { key: `${slugKey(name, i)}_media`, label: `${name}: media`, value: m.mean, unit: m.unit ?? undefined, basis: 'hecho' }]
    }),
    items: [...d.hallazgos.slice(0, 100).map((f) => ({ section: 'resultado', text: f.text.slice(0, 500), basis: f.basis })), ...d.proximosPasos.map((t) => ({ section: 'proximo_paso', text: t }))],
    tables: d.grupos.slice(0, 10).map((g) => ({ title: `${g.measure}${g.segment ? ` (${g.segment})` : ''} por ${g.by}`.slice(0, 120), columns: [g.by.slice(0, 60), 'Datos', g.kind === 'suma' ? 'Suma' : 'Media'], rows: g.groups.map((x) => [x.label.slice(0, 200), String(x.count), fmt(x.value, g.unit)]) })),
    series: d.series.slice(0, 10).map((s) => ({ title: s.title.slice(0, 120), unit: s.unit ?? undefined, basis: 'hecho', points: s.points.map((p) => ({ label: p.label, value: p.value })) })),
    notes: d.limites.slice(0, 20).map((x) => x.slice(0, 300)),
  }
}
