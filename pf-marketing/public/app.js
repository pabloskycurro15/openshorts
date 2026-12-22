// Panel de control de PF MARKETING.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfmk-token') || ''
let tab = 'panel'
let status = null
let currentCampaign = null
let calMonth = null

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
const ftype = (t) => h('span', { class: `ftype ft-${String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')}` }, t)
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '—')
const eur = (n) => (n === null || n === undefined ? '—' : `${Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 })} €`)
const num = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 }))
const today = () => new Date().toISOString().slice(0, 10)
const empty = (text) => h('p', { class: 'empty' }, text)
function progressEl(p) {
  const fill = h('div')
  fill.style.width = `${p}%`
  return h('span', {}, h('span', { class: 'mini-progress' }, fill), `${p}%`)
}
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
      sessionStorage.setItem('pfmk-token', token)
      resolve()
    }, { once: true })
    d.showModal()
  })
}
// Pide la clave de la persona responsable (nunca se guarda).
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
      const el = f.options ? h('select', {}, f.options.map(([v, l]) => h('option', { value: v }, l))) : f.area ? h('textarea', { rows: f.rows ?? 4 }) : h('input', { type: f.type ?? 'text' })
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
function bars(entries, labeler = (k) => k) {
  const max = Math.max(1, ...entries.map(([, v]) => v))
  return h('div', { class: 'bars' }, entries.map(([k, v]) => {
    const fill = h('div')
    fill.style.width = `${(v / max) * 100}%`
    return h('div', { class: 'row2' }, h('span', {}, labeler(k)), h('span', { class: 'track' }, fill), h('strong', {}, String(v)))
  }))
}
const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows))
const fillSelect = (sel, entries, keepFirst = true) => {
  const v = sel.value
  const first = keepFirst ? [...sel.options].slice(0, 1) : []
  sel.replaceChildren(...first, ...entries.map(([k, l]) => h('option', { value: k }, l)))
  if ([...sel.options].some((o) => o.value === v)) sel.value = v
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
  if ($('#drStatus').options.length === 1) {
    fillSelect($('#drStatus'), Object.entries(status.draftStatuses))
    fillSelect($('#cpFilter'), Object.entries(status.campaignStatuses))
    fillSelect($('#mtChannel'), [['general', 'General'], ...Object.entries(status.channels)], false)
    fillSelect($('#mtMetric'), Object.entries(status.metrics), false)
    $('#mtList').textContent = Object.keys(status.metrics).join(', ')
  }
}
async function loadCampaignSelects(list) {
  const entries = list.map((c) => [c.id, c.title])
  fillSelect($('#drCampaign'), entries)
  fillSelect($('#calCampaign'), entries)
  fillSelect($('#mtCampaign'), entries, false)
}
function openCampaign(id) {
  currentCampaign = id
  $('#campTab').hidden = false
  setTab('campana')
}
function campaignTable(list) {
  if (!list.length) return empty('Sin campañas.')
  return table(['Campaña', 'Objetivo', 'Estado', 'Aprobación', 'Periodo', 'Presupuesto', 'Borradores', 'Indicadores', 'Progreso'],
    list.map((c) => h('tr', { class: 'clickable', onclick: () => openCampaign(c.id) },
      h('td', {}, h('strong', {}, c.title), c.example ? ' ' : '', c.example ? badge('demo', 'FICTICIO') : ''),
      h('td', { class: 'small' }, c.objectiveLabel), h('td', {}, badge(c.status, c.statusLabel)), h('td', {}, badge(c.approval, c.approvalLabel)),
      h('td', { class: 'small' }, `${dmy(c.startDate)} → ${dmy(c.endDate)}`), h('td', { class: 'num' }, eur(c.budgetEur)),
      h('td', { class: 'num' }, `${c.draftsApproved}/${c.draftsTotal}`, c.draftsBlocked ? h('div', { class: 'muted small' }, `${c.draftsBlocked} con problemas`) : ''),
      h('td', { class: 'num' }, c.metricsRows ? `${c.kpisMet}/${c.kpisTotal} cumplidos` : 'sin métricas', c.kpisBehind ? h('div', { class: 'st-por_debajo small' }, `${c.kpisBehind} por debajo`) : ''),
      h('td', {}, progressEl(c.progress)))))
}
function authList(items) {
  if (!items.length) return empty('Nada pendiente.')
  return h('ul', { class: 'alert-list' }, items.map((a) => h('li', {},
    badge(a.status, a.status), ' ', h('strong', {}, a.description), a.amount_eur ? ` · ${eur(a.amount_eur)}` : '', a.example ? ' ' : '', a.example ? badge('demo', 'FICTICIO') : '',
    h('div', { class: 'muted small' }, `${a.campaign_title ?? ''} · pedido por ${a.requested_by} · ${fmt(a.created_at)}${a.decided_by ? ` · decidido por ${a.decided_by}` : ''}${a.note ? ` · ${a.note}` : ''}`),
    a.status === 'pendiente' ? h('div', { class: 'row mt' }, h('button', { class: 'btn btn-small primary', onclick: run(() => decide(a, true)) }, 'Autorizar'), h('button', { class: 'btn btn-small', onclick: run(() => decide(a, false)) }, 'Rechazar')) : '')))
}
async function decide(a, approve) {
  const pw = await askPass(`${approve ? 'Autorizar' : 'Rechazar'}: ${a.description}${approve ? '. Aprobar NO publica ni gasta: deja listo el contenido para que una persona lo haga.' : ''}`)
  if (!pw) return
  await api(`/v1/authorizations/${a.id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: pw })
  toast(approve ? 'Autorizado' : 'Rechazado')
  refresh()
}

// ---------- Panel ----------
async function renderPanel() {
  const [stats, camps, auths, cal] = await Promise.all([api('/v1/stats'), api('/v1/campaigns'), api('/v1/authorizations?status=pendiente'), api(`/v1/calendar?from=${today()}`)])
  const kpi = (v, l) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l))
  $('#kpis').replaceChildren(kpi(stats.clients, 'Clientes'), kpi(stats.campaigns, 'Campañas'), kpi(stats.byStatus.en_curso, 'En curso'), kpi(stats.pendingAuthorizations, 'Esperan tu aprobación'),
    kpi(stats.draftsByStatus.borrador + stats.draftsByStatus.revisado, 'Borradores por revisar'), kpi(stats.upcoming, 'Publicaciones en 7 días'), kpi(stats.kpisBehind, 'Indicadores por debajo'))
  $('#cHand').textContent = stats.pendingHandoffs
  $('#cAuth').textContent = stats.pendingAuthorizations
  $('#campaignsPanel').replaceChildren(campaignTable(camps.items))
  $('#pendingAuth').replaceChildren(authList(auths.items))
  const week = cal.items.filter((i) => i.date <= new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10))
  $('#upcoming').replaceChildren(week.length ? h('ul', { class: 'alert-list' }, week.slice(0, 12).map((i) => h('li', {}, h('strong', {}, dmy(i.date)), ` · ${i.channelName} · ${i.topic}`, h('div', { class: 'muted small' }, `${i.campaignTitle} · ${i.draftStatus ? status.draftStatuses[i.draftStatus] : 'sin borrador'}`)))) : empty('Nada programado esta semana.'))
  $('#draftBars').replaceChildren(bars(Object.entries(stats.draftsByStatus), (k) => status.draftStatuses[k]))
  const behind = camps.items.filter((c) => c.kpisBehind)
  $('#behind').replaceChildren(behind.length ? h('ul', { class: 'alert-list' }, behind.map((c) => h('li', { class: 'clickable', onclick: () => openCampaign(c.id) }, h('strong', {}, c.title), ` · ${c.kpisBehind} indicador(es) por debajo`))) : empty(stats.campaigns ? 'Ningún indicador por debajo (o sin métricas aportadas).' : 'Sin campañas.'))
  await loadCampaignSelects(camps.items)
}

// ---------- Clientes ----------
async function renderClients() {
  const { items } = await api('/v1/clients')
  fillSelect($('#cpClient'), items.map((c) => [c.id, c.name]), false)
  $('#clients').replaceChildren(items.length ? table(['Cliente', 'Sector', 'Zona', 'Web', 'Origen', 'Campañas'], items.map((c) => h('tr', {},
    h('td', {}, h('strong', {}, c.name), c.example ? ' ' : '', c.example ? badge('demo', 'FICTICIO') : ''), h('td', {}, c.sector ?? '—'), h('td', {}, c.location ?? '—'),
    h('td', { class: 'small' }, c.website ?? '—'), h('td', { class: 'small muted' }, c.source), h('td', { class: 'num' }, String(c.campaigns))))) : empty('Sin clientes. Crea uno o importa desde PF COMMERCE.'))
}
$('#clCreate').addEventListener('click', run(async () => {
  const c = await api('/v1/clients', { method: 'POST', body: { name: $('#clName').value, sector: $('#clSector').value || undefined, location: $('#clLocation').value || undefined, website: $('#clWeb').value || undefined, notes: $('#clNotes').value || undefined, by: 'panel' } })
  toast(`Cliente creado: ${c.name}`)
  for (const s of ['#clName', '#clSector', '#clLocation', '#clWeb', '#clNotes']) $(s).value = ''
  refresh()
}))
$('#imBtn').addEventListener('click', run(async () => {
  const c = await api('/v1/clients/import-commerce', { method: 'POST', body: { opportunityId: $('#imId').value.trim(), name: $('#imName').value.trim(), by: 'panel' } })
  toast(`Importado de PF COMMERCE: ${c.name}`)
  refresh()
}))

// ---------- Campañas ----------
async function renderCampaigns() {
  const [clients, camps] = await Promise.all([api('/v1/clients'), api(`/v1/campaigns${$('#cpFilter').value ? `?status=${$('#cpFilter').value}` : ''}`)])
  fillSelect($('#cpClient'), clients.items.map((c) => [c.id, c.name]), false)
  $('#campaigns').replaceChildren(campaignTable(camps.items))
}
$('#cpFilter').addEventListener('change', () => refresh())
$('#cpCreate').addEventListener('click', run(async () => {
  if (!$('#cpClient').value) throw new Error('Primero crea un cliente (pestaña Clientes)')
  const body = { clientId: $('#cpClient').value, briefing: $('#cpBrief').value, startDate: $('#cpStart').value || undefined, endDate: $('#cpEnd').value || undefined, budgetEur: $('#cpBudget').value === '' ? undefined : Number($('#cpBudget').value), drafts: Number($('#cpDrafts').value) || 0, by: 'panel' }
  toast('Preparando la campaña…')
  const c = await api('/v1/campaigns', { method: 'POST', body })
  toast(`Campaña preparada: ${c.title}`)
  $('#cpBrief').value = ''
  openCampaign(c.id)
}))

// ---------- Ficha de campaña ----------
function kv(pairs) {
  return h('dl', { class: 'kv' }, pairs.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v ?? '—')]))
}
function resultsTable(r) {
  if (!r.kpis.length) return empty('Sin indicadores.')
  return table(['Indicador', 'Real', 'Objetivo', 'Avance', 'Proyección', 'Estado'], r.kpis.map((k) => h('tr', {},
    h('td', {}, k.label, h('div', { class: 'muted small' }, k.actualType ?? '')), h('td', { class: 'num' }, num(k.actual)), h('td', { class: 'num' }, num(k.target)),
    h('td', { class: 'num' }, k.progressPct === null ? '—' : `${k.progressPct}%`), h('td', { class: 'num' }, k.projection === null ? '—' : h('span', { title: k.projectionType }, num(k.projection), ' ', ftype('estimación'))),
    h('td', { class: `st-${k.status}` }, k.statusLabel))))
}
async function renderCampaign() {
  if (!currentCampaign) return
  const c = await api(`/v1/campaigns/${currentCampaign}`)
  const s = c.strategy
  const a = c.analysis
  const actions = h('div', { class: 'row' },
    c.approval === 'sin_enviar' || c.approval === 'rechazada' ? h('button', { class: 'btn primary', onclick: run(async () => { await api(`/v1/campaigns/${c.id}/request-approval`, { method: 'POST', body: { by: 'panel' } }); toast('Aprobación pedida'); refresh() }) }, 'Pedir aprobación de la campaña') : '',
    c.status === 'preparada' && c.approval === 'aprobada' ? h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/campaigns/${c.id}/status`, { method: 'POST', body: { status: 'en_curso', by: 'panel' } }); refresh() }) }, 'Marcar en curso') : '',
    c.status === 'en_curso' ? h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/campaigns/${c.id}/status`, { method: 'POST', body: { status: 'finalizada', by: 'panel' } }); refresh() }) }, 'Finalizar') : '',
    !['finalizada', 'cancelada'].includes(c.status) ? h('button', { class: 'btn', onclick: run(async () => { const pw = await askPass(`Cancelar «${c.title}»`); if (!pw) return; await api(`/v1/campaigns/${c.id}/status`, { method: 'POST', body: { status: 'cancelada', ...pw } }); refresh() }) }, 'Cancelar') : '',
    !c.pmProjectId ? h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/campaigns/${c.id}/pm-project`, { method: 'POST', body: { by: 'panel' } }); toast('Proyecto creado en PF PROJECT MANAGER'); refresh() }) }, 'Crear proyecto en PF PROJECT MANAGER') : badge('completado', `PM: ${c.pmProjectId.slice(0, 12)}…`),
    h('button', { class: 'btn', onclick: run(() => download(`/v1/campaigns/${c.id}/report.txt`, `informe-${today()}.txt`)) }, 'Informe (texto)'),
    h('button', { class: 'btn', onclick: run(async () => { const r = await api(`/v1/campaigns/${c.id}/report`); const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }); const u = URL.createObjectURL(blob); const el = h('a', { href: u, download: `informe-${today()}.json` }); document.body.append(el); el.click(); el.remove() }) }, 'Informe (JSON)'))
  $('#campaign').replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, c.title, ' ', c.example ? badge('demo', 'FICTICIO') : ''), badge(c.status, c.statusLabel), badge(c.approval, c.approvalLabel)),
      kv([['Cliente', c.clientName], ['Objetivo', `${c.objectiveLabel} (${s.objective.source})`], ['Sector', c.sectorName], ['Periodo', `${dmy(c.startDate)} → ${dmy(c.endDate)} (${a.period.source})`], ['Presupuesto publicidad', c.budgetEur ? eur(c.budgetEur) : 'Sin gasto en publicidad'], ['Progreso', progressEl(c.progress)]]),
      h('p', {}, s.summary), actions),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Briefing'), h('pre', { class: 'log' }, c.briefing), h('h3', {}, 'Hechos del briefing'),
        a.facts.length ? h('ul', { class: 'alert-list' }, a.facts.map((f) => h('li', {}, ftype('hecho'), f.text, h('span', { class: 'muted small' }, ` · ${f.source}`)))) : empty('Ninguno.'),
        h('h3', {}, 'Preguntas para el cliente'), h('ul', { class: 'alert-list' }, a.questions.map((q) => h('li', {}, q)))),
      h('div', { class: 'card' }, h('h2', {}, 'Estrategia'),
        h('p', {}, ftype(s.audience.type), h('strong', {}, 'Público: '), s.audience.text), h('p', {}, ftype(s.positioning.type), h('strong', {}, 'Posicionamiento: '), s.positioning.text, h('div', { class: 'muted small' }, s.positioning.why)),
        h('h3', {}, 'Pilares de contenido'), h('ul', { class: 'alert-list' }, s.pillars.map((p) => h('li', {}, ftype(p.type), h('strong', {}, p.name), h('div', { class: 'muted small' }, p.why)))),
        h('h3', {}, 'Canales'), table(['Canal', 'Por semana', 'Formatos', 'Por qué'], s.channels.map((x) => h('tr', {}, h('td', {}, x.name), h('td', { class: 'num' }, x.frequencyPerWeek || 'según presupuesto'), h('td', { class: 'small' }, x.formats.join(', ')), h('td', { class: 'small muted' }, x.why)))),
        s.discarded.length ? h('p', { class: 'muted small' }, `Descartados: ${s.discarded.map((d) => `${d.name} (${d.why})`).join('; ')}`) : '',
        s.budgetSplit.length ? h('div', {}, h('h3', {}, 'Reparto del presupuesto'), h('ul', { class: 'alert-list' }, s.budgetSplit.map((b) => h('li', {}, ftype(b.type), `${b.name}: ${b.share} % · ${eur(b.amountEur)}`, h('div', { class: 'muted small' }, b.why))))) : '',
        h('h3', {}, 'Riesgos'), h('ul', { class: 'alert-list' }, s.risks.map((r) => h('li', { class: 'small' }, r))))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'SEO local y de contenido'), h('ul', { class: 'alert-list' }, c.seo.local.map((x) => h('li', {}, ftype(x.type), badge(x.priority === 'alta' ? 'pendiente' : 'en_curso', x.priority), ' ', x.action, h('div', { class: 'muted small' }, x.why)))),
        h('h3', {}, 'Ideas de palabras clave'), h('p', { class: 'notice' }, 'Volumen y dificultad SIN VERIFICAR: compruébalos en Google Search Console o en el Planificador de palabras clave.'),
        h('div', { class: 'chips' }, c.seo.keywords.map((k) => h('span', { class: 'badge b-hipotesis' }, k.keyword))),
        h('h3', {}, 'Artículos propuestos'), h('ul', { class: 'alert-list' }, c.seo.contentIdeas.map((x) => h('li', {}, x.title, h('div', { class: 'muted small' }, x.why))))),
      h('div', { class: 'card' }, h('h2', {}, 'Indicadores y resultados'), resultsTable(c.results), h('p', { class: 'muted small' }, c.results.note),
        h('div', { class: 'row' }, h('button', { class: 'btn btn-small', onclick: run(() => kpiDialog(c)) }, 'Fijar objetivo'), h('button', { class: 'btn btn-small', onclick: () => { $('#mtCampaign').value = c.id; setTab('metricas') } }, 'Aportar métricas')))),
    h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, `Borradores (${c.drafts.length})`), h('button', { class: 'btn btn-small', onclick: run(() => adDialog(c)) }, 'Nuevo anuncio')), draftGrid(c.drafts)),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'Competidores'), h('button', { class: 'btn btn-small', onclick: run(() => competitorDialog(c)) }, 'Añadir'), h('button', { class: 'btn btn-small', onclick: run(() => webDialog(c)) }, 'Leer web pública')),
        c.competitors.length ? h('ul', { class: 'alert-list' }, c.competitors.map((x) => h('li', {}, h('strong', {}, x.name), x.website ? h('span', { class: 'muted small' }, ` · ${x.website}`) : '', h('ul', { class: 'issues' }, x.findings.map((f) => h('li', {}, ftype(f.type), f.text, h('span', { class: 'muted' }, ` · ${f.source}`))))))) : empty('Sin competidores. Hay un encargo para el agente de Investigación.')),
      h('div', { class: 'card' }, h('h2', {}, 'Fuentes'), c.sources.length ? h('ul', { class: 'alert-list' }, c.sources.map((x) => h('li', { class: 'small' }, badge('en_curso', x.kind), ' ', x.reference, x.title ? ` · ${x.title}` : '', h('span', { class: 'muted' }, ` · ${fmt(x.retrieved_at)}`), x.note ? h('div', { class: 'muted' }, x.note) : ''))) : empty('Sin fuentes.'))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Aprobaciones'), authList(c.authorizations.map((x) => ({ ...x, campaign_title: c.title, example: c.example })))),
      h('div', { class: 'card' }, h('h2', {}, 'Historial'), h('ul', { class: 'alert-list' }, c.history.map((x) => h('li', { class: 'small' }, h('span', { class: 'muted' }, `${fmt(x.at)} · ${x.actor} · `), x.action.replaceAll('_', ' '), x.detail ? `: ${x.detail}` : ''))))))
}
async function kpiDialog(c) {
  const f = await formDialog('Fijar el objetivo de un indicador', [{ name: 'key', label: 'Indicador', options: c.kpis.map((k) => [k.key, k.label]) }, { name: 'target', label: 'Objetivo (vacío = sin objetivo)', type: 'number' }])
  if (!f) return
  await api(`/v1/campaigns/${c.id}/kpis`, { method: 'POST', body: { key: f.key, target: f.target === '' ? null : Number(f.target), by: 'panel' } })
  refresh()
}
async function adDialog(c) {
  const f = await formDialog('Nuevo borrador de anuncio', [{ name: 'channel', label: 'Canal', options: [['google_ads', 'Google Ads (búsqueda)'], ['meta_ads', 'Meta (Facebook/Instagram)']] }])
  if (!f) return
  await api(`/v1/campaigns/${c.id}/ads`, { method: 'POST', body: f })
  refresh()
}
async function competitorDialog(c) {
  const f = await formDialog('Añadir competidor (con fuentes)', [
    { name: 'name', label: 'Nombre' }, { name: 'website', label: 'Web (opcional)' },
    { name: 'findings', label: 'Datos, uno por línea: tipo | texto | fuente (tipo = hecho, estimación o hipótesis; un hecho necesita fuente)', area: true, rows: 5 },
  ])
  if (!f) return
  const findings = f.findings.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[1]).map(([type, text, source]) => ({ type, text, source: source || undefined }))
  await api(`/v1/campaigns/${c.id}/competitors`, { method: 'POST', body: { name: f.name, website: f.website || undefined, findings, by: 'panel' } })
  refresh()
}
async function webDialog(c) {
  const f = await formDialog('Leer la página pública de un competidor (una sola URL; se respeta su robots.txt)', [{ name: 'name', label: 'Nombre' }, { name: 'url', label: 'URL (https://…)' }])
  if (!f) return
  const r = await api(`/v1/campaigns/${c.id}/competitors/web`, { method: 'POST', body: { ...f, by: 'panel' } })
  toast(r.note)
  refresh()
}

