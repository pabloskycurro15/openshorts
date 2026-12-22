// Panel de PF CLIENT SUPPORT. Muestra lo que guarda el servidor; ninguna respuesta se envía desde aquí.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfcs-token') || ''
let tab = 'resumen'
let status = null
let currentTicket = null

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
const hrs = (v) => (v === null || v === undefined ? 'sin datos' : v < 48 ? `${String(v).replace('.', ',')} h` : `${String(Math.round((v / 24) * 10) / 10).replace('.', ',')} días`)
const empty = (text) => h('p', { class: 'empty' }, text)
const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => (x.startsWith?.('#') ? h('th', { class: 'num' }, x.slice(1)) : h('th', {}, x))))), h('tbody', {}, rows))
const demo = (x) => (x ? [' ', badge('demo', 'FICTICIO')] : '')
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
      sessionStorage.setItem('pfcs-token', token)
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
function formDialog(title, fields) {
  return new Promise((resolve) => {
    const inputs = fields.map((f) => {
      const el = f.options ? h('select', {}, f.options.map(([v, l]) => h('option', { value: v }, l))) : f.area ? h('textarea', { rows: 4 }) : h('input', { type: f.type ?? 'text' })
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
const fillSelect = (sel, entries, keep = 1) => {
  const v = sel.value
  sel.replaceChildren(...[...sel.options].slice(0, keep), ...entries.map(([k, l]) => h('option', { value: k }, l)))
  if ([...sel.options].some((o) => o.value === v)) sel.value = v
}
const kpi = (label, value, { sub, cls = '' } = {}) => h('div', { class: 'kpi' }, h('div', { class: `v ${value === null || value === undefined ? 'nd' : cls}` }, value ?? 'sin datos'), h('div', { class: 'l' }, label), sub ? h('div', { class: 's' }, sub) : '')
function bars(map, labels, cls = '') {
  const max = Math.max(1, ...Object.values(map))
  return Object.entries(map).map(([k, n]) => {
    const fill = h('div', { class: cls ? `${cls}-${k}` : '' })
    fill.style.width = `${(n / max) * 100}%`
    return h('div', { class: 'hbar' }, h('span', {}, labels[k]), h('div', { class: 'track' }, fill), h('span', { class: 'num' }, n))
  })
}
function openTicket(id) {
  currentTicket = id
  $('#tktTab').hidden = false
  setTab('consulta')
}

function setTab(name) {
  tab = name
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-selected', String(b.dataset.tab === name))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${name}`
  refresh()
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => setTab(b.dataset.tab))

async function loadStatus(probe = false) {
  status = await api(`/v1/status${probe ? '?probe=1' : ''}`)
  const ev = status.agent
  $('#agentChip').replaceChildren(h('span', { class: `dot ${ev.status}` }), h('span', {}, `${status.agentStatuses[ev.status] ?? ev.status} · ${ev.current_activity}`))
  if ($('#tkChannel').options.length === 0) {
    fillSelect($('#tkChannel'), Object.entries(status.channels), 0)
    fillSelect($('#tkCategory'), Object.entries(status.categories))
    fillSelect($('#tkPriority'), Object.entries(status.priorities))
    fillSelect($('#fPriority'), Object.entries(status.priorities))
    fillSelect($('#fCategory'), Object.entries(status.categories))
    fillSelect($('#fStatus'), Object.entries(status.statuses), 2)
    fillSelect($('#pjAgent'), Object.entries(status.assignableAgents).map(([k, a]) => [k, `${a.name}${a.exists ? '' : ' (aún no existe)'}`]), 0)
  }
}
async function clientOptions() {
  const cl = (await api('/v1/clients')).items
  for (const sel of [$('#tkClient'), $('#fClient'), $('#pjClient')]) fillSelect(sel, cl.map((c) => [c.id, c.name]))
  return cl
}

// ---------- Resumen ----------
async function renderSummary() {
  const [s, txt, sug, open] = await Promise.all([api('/v1/stats'), (await api('/v1/summary.txt', { raw: true })).text(), api('/v1/doc-suggestions'), api('/v1/tickets?open=1')])
  $('#cOpen').textContent = s.open
  $('#cDrafts').textContent = s.drafts.pendingApproval + s.drafts.toSend
  $('#kpis').replaceChildren(
    kpi('Consultas abiertas', s.total ? s.open : null, { sub: `${s.resolved} resueltas · ${s.clients} clientes` }),
    kpi('Urgentes y altas', s.total ? s.openByPriority.urgente + s.openByPriority.alta : null, { cls: s.openByPriority.urgente ? 'bad' : 'warn', sub: `${s.openByPriority.urgente} urgente(s)` }),
    kpi('Pendientes de tu aprobación', s.drafts.pendingApproval, { cls: s.drafts.pendingApproval ? 'warn' : '', sub: `${s.drafts.toSend} aprobadas sin enviar` }),
    kpi('Sin responsable', s.total ? s.unassigned : null, { sub: `${s.missingInfo} con datos que faltan` }),
    kpi('1.ª respuesta (mediana)', s.times.all.firstResponseMedianH === null ? null : hrs(s.times.all.firstResponseMedianH), { sub: `media ${hrs(s.times.all.firstResponseAvgH)}` }),
    kpi('Resolución (mediana)', s.times.all.resolutionMedianH === null ? null : hrs(s.times.all.resolutionMedianH), { sub: `media ${hrs(s.times.all.resolutionAvgH)}` }),
  )
  $('#prioBars').replaceChildren(...bars(s.openByPriority, status.priorities, 'p'))
  $('#statusBars').replaceChildren(...bars(Object.fromEntries(Object.entries(s.openByStatus).filter(([k]) => k !== 'resuelta')), status.statuses))
  $('#times').replaceChildren(table(['Prioridad', '#Casos', '#1.ª respuesta (mediana)', '#Resolución (mediana)'], Object.entries(s.times.byPriority).map(([p, t]) => h('tr', {}, h('td', {}, badge(p, status.priorities[p])), h('td', { class: 'num' }, t.count), h('td', { class: 'num' }, hrs(t.firstResponseMedianH)), h('td', { class: 'num' }, hrs(t.resolutionMedianH))))))
  $('#timesNote').textContent = s.targetsConfigured ? `Objetivos internos configurados · ${s.overTarget} consulta(s) fuera de objetivo. No se comunican al cliente.` : 'Sin objetivos internos de respuesta (TARGET_HOURS_*). Solo se miden tiempos reales.'
  const top = open.items.filter((t) => ['urgente', 'alta'].includes(t.priority))
  $('#topTickets').replaceChildren(top.length ? ticketTable(top, true) : empty('Ninguna urgente ni alta abierta.'))
  $('#suggestions').replaceChildren(sug.items.length ? h('ul', { class: 'hist' }, sug.items.map((x) => h('li', {}, h('b', {}, `${x.tickets} consultas · ${x.clients} cliente(s)`), ` · ${x.keywords.join(', ')}`, h('div', {}, x.suggestion)))) : empty('Ningún tema se repite lo suficiente (3 o más consultas parecidas en 90 días).'))
  $('#summaryText').textContent = txt
  $('#demoNotice').hidden = !open.items.some((t) => t.example)
}
$('#sumCopy').addEventListener('click', run(async () => {
  await navigator.clipboard.writeText($('#summaryText').textContent)
  toast('Resumen copiado')
}))

// ---------- Consultas ----------
function ticketTable(items, mini = false) {
  const head = mini ? ['Prioridad', 'Cliente', 'Asunto', 'Estado', '#Antigüedad'] : ['Prioridad', 'Cliente / proyecto', 'Asunto', 'Categoría', 'Estado', 'Responsable', 'Falta', '#Antigüedad', 'Borr.']
  return table(head, items.map((t) => {
    const subj = h('td', {}, t.subject, t.similarTo ? [' ', badge('repetida', 'repetida')] : '', t.overTarget ? [' ', badge('objetivo', 'fuera de objetivo')] : '', demo(t.example))
    if (mini) return h('tr', { class: 'clickable', onclick: () => openTicket(t.id) }, h('td', {}, badge(t.priority, t.priorityLabel)), h('td', {}, t.clientName), subj, h('td', {}, badge(t.status, t.statusLabel)), h('td', { class: 'num' }, hrs(t.ageHours)))
    return h('tr', { class: 'clickable', onclick: () => openTicket(t.id) }, h('td', {}, badge(t.priority, t.priorityLabel)), h('td', {}, t.clientName, t.projectName ? h('div', { class: 'muted small' }, t.projectName) : ''), subj,
      h('td', { class: 'small' }, t.categoryLabel), h('td', {}, badge(t.status, t.statusLabel)), h('td', { class: 'small' }, t.assigneeLabel ?? h('span', { class: 'muted' }, 'sin asignar')),
      h('td', { class: 'small' }, t.missing.length ? `${t.missing.length} dato(s)` : '—'), h('td', { class: 'num' }, t.status === 'resuelta' ? `resuelta en ${hrs(t.resolutionHours)}` : hrs(t.ageHours)), h('td', { class: 'num' }, t.pendingDrafts || ''))
  }))
}
async function renderTickets() {
  await clientOptions()
  const p = new URLSearchParams()
  const st = $('#fStatus').value
  if (!st) p.set('open', '1')
  else if (st !== 'all') p.set('status', st)
  for (const [id, k] of [['#fClient', 'client'], ['#fPriority', 'priority'], ['#fCategory', 'category'], ['#fQ', 'q']]) if ($(id).value) p.set(k, $(id).value)
  const items = (await api(`/v1/tickets?${p}`)).items
  $('#tickets').replaceChildren(items.length ? ticketTable(items) : empty('Sin consultas con estos filtros.'))
}
for (const id of ['#fClient', '#fStatus', '#fPriority', '#fCategory']) $(id).addEventListener('change', () => refresh())
$('#fQ').addEventListener('input', () => {
  clearTimeout(renderTickets.t)
  renderTickets.t = setTimeout(refresh, 300)
})
$('#tkClient').addEventListener('change', run(async () => {
  const c = $('#tkClient').value
  fillSelect($('#tkProject'), c ? (await api(`/v1/projects?client=${c}`)).items.map((p) => [p.id, p.name]) : [])
}))
$('#tkCreate').addEventListener('click', run(async () => {
  const t = await api('/v1/tickets', { method: 'POST', body: { clientId: $('#tkClient').value, projectId: $('#tkProject').value || null, channel: $('#tkChannel').value, subject: $('#tkSubject').value, message: $('#tkMessage').value, category: $('#tkCategory').value || undefined, priority: $('#tkPriority').value || undefined } })
  $('#tkSubject').value = ''
  $('#tkMessage').value = ''
  toast(`Registrada: ${t.categoryLabel} · ${t.priorityLabel}${t.maskedData ? ` · ${t.maskedData} dato(s) personal(es) ocultos` : ''}${t.similarTo ? ' · parecida a otra consulta reciente' : ''}`)
  openTicket(t.id)
}))

// ---------- Detalle de una consulta ----------
async function renderTicket() {
  if (!currentTicket) return setTab('consultas')
  const t = await api(`/v1/tickets/${currentTicket}`)
  const projects = (await api(`/v1/projects?client=${t.clientId}`)).items
  const box = $('#ticket')
  box.replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, t.subject, ' ', badge(t.priority, t.priorityLabel), ' ', badge(t.status, t.statusLabel), demo(t.example)),
        h('button', { class: 'btn primary', onclick: run(() => prepare(t, false)) }, 'Preparar borrador'),
        status.models.budget.useModels ? h('button', { class: 'btn', onclick: run(() => prepare(t, true)) }, 'Borrador con IA') : ''),
      h('p', { class: 'muted small' }, `${t.client.name}${t.project ? ` · ${t.project.name}` : ''} · ${t.channelLabel} · registrada ${fmt(t.createdAt)} · ${t.status === 'resuelta' ? `resuelta en ${hrs(t.resolutionHours)}` : `abierta hace ${hrs(t.ageHours)}`}${t.firstResponseAt ? ` · 1.ª respuesta en ${hrs(t.firstResponseHours)}` : ''}${t.maskedData ? ` · ${t.maskedData} dato(s) personal(es) ocultos` : ''}`),
      h('div', { class: 'row' },
        h('label', {}, 'Categoría', sel(status.categories, t.category, (v) => patch(t, { category: v }))),
        h('label', {}, 'Prioridad', sel(status.priorities, t.priority, (v) => patch(t, { priority: v }))),
        h('label', {}, 'Proyecto', sel(Object.fromEntries([['', '— sin proyecto —'], ...projects.map((p) => [p.id, p.name])]), t.projectId ?? '', (v) => patch(t, { projectId: v || null }))),
        h('label', {}, 'Estado', sel(status.statuses, t.status, (v) => changeStatus(t, v))),
        h('label', {}, 'Responsable', h('span', {}, t.assigneeLabel ?? 'sin asignar', ' ', h('button', { class: 'btn btn-small', onclick: run(() => assign(t)) }, 'Asignar'))),
      ),
      t.categoryAuto !== t.category || t.priorityAuto !== t.priority ? h('p', { class: 'muted small' }, `Clasificación automática: ${status.categories[t.categoryAuto]} · ${status.priorities[t.priorityAuto]} (ajustada a mano)`) : '',
      t.similarTo ? h('div', { class: 'notice' }, 'Consulta repetida: se parece a otra reciente de este mismo cliente. ', h('button', { class: 'btn btn-small', onclick: () => openTicket(t.similarTo) }, 'Ver la otra')) : ''),
    h('div', { class: 'cols' },
      h('div', {},
        h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'Conversación'), h('button', { class: 'btn btn-small', onclick: run(() => clientReply(t)) }, 'Añadir respuesta del cliente')),
          h('div', { class: 'thread' }, t.messages.map((m) => h('div', { class: `msg ${m.direction}` }, h('div', { class: 'meta' }, m.direction === 'entrada' ? `Cliente · ${fmt(m.at)}` : `Enviado por ${m.actor} · ${fmt(m.at)}`), m.body)))),
        h('div', { class: 'card' }, h('h2', {}, 'Borradores de respuesta'), t.drafts.filter((d) => !['sustituida', 'descartada'].includes(d.status)).length ? t.drafts.filter((d) => !['sustituida', 'descartada'].includes(d.status)).map((d) => draftBox(d, t)) : empty('Sin borradores. Pulsa «Preparar borrador».'))),
      h('div', {},
        h('div', { class: 'card' }, h('h2', {}, 'Información que falta'), t.missing.length ? h('ul', { class: 'missing' }, t.missing.map((m) => h('li', {}, m.question))) : h('p', { class: 'muted small' }, 'Nada detectado.')),
        h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'Confirmado por el responsable'), h('button', { class: 'btn btn-small', onclick: run(() => addUpdate(t)) }, 'Añadir')),
          t.updates.length ? h('ul', { class: 'hist' }, t.updates.map((u) => h('li', {}, h('b', {}, u.author), ` · ${fmt(u.at)} · ${u.shareable ? 'se puede comunicar' : 'interno'}`, h('div', {}, u.text)))) : h('p', { class: 'muted small' }, 'Nada confirmado. Sin esto, los borradores no incluyen soluciones ni plazos.')),
        h('div', { class: 'card' }, h('h2', {}, 'Documentación autorizada aplicable'), t.docMatches.length ? h('ul', { class: 'hist' }, t.docMatches.map((m) => h('li', {}, h('b', {}, m.title), ` · ${m.scope}`, h('div', {}, `«${m.excerpt}»`)))) : h('p', { class: 'muted small' }, 'Ningún documento autorizado de este cliente o general encaja.')),
        h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'Historial'), h('button', { class: 'btn btn-small', onclick: run(() => addNote(t)) }, 'Nota interna')),
          h('ul', { class: 'hist' }, t.history.map((x) => h('li', {}, h('b', {}, x.action.replaceAll('_', ' ')), ` · ${fmt(x.at)} · ${x.actor}`, x.detail ? h('div', {}, x.detail.startsWith('{') ? JSON.parse(x.detail).text : x.detail) : '')))),
      ),
    ),
  )
}
function sel(map, value, onchange) {
  const s = h('select', { onchange: run((e) => onchange(e.target.value)) }, Object.entries(map).map(([k, l]) => h('option', { value: k }, l)))
  s.value = value
  return s
}
async function patch(t, body) {
  await api(`/v1/tickets/${t.id}`, { method: 'PATCH', body: { ...body, version: t.version } })
  toast('Consulta actualizada')
  refresh()
}
async function changeStatus(t, v) {
  const body = { status: v, version: t.version }
  if (v === 'resuelta') {
    const f = await formDialog('Resolver la consulta', [{ name: 'resolution', label: '¿Cómo se resolvió? (queda en el historial)', area: true }])
    if (!f) return refresh()
    body.resolution = f.resolution
  } else if (t.status === 'resuelta') {
    const f = await formDialog('Reabrir la consulta', [{ name: 'reason', label: 'Motivo' }])
    if (!f) return refresh()
    body.reason = f.reason
  }
  await api(`/v1/tickets/${t.id}/status`, { method: 'POST', body })
  toast(`Estado: ${status.statuses[v]}`)
  refresh()
}
async function assign(t) {
  const f = await formDialog('Asignar responsable', [
    { name: 'assigneeType', label: 'Tipo', options: [['agente', 'Agente'], ['persona', 'Persona']], value: t.assigneeType ?? 'agente' },
    { name: 'agent', label: 'Agente (si es agente)', options: Object.entries(status.assignableAgents).map(([k, a]) => [k, `${a.name}${a.exists ? '' : ' (aún no existe)'}`]), value: t.assigneeType === 'agente' ? t.assignee : 'pf-project-manager' },
    { name: 'person', label: 'Persona (nombre o rol, si es persona)', value: t.assigneeType === 'persona' ? t.assignee : '' },
    { name: 'note', label: 'Nota (opcional)' },
  ])
  if (!f) return
  await api(`/v1/tickets/${t.id}/assign`, { method: 'POST', body: { assigneeType: f.assigneeType, assignee: f.assigneeType === 'agente' ? f.agent : f.person, note: f.note || undefined } })
  toast('Asignada')
  refresh()
}
async function clientReply(t) {
  const f = await formDialog('Respuesta del cliente', [{ name: 'message', label: 'Mensaje (los datos personales se ocultan)', area: true }])
  if (!f) return
  await api(`/v1/tickets/${t.id}/messages`, { method: 'POST', body: f })
  toast('Añadida')
  refresh()
}
async function addUpdate(t) {
  const f = await formDialog('Lo que confirma el responsable', [{ name: 'author', label: 'Quién lo confirma', value: t.assigneeLabel ?? '' }, { name: 'text', label: 'Hecho comprobado (solución, causa o plazo confirmado)', area: true }, { name: 'shareable', label: '¿Se puede comunicar al cliente?', options: [['1', 'Sí'], ['0', 'No, es interno']] }])
  if (!f) return
  await api(`/v1/tickets/${t.id}/updates`, { method: 'POST', body: { author: f.author, text: f.text, shareable: f.shareable === '1' } })
  toast('Guardado en el historial')
  refresh()
}
async function addNote(t) {
  const f = await formDialog('Nota interna', [{ name: 'note', label: 'Nota (no se envía al cliente)', area: true }])
  if (!f) return
  await api(`/v1/tickets/${t.id}/notes`, { method: 'POST', body: f })
  refresh()
}
async function prepare(t, useModel) {
  const d = await api(`/v1/tickets/${t.id}/draft`, { method: 'POST', body: { useModel } })
  toast(d.notes?.length ? d.notes[0] : `Borrador preparado (${d.generator})`, Boolean(d.notes?.length))
  refresh()
}
function draftBox(d, t) {
  const ta = h('textarea', {}, d.body)
  const editable = ['borrador', 'pendiente_aprobacion', 'aprobada', 'rechazada'].includes(d.status)
  if (!editable) ta.setAttribute('readonly', '')
  return h('div', { class: 'draft' },
    h('div', { class: 'toolbar' }, h('strong', { class: 'grow' }, `v${d.version} · ${d.generator === 'plantilla' ? 'plantilla' : `IA: ${d.generator}`} `, badge(d.status, d.statusLabel), d.intact === false ? [' ', badge('rechazada', 'texto alterado')] : ''),
      d.approvedBy ? h('span', { class: 'muted small' }, `Aprobada por ${d.approvedBy} · ${fmt(d.approvedAt)}`) : '', d.sentBy ? h('span', { class: 'muted small' }, ` · enviada por ${d.sentBy} · ${fmt(d.sentAt)}`) : ''),
    d.warnings.length ? h('ul', { class: 'warn-list' }, d.warnings.map((w) => h('li', {}, `${w.label}${w.text ? `: «${w.text}»` : ''}`))) : '',
    d.decisionNote ? h('div', { class: 'notice bad' }, `Nota de la revisión: ${d.decisionNote}`) : '',
    d.quality ? h('p', { class: 'small' }, `PF QUALITY: ${d.quality.status === 'completada' ? `${d.quality.decision}${d.quality.score !== null ? ` (${d.quality.score})` : ''}${d.quality.issues?.length ? ` · ${d.quality.issues.map((i) => i.description).join(' · ')}` : ''}` : 'en revisión'}`) : '',
    d.emailSubject ? h('p', { class: 'small' }, h('strong', {}, 'Asunto del correo: '), d.emailSubject, d.writer?.notes?.length ? h('span', { class: 'muted' }, ` · ${d.writer.notes.join(' · ')}`) : '') : '',
    ta,
    d.sources.length ? h('ul', { class: 'src-list' }, d.sources.map((s) => h('li', {}, s.type === 'documento' ? `Documento autorizado: ${s.title} (v${s.version})` : `Confirmado por ${s.author}`))) : h('p', { class: 'muted small' }, 'Sin fuentes: solo acuse de recibo y preguntas.'),
    h('div', { class: 'row mt' },
      editable ? h('button', { class: 'btn', onclick: run(async () => {
        if (ta.value === d.body) return toast('Sin cambios')
        await api(`/v1/drafts/${d.id}`, { method: 'PATCH', body: { body: ta.value, version: d.version } })
        toast(d.status === 'aprobada' ? 'Guardado: la aprobación anterior queda anulada' : 'Guardado como nueva versión')
        refresh()
      }) }, 'Guardar cambios') : '',
      d.status === 'borrador' ? h('button', { class: 'btn', onclick: run(async () => {
        await api(`/v1/drafts/${d.id}/request-approval`, { method: 'POST', body: {} })
        toast('Pendiente de aprobación')
        refresh()
      }) }, 'Pedir aprobación') : '',
      ['borrador', 'pendiente_aprobacion'].includes(d.status) ? h('button', { class: 'btn primary', onclick: run(() => approve(d)) }, 'Aprobar con clave') : '',
      ['borrador', 'pendiente_aprobacion'].includes(d.status) && status.integrations.find((i) => i.id === 'pf-quality')?.configured ? h('button', { class: 'btn', onclick: run(async () => {
        await api(`/v1/drafts/${d.id}/quality`, { method: 'POST', body: {} })
        toast('Enviado a PF QUALITY')
        refresh()
      }) }, 'Revisar con PF QUALITY') : '',
      ['borrador', 'pendiente_aprobacion', 'rechazada'].includes(d.status) && status.integrations.find((i) => i.id === 'pf-email-writer')?.configured ? h('button', { class: 'btn', onclick: run(async () => {
        const r = await api(`/v1/drafts/${d.id}/writer`, { method: 'POST', body: {} })
        toast(`PF EMAIL WRITER preparó el correo «${r.emailSubject}». Revísalo antes de aprobar.`)
        refresh()
      }) }, 'Dar forma de correo (PF EMAIL WRITER)') : '',
      ['borrador', 'pendiente_aprobacion', 'aprobada'].includes(d.status) ? h('button', { class: 'btn btn-danger', onclick: run(async () => {
        const p = await askPass('Rechazar el borrador: escribe en la nota qué hay que corregir')
        if (!p) return
        await api(`/v1/drafts/${d.id}/reject`, { method: 'POST', body: p })
        toast('Rechazado')
        refresh()
      }) }, 'Rechazar') : '',
      d.status === 'aprobada' ? [h('button', { class: 'btn', onclick: run(async () => {
        await navigator.clipboard.writeText(d.emailSubject ? `Asunto: ${d.emailSubject}\n\n${d.body}` : d.body)
        toast('Texto copiado: envíalo tú desde tu correo o canal')
      }) }, 'Copiar texto'), h('button', { class: 'btn primary', onclick: run(() => markSent(d, t)) }, 'Ya la he enviado')] : '',
      !['enviada', 'descartada'].includes(d.status) ? h('button', { class: 'btn btn-small', onclick: run(async () => {
        await api(`/v1/drafts/${d.id}/discard`, { method: 'POST', body: {} })
        refresh()
      }) }, 'Descartar') : '',
    ))
}
async function approve(d) {
  const blocking = d.warnings.filter((w) => w.blocking)
  const extra = blocking.length ? h('div', { class: 'notice bad' }, `Avisos: ${blocking.map((w) => `${w.label}${w.text ? ` «${w.text}»` : ''}`).join(' · ')}`, h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'confirmCommit' }), ' Confirmo que asumo estos compromisos (no están en la documentación ni confirmados)')) : null
  const p = await askPass('Aprobar la respuesta. Aprobar NO la envía: la envías tú después.', extra)
  if (!p) return
  await api(`/v1/drafts/${d.id}/approve`, { method: 'POST', body: { passphrase: p.passphrase, note: p.note, hash: d.hash, confirmCommitments: Boolean(document.querySelector('#confirmCommit')?.checked) } })
  toast('Aprobada. Envíala tú y después pulsa «Ya la he enviado».')
  refresh()
}
async function markSent(d, t) {
  const f = await formDialog('Registrar el envío (lo has enviado tú)', [{ name: 'sentBy', label: 'Quién la envió' }, { name: 'channel', label: 'Por dónde', value: t?.channelLabel ?? '' }])
  if (!f) return
  await api(`/v1/drafts/${d.id}/sent`, { method: 'POST', body: f })
  toast('Envío registrado')
  refresh()
}

