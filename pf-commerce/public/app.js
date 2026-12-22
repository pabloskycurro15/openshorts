// Panel de control de PF COMMERCE.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfc-token') || ''
let tab = 'panel'
let status = null
let currentOpp = null
const AGENT_LABEL = { disponible: 'Disponible', trabajando: 'Trabajando', esperando: 'Esperando', completado: 'Completado', error: 'Error' }
const TASK_LABEL = { pendiente: 'Pendiente', en_curso: 'En curso', completado: 'Completado', error: 'Error', omitido: 'Omitido' }
const ACTION_LABEL = { pendiente_autorizacion: 'Pendiente de autorización', autorizada: 'Autorizada', entregada: 'Entregada', rechazada: 'Rechazada', error: 'Error' }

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
function scoreEl(score) {
  if (score === null || score === undefined) return h('span', { class: 'muted' }, '—')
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
      sessionStorage.setItem('pfc-token', token)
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
const statusLabel = (s) => status?.statusLabels?.[s] ?? s
const serviceName = (id) => status?.services?.find((s) => s.id === id)?.name ?? id ?? '—'

// ---------- cabecera ----------
function renderChip(ev) {
  const chip = $('#agentChip')
  chip.replaceChildren(h('span', { class: `dot ${ev.status}` }), h('span', {}, `${AGENT_LABEL[ev.status] ?? ev.status} · ${ev.current_activity}${ev.status === 'trabajando' ? ` · ${ev.progress}%` : ''}`))
}

// ---------- panel ----------
async function loadPanel() {
  const [stats, tasks, actions, daily] = await Promise.all([api('/v1/stats'), api('/v1/tasks'), api('/v1/actions?status=pendiente_autorizacion'), api('/v1/summary/daily')])
  const k = (v, l) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l))
  $('#kpis').replaceChildren(
    k(stats.total, 'Oportunidades'), k(stats.byStatus.pendiente_contacto, 'Pendientes de contacto'), k(stats.scoreBands.alta, 'Prioridad alta (≥70)'),
    k(stats.proposals, 'Con propuesta'), k(stats.actionsPending, 'Esperan autorización'), k(stats.winRate === null ? '—' : `${stats.winRate}%`, 'Ganadas / cerradas'), k(usd(stats.modelCostUsd), 'Gasto en IA'),
  )
  const t = tasks.items[0]
  $('#liveTask').replaceChildren(...(t ? taskView(t, true) : [h('span', { class: 'muted' }, 'Sin encargos todavía.')]))
  $('#pendingActions').replaceChildren(actions.items.length ? h('div', {}, actions.items.map(actionRow)) : h('p', { class: 'muted' }, 'Nada pendiente.'))
  $('#daily').textContent = daily.text
}

