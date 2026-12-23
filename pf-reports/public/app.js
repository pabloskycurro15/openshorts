// Panel de PF REPORTS. Muestra lo que guarda el servidor; desde aquí no se publica ni se envía ningún informe.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfrep-token') || ''
let tab = 'informes'
let status = null
let projects = []
let templates = []
let currentReport = null

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'class') el.className = v
    else if (k === 'value') el.value = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c))
  return el
}
const badge = (code, label) => h('span', { class: `badge b-${code}` }, label ?? code)
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const day = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '')
const empty = (text) => h('p', { class: 'empty' }, text)
const table = (head, rows, cls) => h('table', { class: cls }, h('thead', {}, h('tr', {}, head.map((x) => (x.startsWith?.('#') ? h('th', { class: 'num' }, x.slice(1)) : h('th', {}, x))))), h('tbody', {}, rows))
const demo = (x) => (x ? [' ', badge('demo', 'FICTICIO')] : '')
const fmtValue = (v, unit) => {
  if (v === null || v === undefined || v === '') return 'sin dato'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (typeof v === 'number') {
    if (unit === 'EUR_cents') return `${(v / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    if (unit === 'EUR') return `${v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    if (unit === '%') return `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`
    if (unit === '/100') return `${v}/100`
    return `${v.toLocaleString('es-ES', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`
  }
  return unit === 'fecha' ? day(v) : String(v)
}
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 7000)
}
async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  if (res.status === 401) {
    await askToken()
    return api(path, { method, body, raw })
  }
  if (raw) return res
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error?.message ?? `Error HTTP ${res.status}`)
  return data
}
function askToken() {
  return new Promise((resolve) => {
    const d = $('#token-dialog')
    d.addEventListener('close', () => {
      token = $('#token-input').value.trim()
      sessionStorage.setItem('pfrep-token', token)
      resolve()
    }, { once: true })
    d.showModal()
  })
}
// La clave de la persona responsable nunca se guarda en el navegador.
function askPass(title, extra = null) {
  return new Promise((resolve) => {
    const d = $('#pass-dialog')
    $('#pass-title').textContent = title
    $('#pass-extra').replaceChildren(...(extra ? [extra] : []))
    $('#pass-input').value = ''
    $('#pass-note').value = ''
    d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? { passphrase: $('#pass-input').value, note: $('#pass-note').value.trim() || undefined } : null), { once: true })
    d.showModal()
  })
}
async function download(path, name) {
  try {
    const res = await api(path, { raw: true })
    if (!res.ok) {
      const e = await res.json().catch(() => ({}))
      throw new Error(e.error?.message ?? `Error HTTP ${res.status}`)
    }
    const url = URL.createObjectURL(await res.blob())
    const a = h('a', { href: url, download: name })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  } catch (e) {
    toast(e.message, true)
  }
}
async function guard(fn, ok) {
  try {
    const out = await fn()
    if (ok) toast(typeof ok === 'function' ? ok(out) : ok)
    return out
  } catch (e) {
    toast(e.message, true)
    return null
  }
}

// ---------- gráfico de barras (SVG generado con el DOM; sin librerías) ----------
const NS = 'http://www.w3.org/2000/svg'
const svg = (tag, attrs) => {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}
function chart(g) {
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
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': g.title })
  g.points.forEach((p, i) => {
    const y = 5 + i * rowH
    const w = Math.max(1, Math.abs(p.value) * scale)
    const t1 = svg('text', { x: labelW - 8, y: y + 16, 'text-anchor': 'end', 'font-size': 12 })
    t1.textContent = String(p.label).slice(0, 28)
    const t2 = svg('text', { x: W - 4, y: y + 16, 'text-anchor': 'end', 'font-size': 12 })
    t2.textContent = fmtValue(p.value, g.unit)
    root.append(t1, svg('rect', { x: (p.value < 0 ? zero - w : zero).toFixed(1), y: y + 4, width: w.toFixed(1), height: 16, rx: 3, fill: p.value < 0 ? '#ff6b6b' : '#ff8a1f' }), t2)
  })
  return h('div', { class: 'chart' }, h('h3', {}, g.title, g.project ? ` · ${g.project}` : ''), root, h('div', { class: 'meta' }, `${g.basis === 'hecho' ? 'Hecho' : g.basis === 'estimacion' ? 'Estimación' : 'Hipótesis'} · fuente: ${g.agentName} · ${day(g.at)}`))
}

