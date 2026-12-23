// Sistema visual: colores con contraste comprobado, letra, espacios. Son propuestas de diseño, no datos del cliente.
import { buildPalette, contrastReport, fromHsl, normHex } from './core/color.js'
import { bad, fold, oneOf } from './core/util.js'

// Tono de partida por sector cuando el cliente no tiene color de marca. Es un punto de partida, no una norma del sector.
const SECTOR_HUE = [
  [/\b(panader|pasteler|obrador|horno)/, 28, 0.72, 0.4], [/\b(restaurante|bar\b|cafeter|pizzer|tapas|comida)/, 12, 0.7, 0.42], [/\b(peluquer|barber|estetica|belleza|unas\b)/, 330, 0.45, 0.38],
  [/\b(clinica|dentista|dental|fisio|salud|farmacia|optica|medic)/, 190, 0.7, 0.32], [/\b(abogad|asesor|gestor|consultor|inmobiliaria|seguros)/, 218, 0.5, 0.32], [/\b(gimnasio|deporte|fitness|yoga)/, 265, 0.55, 0.45],
  [/\b(taller|mecanic|construc|reforma|fontaner|electric|cerrajer)/, 206, 0.6, 0.34], [/\b(flor(es|ist)|jardin|vivero|ecolog|fruter|verdur)/, 140, 0.5, 0.3], [/\b(moda|ropa|tienda|joyer|zapat)/, 350, 0.5, 0.4], [/\b(hotel|hostal|turis|casa rural)/, 174, 0.55, 0.28],
]
export const FONTS = {
  cercana: { label: 'Cercana', heading: "'Trebuchet MS', 'Segoe UI', Verdana, sans-serif", body: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif", radius: '16px' },
  elegante: { label: 'Elegante', heading: "Georgia, 'Times New Roman', serif", body: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif", radius: '4px' },
  moderna: { label: 'Moderna', heading: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", body: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", radius: '10px' },
}

export function parseBrand(b) {
  const raw = typeof b.color === 'string' && b.color.trim() ? b.color : null
  const color = raw ? normHex(raw) : null
  if (raw && !color) throw bad('color debe ser hexadecimal, p. ej. #c2410c')
  return { color, style: oneOf(b.style, 'style', Object.keys(FONTS), 'moderna'), theme: oneOf(b.theme, 'theme', ['claro', 'oscuro'], 'claro') }
}

export function buildBrand(brand, sector) {
  const hit = SECTOR_HUE.find(([re]) => re.test(fold(sector)))
  const base = brand.color ?? (hit ? fromHsl(hit[1], hit[2], hit[3]) : fromHsl(222, 0.5, 0.4))
  const palette = buildPalette(base, { theme: brand.theme })
  const f = FONTS[brand.style]
  const contrast = contrastReport(palette)
  const notes = [brand.color ? `Color indicado: ${brand.color}` : hit ? 'Sin color de marca: se propone uno de partida según el sector' : 'Sin color de marca ni sector conocido: se propone un azul neutro']
  if (brand.color && palette.primary !== brand.color) notes.push(`El color ${brand.color} no se lee bien como texto o botón; para eso se usa ${palette.primary}. El original se guarda como «brand»`)
  return {
    tokens: { colors: { brand: base, ...palette }, fonts: { heading: f.heading, body: f.body }, type: { h1: 'clamp(2rem, 5vw, 3.25rem)', h2: 'clamp(1.5rem, 3vw, 2.1rem)', h3: '1.2rem', body: '1.0625rem', small: '0.9rem' }, space: { xs: '0.5rem', s: '1rem', m: '1.5rem', l: '3rem', xl: '5rem' }, radius: f.radius, theme: brand.theme, style: brand.style },
    contrast, notes,
  }
}
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
export const tokensCss = (t) => `:root {\n${[...Object.entries(t.colors).map(([k, v]) => `  --${kebab(k)}: ${v};`), `  --font-heading: ${t.fonts.heading};`, `  --font-body: ${t.fonts.body};`, ...Object.entries(t.type).map(([k, v]) => `  --size-${k}: ${v};`), ...Object.entries(t.space).map(([k, v]) => `  --space-${k}: ${v};`), `  --radius: ${t.radius};`].join('\n')}\n}\n`
export const COLOR_USE = { brand: 'Color de marca de partida', primary: 'Botones, enlaces y detalles', onPrimary: 'Texto sobre el color principal', bg: 'Fondo de la página', surface: 'Tarjetas y franjas', text: 'Texto', muted: 'Texto secundario', border: 'Líneas', dark: 'Pie de página', onDark: 'Texto del pie' }
