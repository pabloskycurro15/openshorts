// Investigación con fuentes: páginas que se indican (o que da un buscador configurado), textos aportados y otros agentes.
import { aiSummary } from './core/summary.js'
import { IntegrationError } from './core/client.js'
import { CITYPULSE_HELP, citypulseFilter, cityCodes, collectProspects } from './core/citypulse.js'
import { TaskError, bad, fold, httpUrl, isDay, isObj, list, maskPersonal, md, text } from './core/util.js'
import { SourceError } from './core/webread.js'
import { extract } from './extract.js'
import { parsePage, siteFindings } from './page.js'

export const BASIS_LABEL = { hecho: 'Hecho declarado por la fuente', estimacion: 'Estimación', hipotesis: 'Hipótesis' }
const SUPPORT = { una_fuente: 'una sola fuente', corroborado: 'coincide con otra fuente', contradictorio: 'otra fuente dice algo distinto' }
const MAX_PAGES = 20

const day = (v, field) => {
  const d = text(v, field, { max: 10 })
  if (d && !isDay(d)) throw bad(`${field}: usa AAAA-MM-DD`)
  return d
}

// ---------- entrada ----------
export function parseResearch(b, agent) {
  const sources = list(b.sources, 'sources', { max: MAX_PAGES }).map((s, i) => {
    const x = typeof s === 'string' ? { url: s } : s
    if (!isObj(x)) throw bad(`sources[${i}] debe ser una dirección o un objeto`)
    if (x.text !== undefined && x.text !== null) return { text: text(x.text, `sources[${i}].text`, { max: 200_000, required: true }), title: text(x.title, `sources[${i}].title`, { max: 200, required: true }), reference: text(x.reference, `sources[${i}].reference`, { max: 300 }), date: day(x.date, `sources[${i}].date`) }
    const url = httpUrl(x.url, `sources[${i}].url`)
    if (!url) throw bad(`sources[${i}]: falta url o text`)
    return { url }
  })
  const doc = text(b.document, 'document', { max: 200_000 })
  const out = {
    question: text(b.question, 'question', { max: 600, required: true }),
    points: list(b.points, 'points', { max: 15 }).map((p, i) => text(p, `points[${i}]`, { max: 300, required: true })),
    sources, document: doc, documentTitle: text(b.documentTitle, 'documentTitle', { max: 200 }), search: b.search === true,
  }
  if (!sources.length && !doc && !out.search) throw bad('Indica al menos una fuente: sources (direcciones o textos), document, o search: true si hay un buscador configurado')
  if (out.search && !agent.config.search.provider) throw bad('No hay buscador configurado (SEARCH_PROVIDER y SEARCH_API_KEY). Indica las direcciones que hay que leer en sources')
  return out
}

export function parseCompetitors(b) {
  const biz = isObj(b.business) ? b.business : {}
  const out = {
    business: { name: text(biz.name, 'business.name', { max: 120, required: true }), sector: text(biz.sector, 'business.sector', { max: 80 }), city: text(biz.city, 'business.city', { max: 80 }), website: httpUrl(biz.website, 'business.website') },
    competitors: list(b.competitors, 'competitors', { max: 15 }).map((c, i) => {
      if (!isObj(c)) throw bad(`competitors[${i}] debe ser {name, website}`)
      return { name: text(c.name, `competitors[${i}].name`, { max: 120, required: true }), website: c.website ? httpUrl(/^https?:/i.test(c.website) ? c.website : `https://${c.website}`, `competitors[${i}].website`) : null }
    }),
    useCitypulse: b.useCitypulse === true, limit: Math.min(10, Math.max(1, Number.parseInt(b.limit ?? 5, 10) || 5)), handoffId: text(b.handoffId, 'handoffId', { max: 80 }),
  }
  if (!out.competitors.length && !out.useCitypulse) throw bad('Indica los competidores (competitors) o useCitypulse: true para buscar negocios del mismo sector y municipio en CITYPULSE')
  if (out.useCitypulse && !out.business.city) throw bad('Para buscar en CITYPULSE hace falta business.city')
  if (out.useCitypulse && !citypulseFilter(out.business.sector)) throw bad(`business.sector: ${CITYPULSE_HELP}`)
  return out
}