// ---------- Borradores ----------
async function renderDrafts() {
  const [pend, out, all] = await Promise.all([api('/v1/drafts?status=pendiente_aprobacion'), api('/v1/outbox'), api('/v1/drafts')])
  $('#cDrafts').textContent = pend.items.length + out.items.length
  const row = (d, acts) => h('tr', {}, h('td', {}, badge(d.priority ?? 'media', d.priority ?? '')), h('td', {}, d.clientName), h('td', { class: 'clickable', onclick: () => openTicket(d.ticketId) }, d.subject, demo(d.example)), h('td', {}, `v${d.version}`), h('td', {}, d.warnings?.length ? h('span', { class: 'b-rechazada' }, `${d.warnings.length} aviso(s)`) : '—'), h('td', {}, fmt(d.updatedAt)), h('td', { class: 'acts' }, acts))
  $('#pendingDrafts').replaceChildren(pend.items.length ? table(['Prioridad', 'Cliente', 'Asunto', 'Versión', 'Avisos', 'Actualizado', ''], pend.items.map((d) => row(d, [h('button', { class: 'btn btn-small', onclick: () => openTicket(d.ticketId) }, 'Revisar'), h('button', { class: 'btn btn-small primary', onclick: run(() => approve(d)) }, 'Aprobar')]))) : empty('Nada pendiente de aprobación.'))
  $('#outbox').replaceChildren(out.items.length ? table(['Cliente', 'Asunto', 'Canal', 'Aprobada por', ''], out.items.map((d) => h('tr', {}, h('td', {}, d.clientName), h('td', { class: 'clickable', onclick: () => openTicket(d.ticketId) }, d.subject, d.emailSubject ? h('div', { class: 'muted small' }, `Correo: ${d.emailSubject}`) : ''), h('td', {}, d.channelLabel), h('td', {}, `${d.approvedBy} · ${fmt(d.approvedAt)}`), h('td', { class: 'acts' }, h('button', { class: 'btn btn-small', onclick: run(async () => {
    await navigator.clipboard.writeText(d.emailSubject ? `Asunto: ${d.emailSubject}\n\n${d.body}` : d.body)
    toast('Texto copiado')
  }) }, 'Copiar'), h('button', { class: 'btn btn-small primary', onclick: run(() => markSent(d)) }, 'Ya la he enviado'))))) : empty('Ninguna respuesta aprobada pendiente de enviar.'))
  $('#allDrafts').replaceChildren(all.items.length ? table(['Cliente', 'Asunto', 'Estado', 'Versión', 'Origen', 'Actualizado'], all.items.map((d) => h('tr', { class: 'clickable', onclick: () => openTicket(d.ticketId) }, h('td', {}, d.clientName), h('td', {}, d.subject, demo(d.example)), h('td', {}, badge(d.status, d.statusLabel)), h('td', {}, `v${d.version}`), h('td', { class: 'small' }, d.generator), h('td', {}, fmt(d.updatedAt))))) : empty('Sin borradores.'))
}

