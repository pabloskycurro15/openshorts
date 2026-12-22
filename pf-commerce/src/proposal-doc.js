// PF PROPOSALS · documento de propuesta (funciones puras: construir, comprobar y presentar).
// Reutiliza la propuesta comercial de PF COMMERCE (buildProposal) y las tarifas de servicios.json.
// Reglas: solo hechos verificados sobre el cliente; nada de resultados garantizados; precios y plazos solo si están configurados.
import { SERVICES } from './catalog.js'

export const NEED_SOURCES = {
  cliente_llamada: 'El cliente, en una llamada',
  cliente_reunion: 'El cliente, en una reunión',
  cliente_escrito: 'El cliente, por escrito',
  formulario: 'Formulario rellenado por el cliente',
  investigacion: 'Información pública investigada (sin confirmar con el cliente)',
}
export const CLIENT_SOURCES = ['cliente_llamada', 'cliente_reunion', 'cliente_escrito', 'formulario']

// Entregables de PLANTILLA por servicio: describen el servicio de PF Digital, no compromisos con el cliente.
// Se marcan «plantilla» para que una persona los revise; se sustituyen por los de servicios.json o los de la persona.
export const TEMPLATE_DELIVERABLES = {
  web: ['Diseño de la web adaptado a móvil', 'Páginas con la información del negocio (servicios, horario, ubicación y contacto)', 'Formulario de contacto', 'Publicación en el dominio del negocio'],
  reservas: ['Configuración del sistema de reservas o citas', 'Conexión con la agenda del negocio', 'Formación básica para el equipo'],
  app: ['Definición de la versión mínima', 'Desarrollo de la aplicación', 'Publicación o instalación acordada'],
  automatizacion: ['Análisis de la tarea a automatizar', 'Configuración de la automatización', 'Revisión humana de los casos importantes'],
  asistente: ['Preguntas frecuentes aprobadas por el negocio', 'Configuración del asistente en el canal acordado', 'Derivación a una persona cuando haga falta'],
  digitalizacion: ['Diagnóstico de la situación digital', 'Plan por fases con prioridades', 'Acompañamiento en la primera fase'],
}

export const DISCLAIMERS = [
  'Presupuesto orientativo: el importe final se confirma por escrito tras revisar juntos el alcance.',
  'Los objetivos de cada servicio describen lo que se busca conseguir; no son resultados garantizados.',
  'Los plazos, si se indican, son orientativos y cuentan desde la aceptación y la entrega de los materiales necesarios.',
  'Esta propuesta no es un contrato ni un compromiso hasta que ambas partes lo acepten por escrito.',
]

// Promesas que no se pueden hacer (resultados garantizados). «no garantizamos…» no cuenta.
const PROMISES = /garantiz\w*|aseguramos|asegurad[oa]s?|100\s?%|sin ningún riesgo|sin riesgo|primer(a|o)? (puesto|posición|página|resultado)|duplicar|triplicar|multiplicar (tus|vuestras|sus|las) (ventas|clientes)|resultados (inmediatos|seguros)|éxito seguro|retorno (seguro|garantizado)/i
export function findPromises(texts) {
  const out = []
  for (const t of texts) {
    const clean = String(t ?? '').replace(/\bno\s+(se\s+)?(garantiz\w*|asegur\w*)/gi, ' ')
    const m = PROMISES.exec(clean)
    if (m) out.push({ text: String(t).slice(0, 160), match: m[0] })
  }
  return out
}

