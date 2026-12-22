// Panel de control de PF FINANCE. Solo muestra lo que calcula el servidor (en céntimos); no hace cuentas propias.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pffin-token') || ''
let tab = 'resumen'
let status = null
let currentProject = null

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
const ftype = (t) => h('span', { class: `ftype ft-${t}` }, { hecho: 'hecho', estimacion: 'estimación', prevision: 'previsión' }[t] ?? t)
// Formato de céntimos (solo presentación). null = sin datos.
const eurc = (c) => (c === null || c === undefined ? 'sin datos' : `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`)
const money = (c) => h('span', { class: c === null || c === undefined ? 'nd' : c < 0 ? 'neg' : '' }, eurc(c))
const pctTxt = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} %`)
const usd = (micros) => (micros === null || micros === undefined ? 'sin datos' : `${(micros / 1_000_000).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} USD`)
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '—')
const today = () => new Date().toISOString().slice(0, 10)
const empty = (text) => h('p', { class: 'empty' }, text)
const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => (x.startsWith?.('#') ? h('th', { class: 'num' }, x.slice(1)) : h('th', {}, x))))), h('tbody', {}, rows))
const num = (child) => h('td', { class: 'num' }, child)
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 7000)
}
async function api(path, { method = 'GET', body, raw = false, text } = {}) {
  const headers = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(text !== undefined ? { 'content-type': 'text/csv' } : {}) }
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : text })
  if (res.status === 401) {
    await askToken()
    return api(path, { method, body, raw, text })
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
      sessionStorage.setItem('pffin-token', token)
      resolve()
    }, { once: true })
    d.showModal()
  })
}
// Clave de la persona responsable (nunca se guarda en el navegador).
function askPass(title) {
  return new Promise((resolve) => {
    const d = $('#pass-dialog')
    $('#pass-title').textContent = title
    $('#pass-input').value = ''
    $('#pass-note').value = ''
    d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? { passphrase: $('#pass-input').value, note: $('#pass-note').value.trim() || undefined } : null), { once: true })
    d.showModal()
  })
}
function formDialog(title, fields) {
  return new Promise((resolve) => {
    const inputs = fields.map((f) => {
      const el = f.options ? h('select', {}, f.options.map(([v, l]) => h('option', { value: v }, l))) : h('input', { type: f.type ?? 'text' })
      if (f.value !== undefined && f.value !== null) el.value = f.value
      return [f.name, el, f]
    })
    const d = h('dialog', {}, h('form', { method: 'dialog', class: 'stack' }, h('p', {}, h('strong', {}, title)), inputs.map(([, el, f]) => h('label', {}, f.label, el)),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', value: 'ok' }, 'Guardar'), h('button', { class: 'btn', value: 'cancel' }, 'Cancelar'))))
    document.body.append(d)
    d.addEventListener('close', () => {
      const out = d.returnValue === 'ok' ? Object.fromEntries(inputs.map(([n, el]) => [n, el.value])) : null
      d.remove()
      resolve(out)
    }, { once: true })
    d.showModal()
  })
}
function infoDialog(title, ...content) {
  const d = h('dialog', {}, h('form', { method: 'dialog', class: 'stack' }, h('p', {}, h('strong', {}, title)), ...content, h('div', { class: 'row' }, h('button', { class: 'btn' }, 'Cerrar'))))
  document.body.append(d)
  d.addEventListener('close', () => d.remove(), { once: true })
  d.showModal()
}
async function download(path, name) {
  const res = await api(path, { raw: true })
  if (!res.ok) throw new Error(`Error HTTP ${res.status}`)
  const url = URL.createObjectURL(await res.blob())
  const a = h('a', { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
const run = (fn) => async (...args) => {
  try {
    await fn(...args)
  } catch (e) {
    toast(e.message, true)
  }
}
const fillSelect = (sel, entries, keepFirst = true) => {
  const v = sel.value
  const first = keepFirst ? [...sel.options].slice(0, 1) : []
  sel.replaceChildren(...first, ...entries.map(([k, l]) => h('option', { value: k }, l)))
  if ([...sel.options].some((o) => o.value === v)) sel.value = v
}
function meter(p) {
  const fill = h('div')
  fill.style.width = `${Math.min(100, p ?? 0)}%`
  return h('span', {}, h('span', { class: `meter${p > 100 ? ' over' : ''}` }, fill), pctTxt(p))
}
function kpi(label, cents, { sub, sign = false, type } = {}) {
  const cls = cents === null || cents === undefined ? 'nd' : sign ? (cents < 0 ? 'neg' : 'pos') : ''
  return h('div', { class: 'kpi' }, h('div', { class: `v ${cls}` }, eurc(cents)), h('div', { class: 'l' }, label, type ? ' ' : '', type ? ftype(type) : ''), sub ? h('div', { class: 's' }, sub) : '')
}
function chart(rows) {
  const vals = rows.flatMap((r) => [r.cobrado ?? 0, r.pagado ?? 0])
  const max = Math.max(1, ...vals)
  const bar = (v, cls) => {
    if (v === null) return h('div', { class: 'bar none', title: 'sin datos' })
    const b = h('div', { class: `bar ${cls}`, title: eurc(v) })
    b.style.height = `${Math.max(2, (v / max) * 140)}px`
    return b
  }
  return h('div', {}, h('div', { class: 'chart' }, rows.map((r) => h('div', { class: 'm' }, h('span', { class: `res ${r.resultCash === null ? 'nd' : r.resultCash < 0 ? 'neg' : 'pos'}` }, r.resultCash === null ? '—' : eurc(r.resultCash).replace(',00', '')), h('div', { class: 'pair' }, bar(r.cobrado, 'in'), bar(r.pagado, 'out')), h('span', { class: 'lbl' }, r.month.slice(2))))),
    h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'in' }), 'Cobrado'), h('span', {}, h('i', { class: 'out' }), 'Pagado'), h('span', {}, 'Encima: resultado en caja')))
}

function setTab(name) {
  tab = name
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-selected', String(b.dataset.tab === name))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${name}`
  refresh()
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => setTab(b.dataset.tab))

