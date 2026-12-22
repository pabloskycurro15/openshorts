// Interfaz mínima: negocios recibidos, borradores e historial.
const $ = (s) => document.querySelector(s)
const STATUS = { borrador: 'Borrador', pendiente_revision: 'Pendiente de revisión', aprobado: 'Aprobado', descartado: 'Descartado' }
const TASK = { pendiente: 'Pendiente', en_curso: 'En curso', redactando: 'Redactando', completado: 'Completado', parcial: 'Parcial', error: 'Error', omitido: 'Ya tenía borrador' }
const LEVEL = { bloqueo: 'Bloquea', confirmar: 'Confirmar', aviso: 'Aviso' }
const ACTION = {
  creado: 'Creado', regenerado: 'Rehecho', editado: 'Editado', enviado_a_revision: 'A revisión', aprobado: 'Aprobado', aprobacion_anulada: 'Aprobación anulada',
  descartado: 'Descartado', reabierto: 'Reabierto', tarea_creada: 'Tarea creada', tarea_terminada: 'Tarea terminada', error: 'Error', negocio_borrado: 'Negocio borrado', correo_soporte: 'Correo de soporte', evidencias: 'Evidencias', modelo_registrado: 'Modelo registrado',
}

let token = sessionStorage.getItem('pfew-token') || ''
let tab = 'negocios'
let status = null
let businesses = []
let drafts = []
let tasks = []
let supportEmails = []
const selected = new Set()
const selectedDrafts = new Set()
const openDrafts = new Set()
const dirty = new Set()

// ---------- utilidades ----------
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
const badge = (code, label) => h('span', { class: `badge b-${code}` }, label ?? STATUS[code] ?? TASK[code] ?? LEVEL[code] ?? code)
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 6000)
}
async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(path, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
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
      sessionStorage.setItem('pfew-token', token)
      resolve()
    }, { once: true })
    d.showModal()
  })
}
async function download(path, name) {
  try {
    const res = await api(path, { raw: true })
    if (!res.ok) throw new Error(`Error HTTP ${res.status}`)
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
const run = (fn) => async (...args) => {
  try {
    await fn(...args)
  } catch (e) {
    toast(e.message, true)
  }
}

// ---------- carga ----------
async function refresh() {
  ;[status, { items: businesses }, { items: drafts }, { items: tasks }, { items: supportEmails }] = await Promise.all([api('/v1/status'), api('/v1/businesses'), api('/v1/drafts'), api('/v1/tasks'), api('/v1/support/emails')])
  renderStatus()
  renderBusinesses()
  if (!dirty.size) renderDrafts()
  renderHistory()
  renderSupport()
  $('#c-soporte').textContent = supportEmails.length
  $('#c-negocios').textContent = businesses.length
  $('#c-borradores').textContent = drafts.filter((d) => d.status !== 'descartado').length
  $('#c-historial').textContent = tasks.length
  const busy = tasks.some((t) => ['pendiente', 'en_curso'].includes(t.status))
  renderActive(tasks.find((t) => ['pendiente', 'en_curso'].includes(t.status)))
  clearTimeout(refresh.timer)
  if (busy) refresh.timer = setTimeout(() => refresh().catch(() => {}), 1500)
}

function renderStatus() {
  const model = status.models.find((m) => m.default)
  $('#status').replaceChildren(
    badge(status.agencyConfigured ? 'aprobado' : 'descartado', status.agencyConfigured ? `PF Digital: ${status.services.length} servicio(s)` : 'PF Digital sin configurar'),
    badge(model ? 'aprobado' : 'borrador', model ? `IA: ${model.label}` : 'Sin modelo de IA'),
    badge(status.contactResearcherConfigured ? 'aprobado' : 'borrador', status.contactResearcherConfigured ? 'Contact Researcher: conectado' : 'Contact Researcher: sin configurar'))
  const notes = []
  if (!status.agencyConfigured) notes.push(h('div', { class: 'notice bad' }, `${status.agencyError} Mientras tanto puedes probar con los ejemplos ficticios.`))
  else if (status.agencyGaps.length) notes.push(h('div', { class: 'notice' }, `Faltan datos de PF Digital en agencia.json (${status.agencyGaps.join(', ')}). Los borradores saldrán con [huecos] y no se podrán aprobar hasta rellenarlos.`))
  $('#notices').replaceChildren(...notes)
  // Servicios: los de PF Digital y, si hay ejemplos, también los ficticios.
  const sel = $('#service')
  const cur = sel.value
  const opt = (s) => h('option', { value: s.id }, `${typeof s.name === 'string' ? s.name : s.name?.es ?? s.id}${s.price ? '' : ' (sin precio)'}`)
  const groups = []
  if (status.services.length) groups.push(h('optgroup', { label: 'PF Digital' }, status.services.map(opt)))
  if (businesses.some((b) => b.example)) groups.push(h('optgroup', { label: 'Solo para ejemplos ficticios' }, status.exampleServices.map(opt)))
  sel.replaceChildren(...groups)
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur
}

function renderActive(t) {
  if (!t) return $('#active').replaceChildren()
  const pct = Math.round((t.progress.done / t.progress.total) * 100)
  $('#active').replaceChildren(h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, badge(t.status), h('strong', {}, `Redactando ${t.progress.done} de ${t.progress.total}`), h('span', { class: 'muted small grow' }, t.id)),
    h('div', { class: 'progress' }, h('div', { style: null, 'data-w': pct }))))
  $('#active .progress > div').style.width = `${pct}%`
}