const cents = (n) => Math.round(Number(n) * 100)
const money = (c, cur) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })} ${cur}`
const range = (min, max, cur) => (min === max ? money(min, cur) : `${money(min, cur)} – ${money(max, cur)}`)
const weeksText = (w) => (w ? (w.min === w.max ? `${w.min} semana(s)` : `${w.min} a ${w.max} semanas`) : null)

// Construye el documento. `base` es la propuesta de PF COMMERCE para el primer servicio (hechos y argumentos).
export function buildDocument({ opp, base, services, needs, pricing, overrides = {}, intro = null, agencyName, now, actor }) {
  const verified = needs.filter((n) => n.status === 'verificada')
  const pending = needs.filter((n) => n.status !== 'verificada')
  const currency = pricing?.currency ?? 'EUR'
  const edits = []
  const svc = services.map((id) => {
    const s = SERVICES[id]
    const cfg = pricing?.services?.[id] ?? null
    const ov = overrides[id] ?? {}
    const fromNeeds = verified.filter((n) => n.service === id)
    let deliverables = cfg?.scope?.deliverables ?? null
    let origin = deliverables ? 'configurado' : 'plantilla'
    if (Array.isArray(ov.deliverables) && ov.deliverables.length) {
      deliverables = ov.deliverables
      origin = 'persona'
      edits.push(`Entregables de «${s.name}» ajustados por ${actor}`)
    }
    deliverables = deliverables ?? TEMPLATE_DELIVERABLES[id]
    const weeks = ov.weeks ?? cfg?.scope?.weeks ?? null
    const revisions = ov.revisions ?? cfg?.scope?.revisions ?? null
    if (ov.weeks) edits.push(`Plazo de «${s.name}» fijado por ${actor}`)
    if (ov.revisions !== undefined && ov.revisions !== null) edits.push(`Revisiones de «${s.name}» fijadas por ${actor}`)
    const excluded = ov.excluded ?? cfg?.scope?.excluded ?? []
    // Partidas del presupuesto: precio del servicio (servicios.json o ajuste de la persona) y extras elegidos.
    const lines = []
    if (ov.price) {
      lines.push({ service: id, label: s.name, min: cents(ov.price.min), max: cents(ov.price.max ?? ov.price.min), unit: ov.price.unit ?? cfg?.unit ?? 'proyecto', origin: 'persona', note: ov.price.reason })
      edits.push(`Precio de «${s.name}» ajustado por ${actor}: ${ov.price.reason}`)
    } else if (cfg) lines.push({ service: id, label: s.name, min: cents(cfg.min), max: cents(cfg.max), unit: cfg.unit, origin: pricing.ejemplo ? 'ejemplo' : 'tarifa', note: cfg.note })
    for (const itemId of ov.items ?? []) {
      const it = cfg?.scope?.items?.find((x) => x.id === itemId)
      if (it) lines.push({ service: id, label: `${s.name} · ${it.label}`, min: cents(it.min), max: cents(it.max), unit: it.unit, origin: pricing.ejemplo ? 'ejemplo' : 'tarifa', note: 'partida opcional' })
    }
    return {
      id, name: s.name, pitch: s.pitch,
      reasons: fromNeeds.length ? fromNeeds.map((n) => ({ basis: 'hecho', text: `Necesidad confirmada: ${n.text}` })) : [{ basis: 'estimacion', text: `Recomendado por la puntuación comercial de PF COMMERCE (sin necesidad confirmada por el cliente)` }],
      objectives: s.benefits,
      scope: { deliverables, deliverablesOrigin: origin, weeks, weeksText: weeksText(weeks) ?? 'A concretar', revisions, revisionsText: revisions === null ? 'A concretar' : `${revisions} ronda(s) de revisión incluidas`, excluded, optionalItems: (cfg?.scope?.items ?? []).filter((it) => !(ov.items ?? []).includes(it.id)).map((it) => ({ id: it.id, label: it.label, text: `${range(cents(it.min), cents(it.max), currency)} por ${it.unit}` })) },
      lines,
    }
  })
  const lines = svc.flatMap((s) => s.lines)
  const missing = svc.filter((s) => !s.lines.length).map((s) => s.name)
  const byUnit = new Map()
  for (const l of lines) {
    const t = byUnit.get(l.unit) ?? { unit: l.unit, min: 0, max: 0 }
    t.min += l.min
    t.max += l.max
    byUnit.set(l.unit, t)
  }
  const totals = [...byUnit.values()].map((t) => ({ ...t, text: `${range(t.min, t.max, currency)} por ${t.unit}` }))
  const example = Boolean(opp.example)
  const budget = {
    currency, example: Boolean(pricing?.ejemplo) || lines.some((l) => l.origin === 'ejemplo'), configured: Boolean(lines.length),
    lines: lines.map((l) => ({ ...l, text: `${range(l.min, l.max, currency)} por ${l.unit}` })), totals, missing,
    text: !lines.length ? 'Presupuesto a concretar: no hay tarifas configuradas para estos servicios.' : `${budgetPrefix(pricing, lines)}Orientativo: ${totals.map((t) => t.text).join(' + ')}${missing.length ? ` · sin precio configurado: ${missing.join(', ')}` : ''}.`,
  }
  const terms = pricing?.terms ?? {}
  const where = opp.municipality ? ` (${opp.municipality})` : ''
  const summary = `Propuesta de ${agencyName} para ${opp.name}${where}: ${svc.map((s) => s.name.toLowerCase()).join(', ')}. ${verified.length ? `Se basa en ${verified.length} necesidad(es) confirmada(s) por el negocio.` : 'Se basa en información pública; las necesidades están pendientes de confirmar con el negocio.'}`
  return {
    schema: 'pf-proposals/1', agency: agencyName, generatedAt: now, generatedBy: actor, example,
    client: { opportunityId: opp.id, name: opp.name, municipality: opp.municipality ?? null, sector: opp.sector ?? null },
    title: `Propuesta · ${svc.map((s) => s.name).join(' + ')} · ${opp.name}`,
    summary,
    intro: intro ?? (base.diagnosis.some((d) => /Evidencia verificada/.test(d)) ? base.proposalText.split('\n').find((l) => l.startsWith('Hemos visto que')) ?? null : null),
    needs: verified.map((n) => ({ text: n.text, source: n.source, sourceLabel: NEED_SOURCES[n.source], verifiedBy: n.verifiedBy, verifiedAt: n.verifiedAt, service: n.service })),
    // Sin datos de contacto en el documento: «Teléfono: confirmado (+34 …)» → «Teléfono: confirmado».
    context: base.diagnosis.filter((d) => d.startsWith('Hecho:')).map((d) => d.replace(/^Hecho: /, '').replace(/: confirmado \([^)]*\)$/, ': confirmado')),
    assumptions: base.diagnosis.filter((d) => !d.startsWith('Hecho:')),
    services: svc,
    budget,
    terms: {
      validity: terms.validDays ? `${terms.validDays} días desde la fecha de la propuesta` : 'A concretar',
      tax: terms.taxNote ?? 'No consta si los importes incluyen impuestos',
      payment: terms.paymentTerms ?? 'A concretar',
    },
    nextSteps: ['Revisar juntos la propuesta y resolver dudas', 'Ajustar el alcance y confirmar el presupuesto final por escrito', 'Si os encaja, aceptarla por escrito para planificar el inicio'],
    disclaimers: DISCLAIMERS,
    internal: {
      pendingNeeds: pending.map((n) => ({ text: n.text, sourceLabel: NEED_SOURCES[n.source] })),
      warnings: base.warnings,
      objections: base.objections,
      edits,
    },
  }
}
const budgetPrefix = (pricing, lines) => (pricing?.ejemplo || lines.some((l) => l.origin === 'ejemplo') ? '[PRECIO DE EJEMPLO] ' : '')

// Textos que vería el cliente (para buscar promesas no permitidas).
export function clientTexts(doc) {
  return [doc.summary, doc.intro, ...doc.services.flatMap((s) => [s.pitch, ...s.objectives, ...s.scope.deliverables, ...s.scope.excluded]), ...doc.nextSteps, ...doc.budget.lines.map((l) => l.note)].filter(Boolean)
}

// Avisos que la persona debe revisar antes de aprobar. `blocking` impide aprobar.
export function docChecks(doc, { quality } = {}) {
  const blocking = findPromises(clientTexts(doc)).map((p) => `Promesa no permitida («${p.match}»): «${p.text}». Reescríbelo sin garantizar resultados.`)
  const warnings = []
  if (doc.example) warnings.push('Negocio FICTICIO de demostración: no usar con clientes reales')
  if (!doc.needs.length) warnings.push('Sin necesidades confirmadas por el cliente: la propuesta se basa solo en información pública')
  if (doc.internal.pendingNeeds.length) warnings.push(`${doc.internal.pendingNeeds.length} necesidad(es) sin confirmar: no se incluyen en la propuesta`)
  for (const s of doc.services) {
    if (s.scope.deliverablesOrigin === 'plantilla') warnings.push(`«${s.name}»: entregables de plantilla; revísalos o configúralos en servicios.json`)
    if (!s.scope.weeks) warnings.push(`«${s.name}»: plazo sin configurar (aparece «A concretar»)`)
    if (s.scope.revisions === null) warnings.push(`«${s.name}»: revisiones incluidas sin configurar`)
  }
  if (!doc.budget.configured) warnings.push('Sin presupuesto: ningún servicio tiene tarifa configurada')
  else if (doc.budget.missing.length) warnings.push(`Servicios sin tarifa: ${doc.budget.missing.join(', ')}`)
  if (doc.budget.example) warnings.push('Usa PRECIOS DE EJEMPLO, no tarifas reales')
  if (doc.terms.tax.startsWith('No consta')) warnings.push('No consta si los precios incluyen impuestos (taxNote en servicios.json)')
  const q = quality?.last
  if (!q) warnings.push('Sin revisión de PF QUALITY para esta versión')
  else if (q.version !== quality.version) warnings.push(`La revisión de PF QUALITY es de la versión ${q.version}, no de esta`)
  else if (!['aprobado', 'aprobado_con_notas', 'aceptado_por_persona'].includes(q.chainStatus)) warnings.push(`PF QUALITY: ${q.decision ?? q.chainStatus}${q.score !== null && q.score !== undefined ? ` (${q.score}/100)` : ''}; revisa sus correcciones`)
  return { blocking, warnings }
}

// ---------- presentación ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const md = (s) => String(s ?? '').replace(/([\\`*_[\]#|<>])/g, '\\$1')
const day = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '')
// Cada punto de una lista termina en punto: se lee mejor y cada elemento cuenta como una frase.
const dot = (s) => { const t = String(s ?? '').trim(); return /[.!?:)»]$/.test(t) ? t : `${t}.` }
// Importes solo en la tabla; fuera de ella, únicamente lo que falta por presupuestar (sin repetir cifras).
const budgetNote = (b) => (!b.lines.length ? b.text : `${b.example ? '[PRECIO DE EJEMPLO] ' : ''}Importes orientativos${b.totals.length > 1 ? ', por unidad (los pagos únicos y las cuotas periódicas no se suman entre sí)' : ''}.${b.missing.length ? ` Sin precio configurado: ${b.missing.join(', ')}.` : ''}`)

