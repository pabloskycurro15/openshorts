// Exportación de un informe: Markdown, HTML imprimible (con gráficos SVG), CSV y JSON.
// Un informe sin aprobar sale marcado como BORRADOR; uno de demostración, como FICTICIO.
import { toCsv } from './csv.js'
import { fmtValue } from './text.js'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const md = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
const dateEs = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' : '')
const day = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '')
const itemMeta = (it) => [it.project && `proyecto: ${it.project}`, it.severity && `severidad: ${it.severity}`, it.ownerName && `responsable: ${it.ownerName}`, it.due && `fecha: ${day(it.due)}`, it.at && `el ${day(it.at)}`, `fuente: ${it.agentName}`].filter(Boolean).join(' · ')

export function banner(content, meta) {
  const out = []
  if (!meta.approved) out.push(`BORRADOR · versión ${meta.version} sin aprobar. No se debe enviar ni publicar.`)
  if (content.example) out.push('FICTICIO · datos de demostración ([DEMO]).')
  else if (content.mixedExample) out.push('Mezcla datos ficticios ([DEMO]) y reales.')
  return out
}

export function toMarkdown(c, meta) {
  const L = []
  L.push(`# ${c.title}`, '')
  for (const b of banner(c, meta)) L.push(`> **${b}**`)
  L.push('', `Tipo: ${c.typeLabel} · versión ${meta.version}${meta.approved ? ` · aprobado por ${meta.approvedBy} el ${dateEs(meta.approvedAt)}` : ''} · generado el ${dateEs(c.generatedAt)}${c.period ? ` · periodo ${day(c.period.from)} – ${day(c.period.to)}` : ''}`, '')
  L.push('Base de cada dato: **Hecho** (registrado por un agente), **Estimación** (previsión o cálculo aproximado de un agente) o **Hipótesis** (supuesto por confirmar). PF REPORTS no calcula cifras: las copia de cada agente.', '')
  for (const sec of c.order) {
    const title = c.sectionLabels[sec]
    if (sec === 'resumen') {
      L.push(`## ${title}`, '')
      for (const x of c.summary) L.push(`- ${md(x.text)} _(${x.basisLabel}${x.sources.length ? ` · ${x.sources.join(', ')}` : ''})_`)
      L.push('')
    } else if (sec === 'estado') {
      L.push(`## ${title}`, '')
      if (!c.estado.length) L.push('_Sin datos._', '')
      for (const g of c.estado) {
        L.push(`### ${md(g.project ?? 'Sin nombre')}`, '', '| Dato | Valor | Base | Agente | Fecha | Nota |', '|---|---|---|---|---|---|')
        for (const x of g.facts) L.push(`| ${md(x.label)} | ${md(x.display)} | ${x.basisLabel} | ${md(x.agentName)} | ${day(x.at)} | ${md(x.note ?? '')} |`)
        L.push('')
        for (const m of g.sinDato ?? []) L.push(`_Sin dato en ${md(m.agentName)}: ${m.labels.map(md).join(', ')}._`, '')
      }
    } else if (['resultados', 'decisiones', 'problemas', 'proximos_pasos'].includes(sec)) {
      L.push(`## ${title}`, '')
      if (!c[sec].length) L.push('_Ninguno registrado por los agentes._')
      for (const it of c[sec]) L.push(`- ${md(it.text)} _(${md(itemMeta(it))})_`)
      L.push('')
    } else if (sec === 'tablas') {
      L.push(`## ${title}`, '')
      if (!c.tablas.length) L.push('_Sin tablas._', '')
      for (const t of c.tablas) {
        L.push(`### ${md(t.title)}${t.project ? ` · ${md(t.project)}` : ''}`, '', `| ${t.columns.map(md).join(' | ')} |`, `|${t.columns.map(() => '---').join('|')}|`)
        for (const r of t.rows) L.push(`| ${r.map(md).join(' | ')} |`)
        L.push('', `_Fuente: ${md(t.agentName)}_`, '')
      }
    } else if (sec === 'graficos') {
      L.push(`## ${title}`, '')
      if (!c.graficos.length) L.push('_Sin datos suficientes para gráficos._', '')
      for (const g of c.graficos) {
        L.push(`### ${md(g.title)}${g.project ? ` · ${md(g.project)}` : ''}`, '', '| Concepto | Valor |', '|---|---|')
        for (const p of g.points) L.push(`| ${md(p.label)} | ${md(fmtValue(p.value, g.unit))} |`)
        L.push('', `_${g.basis === 'hecho' ? 'Hecho' : g.basis === 'estimacion' ? 'Estimación' : 'Hipótesis'} · fuente: ${md(g.agentName)} (el gráfico se ve en las versiones HTML y PDF)_`, '')
      }
    } else if (sec === 'analisis') {
      L.push(`## ${title}`, '')
      if (!c.analisis.length) L.push('_Sin resultados del agente de Análisis._', '')
      for (const a of c.analisis) {
        L.push(`### ${md(a.title)}`, '')
        for (const x of a.facts) L.push(`- ${md(x.label)}: ${md(x.display)} _(${x.basisLabel})_`)
        L.push('')
      }
    } else if (sec === 'calidad_datos') {
      const q = c.calidad_datos
      L.push(`## ${title}`, '')
      if (!q.contradictions.length && !q.incomplete.length && !q.stale.length) L.push('_No se han detectado contradicciones ni huecos en los datos recibidos._')
      for (const x of q.contradictions) L.push(`- **Contradicción** · ${md(x.label)}${x.project ? ` (${md(x.project)})` : ''}: ${x.values.map((v) => `${md(v.agentName)} dice «${md(v.display)}» (${day(v.at)})`).join('; ')}.`)
      for (const x of q.incomplete) L.push(`- **Incompleto** · ${md(x.text)}`)
      for (const x of q.stale) L.push(`- **Desactualizado** · ${md(x.text)}`)
      for (const n of q.notes) L.push(`- Nota: ${md(n)}`)
      L.push('')
    } else if (sec === 'fuentes') {
      L.push(`## ${title}`, '', '| Agente | Resultados | Último dato |', '|---|---|---|')
      for (const a of c.agentes) L.push(`| ${md(a.name)} | ${a.results} | ${day(a.lastAt)} |`)
      L.push('')
      for (const f of c.fuentes) L.push(`- ${f.label.includes(f.agentName) ? '' : `${md(f.agentName)} · `}${md(f.label)}${f.ref ? ` · \`${md(f.ref)}\`` : ''}${f.url ? ` · ${f.url}` : ''} · dato del ${day(f.producedAt)}`)
      L.push('')
    }
  }
  L.push('---', `_PF REPORTS · ${c.template.name} v${c.template.version}. Ningún informe se publica ni se envía sin aprobación humana._`)
  return L.join('\n') + '\n'
}

// Barras horizontales en SVG (sin librerías). Los valores negativos se dibujan hacia la izquierda.
export function chartSvg(g) {
  const W = 640
  const rowH = 26
  const labelW = 190
  const valueW = 110
  const H = g.points.length * rowH + 10
  const max = Math.max(...g.points.map((p) => Math.abs(p.value)), 1)
  const hasNeg = g.points.some((p) => p.value < 0)
  const plotW = W - labelW - valueW
  const zero = labelW + (hasNeg ? plotW / 2 : 0)
  const scale = (hasNeg ? plotW / 2 : plotW) / max
  const bars = g.points.map((p, i) => {
    const y = 5 + i * rowH
    const w = Math.max(1, Math.abs(p.value) * scale)
    const x = p.value < 0 ? zero - w : zero
    return `<text x="${labelW - 8}" y="${y + 16}" text-anchor="end" font-size="12" fill="#c9ccd3">${esc(String(p.label).slice(0, 28))}</text><rect x="${x.toFixed(1)}" y="${y + 4}" width="${w.toFixed(1)}" height="16" rx="3" fill="${p.value < 0 ? '#e5534b' : '#f28c28'}"/><text x="${W - 4}" y="${y + 16}" text-anchor="end" font-size="12" fill="#e8eaed">${esc(fmtValue(p.value, g.unit))}</text>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(g.title)}">${bars.join('')}</svg>`
}

export function toHtml(c, meta) {
  const sec = []
  const list = (items) => (items.length ? `<ul>${items.map((it) => `<li>${esc(it.text)} <span class="m">${esc(itemMeta(it))}</span></li>`).join('')}</ul>` : '<p class="m">Ninguno registrado por los agentes.</p>')
  const table = (cols, rows) => `<table><thead><tr>${cols.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  for (const s of c.order) {
    const title = `<h2>${esc(c.sectionLabels[s])}</h2>`
    if (s === 'resumen') sec.push(title + `<ul>${c.summary.map((x) => `<li>${esc(x.text)} <span class="b b-${x.basis}">${esc(x.basisLabel)}</span>${x.sources.length ? ` <span class="m">${esc(x.sources.join(', '))}</span>` : ''}</li>`).join('')}</ul>`)
    else if (s === 'estado') sec.push(title + (c.estado.length ? c.estado.map((g) => `<h3>${esc(g.project)}</h3>` + table(['Dato', 'Valor', 'Base', 'Agente', 'Fecha', 'Nota'], g.facts.map((x) => [x.label, x.display, x.basisLabel, x.agentName, day(x.at), x.note ?? ''])) + (g.sinDato ?? []).map((m) => `<p class="m">Sin dato en ${esc(m.agentName)}: ${esc(m.labels.join(', '))}.</p>`).join('')).join('') : '<p class="m">Sin datos.</p>'))
    else if (['resultados', 'decisiones', 'problemas', 'proximos_pasos'].includes(s)) sec.push(title + list(c[s]))
    else if (s === 'tablas') sec.push(title + (c.tablas.length ? c.tablas.map((t) => `<h3>${esc(t.title)}${t.project ? ` · ${esc(t.project)}` : ''}</h3>${table(t.columns, t.rows)}<p class="m">Fuente: ${esc(t.agentName)}</p>`).join('') : '<p class="m">Sin tablas.</p>'))
    else if (s === 'graficos') sec.push(title + (c.graficos.length ? c.graficos.map((g) => `<div class="chart"><h3>${esc(g.title)}${g.project ? ` · ${esc(g.project)}` : ''}</h3>${chartSvg(g)}<p class="m">${g.basis === 'hecho' ? 'Hecho' : 'Estimación'} · fuente: ${esc(g.agentName)} · ${day(g.at)}</p></div>`).join('') : '<p class="m">Sin datos suficientes para gráficos.</p>'))
    else if (s === 'analisis') sec.push(title + (c.analisis.length ? c.analisis.map((a) => `<h3>${esc(a.title)}</h3>` + table(['Dato', 'Valor', 'Base'], a.facts.map((x) => [x.label, x.display, x.basisLabel])) + a.series.map((g) => `<div class="chart"><h3>${esc(g.title)}</h3>${chartSvg(g)}</div>`).join('')).join('') : '<p class="m">Sin resultados del agente de Análisis.</p>'))
    else if (s === 'calidad_datos') {
      const q = c.calidad_datos
      const rows = [
        ...q.contradictions.map((x) => `<li><span class="b b-bad">Contradicción</span> ${esc(x.label)}${x.project ? ` (${esc(x.project)})` : ''}: ${x.values.map((v) => `${esc(v.agentName)} dice «${esc(v.display)}» (${day(v.at)})`).join('; ')}</li>`),
        ...q.incomplete.map((x) => `<li><span class="b b-warn">Incompleto</span> ${esc(x.text)}</li>`),
        ...q.stale.map((x) => `<li><span class="b b-warn">Desactualizado</span> ${esc(x.text)}</li>`),
        ...q.notes.map((n) => `<li class="m">${esc(n)}</li>`),
      ]
      sec.push(title + (rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="m">No se han detectado contradicciones ni huecos.</p>'))
    } else if (s === 'fuentes') sec.push(title + table(['Agente', 'Resultados', 'Último dato'], c.agentes.map((a) => [a.name, String(a.results), day(a.lastAt)])) + `<ul class="src">${c.fuentes.map((f) => `<li>${f.label.includes(f.agentName) ? '' : `${esc(f.agentName)} · `}${esc(f.label)}${f.ref ? ` · <code>${esc(f.ref)}</code>` : ''} · dato del ${day(f.producedAt)}</li>`).join('')}</ul>`)
  }
  const ban = banner(c, meta).map((b) => `<div class="banner">${esc(b)}</div>`).join('')
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#14161b;color:#e8eaed;margin:0;padding:32px;font-size:13px;line-height:1.5}
h1{font-size:22px;margin:0 0 4px}h1 span{color:#f28c28}h2{font-size:16px;border-bottom:1px solid #2b2f38;padding-bottom:4px;margin-top:28px;color:#f28c28}h3{font-size:13px;margin:16px 0 6px}
table{width:100%;border-collapse:collapse;margin:6px 0}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #2b2f38;vertical-align:top}th{color:#9aa0aa;font-weight:500}
.m{color:#9aa0aa;font-size:11px}.banner{border-left:4px solid #f28c28;background:#1d2027;padding:8px 12px;margin:10px 0;font-weight:600}
.b{display:inline-block;border:1px solid #3a3f4a;border-radius:99px;padding:0 7px;font-size:10px}.b-hecho{color:#3fb950}.b-estimacion{color:#d29922}.b-hipotesis{color:#c792ea}.b-bad{color:#e5534b}.b-warn{color:#d29922}
.chart{background:#1d2027;border-radius:8px;padding:8px 12px;margin:8px 0;break-inside:avoid}ul{padding-left:18px}li{margin:3px 0}code{font-size:11px}
@media print{body{padding:0;background:#fff;color:#111}h2{color:#b35900;border-color:#ddd}th,td{border-color:#ddd}th,.m{color:#555}.banner{background:#fff4e5}.chart{background:#f5f5f5}svg text{fill:#222}}
@page{margin:14mm}
</style></head><body><h1>PF <span>REPORTS</span> · ${esc(c.title)}</h1><p class="m">${esc(c.typeLabel)} · versión ${meta.version}${meta.approved ? ` · aprobado por ${esc(meta.approvedBy)} el ${esc(dateEs(meta.approvedAt))}` : ''} · generado el ${esc(dateEs(c.generatedAt))}${c.period ? ` · periodo ${day(c.period.from)} – ${day(c.period.to)}` : ''}</p>${ban}
<p class="m">Base de cada dato: Hecho (registrado por un agente), Estimación (previsión o cálculo aproximado de un agente) o Hipótesis (supuesto por confirmar). PF REPORTS no calcula cifras: las copia de cada agente.</p>
${sec.join('\n')}<p class="m">PF REPORTS · ${esc(c.template.name)} v${c.template.version}. Ningún informe se publica ni se envía sin aprobación humana.</p></body></html>`
}

export function toCsvReport(c, meta) {
  const head = ['seccion', 'proyecto', 'concepto', 'valor', 'unidad', 'base', 'agente', 'fecha', 'nota', 'version', 'aprobado', 'ficticio']
  const rows = []
  const tail = [meta.version, meta.approved ? 'sí' : 'no', c.example ? 'sí' : 'no']
  for (const x of c.summary) rows.push(['resumen', c.project?.name ?? '', x.text, '', '', x.basisLabel, x.sources.join(', '), '', '', ...tail])
  for (const g of c.estado) for (const m of g.sinDato ?? []) for (const l of m.labels) rows.push(['estado', g.project ?? '', l, '', '', '', m.agentName, '', 'sin dato', ...tail])
  for (const g of c.estado) for (const x of g.facts) rows.push(['estado', g.project ?? '', x.label, x.value === null ? '' : x.value, x.unit ?? '', x.basisLabel, x.agentName, String(x.at ?? '').slice(0, 10), x.note ?? '', ...tail])
  for (const s of ['resultados', 'decisiones', 'problemas', 'proximos_pasos']) for (const it of c[s]) rows.push([s, it.project ?? '', it.text, it.severity ?? '', '', it.basis === 'estimacion' ? 'Estimación' : it.basis === 'hipotesis' ? 'Hipótesis' : 'Hecho', it.agentName, String(it.at ?? it.due ?? '').slice(0, 10), it.ownerName ? `responsable: ${it.ownerName}` : '', ...tail])
  for (const g of c.graficos) for (const p of g.points) rows.push(['grafico', g.project ?? '', `${g.title}: ${p.label}`, p.value, g.unit ?? '', g.basis === 'hecho' ? 'Hecho' : 'Estimación', g.agentName, String(g.at ?? '').slice(0, 10), '', ...tail])
  for (const x of c.calidad_datos.contradictions) rows.push(['contradiccion', x.project ?? '', x.label, x.values.map((v) => `${v.agentName}: ${v.display}`).join(' | '), '', '', '', '', '', ...tail])
  for (const x of c.calidad_datos.incomplete) rows.push(['incompleto', '', x.text, '', '', '', x.agent ?? '', '', '', ...tail])
  for (const f of c.fuentes) rows.push(['fuente', '', f.label, f.ref ?? f.url ?? '', '', '', f.agentName, String(f.producedAt ?? '').slice(0, 10), '', ...tail])
  return toCsv(head, rows)
}
