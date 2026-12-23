// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Utilidades comunes: errores, texto, CSV y ZIP (sin dependencias).
import crypto from 'node:crypto'
import zlib from 'node:zlib'

export class TaskError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export const bad = (msg) => new TaskError(400, msg)

export const uid = (p) => `${p}_${crypto.randomUUID()}`
const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v)
export const sha = (v) => crypto.createHash('sha256').update(JSON.stringify(stable(v))).digest('hex')

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'trabajo'
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// Texto que va dentro de Markdown: sin marcas que cambien el formato ni enlaces activos.
export const md = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/([\\`*_[\]<>|#])/g, '\\$1').trim()
// Fecha AAAA-MM-DD que existe de verdad (2026-02-31 no).
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
export const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

// Lectura estricta de la entrada: tipos correctos o error claro, nunca un valor inventado.
export function text(v, field, { max = 2000, required = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad(`Falta ${field}`)
    return null
  }
  if (typeof v !== 'string') throw bad(`${field} debe ser texto`)
  const t = v.trim()
  if (!t && required) throw bad(`Falta ${field}`)
  if (t.length > max) throw bad(`${field}: máximo ${max} caracteres`)
  return t || null
}
export function list(v, field, { max = 50, required = false } = {}) {
  if (v === undefined || v === null) {
    if (required) throw bad(`Falta ${field}`)
    return []
  }
  if (!Array.isArray(v)) throw bad(`${field} debe ser una lista`)
  if (required && !v.length) throw bad(`${field} no puede estar vacía`)
  if (v.length > max) throw bad(`${field}: máximo ${max} elementos`)
  return v
}
export function oneOf(v, field, options, def = null) {
  if (v === undefined || v === null || v === '') return def
  if (!options.includes(v)) throw bad(`${field} debe ser uno de: ${options.join(', ')}`)
  return v
}
export function httpUrl(v, field) {
  const t = text(v, field, { max: 500 })
  if (!t) return null
  let u
  try {
    u = new URL(t)
  } catch {
    throw bad(`${field}: dirección no válida`)
  }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw bad(`${field}: solo direcciones http(s) sin usuario ni clave`)
  return u.href
}

const MASKS = [
  [/[\w.+-]+@[\w-]+\.[\w.-]*\w/g, '[correo oculto]'],
  [/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){4,7}(?:[ -]?[A-Z0-9]{1,3})?\b/g, '[IBAN oculto]'],
  [/(?:(?:\+|\b00)34[\s.-]?)?\b[6-9](?:\d{8}|\d{2}(?:[\s.-]\d{3}){2}|\d{2}(?:[\s.-]\d{2}){3})\b/g, '[teléfono oculto]'],
  [/\b(?:[XYZ]\d{7}|\d{8})[A-HJ-NP-TV-Z]\b/g, '[documento oculto]'],
]
export const maskPersonal = (s) => MASKS.reduce((t, [re, rep]) => t.replace(re, rep), String(s ?? ''))

// CSV con comillas; detecta «;», «,» o tabulador en la cabecera.
export function parseCsv(raw) {
  const s = String(raw ?? '').replace(/^\ufeff/, '')
  const first = s.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '')
  const sep = [';', '\t', ','].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0]
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (quoted) throw bad('CSV no válido: hay unas comillas sin cerrar')
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

// ZIP mínimo (deflate). Nombres relativos ya validados.
export function zip(files) {
  const parts = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const n = Buffer.from(name)
    const data = Buffer.from(content)
    const packed = zlib.deflateRawSync(data)
    const crc = zlib.crc32(data)
    const h = Buffer.alloc(26)
    h.writeUInt16LE(20, 0)
    h.writeUInt16LE(0x0800, 2)
    h.writeUInt16LE(8, 4)
    h.writeUInt16LE(0, 6)
    h.writeUInt16LE(0x21, 8)
    h.writeUInt32LE(crc, 10)
    h.writeUInt32LE(packed.length, 14)
    h.writeUInt32LE(data.length, 18)
    h.writeUInt16LE(n.length, 22)
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), h, n, packed])
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    central.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), h, tail, n]))
    parts.push(local)
    offset += local.length
  }
  const dir = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(central.length, 8)
  end.writeUInt16LE(central.length, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, dir, end])
}
