// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Panel común. Todo el texto entra con textContent; el HTML de los resultados solo se ve en un iframe aislado y sin scripts.
const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else if (k in n && k !== 'list') n[k] = v
    else n.setAttribute(k, v)
  }
  n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false))
  return n
}
let token = sessionStorage.getItem('pf-token') ?? ''
let info = null
let type = null
let editing = null // trabajo que se corrige
let open = null
let shown = null

const toast = (msg) => {
  $('toast').textContent = msg
  $('toast').hidden = false
  clearTimeout(toast.t)
  toast.t = setTimeout(() => ($('toast').hidden = true), 6000)
}
async function call(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), 'x-requested-by': 'panel' }, body: body ? JSON.stringify(body) : undefined })
  if (res.status === 401) {
    const t = prompt('Token de acceso (AGENT_TOKEN):')
    if (!t) throw new Error('Hace falta el token de acceso')
    token = t.trim()
    sessionStorage.setItem('pf-token', token)
    return call(path, { method, body, raw })
  }
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? `HTTP ${res.status}`)
  return raw ? res : res.json()
}
const guard = (fn) => async (...a) => {
  const btn = a[0]?.submitter ?? a[0]?.currentTarget
  if (btn instanceof HTMLButtonElement) btn.disabled = true
  try {
    return await fn(...a)
  } catch (e) {
    toast(e.message)
  } finally {
    if (btn instanceof HTMLButtonElement) btn.disabled = false
  }
}
const date = (s) => (s ? new Date(s).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '')
const status = (s, label) => el('span', { class: `st st-${s}` }, label ?? s)