// ---------- negocios ----------
function renderBusinesses() {
  if (!businesses.length) return $('#businesses').replaceChildren(h('div', { class: 'empty' }, 'Todavía no hay negocios. Impórtalos del Contact Researcher o carga los ejemplos ficticios.'))
  const rows = businesses.map((b) => h('tr', {},
    h('td', {}, h('input', { type: 'checkbox', checked: selected.has(b.id), onchange: (e) => (e.target.checked ? selected.add(b.id) : selected.delete(b.id)), 'aria-label': `Seleccionar ${b.name}` })),
    h('td', {}, h('strong', {}, b.name), ' ', b.example ? badge('ejemplo', 'EJEMPLO FICTICIO') : null, h('div', { class: 'small muted' }, [b.sector, b.city].filter(Boolean).join(' · '))),
    h('td', {}, b.emails.verified.length ? b.emails.verified.map((e) => h('div', {}, e, ' ', badge('aprobado', 'verificado'))) : h('span', { class: 'muted' }, 'sin correo verificado'),
      b.emails.unverified.map((e) => h('div', { class: 'small muted' }, `${e} (sin confirmar)`))),
    h('td', { class: 'small' }, b.need ? h('div', { class: 'muted' }, `Hipótesis: ${b.need.label}`) : null,
      b.evidences.map((e, i) => h('div', {}, e.verified ? badge('aprobado', 'verificada') : badge('borrador', 'sin verificar'), ' ', e.text,
        h('button', { class: 'btn btn-small', title: 'Quitar', onclick: run(() => saveEvidences(b, b.evidences.filter((_, j) => j !== i))) }, '×'))),
      h('button', { class: 'btn btn-small', onclick: run(() => addEvidence(b)) }, '+ evidencia')),
    h('td', {}, b.drafts.length ? b.drafts.map((d) => h('div', {}, badge(d.status), h('span', { class: 'small muted' }, ` ${d.serviceId}`))) : h('span', { class: 'muted small' }, 'sin borrador')),
    h('td', {}, h('button', { class: 'btn btn-small', title: 'Borrar el negocio y sus borradores', onclick: run(() => forget(b)) }, 'Borrar'))))
  $('#businesses').replaceChildren(h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Negocio'), h('th', {}, 'Correo comercial'), h('th', {}, 'Necesidad y evidencias'), h('th', {}, 'Borradores'), h('th', {}, ''))),
    h('tbody', {}, rows)))
}

