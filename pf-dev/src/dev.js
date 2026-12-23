// Encargos de PF DEV: construir una web estática y revisar los archivos de una web ya hecha.
import { parseBusiness, parseServices, pendingIn } from './core/business.js'
import { buildPalette, contrastReport, isHex, normHex } from './core/color.js'
import { TaskError, bad, httpUrl, isObj, list, md, text } from './core/util.js'
import { checkSite, toTests } from './check.js'
import { PAGES, buildSite } from './site.js'

const SYS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
const FONT = /^[\w\s'",-]{3,200}$/
const NIF = /^([A-HJNP-SUVW]\d{7}[0-9A-J]|\d{8}[A-Z]|[XYZ]\d{7}[A-Z])$/

export function parseWeb(b) {
  const pages = list(b.pages, 'pages', { max: 4 })
  for (const p of pages) if (!Object.hasOwn(PAGES, p)) throw bad(`pages: usa ${Object.keys(PAGES).join(', ')}`)
  const l = isObj(b.legal) ? b.legal : {}
  const nif = text(l.nif, 'legal.nif', { max: 15 })?.toUpperCase().replace(/[\s.-]/g, '') ?? null
  if (nif && !NIF.test(nif)) throw bad('legal.nif no tiene formato de NIF')
  const color = typeof b.color === 'string' && b.color.trim() ? normHex(b.color) : null
  if (typeof b.color === 'string' && b.color.trim() && !color) throw bad('color debe ser hexadecimal, p. ej. #c2410c')
  const domain = httpUrl(b.domain && !/^https?:/i.test(b.domain) ? `https://${b.domain}` : b.domain, 'domain')
  if (domain && !/^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/i.test(new URL(domain).hostname)) throw bad('domain no parece un dominio')
  return {
    business: parseBusiness(b.business), designWorkId: text(b.designWorkId, 'designWorkId', { max: 80 }), color,
    pages: Object.keys(PAGES).filter((p) => pages.includes(p) || (pages.length && p === 'inicio')), // vacío: las habituales según lo que haya
    headline: text(b.headline, 'headline', { max: 120 }), intro: text(b.intro, 'intro', { max: 300 }), about: text(b.about, 'about', { max: 3000 }), cta: text(b.cta, 'cta', { max: 40 }), services: parseServices(b.services),
    whatsapp: b.whatsapp === true, pwa: b.pwa === true, domain: domain ? new URL(domain).origin.replace(/^http:/, 'https:') : null,
    legal: { holder: text(l.holder, 'legal.holder', { max: 120 }), nif, address: text(l.address, 'legal.address', { max: 200 }), email: text(l.email, 'legal.email', { max: 120 }), registry: text(l.registry, 'legal.registry', { max: 200 }) },
  }
}

function safeTokens(t) {
  const names = ['brand', 'bg', 'surface', 'text', 'muted', 'border', 'dark', 'primary', 'onPrimary', 'onDark']
  if (!isObj(t?.colors) || names.some((n) => !isHex(t.colors[n])) || !FONT.test(t.fonts?.heading ?? '') || !FONT.test(t.fonts?.body ?? '') || !/^\d{1,2}px$/.test(t.radius ?? '')) throw new TaskError(409, 'El diseño de PF DESIGN no trae unos colores y letras válidos')
  return { colors: Object.fromEntries(names.map((n) => [n, t.colors[n]])), fonts: { heading: t.fonts.heading, body: t.fonts.body }, radius: t.radius }
}

export async function runWeb(input, { integrations, step }) {
  const warnings = []
  let tokens
  let design = null
  let content = {}
  if (input.designWorkId) {
    step('Leer el diseño de PF DESIGN', 15)
    const path = `/v1/works/${encodeURIComponent(input.designWorkId)}`
    let w = await integrations.req('pf-design', path)
    if (w.approvedVersion && w.approvedVersion !== w.version) w = await integrations.req('pf-design', `${path}?version=${w.approvedVersion}`)
    if (!w.approvedVersion) warnings.push('El diseño de PF DESIGN todavía no está aprobado')
    tokens = safeTokens(w.output?.data?.tokens)
    content = w.output?.data?.content ?? {}
    design = { workId: w.id, version: w.shownVersion, approved: Boolean(w.approvedShown), title: w.title }
  } else {
    tokens = { colors: { brand: input.color ?? '#334e8a', ...buildPalette(input.color ?? '#334e8a') }, fonts: { heading: SYS, body: SYS }, radius: '10px' }
    if (!input.color) warnings.push('Sin diseño ni color de marca: se usan colores neutros')
  }
  const low = contrastReport(tokens.colors).filter((c) => !c.ok)
  if (low.length) throw new TaskError(409, `El diseño tiene texto que no se lee bien (${low.map((c) => `${c.fg} sobre ${c.bg}`).join(', ')}): corrígelo en PF DESIGN`)
  step('Construir las páginas', 40)
  // Lo que no venga en el encargo se toma de la maqueta, que ya recogió los textos del cliente.
  const site = { ...input, tokens, headline: input.headline ?? content.headline ?? null, intro: input.intro ?? content.intro ?? null, about: input.about ?? content.about ?? null, cta: input.cta ?? content.cta ?? 'Contactar', services: input.services.length ? input.services : (content.services ?? []) }
  site.pages = input.pages.length ? input.pages : Object.keys(PAGES).filter((p) => p !== 'nosotros' || site.about)
  const files = buildSite(site)
  step('Comprobar los archivos', 70)
  const results = checkSite(files)
  const tests = toTests(results)
  const missing = pendingIn(files)
  warnings.push('Los textos legales son una base: los debe revisar un profesional', 'No lleva fotos: añade fotos reales del negocio', 'Comprobada por análisis de los archivos; pruébala en un móvil antes de publicarla')
  if (input.pwa) warnings.push('Para instalarla en iPhone hace falta además un icono PNG')
  const pages = Object.keys(files).filter((f) => f.endsWith('.html'))
  const summary = `Web de ${input.business.name}: ${pages.length} páginas${input.pwa ? ', instalable y con modo sin conexión' : ''}. ${tests.passed} de ${tests.passed + tests.failed} comprobaciones correctas.`
  return {
    title: `Web de ${input.business.name}`, summary, files, warnings, tests,
    blocking: [...(missing.length ? [`Faltan datos: ${missing.join(', ')}`] : []), ...(tests.failed ? [`${tests.failed} comprobación(es) con fallo`] : [])],
    markdown: [`# Web de ${md(input.business.name)}`, '', md(summary), '', ...(missing.length ? ['## Datos que faltan', '', ...missing.map((m) => `- ${md(m)}`), ''] : []), '## Páginas', '', ...pages.map((p) => `- ${md(p)}`), '', '## Comprobaciones', '', ...(tests.failed ? tests.failures.map((f) => `- **Fallo**: ${md(f.name)}: ${md(f.message)}`) : ['Todas correctas: enlaces, títulos, adaptación a móviles, contraste, sintaxis y archivos.']), '', '## Cómo publicarla', '', 'Descarga el ZIP y sube su contenido a cualquier alojamiento de páginas estáticas. PF DEV no publica: lo hace una persona cuando la web está aprobada.'].join('\n'),
    data: { business: input.business, design, pages, tokens, missing, checks: { passed: tests.passed, failed: tests.failed }, pwa: input.pwa, domain: input.domain },
  }
}

export function parseReview(b) {
  if (!isObj(b.files) || !Object.keys(b.files).length) throw bad('files debe ser {"index.html": "contenido", …}')
  const names = Object.keys(b.files)
  if (names.length > 200) throw bad('Máximo 200 archivos')
  for (const n of names) {
    if (typeof b.files[n] !== 'string') throw bad(`files["${n.slice(0, 60)}"] debe ser texto`)
    if (!/^[\w.@ -]+(\/[\w.@ -]+)*$/.test(n) || n.split('/').some((x) => /^\.+$/.test(x))) throw bad(`Nombre de archivo no válido: ${n.slice(0, 60)}`)
  }
  if (!names.some((n) => /\.html?$/i.test(n))) throw bad('No hay ningún archivo HTML que revisar')
  return { title: text(b.title, 'title', { max: 120 }) ?? 'Revisión de una web', files: { ...b.files } }
}
// Desde el panel se pega un solo HTML.
export const parseReviewForm = (b) => parseReview(typeof b.html === 'string' && b.html.trim() ? { title: b.title, files: { 'index.html': b.html } } : b)

export async function runReview(input, { step }) {
  step('Comprobar los archivos', 50)
  const unseen = new Set()
  const results = checkSite(input.files, unseen)
  const tests = toTests(results)
  const byFile = Map.groupBy(results.filter((r) => !r.ok), (r) => r.file)
  const summary = `${Object.keys(input.files).length} archivo(s): ${tests.passed} comprobaciones correctas y ${tests.failed} con fallo.`
  return {
    title: input.title, summary, tests, warnings: ['Es un análisis de los archivos: no prueba cómo funciona en un navegador', ...(unseen.size ? [`No se ha podido comprobar que existan estas imágenes o descargas, porque solo se reciben archivos de texto: ${[...unseen].slice(0, 10).join(', ')}${unseen.size > 10 ? '…' : ''}`] : [])],
    markdown: [`# ${md(input.title)}`, '', md(summary), '', ...(tests.failed ? [...byFile].flatMap(([f, rs]) => [`## ${md(f)}`, '', ...rs.map((r) => `- **${md(r.name.slice(f.length + 2))}**: ${md(r.message)}`), '']) : ['No se ha encontrado ningún fallo.'])].join('\n'),
    data: { files: Object.keys(input.files), problems: results.filter((r) => !r.ok), passed: tests.passed },
  }
}
