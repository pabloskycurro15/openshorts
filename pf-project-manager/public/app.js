// Panel de control de PF PROJECT MANAGER.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfpm-token') || ''
let tab = 'panel'
let status = null
let currentProject = null
let calMonth = null
const AGENT_NAMES = {}
const COLS = [['pendiente', 'Pendiente', ['pendiente', 'lista']], ['asignada', 'Asignada / en curso', ['asignada', 'en_curso']], ['revision', 'En revisión', ['en_revision', 'esperando_correcciones']], ['autorizacion', 'Esperando autorización', ['esperando_autorizacion']], ['bloqueada', 'Bloqueada / fallida', ['bloqueada', 'fallida']], ['hecha', 'Completada', ['completada', 'cancelada']]]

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
const dmy = (d) => (d ? d.split('-').reverse().join('/') : '—')
const eur = (n) => (n === null || n === undefined ? '—' : `${Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 })} €`)
const agentName = (id) => AGENT_NAMES[id] ?? id
const taskLabel = (s) => status?.taskStatuses?.[s] ?? s
function progressEl(p) {
  const fill = h('div')
  fill.style.width = `${p}%`
  return h('span', {}, h('span', { class: 'mini-progress' }, fill), `${p}%`)
}
const healthEl = (p) => h('span', { class: `health h-${p.health}` }, p.healthLabel)
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 7000)
}
async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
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
      sessionStorage.setItem('pfpm-token', token)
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
const empty = (text) => h('p', { class: 'empty' }, text)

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
  const { items } = await api('/v1/agents')
  for (const a of items) AGENT_NAMES[a.id] = a.name
  if (!$('#nType').options.length || $('#nType').options.length === 1) {
    for (const [k, v] of Object.entries(status.projectTypes)) $('#nType').append(h('option', { value: k }, v))
    for (const p of status.priorities) $('#nPriority').append(h('option', { value: p }, p))
  }
  $('#hpd').textContent = status.config.hoursPerDay
}

