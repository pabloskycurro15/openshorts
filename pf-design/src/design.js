// Encargos de PF DESIGN: sistema visual, maqueta de página y creatividades para redes.
import { parseBusiness, parseServices, pendingIn } from './core/business.js'
import { TaskError, bad, isObj, list, md, slug, text } from './core/util.js'
import { COLOR_USE, FONTS, buildBrand, parseBrand, tokensCss } from './brand.js'
import { SIZES, TEXT_ONLY, creative, sizeFor } from './creative.js'
import { SECTIONS, mockup, styleGuide } from './pages.js'

const common = (b) => ({ business: parseBusiness(b.business), ...parseBrand(b) })
const palTable = (t) => ['| Uso | Color |', '|---|---|', ...Object.entries(t.colors).map(([k, v]) => `| ${COLOR_USE[k]} | ${md(v)} |`)]
const brandSection = ({ tokens, contrast, notes }) => ['## Colores', '', ...notes.map((n) => `- ${md(n)}.`), '', ...palTable(tokens), '', `Contraste: ${contrast.filter((c) => c.ok).length} de ${contrast.length} combinaciones cumplen el mínimo de 4,5:1 (WCAG AA).`, '']
const contrastTests = (contrast) => {
  const bad2 = contrast.filter((c) => !c.ok)
  return { command: 'contraste calculado de cada par de colores', passed: contrast.length - bad2.length, failed: bad2.length, failures: bad2.map((c) => ({ name: `${c.fg} sobre ${c.bg}`, message: `${c.ratio}:1, mínimo ${c.min}:1` })) }
}

export const parseIdentity = common
export async function runIdentity(input, { step }) {
  step('Calcular colores y contraste', 40)
  const brand = buildBrand(input, input.business.sector)
  const { business } = input
  const summary = `Guía de estilo de ${business.name}: ${Object.keys(brand.tokens.colors).length} colores, letra «${FONTS[input.style].label.toLowerCase()}» y tema ${input.theme}.`
  step('Montar la guía', 80)
  return {
    title: `Guía de estilo de ${business.name}`, summary, warnings: ['Es una propuesta: el cliente tiene que validarla', 'No incluye logotipo'], tests: contrastTests(brand.contrast),
    markdown: [`# Guía de estilo de ${md(business.name)}`, '', md(summary), '', ...brandSection(brand), '## Letra', '', `- Títulos: ${md(brand.tokens.fonts.heading)}`, `- Texto: ${md(brand.tokens.fonts.body)}`, '', 'Son letras que ya traen los dispositivos: no hay que descargar nada ni pagar licencias.'].join('\n'),
    data: { business, tokens: brand.tokens, contrast: brand.contrast, notes: brand.notes },
    files: { 'guia.html': styleGuide({ business, ...brand }), 'tokens.css': tokensCss(brand.tokens), 'tokens.json': `${JSON.stringify(brand.tokens, null, 2)}\n` },
  }
}

export function parseMockup(b) {
  const sections = list(b.sections, 'sections', { max: 6 })
  for (const s of sections) if (!Object.hasOwn(SECTIONS, s)) throw bad(`sections: usa ${Object.keys(SECTIONS).join(', ')}`)
  const order = sections.length ? [...new Set(sections)] : ['portada', 'servicios', 'nosotros', 'horario', 'contacto']
  if (!order.includes('portada')) order.unshift('portada')
  return { ...common(b), headline: text(b.headline, 'headline', { max: 120 }), intro: text(b.intro, 'intro', { max: 300 }), about: text(b.about, 'about', { max: 1500 }), cta: text(b.cta, 'cta', { max: 40 }) ?? 'Contactar', services: parseServices(b.services), sections: order }
}
export async function runMockup(input, { step }) {
  step('Calcular colores y contraste', 30)
  const brand = buildBrand(input, input.business.sector)
  step('Montar la maqueta', 70)
  const files = { 'index.html': mockup({ ...input, tokens: brand.tokens }), 'tokens.css': tokensCss(brand.tokens), 'tokens.json': `${JSON.stringify(brand.tokens, null, 2)}\n` }
  const missing = pendingIn(files)
  const summary = `Maqueta de la web de ${input.business.name} con ${input.sections.length} apartados: ${input.sections.map((s) => SECTIONS[s].toLowerCase()).join(', ')}.`
  return {
    title: `Maqueta web de ${input.business.name}`, summary, files, tests: contrastTests(brand.contrast),
    warnings: [...(missing.length ? [`Falta por completar: ${missing.join(', ')}`] : []), 'Las fotos son huecos: hay que poner fotos reales del negocio'],
    markdown: [`# Maqueta web de ${md(input.business.name)}`, '', md(summary), '', ...(missing.length ? ['## Falta por completar', '', ...missing.map((m) => `- ${md(m)}`), ''] : []), ...brandSection(brand), '## Siguiente paso', '', 'Cuando esté aprobada, PF DEV puede construir la web con estos mismos colores y letra.'].join('\n'),
    data: { business: input.business, tokens: brand.tokens, contrast: brand.contrast, notes: brand.notes, content: { headline: input.headline, intro: input.intro, about: input.about, cta: input.cta, services: input.services }, sections: input.sections, missing },
  }
}