function taskView(t, compact = false) {
  const steps = h('ul', { class: 'steps' }, t.steps.map((s) => h('li', {}, badge(s.status, TASK_LABEL[s.status] ?? s.status), h('strong', {}, s.label), h('span', { class: 'muted' }, s.detail ?? ''))))
  const bar = h('div')
  bar.style.width = `${t.progress}%`
  const out = [
    h('div', { class: 'toolbar' }, badge(t.status, TASK_LABEL[t.status]), h('strong', { class: 'grow' }, typeof t.request === 'string' ? t.request : t.request ? JSON.stringify(t.request) : `${t.fichasIncluded} ficha(s)`), h('span', { class: 'muted small' }, `${fmt(t.createdAt)} · ${t.requestedBy}`)),
    h('div', { class: 'progress' }, bar), h('p', { class: 'small muted' }, `${t.progress}% · ${t.current ?? ''}`), steps,
  ]
  if (t.error) out.push(h('div', { class: 'notice bad' }, t.error), h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/tasks/${t.id}/retry`, { method: 'POST', body: {} }); toast('Reintentando'); load() }) }, 'Reintentar'))
  if (t.report && !compact) {
    for (const w of t.report.warnings ?? []) out.push(h('div', { class: 'notice' }, w))
    out.push(h('p', { class: 'small' }, `Recibidas ${t.report.counts.received} · duplicadas ${t.report.counts.duplicatesInBatch} · ya conocidas ${t.report.counts.alreadyKnown} · nuevas ${t.report.counts.new} · propuestas ${t.report.counts.proposals} · coste IA ${usd(t.cost?.c)}`))
    out.push(oppTable(t.report.opportunities.map((o) => ({ ...o, serviceName: o.serviceName }))))
  } else if (t.report) out.push(h('p', { class: 'small' }, `${t.report.counts.scored} oportunidad(es) · ${t.report.counts.proposals} propuesta(s)`))
  return out
}

function actionRow(a) {
  const pass = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Clave del autorizador' })
  return h('div', { class: 'comp' },
    h('div', { class: 'toolbar' }, badge(a.status, ACTION_LABEL[a.status]), h('strong', {}, a.typeLabel), h('span', {}, a.opportunityName ?? ''), h('span', { class: 'muted small grow' }, `pedida por ${a.requestedBy} · ${fmt(a.createdAt)}`)),
    a.detail ? h('p', { class: 'small' }, a.detail) : null,
    a.result ? h('p', { class: 'small muted' }, a.result.message) : null,
    a.status === 'pendiente_autorizacion' ? h('div', { class: 'row' }, pass,
      h('button', { class: 'btn primary', onclick: run(async () => { const r = await api(`/v1/actions/${a.id}/authorize`, { method: 'POST', body: { passphrase: pass.value } }); toast(r.result?.message ?? 'Autorizada'); load() }) }, 'Autorizar'),
      h('button', { class: 'btn btn-danger', onclick: run(async () => { await api(`/v1/actions/${a.id}/reject`, { method: 'POST', body: { actor: 'interfaz' } }); toast('Rechazada'); load() }) }, 'Rechazar')) : null,
  )
}

// ---------- oportunidades ----------
function oppTable(items) {
  if (!items.length) return h('div', { class: 'empty' }, 'No hay oportunidades.')
  return h('table', {},
    h('thead', {}, h('tr', {}, ['Negocio', 'Municipio', 'Puntuación', 'Servicio', 'Estado', 'Próximo paso'].map((t) => h('th', {}, t)))),
    h('tbody', {}, items.map((o) => h('tr', { class: 'click', onclick: () => openOpp(o.id) },
      h('td', {}, h('strong', {}, o.name), o.example ? ' ' : '', o.example ? badge('ejemplo', 'Ficticio') : ''),
      h('td', {}, o.municipality ?? '—'),
      h('td', {}, scoreEl(o.score), ' ', o.band ? badge(o.band, o.band) : ''),
      h('td', {}, o.serviceName ?? serviceName(o.service)),
      h('td', {}, badge(o.status, statusLabel(o.status))),
      h('td', { class: 'small' }, o.nextStep ? `${o.nextStep}${o.nextStepAt ? ` (${fmt(o.nextStepAt)})` : ''}` : '—'),
    ))))
}

async function loadOpps() {
  const qs = new URLSearchParams()
  if ($('#fStatus').value) qs.set('status', $('#fStatus').value)
  if ($('#fService').value) qs.set('service', $('#fService').value)
  if ($('#fQ').value.trim()) qs.set('q', $('#fQ').value.trim())
  const { items } = await api(`/v1/opportunities?${qs}`)
  $('#oppTable').replaceChildren(oppTable(items))
}

function openOpp(id) {
  currentOpp = id
  $('#fichaTab').hidden = false
  switchTab('ficha')
}

async function loadFicha() {
  if (!currentOpp) return
  const o = await api(`/v1/opportunities/${currentOpp}`)
  const c = o.business.contacts
  const contact = (label, f) => h('li', {}, badge(f.status, f.status.replace('_', ' ')), h('strong', {}, label), h('span', {}, f.value ?? ''))
  const comps = (o.scoring?.components ?? []).map((comp) => h('div', { class: 'comp' },
    h('h3', {}, h('span', {}, comp.label), h('span', {}, `${comp.points} / ${comp.max}`)),
    h('ul', {}, comp.reasons.map((r) => h('li', {}, badge(r.nature, r.nature), h('span', {}, r.text))))))
  const sel = h('select', {}, (status.statusOrder ?? Object.keys(status.statusLabels)).map((s) => h('option', { value: s, selected: s === o.status }, statusLabel(s))))
  const reason = h('input', { placeholder: 'Motivo (obligatorio para descartar)' })
  const note = h('input', { class: 'wide', placeholder: 'Nueva nota' })
  const next = h('input', { value: o.nextStep ?? '', placeholder: 'Próximo paso' })
  const nextAt = h('input', { type: 'date', value: o.nextStepAt?.slice(0, 10) ?? '' })
  const actType = h('select', {}, Object.entries(status.actionTypes).map(([k, v]) => h('option', { value: k }, v)))
  const actDetail = h('input', { class: 'wide', placeholder: 'Detalle (opcional)' })
  const p = o.proposal?.content
  $('#ficha').replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, o.name), o.example ? badge('ejemplo', 'FICTICIO') : null, badge(o.status, o.statusLabel)),
      h('p', { class: 'muted' }, `${o.sector ?? 'Sector desconocido'} · ${o.municipality ?? 'Municipio desconocido'} · fuente: ${o.source}${o.business.researchedAt ? ` · investigado ${fmt(o.business.researchedAt)}` : ''}`),
      h('div', { class: 'grid2' },
        h('div', {}, h('h3', {}, 'Datos de contacto'), h('ul', { class: 'steps' }, contact('Web', c.web), contact('Correo', c.email), contact('Teléfono', c.phone), contact('Formulario', c.form), contact('Dirección', c.address), h('li', {}, badge(c.socials.status, c.socials.status.replace('_', ' ')), h('strong', {}, 'Redes'), h('span', {}, c.socials.items.map((s) => s.value).join(' · ')))),
          o.business.evidences.length ? h('div', {}, h('h3', {}, 'Evidencias'), h('ul', {}, o.business.evidences.map((e) => h('li', { class: 'small' }, `${e.verified ? '✓' : '·'} ${e.text}${e.source ? ` (${e.source})` : ''}`)))) : null),
        h('div', {}, h('h3', {}, 'Puntuación comercial'), h('div', {}, scoreEl(o.score), ' ', o.scoring ? badge(o.scoring.band, `prioridad ${o.scoring.band}`) : null),
          h('p', { class: 'small muted' }, o.scoring ? `${o.scoring.summary.facts} hechos · ${o.scoring.summary.estimates} estimaciones · ${o.scoring.summary.hypotheses} hipótesis` : ''),
          h('h3', {}, `Servicio recomendado: ${o.serviceRecommendation?.name ?? '—'}`),
          h('ul', {}, (o.serviceRecommendation?.reasons ?? []).map((r) => h('li', { class: 'small' }, badge(r.nature, r.nature), ' ', r.text))),
          o.serviceRecommendation?.alternatives?.length ? h('p', { class: 'small' }, `Alternativa: ${o.serviceRecommendation.alternatives.map(serviceName).join(', ')}`) : null)),
      h('div', {}, comps),
    ),
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, `Propuesta${o.proposalVersions ? ` (v${o.proposal.version}, ${o.proposal.generator})` : ''}`),
        h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/proposals`, { method: 'POST', body: {} }); toast('Propuesta preparada'); loadFicha() }) }, o.proposal ? 'Rehacer propuesta' : 'Preparar propuesta')),
      p ? h('div', {},
        ...p.warnings.map((w) => h('div', { class: 'notice' }, w)),
        h('pre', { class: 'prop' }, p.proposalText),
        h('h3', {}, 'Presupuesto'), h('p', {}, p.budget.text),
        h('h3', {}, 'Diagnóstico'), h('ul', {}, p.diagnosis.map((d) => h('li', { class: 'small' }, d))),
        h('h3', {}, 'Argumentos'), h('ul', {}, p.arguments.map((a) => h('li', { class: 'small' }, a))),
        h('h3', {}, 'Objeciones'), h('ul', {}, p.objections.map((x) => h('li', { class: 'small' }, h('strong', {}, `«${x.objection}» `), x.answer))),
        h('h3', {}, 'Guion de llamada'), h('ol', {}, p.callScript.map((s) => h('li', { class: 'small' }, s))),
      ) : h('p', { class: 'muted' }, 'Sin propuesta todavía.'),
    ),
    h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', {}, 'Seguimiento'),
        h('div', { class: 'row' }, sel, reason, h('button', { class: 'btn primary', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/status`, { method: 'POST', body: { status: sel.value, reason: reason.value || undefined, actor: 'interfaz' } }); toast('Estado actualizado'); loadFicha() }) }, 'Cambiar estado')),
        h('div', { class: 'row mt' }, next, nextAt, h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/next-step`, { method: 'PUT', body: { text: next.value, dueAt: nextAt.value || undefined } }); toast('Próximo paso guardado'); loadFicha() }) }, 'Guardar próximo paso')),
        h('div', { class: 'row mt' }, note, h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/notes`, { method: 'POST', body: { text: note.value, actor: 'interfaz' } }); loadFicha() }) }, 'Añadir nota')),
        h('ul', {}, o.notes.map((n) => h('li', { class: 'small' }, `${fmt(n.at)} · ${n.author}: ${n.text}`))),
        h('h3', {}, 'Historial'), h('ul', {}, o.history.map((x) => h('li', { class: 'small muted' }, `${fmt(x.at)} · ${x.from_status ? `${statusLabel(x.from_status)} → ` : ''}${statusLabel(x.to_status)} · ${x.actor}${x.reason ? ` · ${x.reason}` : ''}`))),
      ),
      h('div', { class: 'card' }, h('h2', {}, 'Acciones externas'),
        h('p', { class: 'small muted' }, 'PF COMMERCE no llama ni envía nada. Pide la acción y una persona la autoriza con su clave.'),
        h('div', { class: 'row' }, actType, actDetail, h('button', { class: 'btn primary', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/actions`, { method: 'POST', body: { type: actType.value, detail: actDetail.value || undefined, actor: 'interfaz' } }); toast('Acción pendiente de autorización'); loadFicha() }) }, 'Pedir acción')),
        h('div', {}, o.actions.map((a) => actionRow({ ...a, opportunityName: o.name }))),
        h('button', { class: 'btn btn-danger mt', onclick: run(async () => { if (!confirm('¿Borrar todo lo guardado de este negocio?')) return; await api(`/v1/opportunities/${o.id}`, { method: 'DELETE' }); toast('Borrado'); currentOpp = null; $('#fichaTab').hidden = true; switchTab('oportunidades') }) }, 'Borrar negocio'),
      ),
    ),
  )
}