async function loadStatus() {
  status = await api('/v1/status')
  const ev = status.agent
  $('#agentChip').replaceChildren(h('span', { class: `dot ${ev.status}` }), h('span', {}, `${status.agentStatuses[ev.status] ?? ev.status} · ${ev.current_activity}`))
  if (!$('#bgCat').options.length) fillSelect($('#bgCat'), Object.entries(status.categories.gasto), false)
  syncMovementForm()
}
function syncMovementForm() {
  if (!status) return
  const k = $('#mvKind').value
  const prevS = $('#mvStatus').value
  fillSelect($('#mvStatus'), Object.entries(status.statuses[k]), false)
  if ([...$('#mvStatus').options].some((o) => o.value === prevS)) $('#mvStatus').value = prevS
  const prevC = $('#mvCat').value
  fillSelect($('#mvCat'), Object.entries(status.categories[k]), false)
  if ([...$('#mvCat').options].some((o) => o.value === prevC)) $('#mvCat').value = prevC
  if (!$('#mvDate').value) $('#mvDate').value = today()
}
$('#mvKind').addEventListener('change', syncMovementForm)
$('#mvEst').addEventListener('change', () => {
  $('#mvBasis').disabled = !$('#mvEst').checked
  if ($('#mvEst').checked) $('#mvStatus').value = 'previsto'
})
async function projectOptions() {
  const ps = (await api('/v1/projects')).items
  for (const sel of [$('#mvProject'), $('#fProject'), $('#rpProject')]) fillSelect(sel, ps.map((p) => [p.id, p.name]), true)
  // fProject tiene dos opciones fijas
  if (![...$('#fProject').options].some((o) => o.value === 'none')) $('#fProject').insertBefore(h('option', { value: 'none' }, 'Sin proyecto'), $('#fProject').options[1] ?? null)
  return ps
}

// ---------- Resumen ----------
async function renderSummary() {
  const s = await api('/v1/summary')
  const t = s.total
  const c = s.current
  $('#cAlerts').textContent = s.alerts.length + s.counts.duplicates
  $('#cReports').textContent = s.counts.reportsPending
  $('#kpisFacts').replaceChildren(
    kpi('Ingresos cobrados', t.income.cobrado, { sub: `Este mes: ${eurc(c.income.cobrado)}` }),
    kpi('Gastos pagados', t.expense.pagado, { sub: `Este mes: ${eurc(c.expense.pagado)}` }),
    kpi('Resultado en caja', t.resultCash, { sign: true, sub: `Margen ${pctTxt(t.marginCashPct)} · este mes ${eurc(c.resultCash)}` }),
    kpi('IA pagada este mes', s.aiMonth.iaPagada, { sub: 'Facturas reales de proveedores de IA' }),
  )
  $('#kpisForecast').replaceChildren(
    kpi('Facturado pendiente de cobro', t.pendingCollection, { type: 'prevision' }),
    kpi('Ingresos previstos', t.income.previsto, { type: 'prevision' }),
    kpi('Gastos previstos', t.expense.previsto, { type: 'prevision' }),
    kpi('Gastos estimados', t.expense.estimado, { type: 'estimacion' }),
    h('div', { class: 'kpi' }, h('div', { class: `v ${s.aiMonth.usdMicros ? '' : 'nd'}` }, s.aiMonth.usdMicros ? usd(s.aiMonth.usdMicros) : 'sin datos'), h('div', { class: 'l' }, 'IA estimada este mes ', ftype('estimacion')), h('div', { class: 's' }, s.rateConfigured ? `≈ ${eurc(s.aiMonth.eurCents)} con el tipo de cambio configurado` : 'Sin tipo de cambio: no se suma en euros')),
    kpi('Resultado previsto', t.resultForecast, { sign: true, type: 'estimacion', sub: `Margen previsto ${pctTxt(t.marginForecastPct)}` }),
  )
  $('#chart').replaceChildren(chart(s.monthly))
  $('#alertsMini').replaceChildren(...(s.alerts.length ? s.alerts.slice(0, 8).map(alertLi) : [h('li', { class: 'muted' }, 'Sin avisos.')]), s.counts.duplicates ? h('li', {}, h('span', { class: 'sev sev-media' }, 'media'), `${s.counts.duplicates} posible(s) duplicado(s) por revisar`) : '')
  const ps = (await api('/v1/projects?status=abierto')).items
  $('#projectsMini').replaceChildren(ps.length ? projectTable(ps, true) : empty('Sin proyectos abiertos.'))
  const ms = (await api('/v1/movements?voided=0')).items.slice(0, 8)
  $('#movementsMini').replaceChildren(ms.length ? table(['Fecha', 'Concepto', 'Estado', '#Importe'], ms.map((m) => h('tr', {}, h('td', {}, dmy(m.date)), h('td', {}, m.concept, m.example ? ' ' : '', m.example ? badge('demo', 'FICTICIO') : ''), h('td', {}, badge(m.status, m.statusLabel)), num(h('span', { class: m.kind === 'gasto' ? 'neg' : 'pos' }, `${m.kind === 'gasto' ? '−' : '+'}${eurc(m.amountCents)}`))))) : empty('Sin movimientos. Registra uno o carga los datos ficticios.'))
  $('#demoNotice').hidden = !ms.some((m) => m.example) && !ps.some((p) => p.example)
}
const alertLi = (a) => h('li', {}, h('span', { class: `sev sev-${a.severity}` }, a.severity), h('span', {}, a.text))