// ---------- estado y navegación ----------
function setTab(t) {
  tab = t
  for (const b of document.querySelectorAll('nav [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${t}`
  render()
}
for (const b of document.querySelectorAll('nav [data-tab]')) b.addEventListener('click', () => setTab(b.dataset.tab))
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-exp]')
  if (b) {
    const [path, name] = b.dataset.exp.split('|')
    download(path, name)
  }
})

async function refresh() {
  status = await api('/v1/status')
  const pr = await api('/v1/projects')
  projects = pr.items
  templates = (await api('/v1/templates')).items
  const st = status.stats
  $('#cReports').textContent = st.reports
  $('#cProjects').textContent = st.projects
  $('#cResults').textContent = st.results
  $('#demoNotice').hidden = !st.examples
  const a = status.agent
  const chip = $('#agentChip')
  chip.className = `chip ${a.status === 'error' ? 'bad' : ['sincronizando', 'generando'].includes(a.status) ? 'busy' : 'ok'}`
  chip.lastChild.textContent = `${status.agentStatuses[a.status] ?? a.status} · ${a.current_activity}`
  fillSelects()
  render()
}

function fillSelects() {
  const opt = (v, l, sel) => h('option', { value: v, selected: sel || null }, l)
  const keep = (el, build) => {
    const v = el.value
    el.replaceChildren(...build())
    if ([...el.options].some((o) => o.value === v)) el.value = v
  }
  keep($('#nType'), () => Object.entries(status.reportTypes).map(([k, l]) => opt(k, l)))
  keep($('#nProject'), () => [opt('', 'Todos (agencia)'), ...projects.map((p) => opt(p.id, p.name))])
  keep($('#fType'), () => [opt('', 'Todos los tipos'), ...Object.entries(status.reportTypes).map(([k, l]) => opt(k, l))])
  keep($('#fProject'), () => [opt('', 'Todos los proyectos'), ...projects.map((p) => opt(p.id, p.name))])
  keep($('#fStatus'), () => [opt('', 'Todos los estados'), ...Object.entries(status.reportStatuses).map(([k, l]) => opt(k, l))])
  keep($('#rAgent'), () => [opt('', 'Todos los agentes'), ...Object.entries(status.knownAgents).map(([k, l]) => opt(k, l))])
  keep($('#nTpl'), () => templates.filter((t) => t.type === $('#nType').value).map((t) => opt(t.id, `${t.name} (v${t.version})`)))
  if (!$('#nDate').value) $('#nDate').value = status.today
  const type = $('#nType').value
  $('#nDateL').hidden = type === 'proyecto'
  $('#nFromL').hidden = $('#nToL').hidden = type !== 'proyecto'
}
$('#nType').addEventListener('change', fillSelects)
for (const id of ['#fType', '#fProject', '#fStatus', '#fFrom', '#fTo']) $(id).addEventListener('change', () => renderReports())
$('#fQ').addEventListener('input', () => {
  clearTimeout(renderReports.t)
  renderReports.t = setTimeout(renderReports, 300)
})
$('#rAgent').addEventListener('change', () => renderResults())