export function toMarkdown(doc, { variant = 'detallada', banner = [] } = {}) {
  const L = []
  for (const b of banner) L.push(`> **${md(b)}**`, '')
  L.push(`# ${md(doc.title)}`, '', `${md(doc.agency)} · ${day(doc.generatedAt)}`, '', md(doc.summary), '')
  if (doc.intro) L.push(md(doc.intro), '')
  if (variant === 'breve') {
    L.push('## Qué os proponemos', '')
    for (const s of doc.services) L.push(`- **${md(s.name)}**: ${md(s.pitch)}. Plazo orientativo: ${md(s.scope.weeksText)}. ${md(s.scope.revisionsText)}.`)
    L.push('', '## Presupuesto orientativo', '', md(doc.budget.text), '', '## Próximo paso', '', md(doc.nextSteps[0]), '', `_${md(DISCLAIMERS[0])} ${md(DISCLAIMERS[1])}_`, '')
    return L.join('\n')
  }
  L.push('## Diagnóstico de la situación actual', '')
  if (doc.needs.length) {
    L.push('**Lo que nos habéis contado:**', '')
    for (const n of doc.needs) L.push(`- ${md(dot(n.text))} _(${md(n.sourceLabel)}, ${day(n.verifiedAt)})_`)
    L.push('')
  }
  if (doc.context.length) {
    L.push('**Lo que hemos visto en información pública:**', '')
    for (const c of doc.context) L.push(`- ${md(dot(c))}`)
    L.push('')
  }
  if (!doc.needs.length && !doc.context.length) L.push('Todavía no hay datos confirmados para un diagnóstico. Lo completaremos en la primera conversación.', '')
  L.push('## Servicios y alcance', '')
  for (const s of doc.services) {
    L.push(`### ${md(s.name)}`, '', `${md(s.pitch[0].toUpperCase() + s.pitch.slice(1))}.`, '', '**Por qué:**')
    for (const r of s.reasons) L.push(`- ${md(dot(r.text))}`)
    L.push('', '**Objetivos (no son resultados garantizados):**')
    for (const o of s.objectives) L.push(`- ${md(dot(o))}`)
    L.push('', '**Entregables:**')
    for (const d of s.scope.deliverables) L.push(`- ${md(dot(d))}`)
    L.push('', `**Plazo orientativo:** ${md(s.scope.weeksText)}  `, `**Revisiones:** ${md(s.scope.revisionsText)}`)
    if (s.scope.excluded.length) L.push('', `**No incluye:** ${s.scope.excluded.map(md).join('; ')}`)
    if (s.scope.optionalItems.length) L.push('', `**Opcional:** ${s.scope.optionalItems.map((i) => `${md(i.label)} (${md(i.text)})`).join('; ')}`)
    L.push('')
  }
  L.push('## Presupuesto orientativo', '')
  if (doc.budget.lines.length) {
    L.push('| Concepto | Importe |', '|---|---|')
    for (const l of doc.budget.lines) L.push(`| ${md(l.label)}${l.origin === 'persona' ? ' (ajustado)' : ''} | ${md(l.text)} |`)
    for (const t of doc.budget.totals) L.push(`| **Total por ${md(t.unit)}** | **${md(t.text)}** |`)
    L.push('')
  }
  L.push(md(budgetNote(doc.budget)), '', '## Condiciones', '', `- Validez: ${md(dot(doc.terms.validity))}`, `- Impuestos: ${md(dot(doc.terms.tax))}`, `- Forma de pago: ${md(dot(doc.terms.payment))}`, '')
  if (doc.assumptions.length) {
    L.push('## Supuestos (por confirmar)', '')
    for (const a of doc.assumptions) L.push(`- ${md(dot(a))}`)
    L.push('')
  }
  L.push('## Próximos pasos', '')
  doc.nextSteps.forEach((s, i) => L.push(`${i + 1}. ${md(dot(s))}`))
  L.push('', '---', '')
  for (const d of doc.disclaimers) L.push(`_${md(d)}_`, '')
  return L.join('\n')
}