export function parseCreatives(b) {
  const items = list(b.items, 'items', { max: 30, required: true }).map((x, i) => {
    if (!isObj(x)) throw bad(`items[${i}] debe ser un objeto`)
    const headline = text(x.headline, `items[${i}].headline`, { max: 140 })
    const topic = text(x.topic, `items[${i}].topic`, { max: 200, required: !headline })
    return { date: text(x.date, `items[${i}].date`, { max: 10 }), channel: text(x.channel, `items[${i}].channel`, { max: 40 }), format: text(x.format, `items[${i}].format`, { max: 40 }), headline, topic, detail: text(x.detail, `items[${i}].detail`, { max: 160 }), cta: text(x.cta, `items[${i}].cta`, { max: 40 }) }
  })
  return { ...common(b), items, handoffId: text(b.handoffId, 'handoffId', { max: 80 }) }
}
export async function runCreatives(input, { step, example }) {
  const brand = buildBrand(input, input.business.sector)
  const files = {}
  const out = []
  const warnings = []
  const fails = []
  for (const [i, it] of input.items.entries()) {
    step(`Componer ${i + 1} de ${input.items.length}`, 20 + (60 * i) / input.items.length)
    const headline = it.headline ?? it.topic
    if (TEXT_ONLY.includes(it.format)) {
      out.push({ n: i + 1, ...it, file: null, note: 'Es un anuncio de solo texto: no lleva imagen' })
      continue
    }
    const size = sizeFor(it.format, it.channel)
    const r = creative({ tokens: brand.tokens, business: input.business.name, headline, detail: it.detail, cta: it.cta, size, example })
    const file = `${String(i + 1).padStart(2, '0')}-${slug(`${it.channel ?? 'general'} ${size}`)}.svg`
    files[file] = r.svg
    if (r.cut) fails.push({ name: file, message: 'el texto no cabe entero: acórtalo' })
    if (/\[[^\]]*\]/.test(headline)) warnings.push(`${file}: el titular tiene un hueco por concretar`)
    out.push({ n: i + 1, date: it.date, channel: it.channel, format: it.format, size, dimensions: `${SIZES[size].w}×${SIZES[size].h}`, headline, usesTopicAsHeadline: !it.headline, file })
  }
  const made = Object.keys(files).length
  if (!made) throw new TaskError(409, 'Ninguna de las piezas lleva imagen: no hay nada que diseñar')
  if (out.some((x) => x.usesTopicAsHeadline)) warnings.push('Algunas piezas usan el tema del calendario como titular: escribe el titular definitivo')
  if (input.items.some((x) => ['reel', 'video'].includes(x.format))) warnings.push('De los vídeos y reels solo se hace la portada, no el vídeo')
  warnings.push('Cada pieza lleva un hueco para una foto real del negocio: no se puede publicar así')
  if (fails.length) warnings.push(...fails.map((f) => `${f.name}: ${f.message}`))
  const summary = `${made} pieza(s) para ${input.business.name} en ${new Set(out.filter((x) => x.size).map((x) => x.size)).size} formato(s).`
  return {
    title: `Creatividades para ${input.business.name}`, summary, files, warnings, tests: { command: 'texto dentro de su caja en cada pieza', passed: made - fails.length, failed: fails.length, failures: fails },
    markdown: [`# Creatividades para ${md(input.business.name)}`, '', md(summary), '', '| N.º | Fecha | Canal | Formato | Titular | Archivo |', '|---|---|---|---|---|---|', ...out.map((x) => `| ${x.n} | ${md(x.date ?? '—')} | ${md(x.channel ?? '—')} | ${x.size ? `${SIZES[x.size].label} (${x.dimensions})` : md(x.format)} | ${md(x.headline ?? x.topic)} | ${x.file ? md(x.file) : md(x.note)} |`), '', ...brandSection(brand)].join('\n'),
    data: { business: input.business, tokens: brand.tokens, contrast: brand.contrast, pieces: out, handoffId: input.handoffId },
  }
}