$('#nGo').addEventListener('click', async () => {
  const type = $('#nType').value
  const body = { type, templateId: $('#nTpl').value || undefined, project: $('#nProject').value || undefined }
  if (type === 'proyecto') {
    if (!body.project) return toast('Elige un proyecto', true)
    if ($('#nFrom').value || $('#nTo').value) Object.assign(body, { from: $('#nFrom').value, to: $('#nTo').value })
  } else body.date = $('#nDate').value || undefined
  const out = await guard(() => api('/v1/reports', { method: 'POST', body }))
  if (!out) return
  toast(out.changed ? `Borrador v${out.report.version} listo: ${out.report.title}` : 'Los datos no han cambiado: se mantiene la versión actual')
  await refresh()
  openReport(out.report.id)
})

function render() {
  if (!status) return
  if (tab === 'informes') renderReports()
  if (tab === 'informe' && currentReport) renderReport()
  if (tab === 'proyectos') renderProjects()
  if (tab === 'resultados') renderResults()
  if (tab === 'plantillas') renderTemplates()
  if (tab === 'ajustes') renderSettings()
}

// ---------- informes ----------
async function renderReports() {
  const st = status.stats
  const k = (v, l, cls) => h('div', { class: 'kpi' }, h('div', { class: `v ${cls ?? ''}` }, String(v)), h('div', { class: 'l' }, l))
  $('#kpis').replaceChildren(k(st.reports, 'Informes'), k(st.pendingApproval, 'Pendientes de aprobación', st.pendingApproval ? 'warn' : ''), k(st.approved, 'Aprobados'), k(st.results, 'Resultados vigentes'), k(st.unassigned, 'Resultados sin proyecto', st.unassigned ? 'warn' : ''), k(st.byAgent.length, 'Agentes con datos'))
  const qs = new URLSearchParams()
  for (const [k2, id] of [['type', '#fType'], ['project', '#fProject'], ['status', '#fStatus'], ['from', '#fFrom'], ['to', '#fTo'], ['q', '#fQ']]) if ($(id).value) qs.set(k2, $(id).value)
  const list = await api(`/v1/reports?${qs}`)
  $('#reportList').replaceChildren(list.items.length ? table(['Informe', 'Tipo', 'Periodo / proyecto', 'Estado', '#Versión', 'Avisos', 'Actualizado'], list.items.map((r) => h('tr', { class: 'clickable', onclick: () => openReport(r.id) },
    h('td', {}, r.title, demo(r.example)), h('td', {}, r.typeLabel), h('td', {}, r.period ? `${day(r.period.from)}${r.period.to !== r.period.from ? ` – ${day(r.period.to)}` : ''}` : '', r.project ? ` ${r.project}` : ''),
    h('td', {}, badge(r.status, r.statusLabel), r.approvedVersion && r.approvedVersion !== r.version ? h('div', { class: 'meta' }, `aprobada la v${r.approvedVersion}`) : ''),
    h('td', { class: 'num' }, `v${r.version}`), h('td', {}, r.counts ? [r.counts.contradictions ? badge('bad', `${r.counts.contradictions} contradicción(es)`) : '', ' ', r.counts.incomplete ? badge('warn', `${r.counts.incomplete} hueco(s)`) : ''] : ''), h('td', {}, fmt(r.updatedAt))))) : empty('Sin informes con estos filtros. Genera uno arriba.'))
}

async function openReport(id, version) {
  currentReport = await api(`/v1/reports/${id}${version ? `?version=${version}` : ''}`)
  $('#repTab').hidden = false
  setTab('informe')
}

