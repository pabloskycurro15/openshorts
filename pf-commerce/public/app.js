// Panel de control de PF COMMERCE.
const $ = (s) => document.querySelector(s)
let token = sessionStorage.getItem('pfc-token') || ''
let tab = 'panel'
let status = null
let currentOpp = null
let currentFormal = null
let formalVersion = null
let formalVariant = 'detallada'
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
  if (t.report?.module === 'pf-proposals') {
    out.push(h('p', { class: 'small' }, `Propuesta v${t.report.version} · ${PROP_LABEL(t.report.status)} · ${t.report.budget}`), h('button', { class: 'btn btn-small', onclick: () => openFormal(t.report.opportunityId) }, 'Abrir propuesta'))
    if (!compact) for (const w of t.report.warnings ?? []) out.push(h('div', { class: 'notice small' }, w))
    return out
  }
  if (t.report && !compact) {
    for (const w of t.report.warnings ?? []) out.push(h('div', { class: 'notice' }, w))
    out.push(h('p', { class: 'small' }, `Recibidas ${t.report.counts.received} · duplicadas ${t.report.counts.duplicatesInBatch} · ya conocidas ${t.report.counts.alreadyKnown} · nuevas ${t.report.counts.new} · propuestas ${t.report.counts.proposals} · coste IA ${usd(t.cost?.c)}`))
    out.push(oppTable(t.report.opportunities.map((o) => ({ ...o, serviceName: o.serviceName }))))
  } else if (t.report?.counts) out.push(h('p', { class: 'small' }, `${t.report.counts.scored} oportunidad(es) · ${t.report.counts.proposals} propuesta(s)`))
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
    await needsCard(o),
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

// ---------- PF PROPOSALS ----------
// La clave del autorizador nunca se guarda en el navegador.
function askPass(title, extra = null) {
  return new Promise((resolve) => {
    const d = $('#pass-dialog')
    $('#pass-title').textContent = title
    $('#pass-extra').replaceChildren(...(extra ? [extra] : []))
    $('#pass-input').value = ''
    d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? $('#pass-input').value : null), { once: true })
    d.showModal()
  })
}
const PROP_LABEL = (k) => status.proposalStatuses?.[k] ?? k
const QUALIFIED = ['cualificado', 'pendiente_contacto', 'contactado', 'interesado', 'propuesta_enviada']