// ---------- Movimientos ----------
async function renderMovements() {
  await projectOptions()
  const p = new URLSearchParams()
  if ($('#fQ').value) p.set('q', $('#fQ').value)
  if ($('#fKind').value) p.set('kind', $('#fKind').value)
  if ($('#fStatus').value) p.set('status', $('#fStatus').value)
  if ($('#fProject').value) p.set('project', $('#fProject').value)
  if ($('#fMonth').value) {
    p.set('from', $('#fMonth').value)
    p.set('to', $('#fMonth').value)
  }
  if (!$('#fVoided').checked) p.set('voided', '0')
  const items = (await api(`/v1/movements?${p}`)).items
  $('#movements').replaceChildren(items.length ? movementTable(items) : empty('Sin movimientos con estos filtros.'))
}
function movementTable(items) {
  return table(['Fecha', 'Tipo', 'Estado', 'Concepto', 'Contraparte', 'Categoría', '#Base', '#IVA', '#Total', 'Mes', ''], items.map((m) => h('tr', { class: m.voided ? 'voided' : '' },
    h('td', {}, dmy(m.date), m.dueDate ? h('div', { class: 'muted small' }, `vence ${dmy(m.dueDate)}`) : '', m.paidDate ? h('div', { class: 'muted small' }, `${m.kind === 'ingreso' ? 'cobrado' : 'pagado'} ${dmy(m.paidDate)}`) : ''),
    h('td', {}, badge(m.kind, m.kindLabel)),
    h('td', {}, badge(m.status, m.statusLabel), m.estimate ? h('div', {}, badge('estimado', 'estimado')) : '', m.voided ? h('div', {}, badge('anulado', 'anulado')) : ''),
    h('td', {}, m.concept, m.invoiceRef ? h('div', { class: 'muted small' }, `Factura ${m.invoiceRef}`) : '', m.estimate ? h('div', { class: 'muted small' }, `Base: ${m.estimateBasis}`) : '', m.voided ? h('div', { class: 'muted small' }, `Anulado: ${m.voidReason}`) : '', m.example ? badge('demo', 'FICTICIO') : ''),
    h('td', {}, m.counterparty ?? '—'),
    h('td', { class: 'small' }, m.categoryLabel),
    num(money(m.amountCents)), num(m.vatPct === null ? '—' : `${m.vatPct} %`), num(m.totalCents === null ? '—' : eurc(m.totalCents)),
    h('td', { class: 'small' }, m.month),
    h('td', { class: 'acts' }, m.voided ? h('button', { class: 'btn btn-small', onclick: run(() => showHistory(m.id)) }, 'Historial') : movementActions(m)),
  )))
}
function movementActions(m) {
  const next = m.kind === 'ingreso' ? { previsto: ['facturado', 'Facturar'], facturado: ['cobrado', 'Cobrado'] }[m.status] : { previsto: ['pagado', 'Pagado'] }[m.status]
  return [
    next && !m.estimate ? h('button', { class: 'btn btn-small', onclick: run(() => advance(m, next[0])) }, next[1]) : '',
    h('button', { class: 'btn btn-small', onclick: run(() => editMovement(m)) }, 'Editar'),
    h('button', { class: 'btn btn-small', onclick: run(() => repeat(m)) }, 'Repetir mes sig.'),
    h('button', { class: 'btn btn-small', onclick: run(() => showHistory(m.id)) }, 'Historial'),
    h('button', { class: 'btn btn-small btn-danger', onclick: run(() => voidMovement(m)) }, 'Anular'),
  ]
}
async function advance(m, status) {
  const fields = [{ name: 'date', label: status === 'facturado' ? 'Fecha de factura' : 'Fecha de cobro/pago', type: 'date', value: today() }]
  if (status === 'facturado') fields.push({ name: 'invoiceRef', label: 'Nº de factura', value: m.invoiceRef ?? '' }, { name: 'dueDate', label: 'Vencimiento', type: 'date', value: m.dueDate ?? '' })
  const f = await formDialog(`${m.concept}: marcar como ${status}`, fields)
  if (!f) return
  const body = { status, version: m.version }
  if (status === 'facturado') Object.assign(body, { date: f.date, invoiceRef: f.invoiceRef || null, dueDate: f.dueDate || null })
  else body.paidDate = f.date
  await api(`/v1/movements/${m.id}`, { method: 'PATCH', body })
  toast(`Marcado como ${status}`)
  refresh()
}
async function editMovement(m) {
  const f = await formDialog(`Editar: ${m.concept}`, [
    { name: 'amount', label: 'Importe (base)', value: (m.amountCents / 100).toFixed(2).replace('.', ',') },
    { name: 'concept', label: 'Concepto', value: m.concept },
    { name: 'counterparty', label: 'Contraparte', value: m.counterparty ?? '' },
    { name: 'date', label: 'Fecha', type: 'date', value: m.date },
    { name: 'dueDate', label: 'Vencimiento', type: 'date', value: m.dueDate ?? '' },
    { name: 'projectId', label: 'Proyecto', options: [['', '— sin proyecto —'], ...[...$('#mvProject').options].slice(1).map((o) => [o.value, o.textContent])], value: m.projectId ?? '' },
    { name: 'reason', label: 'Motivo del cambio (obligatorio si cambia el importe)' },
  ])
  if (!f) return
  await api(`/v1/movements/${m.id}`, { method: 'PATCH', body: { ...f, counterparty: f.counterparty || null, dueDate: f.dueDate || null, projectId: f.projectId || null, reason: f.reason || undefined, version: m.version } })
  toast('Movimiento actualizado (queda en el historial)')
  refresh()
}
async function repeat(m) {
  const r = await api(`/v1/movements/${m.id}/repeat`, { method: 'POST', body: {} })
  toast(`Copiado como previsto para ${r.month}`)
  refresh()
}
async function voidMovement(m) {
  const f = await formDialog(`Anular «${m.concept}» (${eurc(m.amountCents)})`, [{ name: 'reason', label: 'Motivo (obligatorio)' }])
  if (!f) return
  await api(`/v1/movements/${m.id}/void`, { method: 'POST', body: { reason: f.reason } })
  toast('Anulado: deja de contar, pero queda en el historial')
  refresh()
}
async function showHistory(id) {
  const m = await api(`/v1/movements/${id}`)
  infoDialog(`Historial · ${m.concept}`, h('ul', { class: 'alert-list' }, m.history.map((c) => h('li', {}, h('div', {}, h('strong', {}, c.action), ` · ${fmt(c.at)} · ${c.actor}${c.reason ? ` · motivo: ${c.reason}` : ''}`, c.diff?.length ? h('ul', { class: 'diff' }, c.diff.map((d) => h('li', {}, `${d.field}: ${fmtVal(d.field, d.from)} → ${fmtVal(d.field, d.to)}`))) : '')))))
}
const fmtVal = (f, v) => (v === null || v === undefined ? '—' : f === 'amountCents' ? eurc(v) : String(v))
$('#mvCreate').addEventListener('click', run(async () => {
  const body = { kind: $('#mvKind').value, status: $('#mvStatus').value, amount: $('#mvAmount').value, vatPct: $('#mvVat').value === '' ? null : Number($('#mvVat').value), date: $('#mvDate').value, dueDate: $('#mvDue').value || null, paidDate: $('#mvPaid').value || null, concept: $('#mvConcept').value, counterparty: $('#mvCp').value || null, category: $('#mvCat').value, invoiceRef: $('#mvInv').value || null, projectId: $('#mvProject').value || null, estimate: $('#mvEst').checked, estimateBasis: $('#mvBasis').value || null }
  const m = await api('/v1/movements', { method: 'POST', body })
  for (const id of ['#mvAmount', '#mvConcept', '#mvInv', '#mvBasis', '#mvDue', '#mvPaid']) $(id).value = ''
  toast(m.possibleDuplicates.length ? `Registrado. ⚠ Posible duplicado: ${m.possibleDuplicates[0].reason}. Revísalo en «Avisos y duplicados».` : `Registrado: ${m.concept} · ${eurc(m.amountCents)}`, m.possibleDuplicates.length > 0)
  refresh()
}))
for (const id of ['#fKind', '#fStatus', '#fProject', '#fMonth', '#fVoided']) $(id).addEventListener('change', () => refresh())
$('#fQ').addEventListener('input', () => {
  clearTimeout(renderMovements.t)
  renderMovements.t = setTimeout(refresh, 300)
})
$('#csvImport').addEventListener('click', run(async () => {
  const f = $('#csvFile').files[0]
  if (!f) throw new Error('Elige un archivo CSV')
  const r = await api('/v1/movements/csv', { method: 'POST', text: await f.text() })
  toast(`${r.created} creados · ${r.skippedExact} repetidos omitidos · ${r.errors.length} con errores${r.errors.length ? ` (línea ${r.errors[0].line}: ${r.errors[0].message})` : ''}`, r.errors.length > 0)
  refresh()
}))