async function renderReport() {
  const r = currentReport
  const c = r.content
  const base = `/v1/reports/${r.id}`
  const vq = r.shownVersion !== r.version ? `?version=${r.shownVersion}` : ''
  const fname = (ext) => `${r.type}-${r.shownVersion}${r.approvedShown ? '' : '-borrador'}.${ext}`
  const isCurrent = r.shownVersion === r.version
  const canApprove = isCurrent && ['borrador', 'pendiente_aprobacion', 'rechazado'].includes(r.status)
  const q = c.calidad_datos
  const warnings = q.contradictions.length + q.incomplete.length + q.stale.length
  const act = (label, fn, cls = 'btn') => h('button', { class: cls, onclick: fn }, label)
  $('#repHead').replaceChildren(
    h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, c.title, demo(c.example)), badge(r.status, r.statusLabel)),
    h('p', { class: 'muted small' }, `${r.typeLabel} · versión mostrada ${r.shownVersion} de ${r.version}${r.approvedVersion ? ` · aprobada la v${r.approvedVersion} por ${r.approvedBy} el ${fmt(r.approvedAt)}` : ' · sin aprobar'} · generado el ${fmt(c.generatedAt)} por ${r.generatedBy}`),
    !r.approvedShown ? h('div', { class: 'banner' }, `BORRADOR · la versión ${r.shownVersion} no está aprobada. No se debe enviar ni publicar.`) : '',
    h('div', { class: 'actions' },
      act('Regenerar con datos actuales', async () => {
        const out = await guard(() => api(`${base}/regenerate`, { method: 'POST', body: {} }))
        if (out) {
          toast(out.changed ? `Nueva versión v${out.report.version}: ${out.report.change.summary}` : 'Sin cambios en los datos')
          await refresh()
          openReport(r.id)
        }
      }),
      ['borrador', 'rechazado'].includes(r.status) && isCurrent ? act('Pedir aprobación', async () => {
        if (await guard(() => api(`${base}/request-approval`, { method: 'POST', body: {} }), 'Aprobación pedida: JARVIS verá el aviso')) openReport(r.id)
      }) : '',
      canApprove ? act(`Aprobar v${r.version}`, async () => {
        const ack = h('input', { type: 'checkbox', id: 'ackw' })
        const extra = warnings ? h('div', {}, h('p', { class: 'small' }, `Este informe tiene ${q.contradictions.length} contradicción(es), ${q.incomplete.length} hueco(s) y ${q.stale.length} dato(s) desactualizados (ver «Datos contradictorios o incompletos»).`), h('label', { class: 'check' }, ack, 'Los he revisado y apruebo igualmente esta versión')) : h('p', { class: 'small' }, 'Aprobar no envía nada: deja esta versión disponible para que JARVIS la recoja.')
        const p = await askPass(`Aprobar «${c.title}» (versión ${r.version})`, extra)
        if (!p) return
        if (await guard(() => api(`${base}/approve`, { method: 'POST', body: { ...p, version: r.version, acknowledgeWarnings: warnings ? ack.checked : undefined } }), 'Informe aprobado')) {
          await refresh()
          openReport(r.id)
        }
      }, 'btn primary') : '',
      canApprove ? act('Rechazar', async () => {
        const p = await askPass(`Rechazar «${c.title}»`)
        if (p && await guard(() => api(`${base}/reject`, { method: 'POST', body: p }), 'Informe rechazado')) openReport(r.id)
      }, 'btn btn-danger') : '',
      r.status !== 'archivado' ? act('Archivar', async () => {
        if (await guard(() => api(`${base}/archive`, { method: 'POST', body: {} }), 'Archivado')) openReport(r.id)
      }) : ''),
    h('div', { class: 'actions' }, h('span', { class: 'muted small' }, 'Exportar esta versión:'),
      ...['md', 'json', 'csv', 'html'].map((f) => h('button', { class: 'btn btn-small', 'data-exp': `${base}/export.${f}${vq}|${fname(f)}` }, { md: 'Markdown', json: 'JSON', csv: 'CSV', html: 'HTML' }[f])),
      status.stats.pdf.available ? h('button', { class: 'btn btn-small', 'data-exp': `${base}/export.pdf${vq}|${fname('pdf')}` }, 'PDF') : h('span', { class: 'muted small', title: status.stats.pdf.note }, 'PDF no disponible en este servidor (exporta HTML e imprímelo)')),
  )
  $('#repPreview').replaceChildren(...preview(c))
  const vs = await api(`${base}/versions`)
  $('#repVersions').replaceChildren(h('ul', { class: 'versions' }, vs.items.map((v) => h('li', { class: v.version === r.shownVersion ? 'cur' : '' }, h('b', {}, `v${v.version}`), v.approved ? [' ', badge('aprobado', 'aprobada')] : '', ` · ${fmt(v.createdAt)} · ${v.generatedBy}`, h('div', { class: 'meta' }, v.change.summary), v.version !== r.shownVersion ? h('button', { class: 'btn btn-small', onclick: () => openReport(r.id, v.version) }, 'Ver') : ''))))
  const hs = await api(`${base}/history`)
  $('#repHistory').replaceChildren(h('ul', { class: 'hist' }, hs.items.map((x) => h('li', {}, h('b', {}, x.action.replace(/_/g, ' ')), x.version ? ` v${x.version}` : '', ` · ${x.actor} · ${fmt(x.at)}`, x.detail ? h('div', { class: 'meta' }, x.detail) : ''))))
}