async function needsCard(o) {
  const [needs, rec] = await Promise.all([api(`/v1/opportunities/${o.id}/needs`), api(`/v1/opportunities/${o.id}/proposal/recommendation`)])
  const formal = await api(`/v1/opportunities/${o.id}/proposal`).catch(() => null)
  const text = h('input', { class: 'wide', placeholder: 'Necesidad tal como la contó el negocio (sin datos personales)' })
  const src = h('select', { 'aria-label': 'Fuente' }, Object.entries(status.needSources).map(([k, v]) => h('option', { value: k }, v)))
  const svc = h('select', { 'aria-label': 'Servicio' }, h('option', { value: '' }, 'Servicio (auto)'), status.services.map((x) => h('option', { value: x.id }, x.name)))
  const ver = h('input', { type: 'checkbox' })
  const by = h('input', { placeholder: 'Quién lo confirmó' })
  const checks = status.services.map((x) => {
    const r = rec.items.find((y) => y.id === x.id)
    return h('label', { class: 'check', title: r ? r.reasons.map((z) => z.text).join(' · ') : '' }, h('input', { type: 'checkbox', value: x.id, checked: r && (r.fromNeeds || !rec.items.some((y) => y.fromNeeds)) ? true : null }), x.name, r ? [' ', badge(r.fromNeeds ? 'verificada' : 'estimacion', r.fromNeeds ? 'necesidad confirmada' : 'recomendado por puntuación')] : '')
  })
  const qualified = QUALIFIED.includes(o.status)
  return h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, 'PF PROPOSALS · necesidades y propuesta formal'), formal ? [badge(formal.status, formal.statusLabel), ' ', h('button', { class: 'btn btn-small', onclick: () => openFormal(o.id) }, `Abrir propuesta v${formal.version}`)] : ''),
    h('p', { class: 'small muted' }, 'Solo las necesidades confirmadas por el propio negocio entran en la propuesta. Lo que sale de la investigación pública queda «pendiente» hasta confirmarlo.'),
    needs.items.length ? h('ul', { class: 'plain' }, needs.items.map((n) => h('li', {}, badge(n.status, n.status === 'verificada' ? 'confirmada' : 'sin confirmar'), ' ', n.text, h('span', { class: 'muted small' }, ` · ${n.sourceLabel}${n.serviceName ? ` · ${n.serviceName}` : ''}${n.verifiedBy ? ` · confirmada por ${n.verifiedBy} el ${fmt(n.verifiedAt)}` : ''} `),
      n.status !== 'verificada' ? h('button', { class: 'btn btn-small', onclick: run(async () => {
        const who = prompt('¿Quién lo confirmó con el negocio?')
        if (!who) return
        const how = prompt('¿Cómo? (cliente_llamada, cliente_reunion, cliente_escrito, formulario)', 'cliente_llamada')
        if (!how) return
        await api(`/v1/needs/${n.id}/verify`, { method: 'POST', body: { verifiedBy: who, source: how } })
        loadFicha()
      }) }, 'Confirmar') : '', ' ', h('button', { class: 'btn btn-small btn-danger', onclick: run(async () => { await api(`/v1/needs/${n.id}`, { method: 'DELETE' }); loadFicha() }) }, 'Quitar')))) : h('p', { class: 'muted small' }, 'Sin necesidades registradas.'),
    h('div', { class: 'row mt' }, text, src, svc, h('label', { class: 'check' }, ver, 'Confirmada por el negocio'), by,
      h('button', { class: 'btn', onclick: run(async () => { await api(`/v1/opportunities/${o.id}/needs`, { method: 'POST', body: { text: text.value, source: src.value, service: svc.value || undefined, verified: ver.checked, verifiedBy: by.value || undefined, actor: 'interfaz' } }); loadFicha() }) }, 'Añadir necesidad')),
    h('h3', {}, 'Servicios de la propuesta'), h('div', { class: 'row' }, checks),
    qualified ? h('button', { class: 'btn primary mt', onclick: run(async () => {
      const services = checks.map((c) => c.querySelector('input')).filter((i) => i.checked).map((i) => i.value)
      if (!services.length) return toast('Elige al menos un servicio', true)
      const out = await api(`/v1/opportunities/${o.id}/proposal`, { method: 'POST', body: { services, actor: 'interfaz' } })
      toast(out.changed ? `Propuesta formal v${out.proposal.version} preparada (borrador)` : 'Sin cambios: se mantiene la versión actual')
      openFormal(o.id)
    }) }, formal ? 'Preparar nueva versión con estos servicios' : 'Preparar propuesta formal') : h('p', { class: 'notice' }, `La oportunidad está «${o.statusLabel}». PF PROPOSALS solo prepara propuestas de oportunidades cualificadas.`),
  )
}

function openFormal(id, version = null) {
  currentFormal = id
  formalVersion = version
  $('#formalTab').hidden = false
  switchTab('formal')
}