export function toHtml(doc, { variant = 'detallada', banner = [] } = {}) {
  const list = (a) => `<ul>${a.map((x) => `<li>${esc(dot(x))}</li>`).join('')}</ul>`
  const parts = [`<header><div class="brand">${esc(doc.agency)}</div><h1>${esc(doc.title)}</h1><p class="m">${esc(day(doc.generatedAt))} · ${variant === 'breve' ? 'Versión breve' : 'Versión detallada'}</p></header>`]
  for (const b of banner) parts.push(`<div class="banner">${esc(b)}</div>`)
  parts.push(`<p class="lead">${esc(doc.summary)}</p>`)
  if (doc.intro) parts.push(`<p>${esc(doc.intro)}</p>`)
  if (variant === 'breve') {
    parts.push('<h2>Qué os proponemos</h2>', `<ul>${doc.services.map((s) => `<li><b>${esc(s.name)}</b>: ${esc(s.pitch)}. Plazo orientativo: ${esc(s.scope.weeksText)}. ${esc(s.scope.revisionsText)}.</li>`).join('')}</ul>`)
    parts.push('<h2>Presupuesto orientativo</h2>', `<p>${esc(doc.budget.text)}</p>`, '<h2>Próximo paso</h2>', `<p>${esc(doc.nextSteps[0])}</p>`, `<p class="m">${esc(DISCLAIMERS[0])} ${esc(DISCLAIMERS[1])}</p>`)
  } else {
    parts.push('<h2>Diagnóstico de la situación actual</h2>')
    if (doc.needs.length) parts.push('<p class="k">Lo que nos habéis contado</p>', `<ul>${doc.needs.map((n) => `<li>${esc(dot(n.text))} <span class="m">(${esc(n.sourceLabel)}, ${esc(day(n.verifiedAt))})</span></li>`).join('')}</ul>`)
    if (doc.context.length) parts.push('<p class="k">Lo que hemos visto en información pública</p>', list(doc.context))
    if (!doc.needs.length && !doc.context.length) parts.push('<p>Todavía no hay datos confirmados para un diagnóstico. Lo completaremos en la primera conversación.</p>')
    parts.push('<h2>Servicios y alcance</h2>')
    for (const s of doc.services) {
      parts.push(`<section class="svc"><h3>${esc(s.name)}</h3><p>${esc(s.pitch[0].toUpperCase() + s.pitch.slice(1))}.</p>`,
        `<p class="k">Por qué</p>${list(s.reasons.map((r) => r.text))}`, `<p class="k">Objetivos (no son resultados garantizados)</p>${list(s.objectives)}`, `<p class="k">Entregables</p>${list(s.scope.deliverables)}`,
        `<p><b>Plazo orientativo:</b> ${esc(s.scope.weeksText)} · <b>Revisiones:</b> ${esc(s.scope.revisionsText)}</p>`,
        s.scope.excluded.length ? `<p><b>No incluye:</b> ${esc(s.scope.excluded.join('; '))}</p>` : '',
        s.scope.optionalItems.length ? `<p><b>Opcional:</b> ${esc(s.scope.optionalItems.map((i) => `${i.label} (${i.text})`).join('; '))}</p>` : '', '</section>')
    }
    parts.push('<h2>Presupuesto orientativo</h2>')
    if (doc.budget.lines.length) parts.push(`<table><thead><tr><th>Concepto</th><th class="n">Importe</th></tr></thead><tbody>${doc.budget.lines.map((l) => `<tr><td>${esc(l.label)}${l.origin === 'persona' ? ' (ajustado)' : ''}</td><td class="n">${esc(l.text)}</td></tr>`).join('')}${doc.budget.totals.map((t) => `<tr class="t"><td>Total por ${esc(t.unit)}</td><td class="n">${esc(t.text)}</td></tr>`).join('')}</tbody></table>`)
    parts.push(`<p>${esc(budgetNote(doc.budget))}</p>`, '<h2>Condiciones</h2>', list([`Validez: ${doc.terms.validity}`, `Impuestos: ${doc.terms.tax}`, `Forma de pago: ${doc.terms.payment}`]))
    if (doc.assumptions.length) parts.push('<h2>Supuestos (por confirmar)</h2>', list(doc.assumptions))
    parts.push('<h2>Próximos pasos</h2>', `<ol>${doc.nextSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`, `<footer>${doc.disclaimers.map((d) => `<p>${esc(d)}</p>`).join('')}</footer>`)
  }
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>
body{font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c1f24;max-width:820px;margin:32px auto;padding:0 24px}
header{border-bottom:3px solid #ff8a1f;margin-bottom:18px}.brand{color:#ff8a1f;font-weight:700;letter-spacing:.04em}
h1{font-size:24px;margin:6px 0}h2{font-size:17px;color:#c25e00;margin-top:26px}h3{font-size:15px;margin:0 0 6px}
.m{color:#666;font-size:12px}.lead{font-size:15px}.k{font-weight:600;margin:10px 0 2px}
.banner{border-left:4px solid #ff8a1f;background:#fff3e6;padding:8px 12px;margin:8px 0;font-weight:600}
.svc{border:1px solid #eee;border-radius:8px;padding:12px 16px;margin:10px 0}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #eee;padding:6px 8px;text-align:left}.n{text-align:right;white-space:nowrap}
tr.t td{font-weight:700;border-top:2px solid #ccc}footer{margin-top:28px;border-top:1px solid #ddd;color:#666;font-size:12px}
@page{margin:18mm}
</style></head><body>${parts.join('\n')}</body></html>`
}