// ---------- Proyectos ----------
function projectTable(ps, mini = false) {
  const head = mini ? ['Proyecto', '#Cobrado', '#Pagado', '#Caja', 'Presupuesto de coste'] : ['Proyecto', 'Estado', '#Venta', '#Cobrado', '#Facturado', '#Pagado', '#Previsto/estim.', '#Caja', '#Margen', '#Previsión', 'Coste usado']
  return table(head, ps.map((p) => {
    const t = p.totals
    const b = p.budget
    const name = h('td', {}, h('strong', {}, p.name), p.example ? ' ' : '', p.example ? badge('demo', 'FICTICIO') : '', p.clientName ? h('div', { class: 'muted small' }, p.clientName) : '')
    const used = !b.budgetCost ? h('span', { class: 'muted small' }, 'sin presupuesto') : b.costUsedPct === null ? h('span', { class: 'muted small' }, 'sin gastos pagados') : meter(b.costUsedPct)
    const open = () => {
      currentProject = p.id
      $('#prjTab').hidden = false
      setTab('proyecto')
    }
    if (mini) return h('tr', { class: 'clickable', onclick: open }, name, num(money(t.income.cobrado)), num(money(t.expense.pagado)), num(money(t.resultCash)), h('td', {}, used))
    const fc = (t.expense.previsto ?? 0) + (t.expense.estimado ?? 0) + (t.expense.iaEstimada ?? 0)
    return h('tr', { class: 'clickable', onclick: open }, name, h('td', {}, badge(p.status, p.statusLabel)), num(money(p.budgetIncomeCents)), num(money(t.income.cobrado)), num(money(t.income.facturado)), num(money(t.expense.pagado)), num(t.expense.previsto === null && t.expense.estimado === null && t.expense.iaEstimada === null ? money(null) : money(fc)), num(money(t.resultCash)), num(pctTxt(t.marginCashPct)), num(money(t.resultForecast)), h('td', {}, used))
  }))
}
async function renderProjects() {
  const ps = (await api('/v1/projects')).items
  const cl = (await api('/v1/clients')).items
  fillSelect($('#pjClient'), cl.map((c) => [c.id, c.name]))
  $('#projects').replaceChildren(ps.length ? projectTable(ps) : empty('Sin proyectos.'))
}
$('#pjCreate').addEventListener('click', run(async () => {
  await api('/v1/projects', { method: 'POST', body: { name: $('#pjName').value, clientId: $('#pjClient').value || null, budgetIncome: $('#pjIncome').value || null, budgetCost: $('#pjCost').value || null, startDate: $('#pjStart').value || undefined } })
  for (const id of ['#pjName', '#pjIncome', '#pjCost']) $(id).value = ''
  toast('Proyecto creado')
  refresh()
}))
$('#pjImport').addEventListener('click', run(async () => {
  const r = await api('/v1/projects/import-pm', { method: 'POST', body: {} })
  toast(`PF PROJECT MANAGER: ${r.created} nuevos, ${r.updated} actualizados`)
  refresh()
}))
async function renderProject() {
  if (!currentProject) return setTab('proyectos')
  const p = await api(`/v1/projects/${currentProject}`)
  const t = p.totals
  const b = p.budget
  $('#project').replaceChildren(
    h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, p.name, ' ', badge(p.status, p.statusLabel), p.example ? ' ' : '', p.example ? badge('demo', 'FICTICIO') : ''),
      h('button', { class: 'btn', onclick: run(() => editProject(p)) }, 'Editar / presupuesto'),
      h('button', { class: 'btn', onclick: run(async () => {
        const r = await api('/v1/reports', { method: 'POST', body: { projectId: p.id } })
        toast('Informe del proyecto generado: pendiente de revisión')
        setTab('informes')
        showReport(r.id)
      }) }, 'Generar informe')),
    h('p', { class: 'muted small' }, `Cliente: ${p.client?.name ?? '—'} · Origen: ${p.source}${p.startDate ? ` · Inicio ${dmy(p.startDate)}` : ''}${p.notes ? ` · ${p.notes}` : ''}`),
    h('div', { class: 'kpis' }, kpi('Cobrado', t.income.cobrado, { type: 'hecho' }), kpi('Pagado', t.expense.pagado, { type: 'hecho' }), kpi('Resultado en caja', t.resultCash, { sign: true, sub: `Margen ${pctTxt(t.marginCashPct)}` }), kpi('Facturado pendiente', t.income.facturado, { type: 'prevision' }), kpi('Resultado previsto', t.resultForecast, { sign: true, type: 'estimacion', sub: `Margen previsto ${pctTxt(t.marginForecastPct)}` })),
    h('h2', {}, 'Presupuesto frente a real'),
    table(['Concepto', '#Presupuesto', '#Real (pagado)', '#Con previsiones', 'Uso', '#Desviación'], [
      h('tr', {}, h('td', {}, 'Coste'), num(money(b.budgetCost)), num(money(b.realCost)), num(money(b.forecastCost)), h('td', {}, !b.budgetCost ? 'sin presupuesto' : b.costUsedPct === null ? 'sin gastos pagados' : meter(b.costUsedPct)), num(money(b.costDeviation))),
      h('tr', {}, h('td', {}, 'Venta (facturado)'), num(money(b.budgetIncome)), num(money(b.invoiced)), num('—'), h('td', {}, '—'), num(b.toInvoice === null ? '—' : h('span', {}, `por facturar ${eurc(b.toInvoice)}`))),
    ]),
    p.pmRef ? h('p', { class: 'muted small' }, `Referencia de PF PROJECT MANAGER (no se suma): coste estimado ${p.pmRef.estimatedCostEur ?? '—'} €, coste real ${p.pmRef.actualCostEur ?? '—'} €.`) : '',
    p.alerts.length ? h('ul', { class: 'alert-list' }, p.alerts.map(alertLi)) : ''),
    h('div', { class: 'card' }, h('h2', {}, 'Movimientos del proyecto'), p.movements.length ? movementTable(p.movements) : empty('Sin movimientos.')),
    h('div', { class: 'card' }, h('h2', {}, 'Consumo de modelos asignado ', ftype('estimacion')), p.aiUsage.length ? table(['Fecha', 'Agente', 'Modelo', '#Llamadas', '#Coste USD'], p.aiUsage.map((a) => h('tr', {}, h('td', {}, dmy(a.date)), h('td', {}, a.agent), h('td', {}, a.model), num(a.calls ?? '—'), num(usd(a.micros))))) : empty('Sin consumos asignados.')),
    h('div', { class: 'card' }, h('h2', {}, 'Historial del proyecto'), historyList(p.history)),
  )
}
const historyList = (items) => (items.length ? h('ul', { class: 'alert-list' }, items.map((c) => h('li', {}, h('div', {}, h('strong', {}, `${c.entity} · ${c.action}`), ` · ${fmt(c.at)} · ${c.actor}${c.reason ? ` · motivo: ${c.reason}` : ''}`, c.diff?.length ? h('ul', { class: 'diff' }, c.diff.map((d) => h('li', {}, `${d.field}: ${fmtVal(d.field.endsWith('Cents') ? 'amountCents' : d.field, d.from)} → ${fmtVal(d.field.endsWith('Cents') ? 'amountCents' : d.field, d.to)}`))) : '')))) : empty('Sin cambios.'))
async function editProject(p) {
  const f = await formDialog(`Editar: ${p.name}`, [
    { name: 'status', label: 'Estado', options: Object.entries(status.projectStatuses), value: p.status },
    { name: 'budgetIncome', label: 'Presupuesto de venta', value: p.budgetIncomeCents === null ? '' : (p.budgetIncomeCents / 100).toFixed(2).replace('.', ',') },
    { name: 'budgetCost', label: 'Presupuesto de coste', value: p.budgetCostCents === null ? '' : (p.budgetCostCents / 100).toFixed(2).replace('.', ',') },
    { name: 'reason', label: 'Motivo (obligatorio si cambia un presupuesto)' },
  ])
  if (!f) return
  const body = { status: f.status, reason: f.reason || undefined }
  const cur = (c) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','))
  if (f.budgetIncome !== cur(p.budgetIncomeCents)) body.budgetIncome = f.budgetIncome || null
  if (f.budgetCost !== cur(p.budgetCostCents)) body.budgetCost = f.budgetCost || null
  await api(`/v1/projects/${p.id}`, { method: 'PATCH', body })
  toast('Proyecto actualizado')
  refresh()
}