function tab(name) {
  for (const b of document.querySelectorAll('nav [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name))
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== `tab-${name}`
  if (name === 'trabajos') loadWorks()
  if (name === 'ajustes') loadSettings()
}

// ---------- formulario ----------
const getPath = (o, p) => p.split('.').reduce((v, k) => v?.[k], o)
const setPath = (o, p, v) => {
  const ks = p.split('.')
  const last = ks.pop()
  ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v
}
const toField = (f, v) => {
  if (v === undefined || v === null) return ''
  if (f.type === 'lines') return v.join('\n')
  if (f.type === 'rows') return v.map((r) => f.cols.map((c) => r[c] ?? '').join(' | ').replace(/[\s|]+$/, '')).join('\n')
  return String(v)
}
const fromField = (f, node) => {
  if (f.type === 'check') return node.checked
  const v = node.value.trim()
  const lines = v.split('\n').map((l) => l.trim()).filter(Boolean)
  if (f.type === 'lines') return lines
  if (f.type === 'rows') return lines.map((l) => Object.fromEntries(l.split('|').map((x, i) => [f.cols[i], x.trim()]).filter(([k, x]) => k && x)))
  return v || null
}
function renderForm(input = {}) {
  const t = info.def.types[type]
  const nodes = t.fields.map((f) => {
    const v = getPath(input, f.path)
    let node
    if (f.type === 'check') node = el('input', { type: 'checkbox', checked: v ?? f.default ?? false })
    else if (f.type === 'select') node = el('select', {}, f.options.map(([k, l]) => el('option', { value: k, selected: k === (v ?? f.default) }, l)))
    else if (['textarea', 'lines', 'rows'].includes(f.type)) node = el('textarea', { value: toField(f, v), placeholder: f.placeholder ?? '' })
    else node = el('input', { type: f.type ?? 'text', value: toField(f, v), placeholder: f.placeholder ?? '' })
    node.dataset.path = f.path
    const wide = ['textarea', 'lines', 'rows'].includes(f.type) || f.wide
    return f.type === 'check' ? el('label', { class: 'check wide' }, node, f.label) : el('label', { class: wide ? 'wide' : '' }, `${f.label}${f.required ? ' *' : ''}`, node, f.help ? el('small', {}, f.help) : null)
  })
  const quality = el('input', { type: 'checkbox' })
  const hasQ = info.integrations.some((i) => i.id === 'pf-quality' && i.configured)
  $('form').replaceChildren(
    editing ? el('div', { class: 'bar' }, el('h2', {}, `Corregir «${editing.title}» (se creará la versión ${editing.version + 1})`), el('button', { type: 'button', class: 'btn', onclick: () => { editing = null; renderForm() } }, 'Cancelar'))
      : el('div', { class: 'tabs' }, Object.entries(info.def.types).map(([k, x]) => el('button', { type: 'button', class: `btn ${k === type ? 'on' : ''}`, onclick: () => { type = k; renderForm() } }, x.label))),
    el('p', { class: 'sub' }, t.help ?? ''),
    el('div', { class: 'fields' }, nodes),
    hasQ ? el('label', { class: 'check' }, quality, 'Pedir revisión a PF QUALITY al terminar') : null,
    el('div', { class: 'bar' }, el('button', { class: 'btn primary' }, editing ? 'Crear versión nueva' : 'Hacer encargo'), editing || !t.sample ? null : el('button', { type: 'button', class: 'btn', onclick: () => { renderForm(t.sample); $('form').dataset.example = '1' } }, 'Rellenar con ejemplo ficticio')),
  )
  delete $('form').dataset.example
  $('form').onsubmit = guard(async (e) => {
    e.preventDefault()
    const out = editing ? {} : structuredClone(input ?? {})
    t.fields.forEach((f) => setPath(out, f.path, fromField(f, $('form').querySelector(`[data-path="${f.path}"]`))))
    const r = await call('/v1/tasks', { method: 'POST', body: { ...(editing ? { workId: editing.id } : { type }), input: out, requestQuality: quality.checked, example: $('form').dataset.example === '1' } })
    await follow(r.id)
  })
}
async function follow(id) {
  const bar = el('i')
  const txt = el('span', { class: 'sub' }, 'En cola…')
  const box = el('div', { class: 'notice' }, txt, el('div', { class: 'progress' }, bar))
  $('form').append(box)
  for (;;) {
    const t = await call(`/v1/tasks/${id}`)
    bar.style.width = `${t.progress}%`
    txt.textContent = t.current ?? t.statusLabel
    if (t.status === 'completado') {
      editing = null
      renderForm()
      refresh()
      return openWork(t.workId)
    }
    if (t.status === 'error') {
      box.className = 'notice bad'
      txt.textContent = t.error
      return
    }
    await new Promise((r) => setTimeout(r, 500))
  }
}
async function loadInbox() {
  const { items, notes } = await call('/v1/inbox')
  $('inbox').hidden = !items.length && !notes.length
  $('inbox').replaceChildren(el('h2', {}, 'Encargos de otros agentes'), ...notes.map((n) => el('p', { class: 'sub' }, n)), ...items.map((i) => el('div', { class: 'item' }, el('strong', {}, i.title), el('button', { class: 'btn', onclick: () => { type = i.type; editing = null; renderForm(i.input); if (i.example) $('form').dataset.example = '1'; $('form').scrollIntoView({ behavior: 'smooth' }) } }, 'Preparar'), el('span', { class: 'sub' }, i.detail))))
}

// ---------- lista ----------
async function loadWorks() {
  const qs = new URLSearchParams({ q: $('fQ').value, status: $('fStatus').value })
  const [{ items }, tasks] = await Promise.all([call(`/v1/works?${qs}`), call('/v1/tasks')])
  $('works').replaceChildren(...(items.length ? items.map((w) => el('button', { class: 'item', onclick: guard(() => openWork(w.id)) }, el('strong', {}, w.title), status(w.status, w.statusLabel), el('span', { class: 'sub' }, `${w.typeLabel} · versión ${w.version} · ${date(w.updatedAt)}${w.example ? ' · FICTICIO' : ''}`))) : [el('p', { class: 'sub' }, 'No hay trabajos con ese filtro.')]))
  $('tasks').replaceChildren(...(tasks.items.length ? tasks.items.slice(0, 30).map((t) => el('div', { class: 'item' }, el('span', {}, t.typeLabel), status(t.status, t.statusLabel), el('span', { class: 'sub' }, `${date(t.createdAt)} · ${t.requestedBy}${t.externalId ? ` · ${t.externalId}` : ''}${t.error ? ` · ${t.error}` : ''}`), t.status === 'error' ? el('button', { class: 'btn', onclick: guard(async () => { await call(`/v1/tasks/${t.id}/retry`, { method: 'POST', body: {} }); toast('Encargo reintentado'); setTimeout(loadWorks, 1200) }) }, 'Reintentar') : null)) : [el('p', { class: 'sub' }, 'Todavía no hay encargos.')]))
}

// ---------- Markdown propio (el que generan los agentes): sin HTML ----------
function inline(text) {
  const out = []
  const re = /\\([\\`*_[\]<>|#])|\*\*((?:\\.|[^*])+)\*\*|\[((?:\\.|[^\]])+)\]\((https?:\/\/[^\s)]+)\)/g
  const un = (s) => s.replace(/\\([\\`*_[\]<>|#])/g, '$1')
  let last = 0
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index))
    if (m[1]) out.push(m[1])
    else if (m[2]) out.push(el('strong', {}, un(m[2])))
    else out.push(el('a', { href: m[4], target: '_blank', rel: 'noopener noreferrer' }, un(m[3])))
    last = m.index + m[0].length
  }
  out.push(text.slice(last))
  return out.filter((x) => x !== '')
}
function markdown(src) {
  const root = el('div', { class: 'doc' })
  const lines = src.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const h = /^(#{1,3})\s+(.*)$/.exec(l)
    if (h) root.append(el(h[1].length < 3 ? 'h2' : 'h3', {}, inline(h[2])))
    else if (l.startsWith('|')) {
      const rows = []
      while (lines[i]?.startsWith('|')) rows.push(lines[i++].replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim()))
      i--
      const [head, , ...body] = rows
      root.append(el('div', { class: 'tw' }, el('table', {}, el('thead', {}, el('tr', {}, head.map((c) => el('th', {}, inline(c))))), el('tbody', {}, body.map((r) => el('tr', {}, r.map((c) => el('td', {}, inline(c)))))))))
    } else if (/^(-|\d+\.)\s/.test(l)) {
      const tag = l.startsWith('-') ? 'ul' : 'ol'
      const list = el(tag)
      if (tag === 'ol') list.start = Number.parseInt(l, 10)
      while (/^(-|\d+\.)\s/.test(lines[i] ?? '')) list.append(el('li', {}, inline(lines[i++].replace(/^(-|\d+\.)\s+/, ''))))
      i--
      root.append(list)
    } else if (l.startsWith('>')) root.append(el('blockquote', {}, inline(l.replace(/^>\s?/, ''))))
    else if (l.trim()) root.append(el('p', {}, inline(l)))
  }
  return root
}