function preview(c) {
  const out = []
  if (c.example) out.push(h('div', { class: 'banner' }, 'FICTICIO · datos de demostración ([DEMO]).'))
  else if (c.mixedExample) out.push(h('div', { class: 'banner' }, 'Mezcla datos ficticios ([DEMO]) y reales.'))
  out.push(h('p', { class: 'meta' }, 'Base de cada dato: Hecho (registrado por un agente), Estimación (previsión o cálculo aproximado de un agente) o Hipótesis. PF REPORTS no calcula cifras: las copia de cada agente.'))
  const itemMeta = (it) => [it.project && it.project, it.severity && `severidad ${it.severity}`, it.ownerName && `responsable: ${it.ownerName}`, it.due && `fecha: ${day(it.due)}`, it.at && `el ${day(it.at)}`, `fuente: ${it.agentName}`].filter(Boolean).join(' · ')
  const items = (list) => (list.length ? h('ul', {}, list.map((it) => h('li', {}, it.severity ? [badge(it.severity, it.severity), ' '] : '', it.text, ' ', h('span', { class: 'meta' }, itemMeta(it))))) : h('p', { class: 'muted small' }, 'Ninguno registrado por los agentes.'))
  for (const s of c.order) {
    out.push(h('h2', {}, c.sectionLabels[s]))
    if (s === 'resumen') out.push(h('ul', {}, c.summary.map((x) => h('li', {}, x.text, ' ', badge(x.basis, x.basisLabel), x.sources.length ? h('span', { class: 'meta' }, ` ${x.sources.join(', ')}`) : ''))))
    else if (s === 'estado') {
      if (!c.estado.length) out.push(h('p', { class: 'muted small' }, 'Sin datos.'))
      for (const g of c.estado) out.push(h('h3', {}, g.project), table(['Dato', 'Valor', 'Base', 'Agente', 'Fecha', 'Nota'], g.facts.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x.display), h('td', {}, badge(x.basis, x.basisLabel)), h('td', {}, x.agentName), h('td', {}, day(x.at)), h('td', { class: 'meta' }, x.note ?? ''))), 'facts'), ...(g.sinDato ?? []).map((m) => h('p', { class: 'meta' }, `Sin dato en ${m.agentName}: ${m.labels.join(', ')}.`)))
    } else if (['resultados', 'decisiones', 'problemas', 'proximos_pasos'].includes(s)) out.push(items(c[s]))
    else if (s === 'tablas') {
      if (!c.tablas.length) out.push(h('p', { class: 'muted small' }, 'Sin tablas.'))
      for (const t of c.tablas) out.push(h('h3', {}, t.title, t.project ? ` · ${t.project}` : ''), table(t.columns, t.rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x))))), h('p', { class: 'meta' }, `Fuente: ${t.agentName}`))
    } else if (s === 'graficos') out.push(...(c.graficos.length ? c.graficos.map(chart) : [h('p', { class: 'muted small' }, 'Sin datos suficientes para gráficos.')]))
    else if (s === 'analisis') {
      if (!c.analisis.length) out.push(h('p', { class: 'muted small' }, 'Sin resultados del agente de Análisis. PF REPORTS no calcula estadísticas por su cuenta.'))
      for (const a of c.analisis) out.push(h('h3', {}, a.title), table(['Dato', 'Valor', 'Base'], a.facts.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x.display), h('td', {}, badge(x.basis, x.basisLabel))))), ...a.series.map(chart))
    } else if (s === 'calidad_datos') {
      const q = c.calidad_datos
      const li = [
        ...q.contradictions.map((x) => h('li', {}, badge('bad', 'Contradicción'), ` ${x.label}${x.project ? ` (${x.project})` : ''}: `, x.values.map((v) => `${v.agentName} dice «${v.display}» (${day(v.at)})`).join('; '))),
        ...q.incomplete.map((x) => h('li', {}, badge('warn', 'Incompleto'), ' ', x.text)),
        ...q.stale.map((x) => h('li', {}, badge('warn', 'Desactualizado'), ' ', x.text)),
        ...q.notes.map((n) => h('li', { class: 'meta' }, n)),
      ]
      out.push(li.length ? h('ul', {}, li) : h('p', { class: 'muted small' }, 'No se han detectado contradicciones ni huecos.'))
    } else if (s === 'fuentes') {
      out.push(table(['Agente', '#Resultados', 'Último dato'], c.agentes.map((a) => h('tr', {}, h('td', {}, a.name), h('td', { class: 'num' }, String(a.results)), h('td', {}, day(a.lastAt))))))
      out.push(h('ul', { class: 'small-list' }, c.fuentes.map((f) => h('li', {}, f.label, f.ref ? ` · ${f.ref}` : '', ` · dato del ${day(f.producedAt)}`, demo(f.example)))))
    }
  }
  return out
}