// ---------- Clientes ----------
async function renderClients() {
  const cl = (await api('/v1/clients')).items
  $('#clients').replaceChildren(cl.length ? table(['Cliente', 'Sector', 'Municipio', 'Origen', '#Cobrado', '#Pendiente de cobro', '#Caja'], cl.map((c) => h('tr', {}, h('td', {}, c.name, c.example ? ' ' : '', c.example ? badge('demo', 'FICTICIO') : ''), h('td', {}, c.sector ?? '—'), h('td', {}, c.location ?? '—'), h('td', { class: 'small' }, c.source), num(money(c.cobrado)), num(money(c.pendiente)), num(money(c.resultCash)))))
    : empty('Sin clientes.'))
}
$('#clCreate').addEventListener('click', run(async () => {
  await api('/v1/clients', { method: 'POST', body: { name: $('#clName').value, sector: $('#clSector').value || null, location: $('#clLocation').value || null } })
  for (const id of ['#clName', '#clSector', '#clLocation']) $(id).value = ''
  toast('Cliente creado')
  refresh()
}))
$('#clImport').addEventListener('click', run(async () => {
  const r = await api('/v1/clients/import-commerce', { method: 'POST', body: {} })
  toast(`PF COMMERCE: ${r.created} clientes nuevos`)
  refresh()
}))

