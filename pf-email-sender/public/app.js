// Interfaz: Envíos pendientes, Historial de envíos y Configuración de la cuenta.
// Las claves de los aprobadores se escriben aquí y se mandan solo en la petición de aprobación; no se guardan en el navegador.
const $ = (s) => document.querySelector(s)
const STATUS = { pendiente_aprobacion: 'Pendiente de aprobación', aprobado: 'Aprobado', bloqueado: 'Bloqueado', enviando: 'Enviando', enviado: 'Enviado (aceptado por el proveedor)', error: 'Error', incierto: 'Resultado incierto' }
const ROLE = { usuario: 'Usuario', adulto: 'Adulto responsable' }
let token = sessionStorage.getItem('pfes-token') || ''
let tab = 'pendientes'
let account = null
let consentTypes = {}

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
const badge = (code, label) => h('span', { class: `badge b-${code}` }, label ?? STATUS[code] ?? code)
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 7000)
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
      sessionStorage.setItem('pfes-token', token)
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

// ---------- cabecera y banner ----------
function renderHeader() {
  const b = $('#banner')
  b.hidden = false
  if (account.simulated) {
    b.className = 'banner sim'
    b.textContent = 'MODO SIMULACIÓN: no hay ninguna cuenta real conectada. Ningún correo sale de aquí; todo lo «enviado» es simulado.'
  } else {
    b.className = 'banner real'
    b.textContent = `CUENTA REAL (${account.provider}): los correos aprobados y enviados saldrán de verdad desde ${account.from}.`
  }
  $('#headerInfo').replaceChildren(
    badge(account.simulated ? 'simulacion' : 'enviado', account.simulated ? 'Simulación' : account.provider),
    badge(account.authorized ? 'aprobado' : 'bloqueado', account.authorized ? 'Cuenta autorizada' : 'Cuenta sin autorizar'),
  )
}

// ---------- pendientes ----------
function mailView(s) {
  const p = s.permission
  return h('div', { class: 'mail' },
    h('dl', {},
      h('dt', {}, 'Para'), h('dd', {}, h('strong', {}, s.recipient)),
      h('dt', {}, 'Asunto'), h('dd', {}, s.subject),
      h('dt', {}, 'Permiso'), h('dd', {}, p ? `${p.id} · ${p.typeLabel} · obtenido ${fmtDate(p.obtainedAt)} · «${p.evidence}»${p.example ? ' (FICTICIO)' : ''}` : h('span', { class: 'muted' }, 'Sin constancia de permiso')),
      h('dt', {}, 'Borrador'), h('dd', {}, `${s.draftId} · versión ${s.draftVersion}${s.writerApproval ? ` · aprobado en el Writer por ${s.writerApproval.approvedBy ?? '—'} ${fmtDate(s.writerApproval.approvedAt)}` : ''}`),
      h('dt', {}, 'Huella'), h('dd', { class: 'hash' }, s.sendHash ?? '—'),
    ),
    h('pre', {}, s.body),
  )
}

function approveBox(s, role) {
  const done = s.approvals.find((a) => a.role === role && a.valid)
  if (done) return h('div', { class: 'approve-box done' }, h('strong', {}, ROLE[role]), h('span', {}, `✓ Aprobado por ${done.name} · ${fmtDate(done.approvedAt)}`))
  const pass = h('input', { type: 'password', autocomplete: 'off', placeholder: `Clave personal de ${ROLE[role].toLowerCase()}`, 'aria-label': `Clave de ${ROLE[role]}` })
  const ack = h('input', { type: 'checkbox' })
  const btn = h('button', { class: 'btn primary', onclick: run(async () => {
    if (!ack.checked) throw new Error('Marca la casilla para confirmar que has revisado destinatario, asunto, mensaje y permiso')
    await api(`/v1/sends/${s.id}/approve`, { method: 'POST', body: { role, passphrase: pass.value, sendHash: s.sendHash } })
    toast(`${ROLE[role]}: aprobación registrada`)
    load()
  }) }, `Aprobar como ${ROLE[role].toLowerCase()}`)
  return h('div', { class: 'approve-box' }, h('strong', {}, ROLE[role]),
    h('label', { class: 'small' }, h('span', {}, ack, ' He revisado destinatario, asunto, mensaje completo y permiso')), pass, btn)
}

