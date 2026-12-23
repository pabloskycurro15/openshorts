// Lectura de tablas: qué tipo tiene cada columna y qué valores no se entienden. Nada se corrige en silencio.
import { bad, fold, isObj, parseCsv } from './core/util.js'

export const LIMITS = { rows: 20_000, cols: 60 }
const EMPTY = new Set(['', '-', '—', 'n/a', 'na', 'null', 'nd', 's/d', 'sin dato', 'sin datos'])
const str = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).trim()
export const isEmpty = (v) => EMPTY.has(fold(v))

export function fromRows(rows) {
  if (!rows.length) throw bad('rows no puede estar vacía')
  if (rows.length > LIMITS.rows) throw bad(`Máximo ${LIMITS.rows} filas`)
  const cols = []
  const seen = new Set()
  for (const [i, r] of rows.entries()) {
    if (!isObj(r)) throw bad(`rows[${i}] debe ser un objeto {columna: valor}`)
    for (const k of Object.keys(r)) if (!seen.has(k)) {
      seen.add(k)
      cols.push(k)
    }
    if (cols.length > LIMITS.cols) throw bad(`Máximo ${LIMITS.cols} columnas`)
  }
  if (!cols.length) throw bad('Las filas no tienen columnas')
  return { cols, rows: rows.map((r) => cols.map((c) => (Object.hasOwn(r, c) ? str(r[c]) : ''))), native: rows.map((r) => cols.map((c) => (Object.hasOwn(r, c) && typeof r[c] === 'number' ? r[c] : null))) }
}
export function fromCsv(csv) {
  const all = parseCsv(csv)
  if (all.length < 2) throw bad('El CSV necesita una fila de cabecera y al menos una de datos')
  const [head, ...rows] = all
  if (rows.length > LIMITS.rows) throw bad(`Máximo ${LIMITS.rows} filas`)
  if (head.length > LIMITS.cols) throw bad(`Máximo ${LIMITS.cols} columnas`)
  const used = new Map()
  const cols = head.map((h, i) => {
    const name = h.trim() || `columna ${i + 1}`
    const n = (used.get(name) ?? 0) + 1
    used.set(name, n)
    return n > 1 ? `${name} (${n})` : name
  })
  const wrong = rows.findIndex((r) => r.length > cols.length)
  if (wrong >= 0) throw bad(`La fila ${wrong + 2} del CSV tiene ${rows[wrong].length} valores y la cabecera ${cols.length} columnas`)
  return { cols, rows: rows.map((r) => cols.map((_, i) => (r[i] ?? '').trim())), native: null }
}

// ---------- números ----------
const clean = (s) => s.replace(/[\s\u00a0\u202f]/g, '').replace(/(€|\$|£|%|eur|usd)$/i, '').replace(/^(€|\$|£)/, '')
// Formato de la columna: qué signo separa los decimales. Se decide con toda la columna, no valor a valor.
export function numberFormat(values) {
  let comma = 0
  let dot = 0
  let ambiguous = 0
  for (const v of values) {
    const s = clean(v).replace(/^[-+]/, '')
    if (/^\d{1,3}(\.\d{3})*,\d+$/.test(s) || /^\d+,\d+$/.test(s)) {
      if (/^\d{1,3},\d{3}$/.test(s)) ambiguous++
      else comma++
    } else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s) || (/^\d+\.\d+$/.test(s) && !/^\d{1,3}\.\d{3}$/.test(s))) dot++
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) ambiguous++
  }
  if (comma && dot) return { decimal: comma >= dot ? ',' : '.', mixed: true, ambiguous: false }
  return { decimal: dot ? '.' : ',', mixed: false, ambiguous: ambiguous > 0 && !comma && !dot }
}
export function parseNumber(v, decimal = ',') {
  const s = clean(v)
  if (!/^[-+]?[\d.,]*\d$/.test(s)) return null
  const [thou, dec] = decimal === ',' ? ['.', ','] : [',', '.']
  const parts = s.replace(/^[-+]/, '').split(dec)
  if (parts.length > 2) return null
  const int = parts[0].split(thou)
  if (int.length > 1 && !(int[0].length >= 1 && int[0].length <= 3 && int.slice(1).every((g) => g.length === 3))) return null
  if (parts[1] !== undefined && !/^\d+$/.test(parts[1])) return null
  const n = Number(`${s.startsWith('-') ? '-' : ''}${int.join('') || '0'}.${parts[1] ?? '0'}`)
  return Number.isFinite(n) ? n : null
}