// ---------- Clientes ----------
async function renderClients() {
  const cl = await clientOptions()
  const ps = (await api('/v1/projects')).items
  $('#clients').replaceChildren(cl.length ? table(['Cliente', 'Sector', 'Contacto', 'Proyectos (responsable)', '#Abiertas', '#Urgentes/altas', '#Resueltas', 'Última actividad', ''], cl.map((c) => h('tr', {},
    h('td', {}, h('strong', {}, c.name), demo(c.example)), h('td', {}, c.sector ?? '—'), h('td', {}, c.contactName ?? '—'),
    h('td', { class: 'small' }, ps.filter((p) => p.clientId === c.id).map((p) => h('div', {}, `${p.name} · ${p.responsibleLabel ?? 'sin responsable'}`, ' ', h('button', { class: 'btn btn-small', onclick: run(() => editProject(p)) }, 'Cambiar')))),
    h('td', { class: 'num' }, c.counts.open), h('td', { class: 'num' }, c.counts.urgentOpen), h('td', { class: 'num' }, c.counts.resolved), h('td', {}, fmt(c.lastActivity)),
    h('td', { class: 'acts' }, h('button', { class: 'btn btn-small', onclick: () => {
      $('#fClient').value = c.id
      setTab('consultas')
    } }, 'Consultas'), h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/clients/${c.id}/export.json`, `cliente-${c.name.replace(/\W+/g, '-')}.json`)) }, 'Exportar sus datos'))))) : empty('Sin clientes.'))
}
async function editProject(p) {
  const f = await formDialog(`Responsable de ${p.name}`, [
    { name: 'responsibleType', label: 'Tipo', options: [['agente', 'Agente'], ['persona', 'Persona']], value: p.responsibleType },
    { name: 'agent', label: 'Agente', options: Object.entries(status.assignableAgents).map(([k, a]) => [k, a.name]), value: p.responsibleType === 'agente' ? p.responsible : 'pf-project-manager' },
    { name: 'person', label: 'Persona (nombre o rol)', value: p.responsibleType === 'persona' ? p.responsible : '' },
  ])
  if (!f) return
  await api(`/v1/projects/${p.id}`, { method: 'PATCH', body: { responsibleType: f.responsibleType, responsible: f.responsibleType === 'agente' ? f.agent : f.person || null } })
  toast('Responsable cambiado')
  refresh()
}
$('#pjRespType').addEventListener('change', () => {
  const ag = $('#pjRespType').value === 'agente'
  $('#pjAgent').hidden = !ag
  $('#pjPerson').hidden = ag
})
$('#clCreate').addEventListener('click', run(async () => {
  await api('/v1/clients', { method: 'POST', body: { name: $('#clName').value, sector: $('#clSector').value || null, contactName: $('#clContact').value || null } })
  for (const id of ['#clName', '#clSector', '#clContact']) $(id).value = ''
  toast('Cliente creado')
  refresh()
}))
$('#pjCreate').addEventListener('click', run(async () => {
  const ag = $('#pjRespType').value === 'agente'
  await api('/v1/projects', { method: 'POST', body: { clientId: $('#pjClient').value, name: $('#pjName').value, responsibleType: $('#pjRespType').value, responsible: ag ? $('#pjAgent').value : $('#pjPerson').value || null } })
  $('#pjName').value = ''
  toast('Proyecto creado')
  refresh()
}))
$('#pjImport').addEventListener('click', run(async () => {
  const r = await api('/v1/projects/import-pm', { method: 'POST', body: {} })
  toast(`PF PROJECT MANAGER: ${r.created} proyectos nuevos, ${r.existing} ya estaban`)
  refresh()
}))

// ---------- Documentación ----------
async function renderDocs() {
  const ps = (await api('/v1/projects')).items
  const cl = (await api('/v1/clients')).items
  fillSelect($('#dcScope'), [...cl.map((c) => [`c:${c.id}`, `Cliente: ${c.name}`]), ...ps.map((p) => [`p:${p.id}`, `Proyecto: ${p.name} (${p.clientName})`])])
  const docs = (await api('/v1/docs')).items
  const scope = (d) => (d.projectId ? `Proyecto: ${ps.find((p) => p.id === d.projectId)?.name ?? d.projectId}` : d.clientId ? `Cliente: ${cl.find((c) => c.id === d.clientId)?.name ?? d.clientId}` : 'General')
  $('#docs').replaceChildren(docs.length ? table(['Título', 'Ámbito', 'Estado', 'Versión', 'Contenido', ''], docs.map((d) => h('tr', {},
    h('td', {}, h('strong', {}, d.title), demo(d.example)), h('td', { class: 'small' }, scope(d)),
    h('td', {}, d.authorized ? [badge('aprobada', 'autorizado'), h('div', { class: 'muted small' }, `${d.authorizedBy} · ${fmt(d.authorizedAt)}`)] : badge('pendiente', 'sin autorizar')), h('td', {}, `v${d.version}`),
    h('td', { class: 'small' }, d.body.length > 220 ? `${d.body.slice(0, 220)}…` : d.body),
    h('td', { class: 'acts' }, h('button', { class: 'btn btn-small', onclick: run(() => editDoc(d)) }, 'Editar'), h('button', { class: `btn btn-small ${d.authorized ? 'btn-danger' : 'primary'}`, onclick: run(async () => {
      const p = await askPass(d.authorized ? `Retirar «${d.title}»: dejará de usarse en respuestas` : `Autorizar «${d.title}» para usarlo en respuestas`)
      if (!p) return
      await api(`/v1/docs/${d.id}/authorize`, { method: 'POST', body: { passphrase: p.passphrase, authorize: !d.authorized } })
      toast(d.authorized ? 'Retirado' : 'Autorizado')
      refresh()
    }) }, d.authorized ? 'Retirar' : 'Autorizar'))))) : empty('Sin documentación.'))
}
async function editDoc(d) {
  const f = await formDialog(`Editar «${d.title}» (habrá que volver a autorizarlo)`, [{ name: 'title', label: 'Título', value: d.title }, { name: 'body', label: 'Contenido', area: true, value: d.body }])
  if (!f) return
  await api(`/v1/docs/${d.id}`, { method: 'PATCH', body: f })
  toast('Guardado: pendiente de autorizar')
  refresh()
}
$('#dcCreate').addEventListener('click', run(async () => {
  const s = $('#dcScope').value
  await api('/v1/docs', { method: 'POST', body: { title: $('#dcTitle').value, body: $('#dcBody').value, clientId: s.startsWith('c:') ? s.slice(2) : undefined, projectId: s.startsWith('p:') ? s.slice(2) : undefined } })
  $('#dcTitle').value = ''
  $('#dcBody').value = ''
  toast('Añadido. Autorízalo con tu clave para que se use en respuestas.')
  refresh()
}))

// ---------- Asignaciones ----------
async function renderAssignments() {
  const a = (await api('/v1/assignments')).items
  $('#assignments').replaceChildren(a.length ? table(['Responsable', 'Prioridad', 'Cliente', 'Asunto', 'Estado', 'Último mensaje del cliente'], a.map((x) => h('tr', { class: 'clickable', onclick: () => openTicket(x.ticketId) }, h('td', {}, x.assigneeLabel, x.agentExists === false ? h('div', { class: 'muted small' }, 'agente aún no creado: lo atiende una persona') : ''), h('td', {}, badge(x.priority, status.priorities[x.priority])), h('td', {}, x.client), h('td', {}, x.subject, demo(x.example)), h('td', {}, badge(x.status, status.statuses[x.status])), h('td', { class: 'small' }, x.message.length > 140 ? `${x.message.slice(0, 140)}…` : x.message)))) : empty('Nada asignado pendiente.'))
}

// ---------- Conexiones ----------
async function renderSettings(probe = false) {
  if (probe) await loadStatus(true)
  const logs = await api('/v1/logs')
  $('#integrations').replaceChildren(table(['Integración', 'Configurada', 'Conexión', 'Uso'], status.integrations.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.configured ? 'sí' : 'no'), h('td', {}, i.reachable === undefined ? '—' : i.reachable ? `OK ${i.detail ?? ''}` : `no responde (${i.detail})`), h('td', { class: 'small muted' }, i.note)))),
    h('p', { class: 'muted small' }, `Persona responsable: ${status.authorizer.configured ? status.authorizer.name : 'sin configurar (npm run autorizador en el servidor)'} · Firma de las respuestas: ${status.config.signature}`))
  const m = status.models
  $('#models').replaceChildren(h('p', { class: 'small' }, m.budget.useModels ? `Activada (USE_MODELS=1). Presupuesto: ${m.budget.dailyLimit} USD/día, ${m.budget.monthlyLimit} USD/mes, ${m.budget.perTaskUsd} USD por consulta. Gastado este mes: ${m.budget.spentMonth.toFixed(4)} USD.` : 'Desactivada: los borradores salen de plantillas deterministas. Para activarla: USE_MODELS=1, una clave de API y un presupuesto (MODEL_BUDGET_*). El texto de la IA se descarta si incluye plazos, promesas o soluciones que no estén en las fuentes.'),
    table(['Modelo', 'Disponible', 'Motivo'], m.models.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x.available ? 'sí' : 'no'), h('td', { class: 'small muted' }, x.reason ?? '')))), h('p', { class: 'muted small' }, m.note))
  $('#logs').textContent = logs.items.map((l) => `${l.at} ${l.level.toUpperCase()} ${l.message}`).join('\n') || 'Sin registros.'
}
$('#probe').addEventListener('click', run(() => renderSettings(true)))

$('#demoBtn').addEventListener('click', run(async () => {
  const r = await api('/v1/demo/load', { method: 'POST' })
  toast(r.loaded ? 'Datos FICTICIOS [DEMO] cargados' : r.note)
  refresh()
}))
for (const b of document.querySelectorAll('[data-exp]')) b.addEventListener('click', run(() => {
  const [path, name] = b.dataset.exp.split('|')
  return download(path, name.replace(/(\.\w+)$/, `-${new Date().toISOString().slice(0, 10)}$1`))
}))

async function refresh() {
  try {
    await loadStatus()
    if (tab === 'resumen') await renderSummary()
    else if (tab === 'consultas') await renderTickets()
    else if (tab === 'consulta') await renderTicket()
    else if (tab === 'borradores') await renderDrafts()
    else if (tab === 'clientes') await renderClients()
    else if (tab === 'docs') await renderDocs()
    else if (tab === 'asignaciones') await renderAssignments()
    else if (tab === 'ajustes') await renderSettings()
  } catch (e) {
    toast(e.message, true)
  }
}
refresh()
setInterval(() => {
  if (!document.querySelector('dialog[open]') && ['resumen', 'borradores'].includes(tab)) refresh()
}, 20000)