// ---------- propuestas, tareas, costes, estadísticas ----------
async function loadProposals() {
  const { items } = await api('/v1/proposals')
  $('#propList').replaceChildren(...(items.length ? items.map((p) => h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, h('strong', { class: 'grow' }, p.content.title), p.content.example ? badge('ejemplo', 'Ficticio') : null, scoreEl(p.score), badge(p.opportunityStatus, statusLabel(p.opportunityStatus)), h('button', { class: 'btn btn-small', onclick: () => openOpp(p.opportunityId) }, 'Abrir ficha')),
    h('pre', { class: 'prop' }, p.content.proposalText), h('p', { class: 'small muted' }, `v${p.version} · ${p.generator} · ${fmt(p.createdAt)} · ${p.content.budget.text}`))) : [h('div', { class: 'card empty' }, 'Sin propuestas.')]))
}

async function loadTasks() {
  const { items } = await api('/v1/tasks')
  const full = await Promise.all(items.slice(0, 20).map((t) => api(`/v1/tasks/${t.id}`)))
  $('#taskList').replaceChildren(...(full.length ? full.map((t) => h('div', { class: 'card' }, ...taskView(t), h('p', { class: 'small muted' }, `Coste de IA: ${usd(t.cost?.c)} en ${t.cost?.n ?? 0} llamada(s) · intentos ${t.attempts}`))) : [h('div', { class: 'card empty' }, 'Sin encargos.')]))
}

