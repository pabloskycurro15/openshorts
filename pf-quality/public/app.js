// Panel de control de PF QUALITY.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfq-token') || ''
let tab = 'panel'
let status = null
let current = { chainId: null, reviewId: null }
const SEV = { critico: 'Crítico', alto: 'Alto', medio: 'Medio', bajo: 'Bajo' }
const CHECK = { superada: 'Superada', fallida: 'Fallida', no_verificable: 'Pendiente', no_aplica: 'No aplica' }
const REQ = { cumplido: 'Cumplido', incumplido: 'Incumplido', no_encontrado: 'No encontrado', no_verificable: 'Sin verificar' }
const AGENT_NAMES = {}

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
const usd = (n) => `${Number(n ?? 0).toFixed(4)} USD`
const agentName = (id) => AGENT_NAMES[id] ?? id
function scoreEl(score) {
  if (score === null || score === undefined) return h('span', { class: 'muted' }, 'sin puntuación')
  const fill = h('div')
  fill.style.width = `${score}%`
  return h('span', { class: 'score' }, h('strong', {}, String(score)), h('span', { class: 'bar' }, fill))
}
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
      sessionStorage.setItem('pfq-token', token)
      resolve()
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
function bars(entries, labeler = (k) => k, cls = () => '') {
  const max = Math.max(1, ...entries.map(([, n]) => n))
  return h('div', { class: 'bars' }, entries.map(([k, n]) => {
    const fill = h('div')
    fill.style.width = `${(n * 100) / max}%`
    return h('div', { class: 'row2' }, h('span', {}, badge(cls(k), labeler(k))), h('span', { class: 'track' }, fill), h('span', {}, String(n)))
  }))
}

// ---------- cabecera ----------
function renderChip(ev) {
  const label = status?.agentStatuses?.[ev.status] ?? ev.status
  $('#agentChip').replaceChildren(h('span', { class: `dot ${ev.status}` }), h('span', {}, `${label} · ${ev.current_activity}${['revisando', 'recibiendo'].includes(ev.status) ? ` · ${ev.progress}%` : ''}`))
}

// ---------- panel ----------
async function loadPanel() {
  const [s, list] = await Promise.all([api('/v1/stats'), api('/v1/reviews')])
  const k = (v, l) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l))
  const cs = s.chainsByStatus
  $('#kpis').replaceChildren(
    k(s.reviewsPending, 'Revisiones en curso'), k(s.reviewsCompleted, 'Revisiones completadas'), k(cs.aprobado + cs.aprobado_con_notas + cs.aceptado_por_persona, 'Trabajos aprobados'),
    k(cs.pendiente_correccion + cs.evidencia_insuficiente, 'Pendientes de corrección'), k(cs.esperando_humano, 'Esperan tu decisión'), k(s.avgScore ?? '—', 'Puntuación media'), k(usd(s.modelCostUsd), 'Gasto en IA'),
  )
  $('#sevBars').replaceChildren(bars(Object.entries(s.bySeverity), (x) => SEV[x], (x) => x))
  $('#decBars').replaceChildren(bars(Object.entries(s.byDecision), (x) => status.decisions[x], (x) => x))
  const waiting = list.items.filter((r) => r.chainStatus === 'esperando_humano' && r.status === 'completada')
  const seen = new Set()
  $('#humanList').replaceChildren(waiting.length ? h('div', {}, waiting.filter((r) => !seen.has(r.chainId) && seen.add(r.chainId)).map((r) => h('div', { class: 'comp' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); openReview(r.id) } }, r.title), h('p', { class: 'small muted' }, `${agentName(r.sourceAgent)} · ${r.version} rondas agotadas · ${r.decisionLabel}`)))) : h('p', { class: 'muted' }, 'Nada pendiente.'))
  $('#byAgent').replaceChildren(s.byAgent.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Agente', 'Revisiones', 'Aprobadas', 'Puntuación media'].map((t) => h('th', {}, t)))), h('tbody', {}, s.byAgent.map((a) => h('tr', {}, h('td', {}, agentName(a.agent)), h('td', {}, a.reviews), h('td', {}, a.approved), h('td', {}, a.avgScore ?? '—'))))) : h('p', { class: 'muted' }, 'Sin revisiones.'))
  $('#recent').replaceChildren(revTable(list.items.slice(0, 8)))
}