function sendCard(s) {
  const actions = []
  const post = (action, msg) => run(async () => {
    const r = await api(`/v1/sends/${s.id}/${action}`, { method: 'POST', body: { actor: 'interfaz' } })
    toast(msg(r))
    load()
  })
  if (s.status === 'aprobado') actions.push(h('button', { class: 'btn primary', onclick: post('send', (r) => (r.status === 'enviado' ? (r.simulated ? 'SIMULACIÓN: aceptado por el proveedor simulado. No ha salido ningún correo real.' : 'Aceptado por el proveedor (no significa entregado ni leído)') : `Resultado: ${STATUS[r.status]}`)) }, account.simulated ? 'Enviar (simulación)' : 'Enviar ahora'))
  if (s.status === 'incierto') actions.push(h('button', { class: 'btn primary', onclick: post('verify', (r) => `Comprobado: ${STATUS[r.status]}`) }, 'Comprobar en el proveedor (no reenvía)'))
  if (s.status === 'error') actions.push(h('button', { class: 'btn', onclick: post('retry', () => 'Preparado de nuevo: hacen falta otra vez las dos aprobaciones') }, 'Volver a preparar'))
  if (['pendiente_aprobacion', 'aprobado'].includes(s.status) && s.approvals.some((a) => a.valid)) actions.push(h('button', { class: 'btn btn-danger', onclick: post('cancel-approvals', () => 'Aprobaciones retiradas') }, 'Retirar aprobaciones'))
  const canApprove = ['pendiente_aprobacion', 'aprobado'].includes(s.status)
  return h('div', { class: 'card' },
    h('div', { class: 'toolbar' }, badge(s.status), s.example && badge('ejemplo', 'Ficticio'), h('strong', { class: 'grow' }, s.businessId), h('span', { class: 'muted small' }, `${s.id} · ${fmtDate(s.createdAt)}`)),
    s.reasons.length ? h('div', { class: 'notice bad' }, h('strong', {}, 'Bloqueado porque:'), h('ul', { class: 'reasons' }, s.reasons.map((r) => h('li', {}, r.message)))) : null,
    s.status === 'incierto' ? h('div', { class: 'notice' }, 'El proveedor no confirmó el envío. No se reenvía automáticamente: primero hay que comprobarlo.') : null,
    s.providerResult?.detail ? h('p', { class: 'small muted' }, `Proveedor: ${s.providerResult.detail}`) : null,
    mailView(s),
    canApprove ? h('div', { class: 'approve-grid' }, approveBox(s, 'usuario'), approveBox(s, 'adulto')) : null,
    actions.length ? h('div', { class: 'row mt' }, actions) : null,
  )
}

async function loadPending() {
  const { items } = await api('/v1/sends?status=pendiente_aprobacion,aprobado,bloqueado,enviando,error,incierto')
  $('#cPend').textContent = items.length
  $('#pendList').replaceChildren(...(items.length ? items.map(sendCard) : [h('div', { class: 'empty card' }, 'No hay envíos pendientes. Importa borradores aprobados de PF EMAIL WRITER.')]))
}

async function importFrom(body) {
  const r = await api('/v1/sends/import', { method: 'POST', body: { ...body, actor: 'interfaz' } })
  const ok = r.results.filter((x) => x.sendId).length
  toast(`${ok} solicitud(es) preparadas de ${r.results.length}. Ninguna se ha enviado.`)
  load()
}

// ---------- historial ----------
async function loadHistory() {
  const [{ items }, { items: events }] = await Promise.all([api('/v1/history.json'), api('/v1/events')])
  const rows = items.map((s) => h('tr', {},
    h('td', {}, fmtDate(s.attemptAt ?? s.createdAt)),
    h('td', {}, s.recipient, s.example ? ' ' : '', s.example ? badge('ejemplo', 'Ficticio') : ''),
    h('td', {}, s.subject),
    h('td', {}, badge(s.status), s.simulated ? h('div', { class: 'small muted' }, 'simulación') : ''),
    h('td', { class: 'small' }, s.approvals.filter((a) => a.valid).map((a) => `${ROLE[a.role]}: ${a.name}`).join(' · ') || '—'),
    h('td', { class: 'small' }, s.permission?.id ?? '—'),
    h('td', { class: 'small' }, s.providerResult ? `${s.providerResult.outcome}${s.providerResult.messageId ? ` · ${s.providerResult.messageId}` : ''}${s.providerResult.lastEvent ? ` · último evento: ${s.providerResult.lastEvent}` : ''}` : '—'),
    h('td', { class: 'small hash' }, s.sendId),
  ))
  $('#histTable').replaceChildren(items.length
    ? h('table', {}, h('thead', {}, h('tr', {}, ['Fecha', 'Destinatario', 'Asunto', 'Estado', 'Aprobaciones', 'Permiso', 'Proveedor', 'ID'].map((t) => h('th', {}, t)))), h('tbody', {}, rows))
    : h('div', { class: 'empty' }, 'Todavía no hay envíos.'))
  $('#events').textContent = events.map((e) => `${fmtDate(e.at)}  ${e.action}${e.sendId ? ` [${e.sendId.slice(0, 13)}]` : ''}  ${e.detail ?? ''}  — ${e.actor}`).join('\n') || 'Sin actividad'
}