// ---------- Borradores ----------
function contentView(d) {
  const c = d.content
  if (d.kind === 'anuncio_busqueda') return h('pre', {}, `TÍTULOS (máx. 30):\n${c.headlines.map((x) => `· ${x} (${x.length})`).join('\n')}\n\nDESCRIPCIONES (máx. 90):\n${c.descriptions.map((x) => `· ${x} (${x.length})`).join('\n')}\n\nURL: ${c.finalUrl}`)
  if (d.kind === 'anuncio_social') return h('pre', {}, `${c.primary}\n\nTítulo: ${c.headline}\nDescripción: ${c.description}\nPúblico: ${c.audience}\nCreatividad: ${c.visual}`)
  if (d.kind === 'newsletter') return h('pre', {}, `Asunto: ${c.subject}\nPrevisualización: ${c.preheader}\n\n${c.body}`)
  if (d.kind === 'articulo') return h('pre', {}, `${c.title}\n${c.meta}\n\n${(c.outline ?? []).map((x, i) => `${i + 1}. ${x}`).join('\n')}${c.note ? `\n\n${c.note}` : ''}`)
  return h('pre', {}, `${c.text}${c.hashtags?.length ? `\n\n${c.hashtags.join(' ')}` : ''}${c.visual ? `\n\nCreatividad: ${c.visual}` : ''}`)
}
function draftCard(d) {
  const blocked = !d.checks.ok
  const act = (label, fn, cls = 'btn btn-small') => h('button', { class: cls, onclick: run(fn) }, label)
  return h('div', { class: `draft ${blocked ? 'blocked' : 'ok'}` },
    h('div', { class: 'row' }, h('strong', {}, d.channelName), badge(d.status, d.statusLabel), d.example ? badge('demo', 'FICTICIO') : '', h('span', { class: 'muted small' }, `v${d.version} · ${d.origin}`)),
    h('div', { class: 'muted small' }, `${d.kindLabel}${d.date ? ` · ${dmy(d.date)}` : ''}${d.pillar ? ` · ${d.pillar}` : ''}${d.campaignTitle ? ` · ${d.campaignTitle}` : ''}`),
    contentView(d),
    d.checks.issues.length ? h('ul', { class: 'issues' }, d.checks.issues.map((i) => h('li', { class: `sev-${i.severity}` }, `${i.severity.toUpperCase()} · ${i.message}`))) : h('p', { class: 'muted small' }, 'Sin observaciones.'),
    d.review?.decision || d.review?.reviewId ? h('div', { class: 'small' }, `PF QUALITY: ${d.review.decision ?? 'pendiente'}${d.review.score !== null && d.review.score !== undefined ? ` (${d.review.score}/100)` : ''}${d.review.by ? ` · ${d.review.by}` : ''}`) : '',
    d.approvedBy ? h('div', { class: 'small' }, `Aprobado por ${d.approvedBy} · ${fmt(d.approvedAt)}`) : '',
    h('div', { class: 'actions' },
      !['publicado'].includes(d.status) ? act('Editar', () => editDraft(d)) : '',
      ['borrador', 'revisado', 'rechazado'].includes(d.status) && status.integrations.find((i) => i.id === 'pf-quality')?.configured ? act('Enviar a PF QUALITY', async () => { await api(`/v1/drafts/${d.id}/review`, { method: 'POST', body: { by: 'panel' } }); toast('Enviado a PF QUALITY'); refresh() }) : '',
      ['borrador', 'revisado'].includes(d.status) && d.checks.ok ? act('Pedir aprobación', async () => { await api(`/v1/drafts/${d.id}/request-approval`, { method: 'POST', body: { by: 'panel' } }); toast('Aprobación pedida'); refresh() }, 'btn btn-small primary') : '',
      d.status === 'aprobado' ? act('Registrar publicado', async () => { const f = await formDialog('Registrar que una persona lo ha publicado', [{ name: 'url', label: 'Enlace a la publicación (opcional)' }]); if (!f) return; await api(`/v1/drafts/${d.id}/published`, { method: 'POST', body: { url: f.url || undefined, by: 'panel' } }); refresh() }) : ''))
}
const draftGrid = (list) => (list.length ? h('div', { class: 'draft-grid' }, list.map(draftCard)) : empty('Sin borradores.'))
async function editDraft(d) {
  const c = d.content
  const fields = d.kind === 'anuncio_busqueda' ? [{ name: 'headlines', label: 'Títulos (uno por línea, máx. 30)', area: true, value: c.headlines.join('\n') }, { name: 'descriptions', label: 'Descripciones (una por línea, máx. 90)', area: true, value: c.descriptions.join('\n') }, { name: 'finalUrl', label: 'URL', value: c.finalUrl }]
    : d.kind === 'anuncio_social' ? [{ name: 'primary', label: 'Texto principal', area: true, value: c.primary }, { name: 'headline', label: 'Título', value: c.headline }, { name: 'description', label: 'Descripción', value: c.description }, { name: 'audience', label: 'Público', value: c.audience }]
    : d.kind === 'newsletter' ? [{ name: 'subject', label: 'Asunto', value: c.subject }, { name: 'preheader', label: 'Previsualización', value: c.preheader }, { name: 'body', label: 'Cuerpo', area: true, rows: 10, value: c.body }]
    : d.kind === 'articulo' ? [{ name: 'title', label: 'Título', value: c.title }, { name: 'meta', label: 'Meta descripción', value: c.meta }, { name: 'outline', label: 'Esquema (una línea por apartado)', area: true, value: (c.outline ?? []).join('\n') }]
    : [{ name: 'text', label: 'Texto', area: true, rows: 8, value: c.text }, { name: 'hashtags', label: 'Hashtags (separados por espacios)', value: (c.hashtags ?? []).join(' ') }, { name: 'visual', label: 'Creatividad', value: c.visual }]
  const f = await formDialog(`Editar borrador (${d.channelName}) · se crea una nueva versión`, fields)
  if (!f) return
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean)
  const content = { ...f }
  for (const k of ['headlines', 'descriptions', 'outline']) if (k in content) content[k] = lines(content[k])
  if ('hashtags' in content) content.hashtags = content.hashtags.split(/\s+/).filter(Boolean)
  const r = await api(`/v1/drafts/${d.id}`, { method: 'PATCH', body: { content, by: 'panel' } })
  toast(r.checks.ok ? 'Guardado: sin problemas bloqueantes' : `Guardado con ${r.checks.blocking} problema(s) bloqueante(s)`, !r.checks.ok)
  refresh()
}
async function renderDrafts() {
  const camps = await api('/v1/campaigns')
  await loadCampaignSelects(camps.items)
  const q = new URLSearchParams()
  if ($('#drCampaign').value) q.set('campaign', $('#drCampaign').value)
  if ($('#drStatus').value) q.set('status', $('#drStatus').value)
  const { items } = await api(`/v1/drafts?${q}`)
  $('#drafts').replaceChildren(...(items.length ? items.map(draftCard) : [empty('Sin borradores con ese filtro.')]))
}
$('#drCampaign').addEventListener('change', () => refresh())
$('#drStatus').addEventListener('change', () => refresh())