// ---------- revisiones ----------
function revTable(items) {
  if (!items.length) return h('div', { class: 'empty' }, 'No hay revisiones.')
  return h('table', {},
    h('thead', {}, h('tr', {}, ['Trabajo', 'Agente', 'Tipo', 'Versión', 'Decisión', 'Puntuación', 'Estado del trabajo', 'Fecha'].map((t) => h('th', {}, t)))),
    h('tbody', {}, items.map((r) => h('tr', { class: 'click', onclick: () => openReview(r.id) },
      h('td', {}, h('strong', {}, r.title), r.example ? ' ' : '', r.example ? badge('ejemplo', 'Ficticio') : '', r.project ? h('div', { class: 'small muted' }, r.project) : ''),
      h('td', {}, agentName(r.sourceAgent)),
      h('td', { class: 'small' }, r.workTypeLabel),
      h('td', {}, `v${r.version}`),
      h('td', {}, r.decision ? badge(r.decision, r.decisionLabel) : badge(r.status, r.status === 'error' ? 'Error' : `${r.progress}%`)),
      h('td', {}, scoreEl(r.score)),
      h('td', {}, badge(r.chainStatus, r.chainStatusLabel)),
      h('td', { class: 'small' }, fmt(r.createdAt)),
    ))))
}
async function loadReviews() {
  const qs = new URLSearchParams()
  for (const [id, key] of [['#fAgent', 'agent'], ['#fProject', 'project'], ['#fChain', 'chainStatus'], ['#fDecision', 'decision']]) if ($(id).value) qs.set(key, $(id).value)
  if ($('#fQ').value.trim()) qs.set('q', $('#fQ').value.trim())
  const { items } = await api(`/v1/reviews?${qs}`)
  $('#revTable').replaceChildren(revTable(items))
}