// ---------- proyectos ----------
async function renderProjects() {
  const un = await api('/v1/results?unassigned=1')
  const pick = (r) => {
    const sel = h('select', { 'aria-label': 'Proyecto' }, h('option', { value: '' }, 'Elegir proyecto…'), projects.map((p) => h('option', { value: p.id }, p.name)))
    return h('span', {}, sel, ' ', h('button', { class: 'btn btn-small', onclick: async () => {
      if (!sel.value) return toast('Elige un proyecto', true)
      if (await guard(() => api(`/v1/results/${r.id}/project`, { method: 'POST', body: { projectId: sel.value } }), 'Asignado')) refresh()
    } }, 'Asignar'))
  }
  $('#unassigned').replaceChildren(un.items.length ? table(['Resultado', 'Agente', 'Nombre que trae', 'Fecha', 'Asignar a'], un.items.map((r) => h('tr', {}, h('td', {}, r.title, demo(r.example)), h('td', {}, r.agentName), h('td', {}, r.projectHint ?? ''), h('td', {}, fmt(r.producedAt)), h('td', { class: 'acts' }, pick(r))))) : empty('Todos los resultados de proyecto están asignados.'))
  $('#projectList').replaceChildren(...(projects.length ? projects.map((p) => {
    const merge = h('select', { 'aria-label': 'Unir con' }, h('option', { value: '' }, 'Unir con…'), projects.filter((x) => x.id !== p.id).map((x) => h('option', { value: x.id }, x.name)))
    return h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, p.name, demo(p.example)),
        h('button', { class: 'btn btn-small', onclick: () => { $('#nType').value = 'proyecto'; fillSelects(); $('#nProject').value = p.id; setTab('informes'); $('#nGo').focus() } }, 'Informe de proyecto'),
        merge, h('button', { class: 'btn btn-small', onclick: async () => {
          if (!merge.value) return toast('Elige con qué proyecto unirlo', true)
          if (!confirm(`¿Unir «${p.name}» con «${merge.selectedOptions[0].textContent}»? Sus resultados pasarán al otro proyecto.`)) return
          if (await guard(() => api(`/v1/projects/${p.id}/merge`, { method: 'POST', body: { into: merge.value } }), 'Proyectos unidos')) refresh()
        } }, 'Unir')),
      h('p', { class: 'muted small' }, `${p.results} resultado(s) · último dato ${fmt(p.lastAt)} · agentes: ${p.agents.map((a) => a.name).join(', ') || 'ninguno'}`),
      h('div', { class: 'aliases' }, 'Cómo se llama en cada agente: ', p.aliases.map((a) => `${a.agentName}: ${a.name ?? a.ref}${a.method !== 'nuevo' && a.method !== 'referencia' ? ` (${a.method.replace(/_/g, ' ')})` : ''}`).join(' · ')))
  }) : [empty('Sin proyectos. Llegan con los resultados de los agentes.')]))
}