// ---------- trabajo ----------
async function download(path, name) {
  const res = await call(path, { raw: true })
  const url = URL.createObjectURL(await res.blob())
  el('a', { href: url, download: /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
const notice = (cls, title, items) => (items.length ? el('div', { class: `notice ${cls}` }, el('strong', {}, title), el('ul', {}, items.map((x) => el('li', {}, x)))) : null)

async function openWork(id, version) {
  const v = version ? `?version=${version}` : ''
  const [w, versions, history] = await Promise.all([call(`/v1/works/${id}${v}`), call(`/v1/works/${id}/versions`), call(`/v1/works/${id}/history`)])
  shown = w
  $('workTab').hidden = false
  $('workTab').textContent = w.title.length > 28 ? `${w.title.slice(0, 27)}…` : w.title
  const body = el('div')
  const files = w.files
  const names = Object.keys(w.output.files)
  const views = [...(w.output.markdown ? ['Resultado'] : []), ...names]
  const show = guard(async (name) => {
    for (const b of tabs.children) b.classList.toggle('on', b.textContent === name)
    if (name === 'Resultado') return body.replaceChildren(markdown(w.output.markdown))
    const isPage = /\.(html|svg)$/.test(name)
    if (!isPage) return body.replaceChildren(el('pre', {}, w.output.files[name]))
    const html = await (await call(`/v1/works/${id}/preview/${name}${v}`, { raw: true })).text()
    if (shown !== w) return
    body.replaceChildren(el('iframe', { sandbox: '', srcdoc: html, title: `Vista de ${name}` }))
  })
  const tabs = el('div', { class: 'tabs' }, views.map((n) => el('button', { class: 'btn', onclick: () => show(n) }, n)))
  const current = w.shownVersion === w.version
  const reload = () => openWork(id)
  const act = (path, extra = {}, msg = 'Hecho') => guard(async () => {
    const r = await call(`/v1/works/${id}/${path}`, { method: 'POST', body: extra })
    toast(r.detail ?? (r.done === false ? 'La revisión sigue en marcha' : msg))
    await reload()
  })
  const pass = el('input', { type: 'password', autocomplete: 'off' })
  const ack = el('input', { type: 'checkbox' })
  const reason = el('input', { type: 'text' })
  const q = w.quality?.last
  $('tab-trabajo').replaceChildren(el('div', { class: 'split' },
    el('div', { class: 'card' },
      el('div', { class: 'bar' }, el('h2', {}, w.title), status(w.status, w.statusLabel)),
      el('p', { class: 'sub' }, `${w.typeLabel} · versión ${w.shownVersion}${current ? '' : ` (la actual es la ${w.version})`} · ${date(w.versionCreatedAt)}${w.example ? ' · FICTICIO' : ''}`),
      el('p', {}, w.output.summary),
      notice('bad', 'Hay que resolverlo antes de aprobar', w.checks.blocking), notice('', 'Avisos', w.checks.warnings),
      w.output.tests ? notice(w.output.tests.failed ? 'bad' : 'ok', `Comprobaciones: ${w.output.tests.passed} correctas, ${w.output.tests.failed} con fallo`, w.output.tests.failures.map((f) => `${f.name}: ${f.message}`)) ?? el('p', { class: 'sub' }, `Comprobaciones automáticas: ${w.output.tests.passed} correctas, ninguna con fallo.`) : null,
      tabs, body),
    el('aside', {},
      el('div', { class: 'card' }, el('h2', {}, 'Acciones'),
        el('div', { class: 'bar' },
          current ? el('button', { class: 'btn', onclick: () => { editing = w; type = w.type; renderForm(w.input); tab('nuevo') } }, 'Corregir') : null,
          ...['md', 'json', ...(files.length ? ['zip'] : [])].map((f) => el('button', { class: 'btn', onclick: guard(() => download(`/v1/works/${id}/export.${f}${v}`, `trabajo.${f}`)) }, f.toUpperCase())),
          el('button', { class: 'btn', onclick: act('quality', {}, 'Revisión pedida a PF QUALITY') }, 'Pedir revisión'),
          w.quality?.reviewId ? el('button', { class: 'btn', onclick: act('quality/refresh', {}, 'Revisión actualizada') }, 'Consultar revisión') : null,
          ...w.actions.map((a) => el('button', { class: 'btn', onclick: act(`actions/${a.key}`) }, a.label)),
          el('button', { class: 'btn danger', onclick: guard(async () => { if (!confirm('¿Borrar este trabajo y todas sus versiones?')) return; await call(`/v1/works/${id}`, { method: 'DELETE' }); $('workTab').hidden = true; tab('trabajos') }) }, 'Borrar')),
        q ? el('div', {}, el('h3', {}, `PF QUALITY (v${q.version})`), el('p', {}, `${q.decision ?? q.chainStatus}${q.score === null ? '' : ` · ${q.score}/100`}`), el('ul', {}, q.corrections.map((c) => el('li', {}, `${c.description}${c.fix ? ` → ${c.fix}` : ''}`)))) : null),
      current && w.approvedVersion !== w.version ? el('div', { class: 'card' }, el('h2', {}, 'Aprobar'),
        info.authorizer.configured ? null : el('p', { class: 'sub' }, 'No hay persona responsable: ejecuta «npm run autorizador» en el servidor.'),
        el('label', {}, 'Clave personal', pass), w.checks.warnings.length ? el('label', { class: 'check' }, ack, 'He leído los avisos') : null,
        el('button', { class: 'btn primary', disabled: w.checks.blocking.length > 0, onclick: guard(async () => { await call(`/v1/works/${id}/approve`, { method: 'POST', body: { version: w.version, passphrase: pass.value, acknowledgeWarnings: ack.checked } }); toast('Aprobado'); await reload() }) }, `Aprobar versión ${w.version}`),
        el('label', { class: 'mt' }, 'Motivo del rechazo', reason),
        el('button', { class: 'btn danger', onclick: guard(async () => { await call(`/v1/works/${id}/reject`, { method: 'POST', body: { passphrase: pass.value, reason: reason.value } }); toast('Rechazado'); await reload() }) }, 'Rechazar')) : null,
      w.approvedVersion ? el('div', { class: 'card' }, el('p', {}, `Versión ${w.approvedVersion} aprobada por ${w.approvedBy} (${date(w.approvedAt)})`)) : null,
      el('div', { class: 'card' }, el('h2', {}, 'Versiones'), versions.items.map((x) => el('button', { class: 'item', onclick: guard(() => openWork(id, x.version)) }, el('span', {}, `Versión ${x.version}${x.approved ? ' · aprobada' : ''}`), el('span', { class: 'sub' }, date(x.createdAt)))),
        el('h3', {}, 'Historial'), el('ul', {}, history.items.slice(0, 20).map((h) => el('li', { class: 'sub' }, `${date(h.at)} · ${h.action.replaceAll('_', ' ')} · ${h.actor}${h.detail ? ` · ${h.detail}` : ''}`)))))))
  tab('trabajo')
  if (views.length) await show(w.output.markdown ? 'Resultado' : views[0])
}

async function loadSettings(probe = false) {
  if (probe) info = await call('/v1/status?probe=1')
  const [models, logs] = await Promise.all([call('/v1/models'), call('/v1/logs')])
  const b = models.budget
  $('tab-ajustes').replaceChildren(
    el('div', { class: 'card' }, el('div', { class: 'bar' }, el('h2', {}, 'Conexiones con otros agentes'), el('button', { class: 'btn', onclick: guard(() => loadSettings(true)) }, 'Comprobar ahora')),
      info.integrations.map((i) => el('div', { class: 'item' }, el('strong', {}, i.name), el('span', { class: `st ${i.reachable === false ? 'st-error' : i.configured ? 'st-completado' : 'sub'}` }, i.reachable === false ? 'No responde' : i.reachable ? 'Conectado' : i.configured ? 'Configurado' : 'Sin configurar'), el('span', { class: 'sub' }, `${i.role}${i.detail ? ` · ${i.detail}` : ''}`)))),
    el('div', { class: 'card' }, el('h2', {}, 'Funcionamiento'), el('ul', {}, [...info.notes, `Persona que aprueba: ${info.authorizer.name ?? 'sin configurar (npm run autorizador)'}`, `Modelos de IA: ${b.useModels ? `activados; hoy ${b.spentToday.toFixed(4)} de ${b.dailyLimit} USD` : 'desactivados; el agente trabaja con reglas y no gasta'}`].map((n) => el('li', {}, n)))),
    el('div', { class: 'card' }, el('h2', {}, 'Registro'), logs.items.length ? el('ul', {}, logs.items.slice(0, 60).map((l) => el('li', { class: 'sub' }, `${date(l.at)} · ${l.level} · ${l.message}`))) : el('p', { class: 'sub' }, 'Sin incidencias.')))
}
async function refresh() {
  info = await call('/v1/status')
  const n = info.def.name.split(' ')
  $('name').replaceChildren(`${n[0]} `, el('span', {}, n.slice(1).join(' ')))
  document.title = info.def.name
  $('tagline').textContent = info.def.tagline
  $('cWorks').textContent = Object.values(info.stats.works).reduce((a, b) => a + b, 0)
  $('chip').className = `chip s-${info.agent.status}`
  $('chipText').textContent = info.agent.current_activity
}

for (const b of document.querySelectorAll('nav [data-tab]')) b.addEventListener('click', () => tab(b.dataset.tab))
$('fQ').addEventListener('input', guard(loadWorks))
$('fStatus').addEventListener('change', guard(loadWorks))
guard(async () => {
  await refresh()
  type = Object.keys(info.def.types)[0]
  $('fStatus').append(...Object.entries(info.workStatuses).map(([k, l]) => el('option', { value: k }, l)))
  renderForm()
  await loadInbox()
  const wanted = /^#(work_[\w-]+)$/.exec(location.hash)?.[1]
  if (wanted) await openWork(wanted)
})()
setInterval(() => refresh().catch(() => {}), 10_000)
