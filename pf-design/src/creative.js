// Creatividades en SVG: composición, titular y un hueco marcado para la foto real. Nunca se simula una foto del cliente.
import { contrast, onColor } from './core/color.js'
import { esc } from './core/util.js'

export const SIZES = {
  post: { w: 1080, h: 1350, label: 'Publicación vertical' }, carrusel: { w: 1080, h: 1350, label: 'Portada de carrusel' }, historia: { w: 1080, h: 1920, label: 'Historia' }, reel: { w: 1080, h: 1920, label: 'Portada de reel' },
  video: { w: 1080, h: 1920, label: 'Portada de vídeo' }, cuadrado: { w: 1080, h: 1080, label: 'Cuadrado' }, horizontal: { w: 1200, h: 628, label: 'Horizontal' }, evento: { w: 1920, h: 1080, label: 'Portada de evento' }, publicacion_google: { w: 1200, h: 900, label: 'Publicación de Google' }, anuncio_social: { w: 1080, h: 1080, label: 'Anuncio social' },
}
const byChannel = { linkedin: 'horizontal', x: 'horizontal', blog: 'horizontal', youtube: 'evento', email: 'horizontal' }
export const TEXT_ONLY = ['anuncio_busqueda']
export const sizeFor = (format, channel) => (['post', 'articulo', 'video', 'newsletter'].includes(format) && Object.hasOwn(byChannel, channel ?? '') ? byChannel[channel] : Object.hasOwn(SIZES, format ?? '') ? format : Object.hasOwn(byChannel, channel ?? '') ? byChannel[channel] : 'cuadrado')