// ---------- resultados ----------
async function renderResults() {
  const a = $('#rAgent').value
  const list = await api(`/v1/results${a ? `?agent=${a}` : ''}`)
  $('#resultList').replaceChildren(list.items.length ? table(['Resultado', 'Agente', 'Proyecto', 'Datos', 'Fecha del dato', 'Recibido', 'Fuente'], list.items.map((r) => h('tr', {},
    h('td', {}, r.title, demo(r.example), r.masked ? h('div', { class: 'meta' }, `${r.masked} dato(s) personales ocultos`) : ''), h('td', {}, r.agentName, h('div', { class: 'meta' }, r.origin === 'pull' ? 'leído' : 'enviado')),
    h('td', {}, r.scope === 'global' ? 'agencia' : (projects.find((p) => p.id === r.projectId)?.name ?? h('span', { class: 'b-warn' }, 'sin asignar'))),
    h('td', { class: 'small' }, `${r.facts.length} datos · ${r.items.length} elementos${r.series.length ? ` · ${r.series.length} serie(s)` : ''}`), h('td', {}, fmt(r.producedAt)), h('td', {}, fmt(r.receivedAt)), h('td', { class: 'meta' }, r.sources.map((s) => s.ref ?? s.label).join(' · '))))) : empty('Sin resultados. Lee los agentes en «Conexiones y registro» o carga la demostración.'))
}

// ---------- plantillas ----------
function renderTemplates() {
  $('#templateList').replaceChildren(...templates.map((t) => {
    const title = h('input', { value: t.title, 'aria-label': 'Título' })
    const checks = Object.entries(status.sections).map(([k, l]) => {
      const cb = h('input', { type: 'checkbox', checked: t.sections.includes(k) || null, value: k })
      return h('label', { class: 'check' }, cb, l)
    })
    const charts = h('input', { type: 'checkbox', checked: t.options.charts || null })
    return h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, t.name, ' ', h('span', { class: 'muted small' }, `${t.typeLabel} · v${t.version}${t.builtin ? ' · de serie' : ''} · ${t.updatedBy}`))),
      h('label', {}, 'Título (admite {fecha}, {desde}, {hasta}, {proyecto})', title),
      h('div', { class: 'sections' }, checks),
      h('label', { class: 'check' }, charts, 'Incluir gráficos cuando haya datos suficientes (2 valores o más)'),
      h('p', { class: 'muted small' }, `Agentes esperados (avisa si faltan): ${t.options.expectedAgents.map((a) => status.knownAgents[a] ?? a).join(', ') || 'ninguno'}${t.options.keyFacts.length ? ` · datos clave: ${t.options.keyFacts.join(', ')}` : ''}`),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => {
        const sections = Object.keys(status.sections).filter((k) => checks.find((c) => c.querySelector('input').value === k).querySelector('input').checked)
        if (await guard(() => api(`/v1/templates/${t.id}`, { method: 'PUT', body: { title: title.value, sections, options: { charts: charts.checked } } }), 'Plantilla guardada (nueva versión)')) refresh()
      } }, 'Guardar'), h('button', { class: 'btn', onclick: async () => {
        const name = prompt('Nombre de la nueva plantilla', `${t.name} (copia)`)
        if (name && await guard(() => api('/v1/templates', { method: 'POST', body: { name, type: t.type, title: t.title, sections: t.sections, options: t.options } }), 'Plantilla creada')) refresh()
      } }, 'Duplicar')))
  }))
}