// ---------- ficha ----------
function openReview(id) {
  current.reviewId = id
  $('#fichaTab').hidden = false
  switchTab('ficha')
}
async function loadFicha() {
  if (!current.reviewId) return
  const r = await api(`/v1/reviews/${current.reviewId}`)
  const chain = await api(`/v1/chains/${r.chainId}`)
  current.chainId = chain.id
  const o = r.review
  const versions = h('div', { class: 'versions' }, chain.versions.map((v) => h('button', { class: 'btn btn-small', 'aria-pressed': String(v.id === r.id), onclick: () => openReview(v.id) }, `v${v.version} · ${v.decision ? v.decisionLabel : v.status}${v.score !== null ? ` · ${v.score}` : ''}`)))
  const head = h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, chain.title), chain.example ? badge('ejemplo', 'FICTICIO') : null, badge(chain.status, chain.statusLabel)),
    h('p', { class: 'muted' }, `${agentName(chain.sourceAgent)} · ${r.workTypeLabel}${chain.project ? ` · ${chain.project}` : ''} · máximo ${chain.maxRounds + chain.extraRounds} ronda(s) · profundidad ${r.depth}`),
    versions,
  )
  if (!o) {
    $('#ficha').replaceChildren(head, h('div', { class: 'card' }, r.status === 'error' ? h('div', {}, h('div', { class: 'notice bad' }, r.error), h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/reviews/${r.id}/retry`, { method: 'POST', body: {} }); poll() }) }, 'Repetir revisión')) : h('p', {}, `Revisando… ${r.progress}% · ${r.current ?? ''}`)))
    return
  }
  const decision = h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, `Versión ${r.version}: `, badge(o.decision, o.decisionLabel)), scoreEl(o.score),
      h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/reviews/${r.id}/report`, `informe-${r.id.slice(4, 12)}-v${r.version}.json`)) }, 'Informe JSON'),
      h('button', { class: 'btn btn-small', onclick: run(() => download(`/v1/reviews/${r.id}/report.txt`, `informe-${r.id.slice(4, 12)}-v${r.version}.txt`)) }, 'Informe legible')),
    h('ul', {}, o.reasons.map((x) => h('li', {}, x))),
    o.requiresHuman ? h('div', { class: 'notice' }, 'Requiere revisión de una persona') : null,
    h('p', { class: 'small muted' }, `Requisitos: ${o.requirementsMet === true ? 'todos verificados como cumplidos' : o.requirementsMet === false ? 'hay requisitos sin cumplir' : 'sin verificar del todo'} · criterios evaluados: ${o.coverage}% del peso · modelos: ${o.model.calls ? `${o.model.calls} llamada(s), ${usd(o.model.costUsd)}` : 'no usados (coste 0)'}${o.model.discarded ? ` · ${o.model.discarded} observación(es) del modelo descartadas por no citar el texto` : ''}`),
  )
  // Decisión humana
  let human = null
  if (!['aprobado', 'aceptado_por_persona', 'cerrado_por_persona', 'en_revision'].includes(chain.status)) {
    const pass = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Tu clave' })
    const note = h('input', { placeholder: 'Nota (opcional)' })
    const act = (action, label, cls = 'btn') => h('button', { class: cls, onclick: run(async () => { await api(`/v1/chains/${chain.id}/decision`, { method: 'POST', body: { action, passphrase: pass.value, note: note.value || undefined } }); toast('Decisión registrada'); load() }) }, label)
    human = h('div', { class: 'card' }, h('h2', {}, chain.status === 'esperando_humano' ? 'Rondas agotadas: decide tú' : 'Decisión humana'),
      h('p', { class: 'small muted' }, chain.status === 'esperando_humano' ? 'PF QUALITY ha detenido el ciclo para no entrar en bucle. Puedes conceder una ronda más, aceptar el trabajo tal como está o cerrarlo.' : 'Mientras quedan rondas, JARVIS puede devolver el trabajo al agente. También puedes aceptar o cerrar el trabajo ahora.'),
      h('div', { class: 'row' }, pass, note, chain.status === 'esperando_humano' ? act('ronda_extra', 'Conceder una ronda extra', 'btn primary') : null, act('aceptar', 'Aceptar tal como está'), act('cerrar', 'Cerrar', 'btn btn-danger')))
  }
  for (const d of chain.human) human?.append(h('p', { class: 'small muted' }, `${fmt(d.at)} · ${d.by}: ${d.action}${d.note ? ` — ${d.note}` : ''}`))
  const issues = h('div', { class: 'card' }, h('h2', {}, `Problemas (${o.issues.length})`),
    o.issues.length ? o.issues.map((i) => h('div', { class: 'issue' },
      h('div', { class: 'head' }, badge(i.severity, SEV[i.severity]), h('strong', {}, i.description), i.status ? badge(i.status === 'persistente' ? 'alto' : 'bajo', i.status) : null, i.origin !== 'automática' ? badge('INSUFFICIENT_EVIDENCE', i.origin) : null),
      h('div', { class: 'muted' }, `Evidencia: ${i.evidence}`),
      h('div', {}, `Corrección: ${i.fix}`),
      h('div', { class: 'small muted' }, `Parte: ${i.location} · Criterio: ${status.criteria[i.criterion]} · Corrige: ${agentName(i.responsible)}`))) : h('p', { class: 'muted' }, 'Ninguno.'))
  const reqs = h('div', { class: 'card' }, h('h2', {}, 'Requisitos y restricciones'),
    o.requirements.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Requisito', 'Estado', 'Cómo se comprobó', 'Evidencia'].map((t) => h('th', {}, t)))),
      h('tbody', {}, o.requirements.map((q) => h('tr', {}, h('td', {}, q.text, q.essential ? h('div', { class: 'small' }, badge('critico', 'esencial')) : ''), h('td', {}, badge(q.status, REQ[q.status])), h('td', { class: 'small' }, q.method), h('td', { class: 'small' }, q.evidence, q.note ? h('div', { class: 'muted' }, q.note) : ''))))) : h('p', { class: 'muted' }, 'El encargo no tiene requisitos comprobables.'),
    o.constraints.length ? h('ul', {}, o.constraints.map((c) => h('li', { class: 'small' }, badge(c.status, REQ[c.status]), ` ${c.text} — ${c.evidence}`))) : null)
  const checks = h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h2', {}, 'Comprobaciones realizadas'), h('ul', { class: 'steps' }, o.checks.filter((c) => ['superada', 'fallida'].includes(c.status)).map((c) => h('li', {}, badge(c.status, CHECK[c.status]), h('strong', {}, c.label), h('span', { class: 'muted' }, c.detail))))),
    h('div', { class: 'card' }, h('h2', {}, 'Pendientes (no se han podido verificar)'), o.checks.some((c) => c.status === 'no_verificable') ? h('ul', { class: 'steps' }, o.checks.filter((c) => c.status === 'no_verificable').map((c) => h('li', {}, badge('no_verificable', 'Pendiente'), h('strong', {}, c.label), h('span', { class: 'muted' }, c.detail)))) : h('p', { class: 'muted' }, 'Ninguna.'),
      h('details', {}, h('summary', { class: 'small muted' }, `No aplican (${o.checks.filter((c) => c.status === 'no_aplica').length})`), h('ul', {}, o.checks.filter((c) => c.status === 'no_aplica').map((c) => h('li', { class: 'small muted' }, `${c.label}: ${c.detail}`))))))
  const crit = h('div', { class: 'card' }, h('h2', {}, 'Puntuación por criterio'), h('div', { class: 'bars' }, o.criteria.map((c) => {
    const fill = h('div')
    fill.style.width = `${c.score ?? 0}%`
    return h('div', { class: 'row2' }, h('span', {}, `${c.label} (${c.weight})`), h('span', { class: 'track' }, fill), h('span', {}, c.evaluated ? String(c.score) : '—'))
  })), o.unevaluated.length ? h('p', { class: 'small muted' }, `Sin evaluar (no cuentan en la nota): ${o.unevaluated.join(', ')}`) : null)
  let cmp = null
  if (o.comparison) {
    const c = o.comparison
    const list = (title, items, cls) => h('div', {}, h('h3', {}, `${title} (${items.length})`), h('ul', {}, items.map((i) => h('li', { class: 'small' }, badge(cls, SEV[i.severity]), ` ${i.description}`))))
    cmp = h('div', { class: 'card' }, h('h2', {}, `Comparación con la versión ${c.fromVersion}`),
      h('p', {}, `Puntuación: ${c.scoreDelta === null ? '—' : `${c.scoreDelta >= 0 ? '+' : ''}${c.scoreDelta}`} · antes: ${status.decisions[c.decisionBefore]}`),
      h('div', { class: 'grid2' }, list('Resueltos', c.resolved, 'cumplido'), list('Nuevos', c.new, 'critico'), list('Siguen pendientes', c.persisting, 'alto')),
      c.text?.hunks?.length ? h('details', {}, h('summary', {}, `Cambios en el contenido (+${c.text.added} / −${c.text.removed} líneas)`), h('div', { class: 'diff' }, c.text.hunks.map((x) => h('div', { class: x.type === '+' ? 'add' : x.type === '-' ? 'del' : x.type === '…' ? 'gap' : '' }, `${x.type === '…' ? '⋯' : x.type} ${x.text}`)))) : h('p', { class: 'small muted' }, c.text?.note ?? 'Sin cambios de contenido'))
  }
  $('#ficha').replaceChildren(head, decision, ...(human ? [human] : []), issues, reqs, checks, crit, ...(cmp ? [cmp] : []),
    h('div', { class: 'card' }, h('h2', {}, 'Trabajo revisado'), h('p', { class: 'small muted' }, 'PF QUALITY no modifica el trabajo original.'), h('pre', { class: 'prop' }, r.submitted.preview ?? '(archivos)')))
}

