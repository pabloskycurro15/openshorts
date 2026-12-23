// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Lectura de HTML ajeno en tiempo lineal.
// Quita (o recoge) elementos enteros en una sola pasada. Sin cierre, llega hasta el final, como en un navegador.
// No se usan expresiones «desde… hasta…»: con una página maliciosa tardarían segundos.
export function cut(html, names, onContent) {
  const open = new RegExp(`<(${names})\\b[^<>]*>`, 'gi')
  const lower = html.toLowerCase()
  let out = ''
  let pos = 0
  for (let m; (m = open.exec(html));) {
    const end = lower.indexOf(`</${m[1].toLowerCase()}`, open.lastIndex)
    onContent?.(m[0], html.slice(open.lastIndex, end < 0 ? html.length : end))
    out += `${html.slice(pos, m.index)} `
    if (end < 0) return out
    pos = html.indexOf('>', end) + 1 || html.length
    open.lastIndex = pos
  }
  return out + html.slice(pos)
}
export function dropComments(html) {
  let out = ''
  let pos = 0
  for (;;) {
    const a = html.indexOf('<!--', pos)
    if (a < 0) return out + html.slice(pos)
    out += `${html.slice(pos, a)} `
    const b = html.indexOf('-->', a + 4)
    if (b < 0) return out
    pos = b + 3
  }
}