async function saveEvidences(b, list) {
  await api(`/v1/businesses/${encodeURIComponent(b.id)}/evidences`, { method: 'PUT', body: { evidences: list, actor: 'interfaz' } })
  refresh()
}
async function addEvidence(b) {
  const text = prompt(`Oportunidad de «${b.name}», tal como iría en el correo después de «Nos hemos fijado en que…»\n(p. ej. «vuestra web no tiene horario»)`)
  if (!text?.trim()) return
  const source = prompt('¿Dónde lo has comprobado? (URL o descripción). Déjalo vacío si NO está comprobado: entonces no se usará en el correo.') ?? ''
  await saveEvidences(b, [...b.evidences, { text: text.trim(), verified: Boolean(source.trim()), source: source.trim() || null }])
  toast(source.trim() ? 'Evidencia verificada añadida' : 'Evidencia añadida como NO verificada: no aparecerá en el correo')
}

async function forget(b) {
  if (!confirm(`Se borrará «${b.name}» y todos sus borradores. ¿Continuar?`)) return
  await api(`/v1/businesses/${encodeURIComponent(b.id)}`, { method: 'DELETE' })
  selected.delete(b.id)
  toast(`«${b.name}» borrado`)
  refresh()
}

async function importWith(body, label) {
  const r = await api('/v1/businesses/import', { method: 'POST', body })
  r.businessIds.forEach((id) => selected.add(id))
  toast(`${label}: ${r.imported} negocio(s) recibido(s)${r.errors.length ? `; ${r.errors.length} con errores: ${r.errors[0].error}` : ''}`, r.errors.length > 0 && !r.imported)
  refresh()
}

// ---------- borradores ----------
function issuesList(checks) {
  if (!checks.length) return h('p', { class: 'small muted' }, 'Sin avisos.')
  return h('ul', { class: 'issues' }, checks.map((c) => h('li', {}, badge(c.level), c.message)))
}