function docView(d, variant) {
  const list = (a) => h('ul', {}, a.map((x) => h('li', {}, x)))
  const out = [h('h2', {}, d.title), h('p', {}, d.summary)]
  if (d.intro) out.push(h('p', {}, d.intro))
  if (variant === 'breve') {
    out.push(h('h3', {}, 'Qué os proponemos'), h('ul', {}, d.services.map((s) => h('li', {}, h('b', {}, s.name), `: ${s.pitch}. Plazo orientativo: ${s.scope.weeksText}. ${s.scope.revisionsText}.`))))
    out.push(h('h3', {}, 'Presupuesto orientativo'), h('p', {}, d.budget.text), h('h3', {}, 'Próximo paso'), h('p', {}, d.nextSteps[0]), h('p', { class: 'muted small' }, `${d.disclaimers[0]} ${d.disclaimers[1]}`))
    return out
  }
  out.push(h('h3', {}, 'Diagnóstico de la situación actual'))
  if (d.needs.length) out.push(h('h4', {}, 'Lo que nos habéis contado'), h('ul', {}, d.needs.map((n) => h('li', {}, n.text, h('span', { class: 'muted small' }, ` (${n.sourceLabel}, ${fmt(n.verifiedAt)})`)))))
  if (d.context.length) out.push(h('h4', {}, 'Lo que hemos visto en información pública'), list(d.context))
  if (!d.needs.length && !d.context.length) out.push(h('p', { class: 'muted' }, 'Todavía no hay datos confirmados para un diagnóstico.'))
  out.push(h('h3', {}, 'Servicios y alcance'))
  for (const s of d.services) out.push(h('h4', {}, s.name, ' ', badge(s.scope.deliverablesOrigin === 'plantilla' ? 'pendiente' : 'verificada', `entregables: ${s.scope.deliverablesOrigin}`)), h('p', { class: 'small' }, s.reasons.map((r) => r.text).join(' · ')),
    h('p', { class: 'small muted' }, 'Objetivos (no son resultados garantizados):'), list(s.objectives), h('p', { class: 'small muted' }, 'Entregables:'), list(s.scope.deliverables),
    h('p', {}, h('b', {}, 'Plazo orientativo: '), s.scope.weeksText, ' · ', h('b', {}, 'Revisiones: '), s.scope.revisionsText), s.scope.excluded.length ? h('p', { class: 'small' }, `No incluye: ${s.scope.excluded.join('; ')}`) : '')
  out.push(h('h3', {}, 'Presupuesto orientativo'))
  if (d.budget.lines.length) out.push(h('table', {}, h('tbody', {}, d.budget.lines.map((l) => h('tr', {}, h('td', {}, l.label, l.origin === 'persona' ? ' (ajustado)' : l.origin === 'ejemplo' ? ' [ejemplo]' : ''), h('td', { class: 'n' }, l.text))), d.budget.totals.map((t) => h('tr', {}, h('td', {}, h('b', {}, `Total por ${t.unit}`)), h('td', { class: 'n' }, h('b', {}, t.text)))))))
  out.push(h('p', {}, d.budget.text), h('h3', {}, 'Condiciones'), list([`Validez: ${d.terms.validity}`, `Impuestos: ${d.terms.tax}`, `Forma de pago: ${d.terms.payment}`]))
  if (d.assumptions.length) out.push(h('h3', {}, 'Supuestos (por confirmar)'), list(d.assumptions))
  out.push(h('h3', {}, 'Próximos pasos'), h('ol', {}, d.nextSteps.map((x) => h('li', {}, x))), h('div', { class: 'muted small' }, d.disclaimers.map((x) => h('p', {}, x))))
  return out
}

function editForm(p) {
  const d = p.doc
  const forms = d.services.map((s) => {
    const opt = status.optionalItems?.[s.id] ?? []
    const f = {
      id: s.id, deliverables: h('textarea', {}, s.scope.deliverables.join('\n')), wmin: h('input', { class: 'num', type: 'number', min: 1, value: s.scope.weeks?.min ?? '' }), wmax: h('input', { class: 'num', type: 'number', min: 1, value: s.scope.weeks?.max ?? '' }),
      rev: h('input', { class: 'num', type: 'number', min: 0, value: s.scope.revisions ?? '' }), pmin: h('input', { class: 'num', type: 'number', min: 0, placeholder: 'mín' }), pmax: h('input', { class: 'num', type: 'number', min: 0, placeholder: 'máx' }), preason: h('input', { placeholder: 'Motivo del ajuste de precio' }),
      items: opt.map((it) => h('input', { type: 'checkbox', value: it.id, checked: s.lines.some((l) => l.label.endsWith(`· ${it.label}`)) ? true : null })),
    }
    f.el = h('div', { class: 'svc-edit' }, h('b', {}, s.name), h('label', {}, 'Entregables (uno por línea)', f.deliverables),
      h('div', { class: 'row' }, h('label', {}, 'Semanas mín.', f.wmin), h('label', {}, 'Semanas máx.', f.wmax), h('label', {}, 'Revisiones', f.rev), h('label', {}, 'Precio mín.', f.pmin), h('label', {}, 'Precio máx.', f.pmax), h('label', { class: 'grow' }, 'Motivo', f.preason)),
      opt.length ? h('div', { class: 'row' }, opt.map((it, i) => h('label', { class: 'check' }, f.items[i], `${it.label} (${it.min}–${it.max} ${it.unit})`))) : '')
    return f
  })
  const intro = h('textarea', { placeholder: 'Introducción personalizada (opcional; sin promesas de resultados)' }, d.intro ?? '')
  return h('details', { class: 'mt' }, h('summary', {}, 'Ajustar alcance, plazos, revisiones o precio (crea una versión nueva)'),
    h('div', { class: 'svc-edit' }, h('label', {}, 'Introducción', intro)), forms.map((f) => f.el),
    h('button', { class: 'btn primary', onclick: run(async () => {
      const overrides = {}
      for (const f of forms) {
        const o = { deliverables: f.deliverables.value.split('\n').map((x) => x.trim()).filter(Boolean), items: f.items.filter((i) => i.checked).map((i) => i.value) }
        if (f.wmin.value) o.weeks = { min: Number(f.wmin.value), max: Number(f.wmax.value || f.wmin.value) }
        if (f.rev.value !== '') o.revisions = Number(f.rev.value)
        if (f.pmin.value) o.price = { min: Number(f.pmin.value), max: Number(f.pmax.value || f.pmin.value), reason: f.preason.value }
        overrides[f.id] = o
      }
      const out = await api(`/v1/opportunities/${p.opportunityId}/proposal`, { method: 'POST', body: { services: d.services.map((s) => s.id), overrides, intro: intro.value || undefined, actor: 'interfaz' } })
      toast(out.changed ? `Versión ${out.proposal.version} creada` : 'Sin cambios')
      openFormal(p.opportunityId)
    }) }, 'Crear versión nueva'))
}