async function loadCosts() {
  const m = status.models
  $('#models').replaceChildren(
    h('p', {}, `Presupuesto: hoy ${usd(m.budget.spentToday)} de ${m.budget.dailyLimit} USD · mes ${usd(m.budget.spentMonth)} de ${m.budget.monthlyLimit} USD`),
    h('p', { class: 'notice' }, m.note),
    h('table', {}, h('thead', {}, h('tr', {}, ['Modelo', 'Proveedor', 'Nombre', 'Precio entrada/salida (USD/M)', 'Disponible'].map((t) => h('th', {}, t)))),
      h('tbody', {}, m.models.map((x) => h('tr', {}, h('td', {}, x.label), h('td', {}, x.provider), h('td', {}, x.model ?? '—'), h('td', {}, x.inputPerM === null ? 'sin precio' : `${x.inputPerM} / ${x.outputPerM}`), h('td', {}, x.available ? badge('disponible', 'Sí') : h('span', { class: 'small muted' }, x.reason)))))),
    h('h3', {}, 'Orden de uso por tipo de trabajo'),
    h('ul', {}, m.roles.map((r) => h('li', { class: 'small' }, `${r.label}: ${r.chain.join(' → ')}`))),
    h('h3', {}, 'Consumo registrado'),
    m.usage.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Modelo', 'Uso', 'Llamadas', 'Correctas', 'Tokens entrada', 'Tokens salida', 'Coste'].map((t) => h('th', {}, t)))), h('tbody', {}, m.usage.map((u) => h('tr', {}, h('td', {}, u.model_id), h('td', {}, u.role), h('td', {}, u.calls), h('td', {}, u.ok), h('td', {}, u.input_tokens), h('td', {}, u.output_tokens), h('td', {}, usd(u.cost_usd))))))
      : h('p', { class: 'muted' }, 'Ninguna llamada a modelos todavía.'),
  )
  $('#integrations').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['Agente', 'Función', 'Estado', 'Variables'].map((t) => h('th', {}, t)))),
    h('tbody', {}, status.integrations.map((i) => h('tr', {}, h('td', {}, h('strong', {}, i.name), i.implemented ? '' : h('div', { class: 'small muted' }, 'aún no existe: adaptador preparado')), h('td', { class: 'small' }, i.role),
      h('td', {}, i.configured ? (i.reachable === false ? badge('error', 'No responde') : badge('disponible', i.reachable ? `Conectado (${i.detail})` : 'Configurado')) : badge('nuevo', 'No conectado')), h('td', { class: 'small hash' }, i.env))))))
  const kv = (k, v) => [h('dt', {}, k), h('dd', {}, v)]
  $('#config').replaceChildren(
    ...kv('Fuente de investigación', `${status.research.label}${status.research.configured ? '' : ' (sin configurar)'}`),
    ...kv('Precios orientativos', status.pricing.configured ? status.pricing.source : status.pricing.error ? `Error: ${status.pricing.error}` : 'Sin configurar (crea servicios.json)'),
    ...kv('Autorizador', status.authorizer.configured ? status.authorizer.name : 'Sin configurar (npm run autorizador)'),
  )
}