// ---------- Calendario editorial ----------
async function renderCalendar() {
  const camps = await api('/v1/campaigns')
  await loadCampaignSelects(camps.items)
  if (!calMonth) calMonth = today().slice(0, 7)
  const [y, m] = calMonth.split('-').map(Number)
  const first = `${calMonth}-01`
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  const { items } = await api(`/v1/calendar?from=${first}&to=${last}${$('#calCampaign').value ? `&campaign=${$('#calCampaign').value}` : ''}`)
  $('#calTitle').textContent = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
  const startDow = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7
  const cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => h('div', { class: 'dow' }, d))
  for (let i = 0; i < startDow; i++) cells.push(h('div', { class: 'day off' }))
  for (let d = 1; d <= Number(last.slice(8)); d++) {
    const iso = `${calMonth}-${String(d).padStart(2, '0')}`
    const evs = items.filter((i) => i.date === iso)
    cells.push(h('div', { class: `day${iso === today() ? ' today' : ''}` }, h('div', { class: 'n' }, String(d)),
      evs.map((i) => h('span', { class: `ev ${i.draftStatus ?? 'none'}`, title: `${i.campaignTitle} · ${i.channelName} · ${i.format} · ${i.topic} · ${i.draftStatus ? status.draftStatuses[i.draftStatus] : 'sin borrador'}`, onclick: run(() => calendarItem(i)) }, `${i.channelName.split(' ')[0]} · ${i.pillar}`))))
  }
  $('#cal').replaceChildren(...cells)
}
async function calendarItem(i) {
  if (!i.draftId) {
    const d = await api(`/v1/calendar/${i.id}/draft`, { method: 'POST', body: { by: 'panel' } })
    toast(`Borrador creado (${d.checks.ok ? 'sin problemas bloqueantes' : `${d.checks.blocking} problema(s)`})`)
    $('#drCampaign').value = i.campaignId
    return setTab('borradores')
  }
  const d = await api(`/v1/drafts/${i.draftId}`)
  const dlg = h('dialog', {}, h('div', { class: 'stack' }, draftCard({ ...d, campaignTitle: i.campaignTitle, example: i.example }), h('button', { class: 'btn', onclick: () => dlg.close() }, 'Cerrar')))
  document.body.append(dlg)
  dlg.addEventListener('close', () => dlg.remove())
  dlg.showModal()
}
const shiftMonth = (n) => {
  const [y, m] = calMonth.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  calMonth = d.toISOString().slice(0, 7)
  refresh()
}
$('#calPrev').addEventListener('click', () => shiftMonth(-1))
$('#calNext').addEventListener('click', () => shiftMonth(1))
$('#calCampaign').addEventListener('change', () => refresh())