// ---------- fechas ----------
const valid = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}
export function parseDate(v) {
  let m = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T ]\d{2}:\d{2}.*)?$/.exec(v)
  if (m) return valid(+m[1], +m[2], +(m[3] ?? 1))
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?: \d{1,2}:\d{2}.*)?$/.exec(v)
  return m ? valid(+m[3], +m[2], +m[1]) : null
}

const PERSONAL = /(^|[_ ])(email|e-mail|correo|mail|telefono|tel|movil|dni|nif|nie|iban|direccion|apellidos?|contrasena|password)([_ ]|$)/
const ID = /(^|[_ ])(id|uuid|codigo|cod|ref|referencia|num|numero|n)([_ ]|$)/
const PERIOD = /^(ano|year|ejercicio|mes|month|trimestre|semana|dia)$/
const RATE = /(pct|porcentaje|percent|%|ratio|tasa|margen|media|promedio|nota|puntuacion|precio|temperatura|ctr|cpc|cpl|roas|edad)/

export function profile(t) {
  return t.cols.map((name, i) => {
    const vals = t.rows.map((r) => r[i])
    const full = vals.filter((v) => !isEmpty(v))
    const key = fold(name).replace(/[-.]/g, ' ')
    const col = { name, index: i, kind: 'texto', filled: full.length, missing: vals.length - full.length, distinct: new Set(full).size, invalid: 0, notes: [], values: null }
    if (!full.length) return { ...col, kind: 'vacia' }
    if (PERSONAL.test(key) || full.filter((v) => /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(v)).length / full.length > 0.5) return { ...col, kind: 'personal', notes: ['Parece un dato personal: no se analiza ni se muestra'] }
    const dates = vals.map((v) => (isEmpty(v) ? null : parseDate(v)))
    const nd = dates.filter(Boolean).length
    if (nd / full.length >= 0.9) return { ...col, kind: 'fecha', values: dates, invalid: full.length - nd, notes: full.some((v) => /^\d{1,2}[/.-]/.test(v)) ? ['Fechas leídas como día/mes/año'] : [] }
    const native = t.native?.every((r, j) => r[i] !== null || isEmpty(vals[j]))
    const fmt = numberFormat(full)
    const nums = vals.map((v, j) => (isEmpty(v) ? null : native ? t.native[j][i] : parseNumber(v, fmt.decimal)))
    const nn = nums.filter((v) => v !== null).length
    if (nn / full.length >= 0.9) {
      const integers = nums.every((v) => v === null || Number.isInteger(v))
      if (integers && col.distinct === full.length && full.length > 5 && ID.test(key)) return { ...col, kind: 'identificador' }
      // Un año o un número de mes sirve para agrupar, no para sumar.
      if (integers && col.distinct <= 40 && PERIOD.test(key)) return { ...col, kind: 'categoria', values: vals.map((v) => (isEmpty(v) ? null : v)) }
      const unit = full.some((v) => /%$/.test(v)) || /(pct|porcentaje|percent)/.test(key) ? '%' : full.some((v) => /€|eur$/i.test(v)) || /(importe|total|coste|precio|euros?|eur|cobrado|pagado|venta|ingreso|gasto|presupuesto)/.test(key) ? '€' : null
      const notes = []
      if (!native && fmt.ambiguous) notes.push('«1.234» se ha leído como mil doscientos treinta y cuatro: comprueba que el punto no sea decimal')
      if (!native && fmt.mixed) notes.push('Mezcla formatos de número (1.234,56 y 1,234.56)')
      if (unit === '€' && !full.some((v) => /€|eur$/i.test(v))) notes.push('Se supone que está en euros por el nombre de la columna')
      return { ...col, kind: 'numero', values: nums, invalid: full.length - nn, unit, additive: unit !== '%' && !RATE.test(key), notes }
    }
    if (col.distinct <= 40 && (col.distinct <= full.length / 2 || full.length <= 12)) return { ...col, kind: 'categoria', values: vals.map((v) => (isEmpty(v) ? null : v)) }
    return col
  })
}