// ---------- Presupuestos ----------
async function renderBudgets() {
  if (!$('#bgMonth').value) $('#bgMonth').value = today().slice(0, 7)
  const b = await api('/v1/budgets')
  $('#budgetCats').replaceChildren(b.categories.length ? table(['Mes', 'Categoría', '#Presupuesto', '#Pagado', '#Previsto', '#Con previsiones', 'Uso', '#Desviación', ''], b.categories.map((x) => h('tr', {}, h('td', {}, x.month), h('td', {}, x.label, x.example ? ' ' : '', x.example ? badge('demo', 'FICTICIO') : ''), num(eurc(x.amountCents)), num(money(x.paid)), num(money(x.pending)), num(money(x.forecast)), h('td', {}, x.usedPct === null ? h('span', { class: 'muted small' }, 'sin pagos') : meter(x.usedPct)), num(x.deviation === null ? '—' : h('span', { class: x.deviation > 0 ? 'neg' : 'pos' }, eurc(x.deviation))),
    h('td', {}, h('button', { class: 'btn btn-small btn-danger', onclick: run(async () => {
      await api(`/v1/budgets/${x.id}`, { method: 'DELETE' })
      refresh()
    }) }, 'Quitar'))))) : empty('Sin presupuestos por categoría.'))
  $('#budgetProjects').replaceChildren(b.projects.length ? table(['Proyecto', '#Presupuesto de coste', '#Pagado', '#Con previsiones', 'Uso', '#Desviación', '#Presupuesto de venta', '#Facturado', '#Por facturar'], b.projects.map((x) => h('tr', {}, h('td', {}, x.name, x.example ? ' ' : '', x.example ? badge('demo', 'FICTICIO') : ''), num(money(x.budgetCost)), num(money(x.realCost)), num(money(x.forecastCost)), h('td', {}, !x.budgetCost ? '—' : x.costUsedPct === null ? h('span', { class: 'muted small' }, 'sin gastos pagados') : meter(x.costUsedPct)), num(x.costDeviation === null ? '—' : h('span', { class: x.costDeviation > 0 ? 'neg' : 'pos' }, eurc(x.costDeviation))), num(money(x.budgetIncome)), num(money(x.invoiced)), num(money(x.toInvoice))))) : empty('Ningún proyecto tiene presupuesto.'))
}
$('#bgSave').addEventListener('click', run(async () => {
  await api('/v1/budgets', { method: 'POST', body: { category: $('#bgCat').value, month: $('#bgMonth').value, amount: $('#bgAmount').value } })
  $('#bgAmount').value = ''
  toast('Presupuesto guardado')
  refresh()
}))