// ---------- Métricas ----------
async function renderMetrics() {
  const camps = await api('/v1/campaigns')
  await loadCampaignSelects(camps.items)
  if (!$('#mtDate').value) $('#mtDate').value = today()
  const id = $('#mtCampaign').value
  if (!id) return $('#results').replaceChildren(empty('Crea una campaña para aportar métricas.'))
  const r = await api(`/v1/campaigns/${id}/results`)
  const totals = Object.entries(r.totals)
  const derived = Object.entries(r.derived)
  $('#results').replaceChildren(resultsTable(r),
    h('div', { class: 'grid2' },
      h('div', {}, h('h3', {}, 'Totales aportados ', ftype('hecho')), totals.length ? kv(totals.map(([k, v]) => [status.metrics[k] ?? k, num(v)])) : empty('Sin datos.')),
      h('div', {}, h('h3', {}, 'Calculados ', ftype('estimación')), derived.length ? kv(derived.map(([k, v]) => [r.derivedLabels[k], num(v)])) : empty('Faltan datos para calcular.'))),
    Object.keys(r.byChannel).length ? h('div', {}, h('h3', {}, 'Por canal'), table(['Canal', 'Totales', 'Calculados'], Object.entries(r.byChannel).map(([ch, x]) => h('tr', {}, h('td', {}, status.channels[ch] ?? ch), h('td', { class: 'small' }, Object.entries(x.totals).map(([k, v]) => `${k} ${num(v)}`).join(' · ')), h('td', { class: 'small' }, Object.entries(x.derived).map(([k, v]) => `${r.derivedLabels[k]} ${num(v)}`).join(' · ') || '—'))))) : '',
    h('p', { class: 'muted small' }, `Fuentes: ${r.sources.join(', ') || '—'} · ${r.note}`))
}
$('#mtCampaign').addEventListener('change', () => refresh())
$('#mtAdd').addEventListener('click', run(async () => {
  const id = $('#mtCampaign').value
  if (!id) throw new Error('Elige una campaña')
  if (!$('#mtSource').value.trim()) throw new Error('Indica de dónde sale el dato (fuente)')
  await api(`/v1/campaigns/${id}/metrics`, { method: 'POST', body: { items: [{ date: $('#mtDate').value, channel: $('#mtChannel').value, metric: $('#mtMetric').value, value: Number($('#mtValue').value), source: $('#mtSource').value.trim() }], by: 'panel' } })
  $('#mtValue').value = ''
  toast('Métrica añadida')
  refresh()
}))
$('#mtImport').addEventListener('click', run(async () => {
  const id = $('#mtCampaign').value
  const file = $('#mtFile').files[0]
  if (!id || !file) throw new Error('Elige campaña y archivo CSV')
  const r = await api(`/v1/campaigns/${id}/metrics/csv`, { method: 'POST', text: await file.text() })
  toast(`Importado: ${r.rows} filas en total`)
  refresh()
}))