// Ancho aproximado por letra (en «em»), algo por exceso para que el texto nunca se salga.
const W = (c) => (/[ilj.,:;'!|¡ ]/.test(c) ? 0.33 : /[ftrí()-]/.test(c) ? 0.42 : /[mwMW@%—]/.test(c) ? 0.98 : /[A-ZÁÉÍÓÚÑ0-9¿?&]/.test(c) ? 0.74 : 0.61)
export const width = (s, size) => [...s].reduce((a, c) => a + W(c), 0) * size
export function wrap(textIn, size, max) {
  const lines = []
  let cur = ''
  for (const word of String(textIn).split(/\s+/).filter(Boolean)) {
    let w = word
    // Una palabra más ancha que la caja se parte: mejor eso que cortarla.
    while (width(w, size) > max && w.length > 1) {
      let n = w.length - 1
      while (n > 1 && width(`${w.slice(0, n)}-`, size) > max) n--
      if (cur) lines.push(cur)
      cur = ''
      lines.push(`${w.slice(0, n)}-`)
      w = w.slice(n)
    }
    const next = cur ? `${cur} ${w}` : w
    if (width(next, size) <= max) cur = next
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  return lines
}
export function fit(textIn, { max, height, from, to, lead = 1.12 }) {
  for (let size = from; size >= to; size -= 2) {
    const lines = wrap(textIn, size, max)
    if (lines.length * size * lead <= height && !lines.some((l, i) => l.endsWith('-') && i < lines.length - 1 && size > to + 10 && !String(textIn).includes(l))) return { size, lines, cut: false }
  }
  const n = Math.max(1, Math.floor(height / (to * lead)))
  const all = wrap(textIn, to, max)
  return { size: to, lines: all.length > n ? [...all.slice(0, n - 1), `${all[n - 1].slice(0, -1)}…`] : all, cut: all.length > n }
}

export function creative({ tokens, business, headline, detail, cta, size, example }) {
  const { w, h } = SIZES[size]
  const c = tokens.colors
  const wide = w > h
  const pad = Math.round(Math.min(w, h) * 0.07)
  // Zona segura: las historias y reels tapan arriba y abajo con la interfaz de la aplicación.
  const tall = h / w > 1.6
  const top = tall ? Math.round(h * 0.13) : 0
  const bottom = tall ? Math.round(h * 0.17) : 0
  const photo = wide ? { x: Math.round(w * 0.52), y: 0, w: w - Math.round(w * 0.52), h } : { x: 0, y: 0, w, h: Math.round(h * (tall ? 0.5 : 0.52)) }
  const box = wide ? { x: pad, y: pad, w: photo.x - pad * 2, h: h - pad * 2 } : { x: pad, y: photo.h + pad, w: w - pad * 2, h: h - photo.h - pad * 2 - bottom }
  const base = Math.min(w, h)
  const small = Math.round(base * 0.034)
  const ctaH = cta ? Math.round(base * 0.095) : 0
  const reserved = small * 2 + (detail ? small * 3.4 : 0) + (ctaH ? ctaH + small : 0)
  const head = fit(headline, { max: box.w, height: box.h - reserved, from: Math.round(base * 0.1), to: Math.round(base * 0.042) })
  // En horizontal el texto se centra en su mitad; si no, queda pegado arriba con un gran hueco debajo.
  const used = small * 1.6 + head.lines.length * head.size * 1.12 + (detail ? small * 2.5 : 0)
  let y = box.y + small + (wide ? Math.max(0, Math.round((box.h - (ctaH ? ctaH + small : 0) - used) / 2)) : 0)
  const brandLine = fit(business, { max: box.w, height: small * 1.2, from: small, to: Math.round(small * 0.75) })
  const out = [`<text x="${box.x}" y="${y}" font-size="${brandLine.size}" font-weight="600" letter-spacing="1" fill="${c.primary}">${esc(brandLine.lines[0])}</text>`]
  y += small * 0.6
  const lines = (ls, size2, lead, attrs) => ls.map((l) => {
    y += size2 * lead
    return `<text x="${box.x}" y="${Math.round(y)}" font-size="${size2}" ${attrs}>${esc(l)}</text>`
  })
  out.push(...lines(head.lines, head.size, 1.12, `font-family="${esc(tokens.fonts.heading)}" font-weight="700" fill="${c.text}"`))
  let cut = head.cut || brandLine.cut
  if (detail) {
    y += small * 0.5
    const d = fit(detail, { max: box.w, height: small * 2.8, from: Math.round(small * 1.1), to: Math.round(small * 0.85), lead: 1.35 })
    cut ||= d.cut
    out.push(...lines(d.lines, d.size, 1.35, `fill="${c.muted}"`))
  }
  if (cta) {
    const f = fit(cta, { max: box.w - pad, height: ctaH * 0.6, from: Math.round(ctaH * 0.42), to: Math.round(ctaH * 0.28) })
    cut ||= f.cut
    const bw = Math.min(box.w, Math.round(width(f.lines[0], f.size) + pad))
    const by = box.y + box.h - ctaH
    out.push(`<rect x="${box.x}" y="${by}" width="${bw}" height="${ctaH}" rx="${ctaH / 4}" fill="${c.primary}"/><text x="${box.x + bw / 2}" y="${Math.round(by + ctaH / 2 + f.size * 0.35)}" text-anchor="middle" font-size="${f.size}" font-weight="600" fill="${c.onPrimary}">${esc(f.lines[0])}</text>`)
  }
  const hole = contrast(c.dark, c.bg) > 3 ? c.dark : c.surface
  const ink = onColor(hole)
  const cx = photo.x + photo.w / 2
  const cy = photo.y + (photo.h + top) / 2
  const ps = Math.round(base * 0.034)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${esc(tokens.fonts.body)}"><title>${esc(`${headline} · ${business}`)}</title><rect width="${w}" height="${h}" fill="${c.bg}"/><g id="foto"><rect x="${photo.x}" y="${photo.y}" width="${photo.w}" height="${photo.h}" fill="${hole}"/><rect x="${photo.x + pad / 2}" y="${photo.y + top + pad / 2}" width="${photo.w - pad}" height="${photo.h - top - pad}" fill="none" stroke="${ink}" stroke-opacity=".55" stroke-width="3" stroke-dasharray="14 12"/><text x="${cx}" y="${Math.round(cy)}" text-anchor="middle" font-size="${ps}" font-weight="600" fill="${ink}">Aquí va una foto real</text><text x="${cx}" y="${Math.round(cy + ps * 1.4)}" text-anchor="middle" font-size="${ps}" fill="${ink}">del negocio</text></g>${out.join('')}${example ? `<text x="${wide ? pad : w - pad}" y="${h - pad / 3}" text-anchor="${wide ? 'start' : 'end'}" font-size="${Math.round(small * 0.7)}" fill="${c.muted}">FICTICIO</text>` : ''}</svg>`
  return { svg, cut, bottom: y, limit: box.y + box.h - (ctaH ? ctaH + small * 0.3 : 0) }
}
