// CSV compatible con Excel en español: separador «;», BOM UTF-8 y celdas que no se ejecutan como fórmulas.

export function toCsv(head, rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}

// Lector tolerante: detecta «;» o «,» por la cabecera; admite comillas y saltos de línea dentro de celdas.
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ''
  const sep = (firstLine.match(/;/g) ?? []).length >= (firstLine.match(/,/g) ?? []).length ? ';' : ','
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += c
      continue
    }
    if (c === '"' && cell === '') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''))
  if (!nonEmpty.length) return []
  const head = nonEmpty[0].map((h) => h.trim().toLowerCase())
  // Quita el apóstrofo que toCsv añade para neutralizar fórmulas.
  const clean = (v) => v.replace(/^'(?=[=+\-@])/, '').trim()
  return nonEmpty.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, clean(r[i] ?? '')])))
}