async function loadStats() {
  const s = await api('/v1/stats')
  const bars = (title, entries, labeler = (k) => k) => {
    const max = Math.max(1, ...entries.map(([, n]) => n))
    return h('div', { class: 'card' }, h('h2', {}, title), h('div', { class: 'bars' }, entries.map(([k, n]) => {
      const fill = h('div')
      fill.style.width = `${(n * 100) / max}%`
      return h('div', { class: 'row2' }, h('span', {}, labeler(k)), h('span', { class: 'track' }, fill), h('span', {}, String(n)))
    })))
  }
  $('#stats').replaceChildren(
    h('div', { class: 'kpis' }, ...[[s.total, 'Oportunidades'], [s.avgScore ?? '—', 'Puntuación media'], [s.winRate === null ? '—' : `${s.winRate}%`, 'Tasa de cierre ganado'], [s.examples, 'Ficticias (demo)'], [usd(s.modelCostUsd), 'Gasto total en IA']].map(([v, l]) => h('div', { class: 'kpi' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l)))),
    h('div', { class: 'grid2' },
      bars('Por estado', Object.entries(s.byStatus), statusLabel),
      bars('Por servicio recomendado', Object.entries(s.byService), serviceName),
      bars('Por prioridad', Object.entries(s.scoreBands), (k) => `Prioridad ${k}`),
      bars('Por municipio', s.byMunicipality.map((m) => [m.m, m.n])),
    ),
  )
}