// ---------- nueva revisión ----------
async function submitNew() {
  const text = $('#nResult').value.trim()
  let result = text
  if (/^[[{]/.test(text)) {
    try {
      result = JSON.parse(text)
    } catch {
      result = text
    }
  }
  const r = await api('/v1/reviews', { method: 'POST', body: { sourceAgent: $('#nAgent').value, workType: $('#nType').value, project: $('#nProject').value || undefined, depth: $('#nDepth').value, request: { text: $('#nRequest').value }, result, requestedBy: 'interfaz' } })
  toast('Revisión en marcha')
  current.reviewId = r.id
  $('#fichaTab').hidden = false
  switchTab('ficha')
  poll()
}

// ---------- costes e integraciones ----------
async function loadCosts() {
  const m = status.models
  const b = m.budget
  $('#models').replaceChildren(
    h('p', {}, `Hoy ${usd(b.spentToday)} de ${b.dailyLimit} USD · mes ${usd(b.spentMonth)} de ${b.monthlyLimit} USD · por revisión: ${b.perTaskUsd} USD y ${b.maxCallsPerTask} llamada(s) · profundidad: ${b.depth}`),
    h('p', { class: 'notice' }, m.note),
    h('table', {}, h('thead', {}, h('tr', {}, ['Modelo', 'Proveedor', 'Nombre', 'Precio entrada/salida (USD/M)', 'Disponible'].map((t) => h('th', {}, t)))),
      h('tbody', {}, m.models.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x.provider), h('td', {}, x.model ?? '—'), h('td', {}, x.inputPerM === null ? 'sin precio' : `${x.inputPerM} / ${x.outputPerM}`), h('td', {}, x.available ? badge('APPROVED', 'Sí') : h('span', { class: 'small muted' }, x.reason)))))),
    h('h3', {}, 'Orden de uso'), h('ul', {}, m.roles.map((r) => h('li', { class: 'small' }, `${r.label}: ${r.chain.join(' → ')}`))),
    h('h3', {}, 'Consumo registrado'),
    m.usage.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Modelo', 'Uso', 'Llamadas', 'Correctas', 'Tokens entrada', 'Tokens salida', 'Coste'].map((t) => h('th', {}, t)))), h('tbody', {}, m.usage.map((u) => h('tr', {}, h('td', {}, u.model_id), h('td', {}, u.role), h('td', {}, u.calls), h('td', {}, u.ok), h('td', {}, u.input_tokens), h('td', {}, u.output_tokens), h('td', {}, usd(u.cost_usd)))))) : h('p', { class: 'muted' }, 'Ninguna llamada a modelos todavía: todas las revisiones han usado solo comprobaciones automáticas.'),
  )
  $('#integrations').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['Agente', 'Qué revisa PF QUALITY', 'Estado', 'Variables'].map((t) => h('th', {}, t)))),
    h('tbody', {}, status.integrations.map((i) => h('tr', {}, h('td', {}, h('strong', {}, i.name), i.implemented ? '' : h('div', { class: 'small muted' }, 'aún no existe: interfaz común preparada')), h('td', { class: 'small' }, i.role),
      h('td', {}, i.configured ? (i.reachable === false ? badge('critico', 'No responde') : badge('APPROVED', i.reachable ? `Conectado (${i.detail})` : 'Configurado')) : badge('no_aplica', 'No conectado')), h('td', { class: 'small hash' }, i.env))))))
  const types = Object.keys(status.weights)
  $('#weights').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, [h('th', {}, 'Tipo'), ...Object.values(status.criteria).map((c) => h('th', {}, c))])),
    h('tbody', {}, types.map((t) => h('tr', {}, h('td', {}, status.workTypes[t]), ...Object.keys(status.criteria).map((c) => h('td', {}, status.weights[t][c] || '—')))))),
  h('p', { class: 'small muted' }, `Se aprueba desde ${status.config.approveMin}/100 si no hay problemas críticos ni altos. Máximo ${status.config.maxRounds} rondas de corrección. Los pesos se cambian en criterios.json.`))
}