// ---------- Panel ----------
function projectRow(p) {
  return h('tr', { class: 'click', onclick: () => openProject(p.id) },
    h('td', {}, h('strong', {}, p.title), p.example ? ' ' : '', p.example ? badge('ejemplo', 'FICTICIO') : '', h('div', { class: 'muted small' }, `${p.typeLabel}${p.client ? ` · ${p.client}` : ''}`)),
    h('td', {}, healthEl(p)),
    h('td', {}, progressEl(p.progress)),
    h('td', {}, badge(p.priority, p.priority)),
    h('td', { class: 'small' }, `${dmy(p.deadline)}`, h('div', { class: 'muted' }, `previsto ${dmy(p.projectedEnd)}`)),
    h('td', { class: 'num' }, `${p.tasksDone}/${p.tasksTotal}`),
    h('td', { class: 'small' }, p.agents.filter((a) => !['pf-project-manager'].includes(a)).map(agentName).join(', ')),
    h('td', { class: 'num small' }, eur(p.costs.estimatedEur), p.costs.unknownItems ? h('div', { class: 'muted' }, `${p.costs.unknownItems} sin tarifa`) : '', p.costs.exampleRates ? h('div', { class: 'muted' }, 'tarifas de ejemplo') : '', h('div', { class: 'muted' }, `presupuesto ${eur(p.budgetEur)}`)))
}
function projectTable(list) {
  if (!list.length) return empty('No hay proyectos.')
  return h('table', {}, h('thead', {}, h('tr', {}, ['Proyecto', 'Estado', 'Progreso', 'Prioridad', 'Fecha límite', 'Tareas', 'Responsables', 'Coste estimado'].map((t) => h('th', {}, t)))), h('tbody', {}, list.map(projectRow)))
}
async function renderPanel() {
  const [stats, active, closed, auths, asg] = await Promise.all([api('/v1/stats'), api('/v1/projects?status=en_curso'), api('/v1/projects'), api('/v1/authorizations?status=pendiente'), api('/v1/assignments')])
  $('#kpis').replaceChildren(...[
    [stats.projectsActive, 'Proyectos activos'], [stats.byHealth.bloqueado + stats.byHealth.retrasado, 'Bloqueados o retrasados'], [stats.byHealth.en_riesgo, 'En riesgo'],
    [stats.overdueTasks, 'Tareas fuera de plazo'], [stats.pendingAuthorizations, 'Autorizaciones pendientes'], [eur(stats.estimatedCostEur), `Coste estimado${stats.exampleRatesUsed ? ' (tarifas de ejemplo)' : ''}${stats.unknownCostItems ? ` · ${stats.unknownCostItems} sin tarifa` : ''}`],
  ].map(([v, l]) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l))))
  $('#projects').replaceChildren(projectTable(active.items))
  $('#closed').replaceChildren(projectTable(closed.items.filter((p) => p.status !== 'en_curso')))
  const details = await Promise.all(active.items.filter((p) => p.alerts).map((p) => api(`/v1/projects/${p.id}`)))
  const alerts = details.flatMap((p) => p.alertsList.filter((a) => a.kind !== 'autorizacion').map((a) => ({ ...a, project: p })))
  alerts.sort((a, b) => (a.severity === 'alto' ? 0 : 1) - (b.severity === 'alto' ? 0 : 1))
  $('#alerts').replaceChildren(alerts.length ? h('ul', { class: 'alert-list' }, alerts.map((a) => h('li', {}, badge(a.severity === 'alto' ? 'alto' : 'medio', a.severity), ' ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); openProject(a.project.id) } }, a.project.title), ': ', a.text))) : empty('Sin bloqueos ni alertas.'))
  $('#pendingAuth').replaceChildren(authList(auths.items))
  $('#cAuth').textContent = auths.items.length
  $('#statusBars').replaceChildren(bars(Object.entries(stats.tasksByStatus).filter(([, v]) => v), taskLabel))
  $('#assignments').replaceChildren(asg.items.length ? h('ul', { class: 'alert-list' }, asg.items.map((a) => h('li', {}, h('strong', {}, a.title), ` → ${a.agentName}`, h('div', { class: 'muted small' }, `${a.project} · intento ${a.attempt}/${a.maxAttempts} · límite ${dmy(a.dueDate)}`)))) : empty('Nada que repartir ahora.'))
}

function authList(items) {
  if (!items.length) return empty('Nada pendiente.')
  return h('ul', { class: 'alert-list' }, items.map((a) => h('li', {},
    badge(a.status === 'pendiente' ? 'esperando_autorizacion' : a.status === 'aprobada' ? 'completada' : 'rechazada', a.status), ' ', a.example ? badge('ejemplo', 'FICTICIO') : '', ' ',
    h('strong', {}, a.description), h('div', { class: 'muted small' }, `${a.project_title} · pedida ${fmt(a.created_at)}${a.decided_by ? ` · ${a.status} por ${a.decided_by}` : ''}${a.note ? ` · ${a.note}` : ''}`),
    a.status === 'pendiente' ? h('div', { class: 'row' },
      h('button', { class: 'btn btn-small primary', onclick: run(() => decide(a, true)) }, 'Autorizar'),
      h('button', { class: 'btn btn-small btn-danger', onclick: run(() => decide(a, false)) }, 'Rechazar')) : '')))
}
async function decide(a, approve) {
  const p = await askPass(`${approve ? 'Autorizar' : 'Rechazar'}: ${a.description}`)
  if (!p) return
  await api(`/v1/authorizations/${a.id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: p })
  toast(approve ? 'Autorizado' : 'Rechazado')
  refresh()
}

// ---------- Kanban ----------
async function renderKanban() {
  const [projects, tasks] = await Promise.all([api('/v1/projects?status=en_curso'), api('/v1/tasks')])
  const selP = $('#kProject')
  const selA = $('#kAgent')
  const keepP = selP.value
  const keepA = selA.value
  selP.replaceChildren(h('option', { value: '' }, 'Todos los proyectos activos'), ...projects.items.map((p) => h('option', { value: p.id }, p.title)))
  selA.replaceChildren(h('option', { value: '' }, 'Todos los responsables'), ...[...new Set(tasks.items.map((t) => t.agent))].map((a) => h('option', { value: a }, agentName(a))))
  selP.value = keepP
  selA.value = keepA
  const list = tasks.items.filter((t) => t.projectStatus === 'en_curso' && (!selP.value || t.projectId === selP.value) && (!selA.value || t.agent === selA.value) && ($('#kSub').checked || !t.parentId))
  $('#kanban').replaceChildren(...COLS.map(([, title, states]) => {
    const items = list.filter((t) => states.includes(t.status))
    return h('div', { class: 'kcol' }, h('h3', {}, h('span', {}, title), h('span', {}, String(items.length))), items.map((t) => h('div', { class: `kcard${t.parentId ? ' sub' : ''}${t.overdue ? ' late' : ''}`, onclick: () => openProject(t.projectId) },
      h('div', {}, h('strong', {}, t.title)), h('div', { class: 'muted small' }, t.projectTitle),
      h('div', { class: 'meta' }, badge(t.status, t.statusLabel), h('span', {}, agentName(t.agent)), h('span', {}, `${t.hours} h`), t.dueDate ? h('span', {}, `límite ${dmy(t.dueDate)}`) : '', t.overdue ? badge('critico', 'retrasada') : '', t.example ? badge('ejemplo', 'DEMO') : ''),
      t.blocker && !['completada'].includes(t.status) ? h('div', { class: 'muted small' }, t.blocker) : '')))
  }))
}
for (const id of ['#kProject', '#kAgent', '#kSub']) $(id).addEventListener('change', () => renderKanban())

// ---------- Calendario ----------
async function renderCalendar() {
  if (!calMonth) calMonth = new Date().toISOString().slice(0, 7)
  const [y, m] = calMonth.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const last = new Date(Date.UTC(y, m, 0))
  const from = first.toISOString().slice(0, 10)
  const to = last.toISOString().slice(0, 10)
  const { items } = await api(`/v1/calendar?from=${from}&to=${to}`)
  $('#calTitle').textContent = first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => h('div', { class: 'dow' }, d))
  const offset = (first.getUTCDay() + 6) % 7
  for (let i = 0; i < offset; i++) cells.push(h('div'))
  const today = new Date().toISOString().slice(0, 10)
  for (let d = 1; d <= last.getUTCDate(); d++) {
    const date = `${calMonth}-${String(d).padStart(2, '0')}`
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
    const evs = items.filter((e) => (e.type === 'fecha_limite_proyecto' ? e.date === date : e.date <= date && (e.end ?? e.date) >= date))
    cells.push(h('div', { class: `day${dow === 0 || dow === 6 ? ' off' : ''}${date === today ? ' today' : ''}` }, h('span', { class: 'n' }, String(d)),
      evs.map((e) => h('span', { class: `ev${e.type === 'fecha_limite_proyecto' ? ' deadline' : ''}${e.overdue ? ' late' : ''}`, title: `${e.project} · ${e.title}${e.agent ? ` · ${e.agent}` : ''}`, onclick: () => openProject(e.projectId) }, e.type === 'fecha_limite_proyecto' ? `⚑ ${e.project}` : e.title))))
  }
  $('#cal').replaceChildren(...cells)
}
const shiftMonth = (n) => {
  const [y, m] = calMonth.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  calMonth = d.toISOString().slice(0, 7)
  renderCalendar().catch((e) => toast(e.message, true))
}
$('#calPrev').addEventListener('click', () => shiftMonth(-1))
$('#calNext').addEventListener('click', () => shiftMonth(1))

// ---------- Ficha del proyecto ----------
function openProject(id) {
  currentProject = id
  $('#projTab').hidden = false
  setTab('proyecto')
}
function resultText(r) {
  if (!r) return null
  if (r.files) return `${Object.keys(r.files).length} archivo(s): ${Object.keys(r.files).join(', ')}`
  if (r.result === null || r.result === undefined) return r.note ?? null
  if (Array.isArray(r.result.requirements)) return `${r.result.requirements.length} requisito(s) deducido(s) del encargo`
  if (Array.isArray(r.result.deliverables)) return `${r.result.deliverables.length} entregable(s) reunido(s)${r.result.quality ? ` · calidad: ${r.result.quality.decision}` : ''}`
  if (r.result.decision) return null
  if (r.result.note) return r.result.note
  const s = typeof r.result === 'string' ? r.result : JSON.stringify(r.result)
  return s.length > 300 ? `${s.slice(0, 300)}…` : s
}
async function renderProject() {
  if (!currentProject) return
  const p = await api(`/v1/projects/${currentProject}`)
  const box = $('#project')
  const tasks = p.tasks
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]))
  const ordered = tasks.filter((t) => !t.parentId).flatMap((t) => [t, ...tasks.filter((s) => s.parentId === t.id)])
  const actions = (t) => {
    const out = []
    if (['asignada', 'en_curso', 'bloqueada'].includes(t.status) && t.kind !== 'revision' && !tasks.some((s) => s.parentId === t.id)) {
      out.push(h('button', { class: 'btn btn-small', onclick: run(() => reportDialog(t)) }, 'Informar'))
    }
    if (t.kind === 'revision' && ['bloqueada', 'en_revision'].includes(t.status)) out.push(h('button', { class: 'btn btn-small', onclick: run(() => reviewDialog(t)) }, 'Resultado de PF QUALITY'))
    if (t.status === 'bloqueada') out.push(h('button', { class: 'btn btn-small', onclick: run(async () => { await api(`/v1/tasks/${t.id}/retry`, { method: 'POST', body: {} }); refresh() }) }, 'Reintentar'))
    if (t.status === 'fallida') out.push(h('button', { class: 'btn btn-small', onclick: run(async () => { const pw = await askPass(`Conceder otro intento a «${t.title}»`); if (pw) { await api(`/v1/tasks/${t.id}/retry`, { method: 'POST', body: pw }); refresh() } }) }, 'Otro intento'))
    if (!['completada', 'cancelada'].includes(t.status) && t.agent !== 'pf-project-manager' && t.kind !== 'revision') out.push(h('button', { class: 'btn btn-small', onclick: run(() => reassignDialog(t)) }, 'Reasignar'))
    return out
  }
  box.replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, p.title, ' ', p.example ? badge('ejemplo', 'FICTICIO') : ''), healthEl(p), ' ', badge(p.status, p.statusLabel)),
      p.example ? h('p', { class: 'notice' }, 'Proyecto de demostración: el cliente es ficticio y los avances de los agentes y de PF QUALITY están simulados.') : '',
      h('dl', { class: 'kv' },
        h('dt', {}, 'Encargo'), h('dd', {}, p.request),
        h('dt', {}, 'Tipo'), h('dd', {}, `${p.typeLabel} · plan: ${p.planOrigin}`),
        h('dt', {}, 'Progreso'), h('dd', {}, progressEl(p.progress), ` · ${p.tasksDone}/${p.tasksTotal} tareas · quedan ${p.remainingHours} h`),
        h('dt', {}, 'Fechas'), h('dd', {}, `inicio ${dmy(p.startDate)} · límite ${dmy(p.deadline)} · fin previsto ${dmy(p.projectedEnd)}${p.atRisk ? ' (EN RIESGO)' : ''}`),
        h('dt', {}, 'Presupuesto'), h('dd', {}, `${eur(p.budgetEur)} · estimado ${eur(p.costs.estimatedEur)}${p.costs.unknownItems ? ` + ${p.costs.unknownItems} partida(s) sin tarifa` : ''}${p.costs.exampleRates ? ' (tarifas de EJEMPLO)' : ''} · comprometido ${eur(p.costs.committedEur)}`),
        h('dt', {}, 'PF QUALITY'), h('dd', {}, p.qualityApproved ? badge('APPROVED', 'Aprobado') : badge('pendiente', 'Sin aprobar'))),
      p.planNotes.length ? h('ul', { class: 'small muted' }, p.planNotes.map((n) => h('li', {}, n))) : '',
      p.status === 'en_curso' ? h('div', { class: 'row' },
        h('button', { class: 'btn btn-small', onclick: run(() => budgetDialog(p)) }, 'Cambiar presupuesto'),
        h('button', { class: 'btn btn-small', onclick: run(() => decisionDialog(p)) }, 'Registrar decisión'),
        h('button', { class: 'btn btn-small', onclick: run(() => scopeDialog(p)) }, 'Cambio de alcance'),
        h('button', { class: 'btn btn-small', onclick: run(() => closeDialog(p, 'completar')) }, 'Dar por terminado'),
        h('button', { class: 'btn btn-small btn-danger', onclick: run(() => closeDialog(p, 'cancelar')) }, 'Cancelar proyecto'),
        h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/projects/${p.id}/report`, `informe-${p.id.slice(4, 12)}.json`)) }, 'Informe JSON')) : h('div', { class: 'row' }, h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/projects/${p.id}/report`, `informe-${p.id.slice(4, 12)}.json`)) }, 'Informe JSON'))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Requisitos'), p.requirements.length ? h('ul', {}, p.requirements.map((r) => h('li', {}, r.text, ' ', h('span', { class: 'muted small' }, `(${r.source})`)))) : empty('Sin requisitos: hay que pedirlos al cliente.')),
      h('div', { class: 'card' }, h('h2', {}, 'Alertas'), p.alertsList.length ? h('ul', { class: 'alert-list' }, p.alertsList.map((a) => h('li', {}, badge(a.severity === 'alto' ? 'alto' : 'medio', a.severity), ' ', a.text))) : empty('Sin alertas.'))),
    h('div', { class: 'card' }, h('h2', {}, 'Tareas'), h('p', { class: 'muted small' }, 'Borde naranja = ruta crítica. Las horas y fechas son estimaciones.'),
      h('table', { class: 'tree' }, h('thead', {}, h('tr', {}, ['Tarea', 'Responsable', 'Estado', 'Horas', 'Previsto', 'Límite', 'Depende de', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, ordered.map((t) => h('tr', { class: t.critical && !['completada', 'cancelada'].includes(t.status) ? 'crit' : '' },
          h('td', { class: t.parentId ? 'sub' : '' }, h('strong', {}, t.title), t.round ? h('span', { class: 'muted small' }, ` · ronda ${t.round}`) : '', t.attempts ? h('span', { class: 'muted small' }, ` · intentos ${t.attempts}`) : '',
            t.blocker ? h('div', { class: 'muted small' }, t.blocker) : '', resultText(t.result) ? h('div', { class: 'muted small' }, `Resultado: ${resultText(t.result)}`) : '',
            t.review?.last ? h('div', { class: 'small' }, badge(t.review.last.decision, t.review.last.decision), ` ${t.review.last.score ?? ''} · por ${t.review.last.by}`) : ''),
          h('td', { class: 'small', title: t.assignReason ?? '' }, agentName(t.agent), t.agentExists || ['pf-project-manager', 'persona'].includes(t.agent) ? '' : h('div', { class: 'muted' }, 'aún no existe'), ''),
          h('td', {}, badge(t.status, t.statusLabel), t.overdue ? badge('critico', 'retrasada') : ''),
          h('td', { class: 'num' }, String(t.hours)),
          h('td', { class: 'small' }, t.plannedStart ? `${dmy(t.plannedStart)} → ${dmy(t.plannedEnd)}` : '—'),
          h('td', { class: 'small' }, dmy(t.dueDate)),
          h('td', { class: 'deps' }, t.parentId ? `subtarea de ${byId[t.parentId]?.title}` : t.deps.map((k) => tasks.find((x) => x.key === k && !x.parentId)?.title ?? k).join(', ')),
          h('td', {}, actions(t))))))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Decisiones y cambios de alcance'), p.decisions.length ? h('ul', { class: 'alert-list' }, p.decisions.slice().reverse().map((d) => h('li', {}, badge(d.kind, d.kind), ' ', h('strong', {}, d.title), h('div', { class: 'muted small' }, `${d.by} · ${fmt(d.at)}`), d.detail ? h('pre', { class: 'log' }, d.detail) : '', d.impact ? h('div', { class: 'muted small' }, `Impacto: ${Object.entries(d.impact).map(([k, v]) => `${k} ${v}`).join(' · ')}`) : ''))) : empty('Sin decisiones.')),
      h('div', { class: 'card' }, h('h2', {}, 'Autorizaciones'), authList(p.authorizations.map((a) => ({ ...a, project_title: p.title, example: p.example }))))),
    h('div', { class: 'card' }, h('h2', {}, 'Historial'), h('ul', { class: 'alert-list' }, p.history.map((x) => h('li', { class: 'small' }, h('span', { class: 'muted' }, `${fmt(x.at)} · ${x.actor} · `), x.action.replaceAll('_', ' '), x.detail ? `: ${x.detail}` : '')))))
}

function formDialog(title, fields) {
  return new Promise((resolve) => {
    const inputs = fields.map((f) => {
      const el = f.options ? h('select', {}, f.options.map(([v, l]) => h('option', { value: v }, l))) : f.area ? h('textarea', { rows: 4 }) : h('input', { type: f.type ?? 'text' })
      if (f.value !== undefined) el.value = f.value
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
async function reportDialog(t) {
  const f = await formDialog(`Informar del avance: ${t.title}`, [
    { name: 'status', label: 'Estado', options: [['en_curso', 'En curso'], ['completada', 'Completada'], ['bloqueada', 'Bloqueada'], ['fallida', 'Fallida']] },
    { name: 'progress', label: 'Progreso (%)', type: 'number', value: t.progress },
    { name: 'result', label: 'Resultado o entregable (texto)', area: true },
    { name: 'note', label: 'Nota' },
    { name: 'actualHours', label: 'Horas reales', type: 'number' },
  ])
  if (!f) return
  await api(`/v1/tasks/${t.id}/report`, { method: 'POST', body: { status: f.status, progress: Number(f.progress) || 0, result: f.result || undefined, note: f.note || undefined, actualHours: f.actualHours ? Number(f.actualHours) : undefined, by: 'panel' } })
  toast('Informe registrado')
  refresh()
}
async function reviewDialog(t) {
  const f = await formDialog(`Resultado de la revisión de PF QUALITY: ${t.title}`, [
    { name: 'decision', label: 'Decisión', options: [['APPROVED', 'Aprobado'], ['APPROVED_WITH_NOTES', 'Aprobado con notas'], ['NEEDS_REVISION', 'Necesita correcciones'], ['REJECTED', 'Rechazado'], ['INSUFFICIENT_EVIDENCE', 'Evidencia insuficiente']] },
    { name: 'score', label: 'Puntuación (0–100)', type: 'number' },
    { name: 'corrections', label: 'Correcciones (una por línea)', area: true },
  ])
  if (!f) return
  await api(`/v1/tasks/${t.id}/report`, { method: 'POST', body: { decision: f.decision, score: f.score ? Number(f.score) : undefined, corrections: f.corrections.split('\n').map((s) => s.trim()).filter(Boolean).map((description) => ({ description })), by: 'panel' } })
  refresh()
}
async function reassignDialog(t) {
  const f = await formDialog(`Reasignar: ${t.title}`, [{ name: 'agent', label: 'Responsable', options: Object.entries(AGENT_NAMES).filter(([id]) => id !== 'pf-project-manager'), value: t.agent }, { name: 'reason', label: 'Motivo' }])
  if (!f) return
  await api(`/v1/tasks/${t.id}/reassign`, { method: 'POST', body: { agent: f.agent, reason: f.reason || undefined, by: 'panel' } })
  refresh()
}
async function decisionDialog(p) {
  const f = await formDialog('Registrar una decisión', [{ name: 'title', label: 'Decisión' }, { name: 'detail', label: 'Detalle', area: true }])
  if (!f) return
  await api(`/v1/projects/${p.id}/decisions`, { method: 'POST', body: { ...f, by: 'panel' } })
  refresh()
}
async function scopeDialog(p) {
  const caps = Object.entries(status.capabilities)
  const f = await formDialog('Cambio de alcance (añadir una tarea)', [
    { name: 'reason', label: 'Motivo del cambio' },
    { name: 'title', label: 'Nueva tarea' },
    { name: 'capability', label: 'Capacidad', options: caps },
    { name: 'hours', label: 'Horas estimadas', type: 'number', value: 2 },
    { name: 'deps', label: 'Depende de (clave de tarea, separadas por comas)', value: 'confirmar' },
    { name: 'remove', label: 'Quitar tarea (opcional)', options: [['', '—'], ...p.tasks.filter((t) => !t.parentId && t.status === 'pendiente' && t.kind === 'trabajo').map((t) => [t.id, t.title])] },
  ])
  if (!f) return
  const add = f.title ? [{ title: f.title, capability: f.capability, hours: Number(f.hours), deps: f.deps.split(',').map((s) => s.trim()).filter(Boolean) }] : []
  const r = await api(`/v1/projects/${p.id}/scope`, { method: 'POST', body: { reason: f.reason, add, remove: f.remove ? [f.remove] : [], by: 'panel' } })
  toast(`Impacto: ${r.impact.hours >= 0 ? '+' : ''}${r.impact.hours} h · fin previsto ${dmy(r.impact.projectedEndAfter)}${r.impact.atRisk ? ' · EN RIESGO' : ''}`)
  refresh()
}
async function budgetDialog(p) {
  const amount = h('input', { type: 'number', min: 0, value: p.budgetEur ?? '' })
  const pw = await askPass(`Presupuesto máximo de «${p.title}» (€)`, h('label', {}, 'Nuevo presupuesto', amount))
  if (!pw) return
  await api(`/v1/projects/${p.id}/budget`, { method: 'POST', body: { amountEur: Number(amount.value), passphrase: pw.passphrase, reason: pw.note } })
  toast('Presupuesto actualizado')
  refresh()
}
async function closeDialog(p, action) {
  const warn = action === 'completar' && !p.qualityApproved ? ' SIN la aprobación de PF QUALITY' : ''
  const pw = await askPass(`${action === 'completar' ? 'Dar por terminado' : 'Cancelar'} «${p.title}»${warn}`)
  if (!pw) return
  await api(`/v1/projects/${p.id}/close`, { method: 'POST', body: { action, ...pw } })
  refresh()
}

// ---------- Nuevo encargo ----------
$('#nCreate').addEventListener('click', run(async () => {
  const body = { request: $('#nReq').value, type: $('#nType').value || undefined, deadline: $('#nDeadline').value || undefined, budgetEur: $('#nBudget').value === '' ? undefined : Number($('#nBudget').value), priority: $('#nPriority').value || undefined, planner: $('#nPlanner').value || undefined, by: 'panel' }
  const p = await api('/v1/projects', { method: 'POST', body })
  toast(`Proyecto creado: ${p.title}`)
  $('#nReq').value = ''
  openProject(p.id)
}))

// ---------- Responsables ----------
async function renderAgents() {
  const { items } = await api('/v1/agents')
  $('#agents').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['Responsable', 'Existe', 'Conectado', 'Activas', 'Pendientes', 'Bloqueadas', 'Horas abiertas', 'Capacidades'].map((x) => h('th', {}, x)))),
    h('tbody', {}, items.map((a) => h('tr', {}, h('td', {}, h('strong', {}, a.name)), h('td', {}, a.implemented ? badge('completada', 'sí') : badge('pendiente', 'todavía no')), h('td', {}, a.configured ? 'sí' : 'no'),
      h('td', { class: 'num' }, String(a.active), a.active > a.maxActive ? badge('alto', 'sobrecarga') : ''), h('td', { class: 'num' }, String(a.pending)), h('td', { class: 'num' }, String(a.blocked)), h('td', { class: 'num' }, String(a.hoursOpen)), h('td', { class: 'small muted' }, a.capabilities.join(', ')))))))
}

// ---------- Autorizaciones ----------
async function renderAuths() {
  const { items } = await api('/v1/authorizations')
  $('#auths').replaceChildren(authList(items))
  if (!status.authorizer.configured) $('#auths').prepend(h('p', { class: 'notice bad' }, 'No hay persona responsable configurada: ejecuta «npm run autorizador» en el servidor.'))
}

// ---------- Costes e integraciones ----------
async function renderCosts(probe = false) {
  if (probe) status = await api('/v1/status?probe=1')
  const [stats, active, logs] = await Promise.all([api('/v1/stats'), api('/v1/projects?status=en_curso'), api('/v1/logs')])
  $('#costs').replaceChildren(
    h('p', { class: status.config.ratesConfigured ? 'muted small' : 'notice' }, status.config.ratesConfigured ? 'Tarifas de tarifas.json.' : 'Sin tarifas configuradas (tarifas.json): los proyectos reales muestran «sin tarifa». Los de demostración usan tarifas de EJEMPLO.'),
    h('table', {}, h('thead', {}, h('tr', {}, ['Proyecto', 'Presupuesto', 'Estimado', 'Sin tarifa', 'Comprometido', 'Real'].map((x) => h('th', {}, x)))),
      h('tbody', {}, active.items.map((p) => h('tr', {}, h('td', {}, p.title), h('td', { class: 'num' }, eur(p.budgetEur)), h('td', { class: 'num' }, eur(p.costs.estimatedEur), p.costs.overBudget ? badge('alto', 'supera') : ''), h('td', { class: 'num' }, String(p.costs.unknownItems)), h('td', { class: 'num' }, eur(p.costs.committedEur)), h('td', { class: 'num' }, eur(p.costs.actualEur)))))),
    h('p', { class: 'muted small' }, `Modelos de IA: ${Number(stats.modelCostUsd).toFixed(4)} USD en total.`))
  const m = status.models
  $('#models').replaceChildren(h('dl', { class: 'kv' }, h('dt', {}, 'Planificación'), h('dd', {}, status.config.planner),
    h('dt', {}, 'Presupuesto'), h('dd', {}, `${m.budget.dailyUsd} USD/día · ${m.budget.monthlyUsd} USD/mes · ${m.budget.perProjectUsd} USD/proyecto`),
    h('dt', {}, 'Disponibles'), h('dd', {}, m.models.filter((x) => x.available).map((x) => x.id).join(', ') || 'ninguno: se usan plantillas (coste 0)')))
  $('#integrations').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['Agente', 'Existe', 'Configurado', 'Conexión', 'Uso'].map((x) => h('th', {}, x)))),
    h('tbody', {}, status.integrations.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.implemented ? 'sí' : 'todavía no'), h('td', {}, i.configured ? 'sí' : 'no'), h('td', { class: 'small' }, i.reachable === null ? '—' : i.reachable ? `OK ${i.detail ?? ''}` : `Error: ${i.detail}`), h('td', { class: 'small muted' }, i.direct ? (i.id === 'jarvis' ? i.detail : 'Llamada directa (revisiones)') : 'Recibe tareas a través de JARVIS'))))))
  $('#logs').textContent = logs.items.map((l) => `${l.at} ${l.level.toUpperCase()} ${l.message}`).join('\n') || 'Sin registros.'
}
$('#probe').addEventListener('click', run(() => renderCosts(true)))

$('#demoBtn').addEventListener('click', run(async () => {
  const r = await api('/v1/demo/load', { method: 'POST' })
  toast(`${r.loaded} proyectos FICTICIOS cargados`)
  refresh()
}))
const today = () => new Date().toISOString().slice(0, 10)
$('#expJson').addEventListener('click', run(() => download('/v1/export/projects.json', `proyectos-${today()}.json`)))
$('#expCsv').addEventListener('click', run(() => download('/v1/export/projects.csv', `proyectos-${today()}.csv`)))
$('#expTasks').addEventListener('click', run(() => download('/v1/export/tasks.csv', `tareas-${today()}.csv`)))

async function refresh() {
  try {
    await loadStatus()
    if (tab === 'panel') await renderPanel()
    else if (tab === 'kanban') await renderKanban()
    else if (tab === 'calendario') await renderCalendar()
    else if (tab === 'proyecto') await renderProject()
    else if (tab === 'responsables') await renderAgents()
    else if (tab === 'autorizaciones') await renderAuths()
    else if (tab === 'costes') await renderCosts()
  } catch (e) {
    toast(e.message, true)
  }
}
refresh()
setInterval(() => {
  if (!document.querySelector('dialog[open]')) refresh()
}, 15000)
