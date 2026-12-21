// Interfaz mínima: negocios pendientes, fichas investigadas e historial de tareas.
const $ = (s) => document.querySelector(s)
const STATUS_LABEL = { confirmado: 'Confirmado', pendiente: 'Pendiente de verificar', no_encontrado: 'No encontrado', contradictorio: 'Datos contradictorios' }
const TASK_LABEL = { pendiente: 'Pendiente', investigando: 'Investigando', completado: 'Completado', parcial: 'Parcial', error: 'Error', reutilizado: 'Ficha vigente' }
const SOURCE_STATUS = { ok: 'con datos', sin_resultados: 'sin resultados', ambiguo: 'ambiguo', fallo: 'fallo', no_configurada: 'no configurada', sin_presupuesto: 'sin presupuesto' }
const FIELD_LABEL = { nombre: 'Nombre comercial', sector: 'Sector', municipio: 'Municipio', direccion: 'Dirección', telefono: 'Teléfono', email: 'Correo', web: 'Web oficial', formulario: 'Formulario de contacto', redes: 'Redes sociales' }

let token = sessionStorage.getItem('pfcr-token') || ''
let tab = 'pendientes'
let selected = new Set()
let pending = []
let fichas = []
let tasks = []

// ---------- utilidades ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c))
  return el
}
const badge = (status, label) => h('span', { class: `badge b-${status}` }, label ?? STATUS_LABEL[status] ?? TASK_LABEL[status] ?? status)
const link = (url, text) => (/^https?:\/\//i.test(url ?? '') ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text ?? url) : h('span', { class: 'muted' }, text ?? '—'))
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—')
function toast(msg, bad = false) {
  const t = $('#toast')
  t.textContent = msg
  t.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 5000)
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
      sessionStorage.setItem('pfcr-token', token)
      resolve()
    }, { once: true })
    d.showModal()
  })
}

