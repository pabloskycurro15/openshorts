// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Color y contraste (WCAG 2.x). Todo se calcula; ninguna combinación se da por buena sin medirla.
export const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '')
export const normHex = (c) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c ?? '').trim())
  if (!m) return null
  return `#${(m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]).toLowerCase()}`
}
const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255)
const lum = (h) => rgb(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
export function toHsl(h) {
  const [r, g, b] = rgb(h)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const k = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [k * 60, s, l]
}
export function fromHsl(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`
}
// Mueve la luminosidad de «color» lo mínimo para llegar al contraste pedido sobre «bg».
export function ensure(color, bg, min = 4.5) {
  if (contrast(color, bg) >= min) return color
  const [h, s, l] = toHsl(color)
  const dir = lum(bg) > 0.18 ? -1 : 1
  for (let i = 1; i <= 100; i++) {
    const c = fromHsl(h, s, Math.max(0, Math.min(1, l + (dir * i) / 100)))
    if (contrast(c, bg) >= min) return c
  }
  return dir < 0 ? '#000000' : '#ffffff'
}
export const onColor = (bg) => (contrast('#ffffff', bg) >= contrast('#111111', bg) ? '#ffffff' : '#111111')

// Pares que se usan de verdad en los diseños y su contraste mínimo.
export const PAIRS = [['text', 'bg', 4.5], ['text', 'surface', 4.5], ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['primary', 'bg', 4.5], ['primary', 'surface', 4.5], ['onPrimary', 'primary', 4.5], ['onDark', 'dark', 4.5]]
export const contrastReport = (p) => PAIRS.map(([fg, bg, min]) => ({ fg, bg, ratio: Math.round(contrast(p[fg], p[bg]) * 100) / 100, min, ok: contrast(p[fg], p[bg]) >= min }))

export function buildPalette(base, { theme = 'claro' } = {}) {
  const [h, s] = toHsl(base)
  const tint = Math.min(s, 0.3)
  const p = theme === 'oscuro'
    ? { bg: fromHsl(h, tint * 0.5, 0.07), surface: fromHsl(h, tint * 0.5, 0.12), text: '#f3f4f6', muted: '#b3bac4', border: fromHsl(h, tint * 0.5, 0.24), dark: fromHsl(h, tint * 0.5, 0.04) }
    : { bg: '#ffffff', surface: fromHsl(h, tint, 0.965), text: fromHsl(h, tint * 0.6, 0.12), muted: fromHsl(h, tint * 0.4, 0.38), border: fromHsl(h, tint * 0.6, 0.86), dark: fromHsl(h, tint, 0.12) }
  p.primary = ensure(ensure(base, p.bg), p.surface)
  // El texto sobre el color principal también tiene que leerse.
  p.onPrimary = onColor(p.primary)
  if (contrast(p.onPrimary, p.primary) < 4.5) p.primary = ensure(p.primary, p.onPrimary)
  p.muted = ensure(ensure(p.muted, p.bg), p.surface)
  p.onDark = '#ffffff'
  return p
}