function draftCard(d) {
  const blocks = d.checks.filter((c) => c.level === 'bloqueo')
  const confirmNeeded = d.checks.some((c) => c.level === 'confirmar')
  const editable = d.status !== 'descartado'
  const recipient = h('input', { value: d.recipient, list: `emails-${d.id}`, disabled: !editable, 'aria-label': 'Destinatario' })
  const subject = h('input', { value: d.subject, disabled: !editable, 'aria-label': 'Asunto' })
  const body = h('textarea', { rows: 16, disabled: !editable, 'aria-label': 'Cuerpo' })
  body.value = d.body
  const markDirty = () => dirty.add(d.id)
  for (const el of [recipient, subject, body]) el.addEventListener('input', markDirty)
  const confirmBox = h('input', { type: 'checkbox' })
  const save = run(async () => {
    const r = await api(`/v1/drafts/${d.id}`, { method: 'PATCH', body: { recipient: recipient.value, subject: subject.value, body: body.value, baseVersion: d.version, actor: 'interfaz' } })
    dirty.delete(d.id)
    toast(r.version === d.version ? 'Sin cambios' : `Guardado como versión ${r.version}${d.status === 'aprobado' ? ': la aprobación se anuló y vuelve a revisión' : ''}`)
    refresh()
  })
  const act = (action, extra = {}, msg) => run(async () => {
    if (dirty.has(d.id)) throw new Error('Tienes cambios sin guardar en este borrador')
    await api(`/v1/drafts/${d.id}/${action}`, { method: 'POST', body: { actor: 'interfaz', ...extra } })
    toast(msg)
    refresh()
  })
  const a = d.approval
  return h('details', { class: 'ficha', open: openDrafts.has(d.id), ontoggle: (e) => (e.target.open ? openDrafts.add(d.id) : openDrafts.delete(d.id)) },
    h('summary', {},
      h('input', { type: 'checkbox', checked: selectedDrafts.has(d.id), onclick: (e) => e.stopPropagation(), onchange: (e) => (e.target.checked ? selectedDrafts.add(d.id) : selectedDrafts.delete(d.id)), 'aria-label': 'Seleccionar para exportar' }),
      h('strong', {}, d.businessName ?? d.businessId), d.example ? badge('ejemplo', 'EJEMPLO FICTICIO') : null, badge(d.status),
      h('span', { class: 'small muted' }, `${d.serviceId} · ${d.language} · v${d.version} · ${d.generator === 'plantilla' ? 'plantilla fija (sin IA)' : d.generator}`),
      blocks.length ? badge('bloqueo', `${blocks.length} bloqueo(s)`) : null,
      h('span', { class: 'small muted' }, `· creado ${fmtDate(d.createdAt)}`)),
    h('div', { class: 'body editor' },
      h('datalist', { id: `emails-${d.id}` }, d.verifiedEmails.map((e) => h('option', { value: e }))),
      h('label', {}, 'Destinatario (correo comercial verificado de la ficha)', recipient),
      h('label', {}, 'Asunto', subject),
      h('label', {}, 'Cuerpo', body),
      h('div', {}, h('strong', { class: 'small' }, `Comprobaciones de la versión ${d.version}`), issuesList(d.checks)),
      a ? h('div', { class: `notice approval${a.valid ? '' : ' invalid'}` },
        a.valid ? `Aprobada la versión ${a.version} por ${a.approvedBy} el ${fmtDate(a.approvedAt)}` : `Hubo una aprobación de la versión ${a.version} que ya no vale${a.revokedAt ? ` (anulada ${fmtDate(a.revokedAt)})` : ''}`,
        h('div', { class: 'mono muted' }, `hash ${a.hash}`)) : null,
      h('div', { class: 'toolbar' },
        editable ? h('button', { class: 'btn', onclick: save }, 'Guardar cambios') : null,
        d.status === 'borrador' ? h('button', { class: 'btn', onclick: act('submit', {}, 'Enviado a revisión') }, 'Pasar a revisión') : null,
        ['borrador', 'pendiente_revision'].includes(d.status) ? [
          confirmNeeded ? h('label', { class: 'check' }, confirmBox, 'Confirmo el destinatario aunque no esté verificado') : null,
          h('button', { class: 'btn primary', disabled: blocks.length > 0, title: blocks.length ? 'Resuelve los bloqueos para poder aprobar' : null,
            onclick: (e) => act('approve', { version: d.version, confirmUnverifiedRecipient: confirmBox.checked }, `Versión ${d.version} aprobada`)(e) }, `Aprobar versión ${d.version}`)] : null,
        d.status !== 'descartado' ? h('button', { class: 'btn btn-danger', onclick: act('discard', {}, 'Descartado') }, 'Descartar') : h('button', { class: 'btn', onclick: act('reopen', {}, 'Reabierto') }, 'Reabrir'),
        h('span', { class: 'small muted grow' }, `Versiones: ${d.versions.map((v) => `v${v.version} ${v.generator}`).join(' → ')}`))))
}

function renderDrafts() {
  const st = $('#draft-status').value
  const q = $('#draft-filter').value.trim().toLowerCase()
  const list = drafts.filter((d) => (!st || d.status === st) && (!q || `${d.businessName} ${d.recipient}`.toLowerCase().includes(q)))
  $('#drafts').replaceChildren(...(list.length ? list.map(draftCard) : [h('div', { class: 'empty' }, 'No hay borradores con este filtro.')]))
}

// ---------- soporte (solo lectura) ----------
function renderSupport() {
  $('#support').replaceChildren(...(supportEmails.length ? supportEmails.map((e) => h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, h('strong', { class: 'grow' }, e.subject), e.example ? h('span', { class: 'badge b-ejemplo' }, 'FICTICIO') : '', h('span', { class: `badge ${e.blocked ? 'b-error' : 'b-completado'}` }, e.blocked ? 'Con bloqueos' : 'Sin bloqueos')),
    h('p', { class: 'small muted' }, `${e.clientName} · ${e.sourceAgent} · ${e.ref} · ${e.generator} · ${fmtDate(e.createdAt)}`),
    e.checks.length ? h('ul', { class: 'small' }, e.checks.map((c) => h('li', {}, `${LEVEL[c.level]}: ${c.message}`))) : '',
    e.notes.length ? h('p', { class: 'small muted' }, e.notes.join(' · ')) : '',
    h('pre', { class: 'log' }, e.body))) : [h('div', { class: 'empty' }, 'Todavía no ha llegado ninguna respuesta de PF CLIENT SUPPORT.')]))
}