async function loadFormal() {
  if (!currentFormal) return
  const id = currentFormal
  const p = await api(`/v1/opportunities/${id}/proposal${formalVersion ? `?version=${formalVersion}` : ''}`)
  const [vs, hs] = await Promise.all([api(`/v1/opportunities/${id}/proposal/versions`), api(`/v1/opportunities/${id}/proposal/history`)])
  const base = `/v1/opportunities/${id}/proposal`
  const isCur = p.shownVersion === p.version
  const vq = isCur ? '' : `&version=${p.shownVersion}`
  const act = (label, fn, cls = 'btn') => h('button', { class: cls, onclick: run(async () => { await fn(); openFormal(id, formalVersion) }) }, label)
  const fname = (ext) => `propuesta-v${p.shownVersion}-${formalVariant}${p.approvedShown ? '' : '-borrador'}.${ext}`
  const can = (...st) => isCur && st.includes(p.status)
  const q = p.quality?.last
  $('#formal').replaceChildren(
    h('div', { class: 'card' },
      h('div', { class: 'toolbar' }, h('h2', { class: 'grow' }, p.opportunityName), p.example ? badge('ejemplo', 'FICTICIO') : null, badge(p.status, p.statusLabel), h('button', { class: 'btn btn-small', onclick: () => openOpp(id) }, 'Ficha')),
      h('p', { class: 'muted small' }, `Versión mostrada ${p.shownVersion} de ${p.version}${p.approvedVersion ? ` · aprobada la v${p.approvedVersion} por ${p.approvedBy} (${fmt(p.approvedAt)})` : ' · sin aprobar'}${p.sent ? ` · enviada por ${p.sent.by} (${p.sent.channel}, ${fmt(p.sent.at)})` : ''}${p.pmProject ? ` · proyecto ${p.pmProject.projectId} en PF PROJECT MANAGER` : ''}`),
      !p.approvedShown ? h('div', { class: 'notice' }, `BORRADOR · la versión ${p.shownVersion} no está aprobada. No se debe enviar.`) : null,
      ...p.checks.blocking.map((b) => h('div', { class: 'notice bad' }, b)),
      p.checks.warnings.length ? h('details', {}, h('summary', { class: 'small' }, `${p.checks.warnings.length} aviso(s) para revisar antes de aprobar`), h('ul', {}, p.checks.warnings.map((w) => h('li', { class: 'small' }, w)))) : null,
      q ? h('p', { class: 'small' }, `PF QUALITY (v${q.version}): ${q.decision ?? q.chainStatus}${q.score !== null ? ` · ${q.score}/100` : ''}${q.corrections.length ? ` · ${q.corrections.length} corrección(es): ${q.corrections.map((c) => c.description).join('; ')}` : ''}`) : null,
      h('div', { class: 'actions' },
        can('borrador', 'revisada', 'pendiente_aprobacion') ? act('Pedir revisión a PF QUALITY', () => api(`${base}/quality`, { method: 'POST', body: { actor: 'interfaz' } }).then(() => toast('Enviada a PF QUALITY'))) : null,
        p.status === 'en_revision' ? act('Consultar revisión', () => api(`${base}/quality/refresh`, { method: 'POST', body: {} }).then((r) => toast(r.done ? 'Revisión recibida' : 'PF QUALITY todavía está revisando'))) : null,
        can('borrador', 'revisada', 'en_revision') ? act('Pedir aprobación', () => api(`${base}/request-approval`, { method: 'POST', body: { actor: 'interfaz' } })) : null,
        can('borrador', 'revisada', 'pendiente_aprobacion', 'en_revision') && !p.checks.blocking.length ? act(`Aprobar v${p.version}`, async () => {
          const ack = h('input', { type: 'checkbox' })
          const extra = p.checks.warnings.length ? h('div', {}, h('ul', {}, p.checks.warnings.map((w) => h('li', { class: 'small' }, w))), h('label', { class: 'check' }, ack, 'He revisado los avisos y apruebo esta versión')) : h('p', { class: 'small' }, 'Aprobar no envía nada.')
          const pass = await askPass(`Aprobar la propuesta v${p.version} de ${p.opportunityName}`, extra)
          if (pass === null) return
          await api(`${base}/approve`, { method: 'POST', body: { passphrase: pass, version: p.version, acknowledgeWarnings: p.checks.warnings.length ? ack.checked : undefined } })
          toast('Propuesta aprobada. No se ha enviado nada.')
        }, 'btn primary') : null,
        can('revisada', 'pendiente_aprobacion', 'aprobada', 'en_revision') ? act('Devolver a borrador', async () => { const r = prompt('Motivo'); if (r) await api(`${base}/back-to-draft`, { method: 'POST', body: { reason: r, actor: 'interfaz' } }) }) : null,
        p.status === 'aprobada' ? act('Registrar que la he enviado', async () => {
          const ch = h('select', {}, [['correo', 'Por correo'], ['en_persona', 'En persona'], ['otro', 'Otro']].map(([k, v]) => h('option', { value: k }, v)))
          const pass = await askPass(`Registrar el envío de la v${p.approvedVersion} (la enviaste tú)`, h('label', {}, 'Canal', ch))
          if (pass === null) return
          await api(`${base}/sent`, { method: 'POST', body: { passphrase: pass, version: p.approvedVersion, channel: ch.value } })
        }) : null,
        p.status === 'enviada' ? ['aceptada', 'rechazada'].map((dec) => act(dec === 'aceptada' ? 'El cliente la aceptó' : 'El cliente la rechazó', async () => {
          const note = h('input', { placeholder: 'Nota (opcional)' })
          const pass = await askPass(dec === 'aceptada' ? 'Registrar la ACEPTACIÓN del cliente' : 'Registrar el rechazo del cliente', h('label', {}, 'Nota', note))
          if (pass === null) return
          await api(`${base}/decision`, { method: 'POST', body: { passphrase: pass, decision: dec, note: note.value || undefined } })
        }, dec === 'aceptada' ? 'btn primary' : 'btn')) : null,
        p.status === 'aceptada' && !p.pmProject ? act('Crear proyecto en PF PROJECT MANAGER', async () => {
          const pass = await askPass('Crear el proyecto en PF PROJECT MANAGER')
          if (pass !== null) await api(`${base}/pm-project`, { method: 'POST', body: { passphrase: pass } })
        }) : null,
        !['aceptada', 'retirada'].includes(p.status) ? act('Retirar', async () => { const r = prompt('Motivo de la retirada'); if (r) await api(`${base}/withdraw`, { method: 'POST', body: { reason: r, actor: 'interfaz' } }) }, 'btn btn-danger') : null),
      h('div', { class: 'actions' }, h('span', { class: 'muted small' }, 'Ver:'),
        ['breve', 'detallada'].map((v) => h('button', { class: `btn btn-small${formalVariant === v ? ' primary' : ''}`, onclick: () => { formalVariant = v; loadFormal() } }, v === 'breve' ? 'Versión breve' : 'Versión detallada')),
        h('span', { class: 'muted small' }, ' Exportar:'),
        ['md', 'json', 'html'].map((f) => h('button', { class: 'btn btn-small', onclick: run(() => download(`${base}/export.${f}?variant=${formalVariant}${vq}`, fname(f))) }, f.toUpperCase())),
        status.pdf?.available ? h('button', { class: 'btn btn-small', onclick: run(() => download(`${base}/export.pdf?variant=${formalVariant}${vq}`, fname('pdf'))) }, 'PDF') : h('span', { class: 'muted small', title: status.pdf?.note }, 'PDF no disponible (exporta HTML e imprímelo)')),
      isCur && !['enviada', 'aceptada'].includes(p.status) ? editForm(p) : null),
    h('div', { class: 'grid-formal' },
      h('div', { class: 'card doc' }, docView(p.doc, formalVariant)),
      h('div', {},
        h('div', { class: 'card' }, h('h2', {}, 'Versiones'), h('ul', { class: 'plain' }, vs.items.map((v) => h('li', {}, h('b', {}, `v${v.version}`), v.version === p.approvedVersion ? [' ', badge('aprobada', 'aprobada')] : '', ` · ${fmt(v.createdAt)} · ${v.generatedBy}`, h('div', { class: 'muted small' }, `${v.services.join(', ')} · ${v.budget}`), v.version !== p.shownVersion ? h('button', { class: 'btn btn-small', onclick: () => openFormal(id, v.version) }, 'Ver') : '')))),
        h('div', { class: 'card' }, h('h2', {}, 'Historial'), h('ul', { class: 'plain' }, hs.items.map((x) => h('li', {}, h('b', {}, x.action.replace(/_/g, ' ')), x.version ? ` v${x.version}` : '', ` · ${x.actor} · ${fmt(x.at)}`, x.detail ? h('div', { class: 'muted small' }, x.detail) : '')))),
        h('div', { class: 'card' }, h('h2', {}, 'Uso interno (no va al cliente)'), h('ul', {}, [...p.doc.internal.warnings, ...p.doc.internal.edits, ...p.doc.internal.pendingNeeds.map((n) => `Sin confirmar: ${n.text}`)].map((w) => h('li', { class: 'small' }, w))))),
    ),
  )
}