// ---------- navegación ----------
function switchTab(name) {
  tab = name
  for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-selected', String(x.dataset.tab === name))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${name}`
  run(load)()
}

async function load() {
  status = await api('/v1/status')
  renderChip(status.agent)
  $('#sourceInfo').textContent = `Investigación: ${status.research.label}${status.research.configured ? '' : ' — sin configurar: define CR_URL o RESEARCH_SOURCE=demo'}. PF COMMERCE no contacta con nadie sin autorización.`
  const fs = $('#fStatus')
  if (fs.options.length === 1) {
    for (const [k, v] of Object.entries(status.statusLabels)) fs.append(h('option', { value: k }, v))
    for (const s of status.services) $('#fService').append(h('option', { value: s.id }, s.name))
  }
  api('/v1/opportunities').then(({ items }) => ($('#cOpp').textContent = items.length)).catch(() => {})
  await ({ panel: loadPanel, oportunidades: loadOpps, ficha: loadFicha, propuestas: loadProposals, tareas: loadTasks, costes: loadCosts, estadisticas: loadStats }[tab])()
}

for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => switchTab(b.dataset.tab))
$('#reqGo').addEventListener('click', run(async () => {
  const t = await api('/v1/tasks', { method: 'POST', body: { request: $('#reqText').value, requestedBy: 'interfaz' } })
  toast(`Encargo recibido (${t.id.slice(0, 13)}…)`)
  poll()
}))
for (const id of ['#fStatus', '#fService']) $(id).addEventListener('change', run(loadOpps))
$('#fQ').addEventListener('input', run(loadOpps))
$('#expJson').addEventListener('click', run(async (e) => { e.preventDefault(); await download('/v1/export/opportunities.json', `oportunidades-${new Date().toISOString().slice(0, 10)}.json`) }))
$('#expCsv').addEventListener('click', run(async (e) => { e.preventDefault(); await download('/v1/export/opportunities.csv', `oportunidades-${new Date().toISOString().slice(0, 10)}.csv`) }))

// Mientras haya un encargo en marcha, se actualiza cada 1,5 s con el progreso real.
let polling = false
async function poll() {
  if (polling) return
  polling = true
  try {
    for (;;) {
      await load()
      if (status.agent.status !== 'trabajando') break
      await new Promise((r) => setTimeout(r, 1500))
    }
  } catch (e) {
    toast(e.message, true)
  } finally {
    polling = false
  }
}
poll()