// ---------- historial ----------
function renderHistory() {
  $('#tasks').replaceChildren(...tasks.map((t) => h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, badge(t.status), h('strong', {}, `${t.progress.total} negocio(s) · servicio ${t.params.serviceId}`),
      h('span', { class: 'small muted grow' }, `${fmtDate(t.createdAt)} · ${t.requestedBy} · ${t.params.generator} · ${t.id}`),
      h('button', { class: 'btn', onclick: () => download(`/v1/tasks/${t.id}/results`, `borradores-${t.id.slice(5, 13)}.json`) }, 'JSON')),
    h('p', { class: 'small muted' }, `Redactados ${t.progress.counts.completado} · Ya tenían borrador ${t.progress.counts.omitido} · Errores ${t.progress.counts.error} · Pendientes ${t.progress.counts.pendiente + t.progress.counts.redactando}`))))
  api('/v1/history').then(({ items }) => {
    $('#events').textContent = items.map((e) => `${fmtDate(e.at)}  ${(ACTION[e.action] ?? e.action).padEnd(18)} ${e.detail}${e.draftId ? `  [${e.draftId.slice(6, 14)}]` : ''}  · ${e.actor}`).join('\n') || 'Sin acciones todavía'
  }).catch(() => {})
}

// ---------- eventos ----------
for (const b of document.querySelectorAll('nav button')) {
  b.addEventListener('click', () => {
    tab = b.dataset.tab
    for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-selected', String(x === b))
    for (const s of ['negocios', 'borradores', 'soporte', 'historial']) $(`#tab-${s}`).hidden = s !== tab
    if (tab === 'borradores' && !dirty.size) renderDrafts()
  })
}
$('#btn-import-cr').addEventListener('click', run(() => importWith({ source: 'contact-researcher', taskId: $('#cr-task').value.trim() || undefined }, 'PF CONTACT RESEARCHER')))
$('#btn-examples').addEventListener('click', run(() => importWith({ source: 'ejemplos' }, 'Ejemplos ficticios')))
$('#btn-paste').addEventListener('click', () => ($('#paste-box').hidden = !$('#paste-box').hidden))
$('#btn-paste-ok').addEventListener('click', run(async () => {
  let data
  try {
    data = JSON.parse($('#paste-json').value)
  } catch {
    throw new Error('El texto pegado no es JSON válido')
  }
  const items = Array.isArray(data) ? data : data.fichas ?? data.items
  await importWith({ source: 'fichas', items }, 'Fichas pegadas')
  $('#paste-json').value = ''
  $('#paste-box').hidden = true
}))
$('#btn-select-all').addEventListener('click', () => {
  const all = businesses.every((b) => selected.has(b.id))
  businesses.forEach((b) => (all ? selected.delete(b.id) : selected.add(b.id)))
  renderBusinesses()
})
$('#btn-write').addEventListener('click', run(async () => {
  const ids = [...selected].filter((id) => businesses.some((b) => b.id === id))
  if (!ids.length) throw new Error('Selecciona al menos un negocio')
  const t = await api('/v1/tasks', { method: 'POST', body: { businessIds: ids, serviceId: $('#service').value, language: $('#language').value || undefined, generator: $('#generator').value, force: $('#force').checked, requestedBy: 'interfaz' } })
  toast(`Redactando ${t.progress.total} borrador(es)…`)
  refresh()
}))
$('#draft-status').addEventListener('change', () => renderDrafts())
$('#draft-filter').addEventListener('input', () => renderDrafts())
$('#btn-export-all').addEventListener('click', () => download('/v1/drafts/export', 'borradores.json'))
$('#btn-export-approved').addEventListener('click', () => download('/v1/drafts/export?status=aprobado', 'borradores-aprobados.json'))
$('#btn-export-sel').addEventListener('click', () => {
  if (!selectedDrafts.size) return toast('Marca primero los borradores que quieres exportar', true)
  download(`/v1/drafts/export?ids=${[...selectedDrafts].join(',')}`, 'borradores-seleccionados.json')
})
refresh().catch((e) => toast(e.message, true))