// ---------- propuestas, tareas, costes, estadísticas ----------
async function loadProposals() {
  const fq = $('#fpStatus').value
  const formal = await api(`/v1/formal-proposals${fq ? `?status=${fq}` : ''}`)
  $('#formalList').replaceChildren(formal.items.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Negocio', 'Servicios', 'Presupuesto orientativo', 'Estado', 'Versión', 'PF QUALITY', 'Actualizada'].map((x) => h('th', {}, x)))),
    h('tbody', {}, formal.items.map((p) => h('tr', { class: 'clickable', onclick: () => openFormal(p.opportunityId) }, h('td', {}, p.name, p.example ? [' ', badge('ejemplo', 'FICTICIO')] : ''), h('td', { class: 'small' }, p.services.join(', ')), h('td', { class: 'small' }, p.budget), h('td', {}, badge(p.status, p.statusLabel)), h('td', {}, `v${p.version}${p.approvedVersion ? ` (aprobada v${p.approvedVersion})` : ''}`), h('td', { class: 'small' }, p.quality ? `${p.quality.decision ?? p.quality.chainStatus}${p.quality.score !== null ? ` · ${p.quality.score}/100` : ''}` : '—'), h('td', { class: 'small' }, fmt(p.updatedAt)))))) : h('p', { class: 'muted' }, 'Sin propuestas formales con este filtro.'))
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
  if ($('#fpStatus').options.length === 1) for (const [k, v] of Object.entries(status.proposalStatuses ?? {})) $('#fpStatus').append(h('option', { value: k }, v))
  await ({ panel: loadPanel, oportunidades: loadOpps, ficha: loadFicha, propuestas: loadProposals, formal: loadFormal, tareas: loadTasks, costes: loadCosts, estadisticas: loadStats }[tab])()
}

for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => switchTab(b.dataset.tab))
$('#reqGo').addEventListener('click', run(async () => {
  const t = await api('/v1/tasks', { method: 'POST', body: { request: $('#reqText').value, requestedBy: 'interfaz' } })
  toast(`Encargo recibido (${t.id.slice(0, 13)}…)`)
  poll()
}))
for (const id of ['#fStatus', '#fService']) $(id).addEventListener('change', run(loadOpps))
$('#fpStatus').addEventListener('change', run(loadProposals))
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