// ---------- Encargos ----------
async function renderHandoffs() {
  const { items } = await api('/v1/handoffs')
  $('#handoffs').replaceChildren(items.length ? h('ul', { class: 'alert-list' }, items.map((x) => h('li', {},
    badge(x.status, x.status), ' ', h('strong', {}, x.agentName), ` · ${x.kind.replaceAll('_', ' ')}`, x.agentExists ? '' : h('span', { class: 'muted small' }, ' (agente aún no disponible)'), x.example ? ' ' : '', x.example ? badge('demo', 'FICTICIO') : '',
    h('div', { class: 'muted small' }, `${x.campaignTitle} · ${fmt(x.createdAt)}`), h('div', { class: 'small' }, x.payload.request),
    x.status === 'pendiente' ? h('div', { class: 'row mt' }, h('button', { class: 'btn btn-small', onclick: run(async () => { await api(`/v1/handoffs/${x.id}/complete`, { method: 'POST', body: { status: 'completado', result: x.kind === 'investigacion_competidores' ? { competitors: [] } : { note: 'Completado a mano desde el panel' }, by: 'panel' } }); refresh() }) }, 'Marcar completado'), h('button', { class: 'btn btn-small', onclick: run(async () => { await api(`/v1/handoffs/${x.id}/complete`, { method: 'POST', body: { status: 'rechazado', by: 'panel' } }); refresh() }) }, 'Descartar')) : '')))
    : empty('Sin encargos.'))
}