async function download(path, filename) {
  const res = await api(path, { raw: true })
  if (!res.ok) return toast('No se pudo exportar', true)
  const url = URL.createObjectURL(await res.blob())
  const a = h('a', { href: url, download: filename })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// ---------- carga ----------
async function loadStatus() {
  const s = await api('/v1/status')
  $('#sources').replaceChildren(...s.sources.map((x) => h('span', { class: `badge b-${x.enabled ? 'activa' : 'inactiva'}`, title: x.enabled ? 'Activa' : x.reason }, `${x.label}${x.kind === 'de pago' ? ' (pago)' : ''}: ${x.enabled ? 'activa' : 'inactiva'}`)))
  $('#cp-hint').textContent = s.citypulseConfigured
    ? 'Importa los mejores candidatos de CITYPULSE (solo lectura). Usa «Desde la posición» para traer los siguientes.'
    : 'CITYPULSE no está configurado (CITYPULSE_API_URL y CITYPULSE_API_KEY). Mientras tanto puedes importar el CSV que exporta la página «Negocios» de CITYPULSE.'
  $('#btn-import-cp').disabled = !s.citypulseConfigured
}

async function refresh() {
  const [b, f, t] = await Promise.all([api('/v1/businesses'), api('/v1/fichas'), api('/v1/tasks')])
  pending = b.items
  fichas = f.items
  tasks = t.items
  selected = new Set([...selected].filter((id) => pending.some((p) => p.id === id)))
  $('#c-pendientes').textContent = pending.length
  $('#c-fichas').textContent = fichas.length
  $('#c-historial').textContent = tasks.length
  renderActive()
  if (tab === 'pendientes') renderPending()
  if (tab === 'fichas') renderFichas()
  if (tab === 'historial') renderTasks()
  clearTimeout(refresh.timer)
  const busy = tasks.some((x) => x.status === 'investigando' || (x.status === 'pendiente' && !x.paused))
  refresh.timer = setTimeout(() => refresh().catch(() => {}), busy ? 2000 : 15000)
}

// ---------- tarea activa ----------
function progressBar(p) {
  const bar = h('div')
  bar.style.width = `${p.percent}%`
  return h('div', { class: 'progress', title: `${p.done}/${p.total}` }, bar)
}

function renderActive() {
  const t = tasks.find((x) => x.status === 'investigando' || (x.status === 'pendiente' && x.progress.done < x.progress.total))
  if (!t) return $('#active').replaceChildren()
  $('#active').replaceChildren(h('div', { class: 'card' },
    h('div', { class: 'toolbar' },
      h('strong', {}, 'Investigación en curso'), badge(t.status, t.paused ? 'En pausa' : undefined),
      h('span', { class: 'muted small grow' }, `${t.progress.done} de ${t.progress.total} negocios · ${t.id}`),
      t.paused ? h('button', { class: 'btn', onclick: () => act(t.id, 'resume') }, 'Reanudar') : h('button', { class: 'btn', onclick: () => act(t.id, 'pause') }, 'Pausar')),
    progressBar(t.progress)))
}

// ---------- pendientes ----------
function renderPending() {
  if (!pending.length) return $('#pending-list').replaceChildren(h('div', { class: 'empty' }, 'No hay negocios pendientes. Importa desde CITYPULSE, un CSV o los ejemplos ficticios.'))
  const rows = pending.map((b) => h('tr', {},
    h('td', {}, h('input', { type: 'checkbox', checked: selected.has(b.id), onchange: (e) => (e.target.checked ? selected.add(b.id) : selected.delete(b.id)), 'aria-label': `Seleccionar ${b.name}` })),
    h('td', {}, h('strong', {}, b.name), ' ', b.example ? badge('ejemplo', 'EJEMPLO FICTICIO') : null, b.context?.need ? h('div', { class: 'small muted' }, `Necesidad (hipótesis): ${b.context.need.label}`) : null),
    h('td', {}, b.city ?? '—'),
    h('td', {}, b.sector ?? '—', b.category ? h('div', { class: 'small muted' }, b.category) : null),
    h('td', {}, b.address ?? '—'),
    h('td', {}, b.website ? link(b.website) : h('span', { class: 'muted' }, 'sin web anotada')),
    h('td', { class: 'small muted' }, b.origin, b.ficha ? h('div', {}, `ficha caducada ${fmtDate(b.ficha.expiresAt)}`) : null),
    h('td', {}, h('button', { class: 'btn btn-small', title: 'Borrar sus datos y no volver a investigarlo', onclick: () => forget(b.id, b.name) }, 'Borrar'))))
  $('#pending-list').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Negocio'), h('th', {}, 'Municipio'), h('th', {}, 'Sector'), h('th', {}, 'Dirección'), h('th', {}, 'Web'), h('th', {}, 'Origen'), h('th', {}, ''))), h('tbody', {}, rows)))
}

// ---------- fichas ----------
function sourcesList(sources) {
  if (!sources?.length) return h('span', { class: 'muted small' }, '—')
  return h('ul', { class: 'sources-list small' }, sources.map((s) => h('li', {}, link(s.url, s.url ? undefined : s.provider), h('span', { class: 'muted' }, ` · ${s.provider}${s.official ? ' (web oficial)' : ''} · ${fmtDate(s.checkedAt)}`))))
}

function fieldRows(f) {
  return Object.entries(f.fields).flatMap(([key, v]) => {
    if (key === 'redes') {
      if (!v.items.length) return [h('tr', {}, h('td', {}, FIELD_LABEL[key]), h('td', {}, '—'), h('td', {}, badge('no_encontrado')), h('td', {}, ''))]
      return v.items.map((i) => h('tr', {}, h('td', {}, `${FIELD_LABEL[key]} · ${i.network}`), h('td', {}, link(i.value)), h('td', {}, badge(i.status)), h('td', {}, sourcesList(i.sources))))
    }
    const value = v.value ? (['web', 'formulario'].includes(key) ? link(v.value) : v.display ?? v.value) : h('span', { class: 'muted' }, '—')
    const rows = [h('tr', {}, h('td', {}, FIELD_LABEL[key]), h('td', {}, value), h('td', {}, badge(v.status)), h('td', {}, sourcesList(v.sources)))]
    for (const o of v.others ?? []) rows.push(h('tr', { class: 'small' }, h('td', { class: 'muted' }, '  otro valor'), h('td', {}, ['web', 'formulario'].includes(key) ? link(o.value) : o.display ?? o.value), h('td', {}, badge(o.status)), h('td', {}, sourcesList(o.sources))))
    return rows
  })
}

function renderFichas() {
  const q = $('#ficha-filter').value.trim().toLowerCase()
  const st = $('#ficha-status').value
  const list = fichas.filter((f) => {
    if (q && !`${f.input.name} ${f.input.city}`.toLowerCase().includes(q)) return false
    const contact = ['telefono', 'email', 'web', 'formulario'].some((k) => f.fields[k].status === 'confirmado')
    if (st === 'con_contacto' && !contact) return false
    if (st === 'contradictorio' && !(f.identity.status === 'contradictorio' || Object.values(f.fields).some((v) => v.status === 'contradictorio'))) return false
    if (st === 'ejemplo' && !f.example) return false
    if (st === 'reales' && f.example) return false
    return true
  })
  if (!list.length) return $('#fichas-list').replaceChildren(h('div', { class: 'empty' }, 'No hay fichas con este filtro.'))
  $('#fichas-list').replaceChildren(...list.map((f) => {
    const confirmed = ['telefono', 'email', 'web', 'formulario'].filter((k) => f.fields[k].status === 'confirmado').map((k) => FIELD_LABEL[k].toLowerCase())
    return h('details', { class: 'ficha' },
      h('summary', {}, h('strong', {}, f.input.name), f.example ? badge('ejemplo', 'EJEMPLO FICTICIO') : null, h('span', { class: 'muted' }, f.input.city ?? ''),
        h('span', { class: 'small' }, 'Identidad: '), badge(f.identity.status),
        h('span', { class: 'small muted' }, confirmed.length ? `Confirmado: ${confirmed.join(', ')}` : 'Sin contacto confirmado'),
        h('span', { class: 'small muted' }, `· ${fmtDate(f.researchedAt)}`)),
      h('div', { class: 'body' },
        ...f.warnings.map((w) => h('div', { class: 'notice bad' }, w)),
        h('div', { class: 'notice' }, h('strong', {}, 'Identidad: '), f.identity.reasons.join(' · ') || 'sin señales'),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Dato'), h('th', {}, 'Valor'), h('th', {}, 'Estado'), h('th', {}, 'Fuente y fecha de consulta'))), h('tbody', {}, fieldRows(f))),
        h('p', { class: 'small muted' },
          'Fuentes consultadas: ', f.sources.map((s) => `${s.label} (${SOURCE_STATUS[s.status] ?? s.status}${s.note ? `: ${s.note}` : ''})`).join(' · '),
          f.discarded.possiblePersonalEmails ? ` · ${f.discarded.possiblePersonalEmails} correo(s) descartado(s) por parecer personales` : '',
          ` · Vigente hasta ${fmtDate(f.expiresAt)}`,
          f.input.context?.need ? ` · Necesidad (hipótesis de CITYPULSE): ${f.input.context.need.label}` : ''),
        h('div', { class: 'toolbar' }, h('button', { class: 'btn btn-danger', onclick: () => forget(f.businessId, f.input.name) }, 'Borrar este negocio y no volver a investigarlo'))))
  }))
}

// ---------- historial ----------
const openLogs = new Set()
function renderTasks() {
  if (!tasks.length) return $('#tasks-list').replaceChildren(h('div', { class: 'empty' }, 'Todavía no hay tareas.'))
  $('#tasks-list').replaceChildren(...tasks.map((t) => {
    const c = t.progress.counts
    const card = h('div', { class: 'card' },
      h('div', { class: 'toolbar' },
        badge(t.status, t.paused && t.status === 'pendiente' ? 'En pausa' : undefined),
        h('strong', {}, `${t.progress.total} negocio(s)`),
        h('span', { class: 'muted small grow' }, `${fmtDate(t.createdAt)} · ${t.requestedBy} · ${t.id}`),
        ['pendiente', 'investigando'].includes(t.status) ? (t.paused ? h('button', { class: 'btn', onclick: () => act(t.id, 'resume') }, 'Reanudar') : h('button', { class: 'btn', onclick: () => act(t.id, 'pause') }, 'Pausar')) : null,
        c.error + c.parcial > 0 && !['investigando'].includes(t.status) ? h('button', { class: 'btn', onclick: () => act(t.id, 'retry') }, `Reintentar fallidos (${c.error + c.parcial})`) : null,
        h('button', { class: 'btn', onclick: () => download(`/v1/tasks/${t.id}/results.csv`, `fichas-${t.id.slice(5, 13)}.csv`) }, 'CSV'),
        h('button', { class: 'btn', onclick: () => download(`/v1/tasks/${t.id}/results`, `fichas-${t.id.slice(5, 13)}.json`) }, 'JSON'),
        h('button', { class: 'btn', onclick: () => toggleLogs(t.id) }, openLogs.has(t.id) ? 'Ocultar registro' : 'Registro')),
      progressBar(t.progress),
      h('p', { class: 'small muted' }, `Completados ${c.completado} · Ficha vigente reutilizada ${c.reutilizado} · Parciales ${c.parcial} · Errores ${c.error} · Pendientes ${c.pendiente + c.investigando}`),
      h('pre', { class: 'log', id: `log-${t.id}`, hidden: !openLogs.has(t.id) }))
    if (openLogs.has(t.id)) fillLogs(t.id, card.querySelector('pre'))
    return card
  }))
}
async function fillLogs(id, pre) {
  const { items } = await api(`/v1/tasks/${id}/logs`)
  pre.textContent = items.map((l) => `${fmtDate(l.at)}  ${l.level.toUpperCase().padEnd(5)}  ${l.message}`).join('\n') || 'Sin registros'
}
function toggleLogs(id) {
  openLogs.has(id) ? openLogs.delete(id) : openLogs.add(id)
  renderTasks()
}

async function act(id, action) {
  try {
    await api(`/v1/tasks/${id}/${action}`, { method: 'POST' })
    toast({ pause: 'Tarea en pausa', resume: 'Tarea reanudada', retry: 'Reintentando los negocios con fallos' }[action])
    refresh()
  } catch (e) {
    toast(e.message, true)
  }
}

// ---------- acciones ----------
async function forget(id, name) {
  if (!confirm(`Se borrará todo lo guardado de «${name}» (ficha, registro y su paso por tareas) y no se volverá a importar ni investigar.\n\n¿Continuar?`)) return
  try {
    await api(`/v1/businesses/${encodeURIComponent(id)}`, { method: 'DELETE' })
    selected.delete(id)
    toast(`«${name}» borrado y excluido`)
    refresh()
  } catch (e) {
    toast(e.message, true)
  }
}

async function importWith(body, label) {
  try {
    const r = await api('/v1/businesses/import', { method: 'POST', body })
    toast(`${label}: ${r.imported} negocio(s) importado(s)${r.excluded ? `, ${r.excluded} excluido(s) (se pidió no investigarlos)` : ''}${r.errors.length ? `, ${r.errors.length} fila(s) con errores` : ''}${r.nextOffset !== null && r.nextOffset !== undefined ? `. Siguientes desde la posición ${r.nextOffset}` : ''}`)
    if (r.nextOffset !== null && r.nextOffset !== undefined) $('#cp-offset').value = r.nextOffset
    r.businessIds.forEach((id) => selected.add(id))
    refresh()
  } catch (e) {
    toast(e.message, true)
  }
}

$('#btn-import-cp').addEventListener('click', () => importWith({ source: 'citypulse', query: { cities: $('#cp-cities').value, limit: $('#cp-limit').value, need: $('#cp-need').value || undefined, offset: $('#cp-offset').value } }, 'CITYPULSE'))
$('#btn-examples').addEventListener('click', () => importWith({ source: 'ejemplos' }, 'Ejemplos ficticios'))
$('#csv-file').addEventListener('change', async (e) => {
  const file = e.target.files[0]
  if (file) await importWith({ source: 'csv', csv: await file.text() }, file.name)
  e.target.value = ''
})
$('#btn-select-all').addEventListener('click', () => {
  if (selected.size === pending.length) selected.clear()
  else pending.forEach((p) => selected.add(p.id))
  renderPending()
})
$('#btn-research').addEventListener('click', async () => {
  if (!selected.size) return toast('Selecciona al menos un negocio', true)
  try {
    const t = await api('/v1/tasks', { method: 'POST', body: { businessIds: [...selected], force: $('#force').checked, requestedBy: 'interfaz' } })
    toast(`Tarea creada: ${t.progress.total} negocio(s)`)
    selected.clear()
    refresh()
  } catch (e) {
    toast(e.message, true)
  }
})
$('#ficha-filter').addEventListener('input', renderFichas)
$('#ficha-status').addEventListener('change', renderFichas)
$('#btn-export-csv').addEventListener('click', () => download('/v1/fichas.csv', 'fichas.csv'))
$('#btn-export-json').addEventListener('click', () => download('/v1/fichas', 'fichas.json'))

for (const b of document.querySelectorAll('nav button')) {
  b.addEventListener('click', () => {
    tab = b.dataset.tab
    for (const x of document.querySelectorAll('nav button')) x.setAttribute('aria-selected', String(x === b))
    for (const s of ['pendientes', 'fichas', 'historial']) $(`#tab-${s}`).hidden = s !== tab
    refresh()
  })
}

loadStatus().then(refresh).catch((e) => toast(e.message, true))