// ---------- conexiones ----------
async function renderSettings(probe = false) {
  const ag = await api(`/v1/agents${probe ? '?probe=1' : ''}`)
  $('#integrations').replaceChildren(table(['Agente', 'Configurado', 'Qué hace PF REPORTS', 'Conexión'], ag.items.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.configured ? 'sí' : 'no'), h('td', { class: 'small' }, i.reads ? 'Lee sus resultados (solo GET)' : i.note ?? 'Puede enviar resultados'), h('td', {}, i.reachable === null ? '—' : i.reachable ? badge('aprobado', 'responde') : badge('rechazado', i.error ?? 'no responde'))))))
  $('#syncRuns').replaceChildren(ag.syncRuns.length ? table(['Agente', 'Cuándo', 'Resultado'], ag.syncRuns.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, fmt(s.at)), h('td', {}, s.ok ? `${s.received} leídos, ${s.new_count} con cambios${s.error ? ` · ${s.error}` : ''}` : h('span', { class: 'b-bad' }, s.error))))) : empty('Aún no se ha leído ningún agente.'))
  $('#pdfInfo').textContent = status.stats.pdf.available ? `Disponible: ${status.stats.pdf.tool}. ${status.stats.pdf.note}` : status.stats.pdf.note
  $('#authInfo').textContent = status.authorizer.configured ? `${status.authorizer.name} (desde ${fmt(status.authorizer.since)}). Solo esta persona aprueba informes, con su clave.` : 'Sin configurar. En el servidor: npm run autorizador. Sin ella no se puede aprobar ningún informe.'
  const logs = await api('/v1/logs')
  $('#logs').textContent = logs.items.map((l) => `${fmt(l.at)} [${l.level}] ${l.message}`).join('\n') || 'Sin registros'
}
$('#probe').addEventListener('click', () => renderSettings(true))
$('#syncNow').addEventListener('click', async () => {
  const out = await guard(() => api('/v1/sync', { method: 'POST', body: {} }))
  if (out) toast(out.agents.map((a) => `${a.name}: ${a.ok ? `${a.received} leídos` : a.skipped ? 'no configurado' : 'error'}`).join(' · '))
  refresh()
})
$('#demoLoad').addEventListener('click', async () => {
  if (await guard(() => api('/v1/demo/load', { method: 'POST', body: {} }), (o) => `${o.loaded} resultados ficticios cargados`)) refresh()
})
$('#demoClear').addEventListener('click', async () => {
  if (!confirm('¿Borrar todos los datos ficticios de demostración (resultados, proyectos e informes [DEMO])?')) return
  if (await guard(() => api('/v1/demo/clear', { method: 'POST', body: {} }), (o) => `Borrados: ${o.results} resultados, ${o.reports} informes, ${o.projects} proyectos`)) refresh()
})

// Estado en directo para el chip de la cabecera.
function stream() {
  if (token) return setInterval(() => api('/v1/status').then((s) => { status = s; const a = s.agent; $('#agentChip').lastChild.textContent = `${s.agentStatuses[a.status] ?? a.status} · ${a.current_activity}` }).catch(() => {}), 15000)
  const es = new EventSource('/v1/status/stream')
  es.addEventListener('status', (e) => {
    const a = JSON.parse(e.data)
    if (status) $('#agentChip').lastChild.textContent = `${status.agentStatuses[a.status] ?? a.status} · ${a.current_activity}`
  })
}

refresh().then(stream).catch((e) => toast(e.message, true))