// ---------- cuenta ----------
async function loadAccount() {
  const { items, types } = await api('/v1/consents')
  consentTypes = types
  const kv = (k, v) => [h('dt', {}, k), h('dd', {}, v)]
  $('#accInfo').replaceChildren(
    ...kv('Proveedor', account.simulated ? 'Simulación (no envía nada)' : account.provider),
    ...kv('Remitente', account.from ?? '—'),
    ...kv('Respuestas y bajas a', account.replyTo ?? '—'),
    ...kv('Lista para enviar', account.ready ? 'Sí' : `No: ${account.problem}`),
    ...kv('Autorizada', account.authorized ? `Sí, por ${account.authorizedBy?.usuario} y ${account.authorizedBy?.adulto} · ${fmtDate(account.authorizedAt)}` : 'No'),
    ...kv('Envíos reales hoy', `${account.sentToday} de ${account.maxPerDay} como máximo`),
  )
  $('#approvers').replaceChildren(h('ul', {}, account.approvers.map((a) => h('li', {}, `${a.label}: `, a.configured ? h('strong', {}, a.name) : h('span', { class: 'muted' }, 'sin configurar')))))
  $('#supCount').textContent = `${account.suppressions} correo(s) en la lista de bajas.`
  const sel = $('#cType')
  if (!sel.options.length) for (const [k, v] of Object.entries(types)) sel.append(h('option', { value: k }, v))
  $('#consents').replaceChildren(items.length
    ? h('table', {}, h('thead', {}, h('tr', {}, ['Correo', 'Tipo', 'Constancia', 'Obtenido', 'Registrado por', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, items.map((c) => h('tr', {},
        h('td', {}, c.email, c.example ? ' ' : '', c.example ? badge('ejemplo', 'Ficticio') : ''),
        h('td', { class: 'small' }, consentTypes[c.type] ?? c.type),
        h('td', { class: 'small' }, c.evidence),
        h('td', {}, fmtDate(c.obtainedAt)),
        h('td', {}, c.recordedBy),
        h('td', {}, c.withdrawnAt ? h('span', { class: 'muted small' }, `Retirado ${fmtDate(c.withdrawnAt)}`) : h('button', { class: 'btn btn-small', onclick: run(async () => {
          await api(`/v1/consents/${c.id}/withdraw`, { method: 'POST', body: { actor: 'interfaz' } })
          toast('Permiso retirado')
          load()
        }) }, 'Retirar')),
      ))))
    : h('p', { class: 'muted' }, 'No hay permisos registrados.'))
}

// ---------- carga general ----------
async function load() {
  account = await api('/v1/account')
  renderHeader()
  if (tab === 'pendientes') await loadPending()
  else {
    api('/v1/sends?status=pendiente_aprobacion,aprobado,bloqueado,enviando,error,incierto').then(({ items }) => ($('#cPend').textContent = items.length)).catch(() => {})
    if (tab === 'historial') await loadHistory()
    else await loadAccount()
  }
}

for (const b of document.querySelectorAll('nav button')) {
  b.addEventListener('click', () => {
    tab = b.dataset.tab
    for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-selected', String(x === b))
    for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${tab}`
    run(load)()
  })
}
$('#impWriter').addEventListener('click', run(() => importFrom({ source: 'writer' })))
$('#impEx').addEventListener('click', run(() => importFrom({ source: 'ejemplos' })))
$('#impFile').addEventListener('change', run(async (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  let data
  try {
    data = JSON.parse(await f.text())
  } catch {
    throw new Error('El archivo no es JSON válido')
  }
  await importFrom({ source: 'json', drafts: Array.isArray(data) ? data : data.items })
}))
$('#expJson').addEventListener('click', run(async (e) => {
  e.preventDefault()
  await download('/v1/history.json', `historial-envios-${new Date().toISOString().slice(0, 10)}.json`)
}))
$('#expCsv').addEventListener('click', run(async (e) => {
  e.preventDefault()
  await download('/v1/history.csv', `historial-envios-${new Date().toISOString().slice(0, 10)}.csv`)
}))
$('#authBtn').addEventListener('click', run(async () => {
  await api('/v1/account/authorize', { method: 'POST', body: { passUsuario: $('#authU').value, passAdulto: $('#authA').value } })
  $('#authU').value = $('#authA').value = ''
  toast('Cuenta autorizada')
  load()
}))
$('#revokeBtn').addEventListener('click', run(async () => {
  await api('/v1/account/revoke', { method: 'POST', body: { actor: 'interfaz' } })
  toast('Autorización retirada')
  load()
}))
$('#cSave').addEventListener('click', run(async () => {
  const date = $('#cDate').value
  await api('/v1/consents', { method: 'POST', body: { email: $('#cEmail').value, businessId: $('#cBiz').value || undefined, type: $('#cType').value, evidence: $('#cEvid').value, obtainedAt: date ? `${date}T00:00:00.000Z` : '', passphrase: $('#cPass').value } })
  $('#cPass').value = ''
  toast('Permiso registrado')
  load()
}))
$('#sAdd').addEventListener('click', run(async () => {
  await api('/v1/suppressions', { method: 'POST', body: { email: $('#sEmail').value, reason: $('#sReason').value, actor: 'interfaz' } })
  toast('Baja registrada')
  load()
}))
$('#sRemove').addEventListener('click', run(async () => {
  await api('/v1/suppressions/remove', { method: 'POST', body: { email: $('#sEmail').value, passUsuario: $('#sU').value, passAdulto: $('#sA').value } })
  $('#sU').value = $('#sA').value = ''
  toast('Baja retirada')
  load()
}))
run(load)()