// ---------- IA y herramientas ----------
async function renderAi() {
  const mo = $('#aiMonth').value
  const s = await api(`/v1/ai-costs${mo ? `?month=${mo}` : ''}`)
  $('#aiRate').textContent = s.rate ? `Tipo de cambio USD→EUR: ${String(s.rate.usdEur).replace('.', ',')} (${s.rate.source}). ${s.note}` : `Sin tipo de cambio USD→EUR (USD_EUR_RATE): las estimaciones se muestran solo en USD y no se suman en euros. ${s.note}`
  $('#aiEst').replaceChildren(s.estimates.length ? table(['Mes', 'Proveedor', '#USD', '#EUR', 'Estado'], s.estimates.map((e) => h('tr', {}, h('td', {}, e.month), h('td', {}, e.provider), num(usd(e.micros)), num(money(e.eurCents)), h('td', { class: 'small' }, e.superseded ? 'Sustituida por factura real: no se suma' : 'Se suma como estimación')))) : empty('Sin consumos registrados.'),
    h('p', { class: 'small' }, `Total estimado vigente: ${usd(s.estimatedUsdMicros)} · sustituido por facturas: ${usd(s.supersededUsdMicros)}`))
  const rc = s.realByCategory
  $('#aiReal').replaceChildren(table(['Categoría', '#Pagado', '#Previsto'], Object.entries(rc).map(([k, v]) => h('tr', {}, h('td', {}, status.categories.gasto[k]), num(money(v.pagado)), num(money(v.previsto))))),
    h('h2', {}, 'Por proveedor (pagado)'), s.realByProvider.length ? table(['Proveedor', 'Categoría', '#Pagos', '#Importe'], s.realByProvider.map((p) => h('tr', {}, h('td', {}, p.provider), h('td', { class: 'small' }, status.categories.gasto[p.category]), num(p.count), num(eurc(p.cents))))) : empty('Sin pagos de IA, herramientas ni hosting.'))
  $('#aiAgents').replaceChildren(s.byAgent.length ? table(['Mes', 'Agente', 'Modelo', 'Proveedor', '#Llamadas', '#USD (estimación)'], s.byAgent.map((r) => h('tr', {}, h('td', {}, r.month), h('td', {}, r.agent), h('td', {}, r.model), h('td', {}, r.provider), num(r.calls ?? '—'), num(usd(r.micros))))) : empty('Sin consumos. Configura MODEL_USAGE_SOURCES o envía consumos a POST /v1/ai-usage.'))
}
$('#aiMonth').addEventListener('change', () => refresh())
$('#aiSync').addEventListener('click', run(async () => {
  const r = await api('/v1/ai-usage/sync', { method: 'POST', body: {} })
  toast(`Consumo leído: ${r.created} registros nuevos (${r.sources.filter((x) => x.ok).length}/${r.sources.length} agentes)`)
  refresh()
}))

// ---------- Evolución ----------
async function renderMonthly() {
  const p = new URLSearchParams()
  if ($('#evFrom').value) p.set('from', $('#evFrom').value)
  if ($('#evTo').value) p.set('to', $('#evTo').value)
  const m = await api(`/v1/monthly?${p}`)
  if (!$('#evFrom').value) $('#evFrom').value = m.from
  if (!$('#evTo').value) $('#evTo').value = m.to
  $('#chartBig').replaceChildren(chart(m.rows))
  $('#monthly').replaceChildren(table(['Mes', '#Cobrado', '#Facturado pend.', '#Ingreso previsto', '#Pagado', '#Gasto previsto', '#Estimado', '#Caja', '#IA pagada', '#IA estimada'], m.rows.map((r) => h('tr', {}, h('td', {}, r.month), num(money(r.cobrado)), num(money(r.facturado)), num(money(r.ingresoPrevisto)), num(money(r.pagado)), num(money(r.gastoPrevisto)), num(money(r.estimado)), num(money(r.resultCash)), num(money(r.iaPagada)), num(r.iaEstimadaUsdMicros === null ? h('span', { class: 'nd' }, 'sin datos') : `${usd(r.iaEstimadaUsdMicros)}${r.iaEstimadaEur !== null ? ` ≈ ${eurc(r.iaEstimadaEur)}` : ''}`)))))
}
for (const id of ['#evFrom', '#evTo']) $(id).addEventListener('change', () => refresh())

// ---------- Avisos y duplicados ----------
async function renderReview() {
  const [al, dups] = await Promise.all([api('/v1/alerts'), api('/v1/duplicates')])
  $('#cAlerts').textContent = al.items.length + dups.items.length
  $('#alerts').replaceChildren(...(al.items.length ? al.items.map(alertLi) : [h('li', { class: 'muted' }, 'Sin avisos.')]))
  const mv = (m) => h('div', { class: 'mv' }, h('strong', {}, m.concept), h('div', { class: 'small' }, `${dmy(m.date)} · ${m.counterparty ?? '—'} · ${m.statusLabel} · ${eurc(m.amountCents)}`), h('div', { class: 'small muted' }, `Registrado por ${m.createdBy} (${m.source})`), h('button', { class: 'btn btn-small btn-danger', onclick: run(() => voidMovement(m)) }, 'Anular este'))
  $('#dups').replaceChildren(...(dups.items.length ? dups.items.map((d) => h('div', { class: 'dup' }, mv(d.movementA), mv(d.movementB), h('div', {}, h('p', { class: 'small' }, d.reason), h('button', { class: 'btn btn-small', onclick: run(async () => {
    const f = await formDialog('No es un duplicado', [{ name: 'reason', label: 'Motivo (p. ej. dos cuotas distintas)' }])
    if (!f) return
    await api('/v1/duplicates/dismiss', { method: 'POST', body: { pair: d.key, reason: f.reason } })
    toast('Marcado como «no es duplicado»')
    refresh()
  }) }, 'No es duplicado')))) : [empty('Sin posibles duplicados.')]))
}