// ---------- lectura de páginas ----------
async function readPage(http, url) {
  const host = new URL(url).hostname
  await http.limiter.wait(host, 1500)
  const r = await http.fetchText(url, { robots: true })
  if (r.status !== 200) throw new TaskError(409, `respondió HTTP ${r.status}`)
  if (/html/i.test(r.contentType)) return { url: r.url, page: parsePage(r.text) }
  if (/^text\/plain/i.test(r.contentType)) return { url: r.url, page: { title: host, blocks: r.text.split(/\n+/), published: null } }
  throw new TaskError(409, `no es una página de texto (${r.contentType.split(';')[0] || 'tipo desconocido'})`)
}

async function searchWeb(ctx, query) {
  const { provider, key, dailyLimit, results } = ctx.config.search
  if (!ctx.agent.spend('buscador', dailyLimit)) throw new TaskError(409, `límite diario del buscador alcanzado (${dailyLimit})`)
  const r = await ctx.http.fetchText(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query.slice(0, 380))}&count=${results}&country=es&search_lang=es`, { accept: 'application/json', headers: { 'x-subscription-token': key } })
  if (r.status !== 200) throw new TaskError(409, `el buscador (${provider}) respondió HTTP ${r.status}`)
  let data
  try {
    data = JSON.parse(r.text)
  } catch {
    throw new TaskError(409, 'el buscador devolvió una respuesta que no se entiende')
  }
  return (data?.web?.results ?? []).map((x) => x?.url).filter((u) => typeof u === 'string' && /^https?:/.test(u)).slice(0, results)
}

const known = (e) => e instanceof TaskError || e instanceof SourceError
const origin = (url) => new URL(url).hostname.replace(/^www\./, '')

// ---------- encargos ----------
export async function runResearch(input, ctx) {
  const { http, step, now } = ctx
  const urls = input.sources.filter((s) => s.url).map((s) => s.url)
  const failed = []
  let searched = null
  if (input.search) {
    step('Consultar el buscador configurado', 10)
    try {
      const found = await searchWeb(ctx, input.question)
      searched = { query: input.question, found: found.length }
      urls.push(...found)
    } catch (e) {
      if (!known(e)) throw e
      failed.push({ ref: 'Buscador', reason: e.message })
    }
  }
  const docs = []
  const texts = [...input.sources.filter((s) => s.text), ...(input.document ? [{ text: input.document, title: input.documentTitle ?? 'Documento aportado', reference: null, date: null }] : [])]
  for (const t of texts) docs.push({ ref: t.reference ?? `Documento aportado: ${t.title}`, title: t.title, date: t.date, dateKind: t.date ? 'indicada' : null, kind: 'documento', readAt: now(), blocks: t.text.split(/\n+/), origin: `doc:${docs.length}` })
  const unique = [...new Set(urls)].slice(0, MAX_PAGES)
  for (const [i, url] of unique.entries()) {
    step(`Leer ${new URL(url).hostname} (${i + 1} de ${unique.length})`, 15 + (55 * i) / unique.length)
    try {
      const r = await readPage(http, url)
      if (docs.some((d) => d.ref === r.url)) continue
      docs.push({ ref: r.url, title: r.page.title || origin(r.url), date: r.page.modified ?? r.page.published ?? null, dateKind: r.page.modified ? 'actualización' : r.page.published ? 'publicación' : null, kind: 'web', readAt: now(), blocks: r.page.blocks, origin: origin(r.url) })
    } catch (e) {
      if (!known(e)) throw e
      failed.push({ ref: url, reason: e.message })
    }
  }
  if (!docs.length) throw new TaskError(409, `No se ha podido leer ninguna fuente: ${failed.map((f) => `${f.ref}: ${f.reason}`).join(' · ')}`)
  docs.forEach((d, i) => (d.id = i + 1))
  step('Extraer y contrastar', 75)
  const points = input.points.length ? input.points : [input.question]
  const { points: found, findings, contradictions } = extract(points, docs)
  const gaps = found.filter((p) => !p.ids.length).map((p) => p.point)
  step('Redactar', 85)
  const ai = await aiSummary(ctx, input.question, findings)

  const n = (k) => findings.filter((f) => f.basis === k).length
  const warnings = []
  if (gaps.length) warnings.push(`Sin respuesta en las fuentes leídas: ${gaps.join(' · ')}. Que no aparezca no significa que no exista.`)
  if (failed.length) warnings.push(`${failed.length} fuente(s) sin leer: ${failed.map((f) => `${f.ref} (${f.reason})`).join(' · ')}`)
  if (contradictions.length) warnings.push(`${contradictions.length} posible(s) contradicción(es) entre fuentes`)
  if (findings.length && new Set(docs.map((d) => d.origin)).size < 2) warnings.push('Todo sale de una sola fuente: nada está contrastado')
  if (docs.some((d) => !d.date)) warnings.push('Hay fuentes sin fecha: comprueba que sigan vigentes')
  if (ai.note?.startsWith('Se descartó')) warnings.push(ai.note)
  const summary = findings.length
    ? `${findings.length} hallazgo(s) de ${docs.length} fuente(s): ${n('hecho')} hecho(s), ${n('estimacion')} estimación(es) y ${n('hipotesis')} hipótesis. ${gaps.length ? `${gaps.length} de ${points.length} punto(s) sin respuesta.` : 'Todos los puntos tienen al menos un hallazgo.'}`
    : `Las ${docs.length} fuente(s) leídas no responden a la pregunta.`
  const src = docs.map(({ id, ref, title, date, dateKind, kind, readAt, origin: o }) => ({ id, ref, title, date, dateKind, kind, readAt, site: o }))
  const byId = new Map(findings.map((f) => [f.id, f]))
  const L = [`# ${md(input.question)}`, '', '## Resumen', '', md(summary), '']
  if (ai.text) L.push(md(ai.text), '', `> ${md(ai.note)}`, '')
  L.push('## Hallazgos', '', 'Citas literales de cada fuente. «Hecho» significa que la fuente lo afirma, no que se haya comprobado aparte.', '')
  for (const p of found) {
    if (points.length > 1) L.push(`### ${md(p.point)}`, '')
    L.push(...(p.ids.length ? p.ids.map((id) => {
      const f = byId.get(id)
      return `- **${f.id}. ${BASIS_LABEL[f.basis].split(' ')[0]}** (${SUPPORT[f.support]}): «${md(f.text)}» Fuente ${f.sourceId}.`
    }) : ['Las fuentes leídas no dicen nada sobre esto.']), '')
  }
  if (contradictions.length) L.push('## Posibles contradicciones', '', ...contradictions.map((c) => `- ${md(c.detail)}`), '')
  L.push('## Fuentes', '', '| N.º | Fuente | Fecha del contenido | Leída |', '|---|---|---|---|', ...src.map((s) => `| ${s.id} | ${s.kind === 'web' ? `[${md(s.title)}](${s.ref.replace(/[()\s]/g, encodeURIComponent)})` : `${md(s.title)} (${md(s.ref)})`} | ${s.date ? `${s.date} (${s.dateKind})` : 'sin fecha'} | ${s.readAt.slice(0, 10)} |`), '')
  if (failed.length) L.push('## Fuentes que no se han podido leer', '', ...failed.map((f) => `- ${md(f.ref)}: ${md(f.reason)}`), '')
  L.push('## Alcance', '', searched ? `Se consultó el buscador con «${md(searched.query)}» y dio ${searched.found} resultado(s).` : 'No se ha buscado en internet: solo se han leído las fuentes indicadas.')
  return {
    title: input.question, summary, markdown: L.join('\n'), warnings, blocking: findings.length ? [] : ['No hay ningún hallazgo'],
    data: { question: input.question, resumen: ai.text ?? summary, items: findings.map((f) => ({ ...f, sourceTitle: undefined, title: f.sourceTitle })), points: found.map((p) => ({ point: p.point, findings: p.ids })), contradictions, gaps, sources: src.map(({ readAt, ...s }) => s), notRead: failed, searched, meta: { readAt: src.map((s) => s.readAt) } },
  }
}