// ---------- Aprobaciones ----------
async function renderAuths() {
  const { items } = await api('/v1/authorizations')
  $('#auths').replaceChildren(authList(items))
  if (!status.authorizer.configured) $('#auths').prepend(h('p', { class: 'notice bad' }, 'No hay persona responsable configurada: ejecuta «npm run autorizador» en el servidor.'))
}

// ---------- Costes e integraciones ----------
async function renderCosts(probe = false) {
  if (probe) status = await api('/v1/status?probe=1')
  const [stats, logs] = await Promise.all([api('/v1/stats'), api('/v1/logs')])
  const m = status.models
  $('#models').replaceChildren(kv([['Uso de modelos', status.config.useModels ? 'activado (si hay presupuesto)' : 'desactivado: solo plantillas (coste 0)'],
    ['Presupuesto', `${m.budget.dailyLimit} USD/día · ${m.budget.monthlyLimit} USD/mes · ${m.budget.perTaskUsd} USD/tarea · máx. ${m.budget.maxCallsPerTask} llamadas/tarea`],
    ['Gastado', `${Number(stats.modelCostUsd).toFixed(4)} USD en total`],
    ['Disponibles', m.models.filter((x) => x.available).map((x) => x.id).join(', ') || 'ninguno'],
    ['Orden por tarea', h('div', {}, m.roles.map((r) => h('div', { class: 'small' }, `${r.label}: ${r.chain.join(' → ')}`)))]]))
  const use = { 'pf-quality': 'Llamada directa: revisión de borradores', 'pf-project-manager': 'Llamada directa: proyecto de producción', 'pf-commerce': 'Llamada directa: importar cliente', 'pf-design': 'Encargos vía JARVIS (creatividades)', 'research-agent': 'Encargos vía JARVIS (competidores)', jarvis: 'Avisos (SUPOSICIÓN: POST /v1/agent-results)' }
  $('#integrations').replaceChildren(table(['Agente', 'Existe', 'Configurado', 'Conexión', 'Uso'], status.integrations.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.exists ? 'sí' : 'todavía no'), h('td', {}, i.configured ? 'sí' : 'no'),
    h('td', { class: 'small' }, i.reachable === null ? '—' : i.reachable ? `OK ${i.detail ?? ''}` : `Error: ${i.detail}`), h('td', { class: 'small muted' }, use[i.id] ?? '')))))
  $('#logs').textContent = logs.items.map((l) => `${l.at} ${l.level.toUpperCase()} ${l.message}`).join('\n') || 'Sin registros.'
}
$('#probe').addEventListener('click', run(() => renderCosts(true)))