// ---------- navegación ----------
function switchTab(name) {
  tab = name
  for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-selected', String(x.dataset.tab === name))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${name}`
  run(load)()
}

let filtersReady = false
async function load() {
  status = await api('/v1/status')
  for (const i of status.integrations) AGENT_NAMES[i.id] = i.name
  renderChip(status.agent)
  if (!filtersReady) {
    filtersReady = true
    for (const i of status.integrations) $('#nAgent').append(h('option', { value: i.id }, i.name))
    for (const [k, v] of Object.entries(status.workTypes)) $('#nType').append(h('option', { value: k }, v))
    for (const [k, v] of Object.entries(status.chainStatuses)) $('#fChain').append(h('option', { value: k }, v))
    for (const [k, v] of Object.entries(status.decisions)) $('#fDecision').append(h('option', { value: k }, v))
    $('#nDepth').value = status.config.depth
  }
  const s = await api('/v1/stats')
  for (const [sel, list, lab] of [['#fAgent', s.agents, agentName], ['#fProject', s.projects, (x) => x]]) {
    const el = $(sel)
    const have = new Set([...el.options].map((o) => o.value))
    for (const v of list) if (!have.has(v)) el.append(h('option', { value: v }, lab(v)))
  }
  $('#cRev').textContent = s.reviewsCompleted + s.reviewsPending
  await ({ panel: loadPanel, revisiones: loadReviews, ficha: loadFicha, nueva: async () => {}, costes: loadCosts }[tab])()
}

for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => switchTab(b.dataset.tab))
for (const id of ['#fAgent', '#fProject', '#fChain', '#fDecision']) $(id).addEventListener('change', run(loadReviews))
$('#fQ').addEventListener('input', run(loadReviews))
$('#nGo').addEventListener('click', run(submitNew))
$('#demoBtn').addEventListener('click', run(async () => {
  toast('Revisando los ejemplos ficticios…')
  const r = await api('/v1/demo/load', { method: 'POST', body: {} })
  toast(`${r.loaded} ejemplos FICTICIOS revisados`)
  load()
}))
$('#expJson').addEventListener('click', run(async (e) => { e.preventDefault(); await download('/v1/export/reviews.json', `revisiones-${new Date().toISOString().slice(0, 10)}.json`) }))
$('#expCsv').addEventListener('click', run(async (e) => { e.preventDefault(); await download('/v1/export/reviews.csv', `revisiones-${new Date().toISOString().slice(0, 10)}.csv`) }))

// Mientras haya una revisión en marcha se actualiza con el progreso real (comprobaciones hechas).
let polling = false
async function poll() {
  if (polling) return
  polling = true
  try {
    for (;;) {
      await load()
      if (!['revisando', 'recibiendo'].includes(status.agent.status)) break
      await new Promise((r) => setTimeout(r, 1000))
    }
  } catch (e) {
    toast(e.message, true)
  } finally {
    polling = false
  }
}
poll()