export async function runCompetitors(input, ctx) {
  const { http, integrations, step, now } = ctx
  const biz = input.business
  const notes = []
  const cands = input.competitors.map((c) => ({ ...c, from: 'indicado en el encargo' }))
  const seenNames = new Set([fold(biz.name), ...cands.map((c) => fold(c.name))])
  if (input.useCitypulse) {
    step('Buscar negocios del mismo sector en CITYPULSE', 12)
    try {
      const { items, complete } = await collectProspects(async (params) => {
        const r = await integrations.req('citypulse', `/v1/prospects?${new URLSearchParams(params)}`)
        const body = r?.data ?? r
        if (!Array.isArray(body?.items)) throw new IntegrationError('CITYPULSE no devolvió una lista')
        return body
      }, { cities: cityCodes(biz.city), filter: citypulseFilter(biz.sector), limit: input.limit + input.competitors.length + 1 })
      for (const p of items) {
        if (cands.length >= input.limit) break
        if (typeof p?.name !== 'string' || seenNames.has(fold(p.name))) continue
        seenNames.add(fold(p.name))
        cands.push({ name: p.name.slice(0, 120), website: p.web?.status === 'listed' && /^https?:/.test(p.web.url ?? '') ? p.web.url : null, from: 'CITYPULSE', sector: p.sector ?? null, ref: typeof p.ref === 'string' ? p.ref : null })
      }
      if (!items.length) notes.push(`CITYPULSE no tiene negocios de ese tipo en ese municipio${complete ? '' : ' entre los que se han leído'}; no significa que no existan.`)
    } catch (e) {
      if (!(e instanceof IntegrationError)) throw e
      notes.push(e.message)
    }
  }
  if (!cands.length) throw new TaskError(409, `No hay competidores que revisar. ${notes.join(' ')}`.trim())
  const competitors = []
  for (const [i, c] of cands.entries()) {
    step(`Revisar ${c.name} (${i + 1} de ${cands.length})`, 20 + (60 * i) / cands.length)
    const findings = []
    if (c.from === 'CITYPULSE') findings.push({ text: `Aparece en CITYPULSE en ${biz.city}${c.sector ? ` (sector ${c.sector})` : ''}`, type: 'hecho', source: `CITYPULSE ${c.ref ?? ''}`.trim() }, { text: `Puede competir con ${biz.name} por estar en el mismo municipio y sector`, type: 'hipótesis', source: 'Deducción a partir de CITYPULSE' })
    let read = 'sin web indicada'
    if (c.website) {
      try {
        const r = await readPage(http, c.website)
        findings.push(...siteFindings(r.page, r.url).map(({ seen, ...f }) => ({ ...f, text: maskPersonal(f.text) })))
        read = `leída el ${now().slice(0, 10)}`
      } catch (e) {
        if (!known(e)) throw e
        read = `no leída: ${e.message}`
        notes.push(`${c.name}: ${e.message}`)
      }
    }
    competitors.push({ name: c.name, website: c.website, from: c.from, read, findings })
  }
  const withData = competitors.filter((c) => c.findings.length)
  const summary = `${competitors.length} competidor(es) de ${biz.name}; ${competitors.filter((c) => c.read.startsWith('leída')).length} con la web leída.`
  const warnings = [...notes]
  if (withData.length < competitors.length) warnings.push(`Sin datos: ${competitors.filter((c) => !c.findings.length).map((c) => c.name).join(', ')}`)
  if (competitors.some((c) => c.from === 'CITYPULSE')) warnings.push('Los negocios de CITYPULSE son posibles competidores (mismo municipio y sector); confírmalo con el cliente')
  const title = `Competidores de ${biz.name}`
  const L = [`# ${md(title)}`, '', '## Resumen', '', md(summary), '', 'De cada web se ha leído una página pública, una vez. «No se ha visto» no significa que no exista en otra parte.', '']
  for (const c of competitors) L.push(`## ${md(c.name)}`, '', `Web: ${c.website ? md(c.website) : 'no indicada'} (${md(c.read)}). Origen: ${md(c.from)}.`, '', ...(c.findings.length ? c.findings.map((f) => `- **${f.type[0].toUpperCase()}${f.type.slice(1)}**: ${md(f.text)}`) : ['No hay datos.']), '')
  return {
    title, summary, markdown: L.join('\n'), warnings, blocking: withData.length ? [] : ['Ningún competidor tiene datos'],
    data: { business: biz, resumen: summary, items: competitors.map((c) => ({ name: c.name, web: c.website, source: c.findings[0]?.source ?? null, from: c.from, read: c.read.replace(/ el \d{4}-\d{2}-\d{2}/, ''), findings: c.findings })), notes, handoffId: input.handoffId, meta: { read: competitors.map((c) => c.read) } },
  }
}