$('#demoBtn').addEventListener('click', run(async () => {
  const r = await api('/v1/demo/load', { method: 'POST' })
  toast(`${r.loaded} campañas FICTICIAS cargadas`)
  refresh()
}))
$('#expJson').addEventListener('click', run(() => download('/v1/export/campaigns.json', `campanas-${today()}.json`)))
$('#expCsv').addEventListener('click', run(() => download('/v1/export/campaigns.csv', `campanas-${today()}.csv`)))
$('#expDrafts').addEventListener('click', run(() => download('/v1/export/drafts.csv', `borradores-${today()}.csv`)))
$('#expCal').addEventListener('click', run(() => download('/v1/export/calendar.csv', `calendario-${today()}.csv`)))
$('#expMetrics').addEventListener('click', run(() => download('/v1/export/metrics.csv', `metricas-${today()}.csv`)))

async function refresh() {
  try {
    await loadStatus()
    if (tab === 'panel') await renderPanel()
    else if (tab === 'clientes') await renderClients()
    else if (tab === 'campanas') await renderCampaigns()
    else if (tab === 'campana') await renderCampaign()
    else if (tab === 'calendario') await renderCalendar()
    else if (tab === 'borradores') await renderDrafts()
    else if (tab === 'metricas') await renderMetrics()
    else if (tab === 'encargos') await renderHandoffs()
    else if (tab === 'autorizaciones') await renderAuths()
    else if (tab === 'costes') await renderCosts()
  } catch (e) {
    toast(e.message, true)
  }
}
refresh()
setInterval(() => {
  if (!document.querySelector('dialog[open]') && !['campanas', 'clientes', 'metricas'].includes(tab)) refresh()
}, 15000)