// ---------- Informes ----------
async function renderReports() {
  await projectOptions()
  const rs = (await api('/v1/reports')).items
  $('#cReports').textContent = rs.filter((r) => r.status === 'pendiente_revision').length
  $('#reports').replaceChildren(rs.length ? table(['Fecha', 'Ámbito', 'Periodo', 'Estado', '#Caja', 'Avisos', 'Revisión', ''], rs.map((r) => h('tr', {}, h('td', {}, fmt(r.createdAt)), h('td', {}, r.projectName ?? 'General', r.example ? ' ' : '', r.example ? badge('demo', 'FICTICIO') : ''), h('td', {}, r.period ?? 'todo'), h('td', {}, badge(r.status, r.statusLabel)), num(money(r.resultCash)), h('td', {}, r.alerts), h('td', { class: 'small' }, r.reviewedBy ? `${r.reviewedBy} · ${fmt(r.reviewedAt)}${r.reviewNote ? ` · ${r.reviewNote}` : ''}` : '—'),
    h('td', { class: 'acts' }, h('button', { class: 'btn btn-small', onclick: run(() => showReport(r.id)) }, 'Ver'), h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/reports/${r.id}.txt`, `informe-${r.id.slice(4, 12)}.txt`)) }, 'Texto'))))) : empty('Sin informes.'))
}
async function showReport(id) {
  const r = await api(`/v1/reports/${id}`)
  const txt = await (await api(`/v1/reports/${id}.txt`, { raw: true })).text()
  const box = $('#reportView')
  box.hidden = false
  box.replaceChildren(h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'Informe ', badge(r.status, r.statusLabel), ' ', h('span', { class: 'mono muted' }, `SHA-256 ${r.hash.slice(0, 16)}… ${r.intact ? '✓ íntegro' : '✗ alterado'}`)),
    r.status === 'pendiente_revision' ? [h('button', { class: 'btn primary', onclick: run(() => review(r, true)) }, 'Marcar como revisado'), h('button', { class: 'btn btn-danger', onclick: run(() => review(r, false)) }, 'Rechazar')] : ''),
  h('pre', { class: 'report' }, txt))
  box.scrollIntoView({ behavior: 'smooth' })
}
async function review(r, approve) {
  const p = await askPass(approve ? 'Revisión humana del informe: confirma con tu clave' : 'Rechazar el informe: indica en la nota qué hay que corregir')
  if (!p) return
  await api(`/v1/reports/${r.id}/review`, { method: 'POST', body: { ...p, approve } })
  toast(approve ? 'Informe revisado' : 'Informe rechazado')
  await refresh()
  showReport(r.id)
}
$('#rpCreate').addEventListener('click', run(async () => {
  const r = await api('/v1/reports', { method: 'POST', body: { period: $('#rpPeriod').value.trim() || null, projectId: $('#rpProject').value || null } })
  toast('Informe generado: pendiente de revisión humana')
  await refresh()
  showReport(r.id)
}))

// ---------- Cierres e integraciones ----------
async function renderSettings(probe = false) {
  const [closed, ch, logs] = await Promise.all([api('/v1/months/closed'), api('/v1/changes'), api('/v1/logs')])
  if (probe) status = await api('/v1/status?probe=1')
  if (!$('#cmMonth').value) {
    const [y, m] = today().split('-').map(Number)
    $('#cmMonth').value = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
  }
  $('#closed').replaceChildren(closed.items.length ? table(['Mes', 'Cerrado por', 'Fecha', ''], closed.items.map((c) => h('tr', {}, h('td', {}, c.month), h('td', {}, c.by), h('td', {}, fmt(c.at)), h('td', {}, h('button', { class: 'btn btn-small', onclick: run(async () => {
    const p = await askPass(`Reabrir ${c.month}: escribe el motivo en la nota`)
    if (!p) return
    await api('/v1/months/reopen', { method: 'POST', body: { month: c.month, passphrase: p.passphrase, reason: p.note } })
    toast(`${c.month} reabierto`)
    refresh()
  }) }, 'Reabrir'))))) : h('p', { class: 'muted small' }, 'Ningún mes cerrado.'))
  $('#integrations').replaceChildren(table(['Integración', 'Configurada', 'Conexión', 'Uso'], status.integrations.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.configured ? 'sí' : 'no'), h('td', {}, i.reachable === undefined ? '—' : i.reachable ? 'OK' : 'no responde'), h('td', { class: 'small muted' }, i.note)))),
    h('p', { class: 'muted small' }, `Persona responsable: ${status.authorizer.configured ? status.authorizer.name : 'sin configurar (npm run autorizador en el servidor)'} · Tipo de cambio USD→EUR: ${status.config.usdEurRate ?? 'sin configurar'}`))
  $('#changes').replaceChildren(historyList(ch.items.slice(0, 60)))
  $('#logs').textContent = logs.items.map((l) => `${l.at} ${l.level.toUpperCase()} ${l.message}`).join('\n') || 'Sin registros.'
}
$('#probe').addEventListener('click', run(() => renderSettings(true)))
$('#cmClose').addEventListener('click', run(async () => {
  const mo = $('#cmMonth').value
  const p = await askPass(`Cerrar ${mo}: sus movimientos ya no se podrán cambiar sin reabrirlo`)
  if (!p) return
  await api('/v1/months/close', { method: 'POST', body: { month: mo, passphrase: p.passphrase } })
  toast(`${mo} cerrado`)
  refresh()
}))

$('#demoBtn').addEventListener('click', run(async () => {
  const r = await api('/v1/demo/load', { method: 'POST' })
  toast(r.loaded ? 'Datos FICTICIOS [DEMO] cargados' : r.note)
  refresh()
}))
for (const b of document.querySelectorAll('[data-exp]')) b.addEventListener('click', run(() => {
  const [path, name] = b.dataset.exp.split('|')
  return download(path, name.replace(/(\.\w+)$/, `-${today()}$1`))
}))

async function refresh() {
  try {
    await loadStatus()
    if (tab === 'resumen') await renderSummary()
    else if (tab === 'movimientos') await renderMovements()
    else if (tab === 'proyectos') await renderProjects()
    else if (tab === 'proyecto') await renderProject()
    else if (tab === 'clientes') await renderClients()
    else if (tab === 'presupuestos') await renderBudgets()
    else if (tab === 'ia') await renderAi()
    else if (tab === 'evolucion') await renderMonthly()
    else if (tab === 'revision') await renderReview()
    else if (tab === 'informes') await renderReports()
    else if (tab === 'ajustes') await renderSettings()
  } catch (e) {
    toast(e.message, true)
  }
}
refresh()
setInterval(() => {
  if (!document.querySelector('dialog[open]') && ['resumen', 'revision'].includes(tab)) refresh()
}, 20000)
