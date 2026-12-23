// Utilidades de texto: datos personales, normalización y fechas.
const MASKS = [
  [/(contrase(?:ñ|n)a|clave|password|pass|pin)(\s*(?:es|:|=)\s*)\S+/gi, (m, a, b) => `${a}${b}[clave oculta]`],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email oculto]'],
  [/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){4,7}(?:[ -]?[A-Z0-9]{1,3})?\b/g, '[IBAN oculto]'],
  [/(?:(?:\+|\b00)34[\s.-]?)?\b[6-9](?:\d{8}|\d{2}(?:[\s.-]?\d{3}){2}|\d{2}(?:[\s.-]?\d{2}){3}|\d(?:[\s.-]?\d{3})(?:[\s.-]?\d{2}){2})\b/g, '[teléfono oculto]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[número de tarjeta oculto]'],
  [/\b[XYZ]?\d{7,8}[A-HJ-NP-TV-Z]\b/g, '[documento oculto]'],
]
// Los informes no necesitan datos personales: se ocultan al recibirlos y no se guardan.
export function maskPersonal(text) {
  let out = String(text ?? '')
  let count = 0
  for (const [re, rep] of MASKS) out = out.replace(re, (...args) => {
    count++
    return typeof rep === 'function' ? rep(...args) : rep
  })
  return { text: out, masked: count }
}
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\[(demo|ejemplo)\]/g, ' ').replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()
export function jaccard(a, b) {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2))
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 2))
  if (!A.size || !B.size) return 0
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / (A.size + B.size - n)
}

// Fecha local (YYYY-MM-DD) de un instante, en la zona horaria configurada.
export function localDate(iso, tz) {
  if (!iso) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
// Fecha AAAA-MM-DD que existe de verdad (2026-02-31 no).
export const DATE = { test: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v }
export function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
// Semana de lunes a domingo que contiene la fecha.
export function weekOf(date) {
  const wd = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7
  const from = addDays(date, -wd)
  return { from, to: addDays(from, 6) }
}
export const daysBetween = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / 86_400_000)

// Formato español para mostrar (no hace cálculos: solo presenta el valor recibido).
export function fmtValue(v, unit) {
  if (v === null || v === undefined || v === '') return 'sin dato'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (typeof v === 'number') {
    if (unit === 'EUR_cents') return `${(v / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    if (unit === 'EUR') return `${v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    if (unit === 'USD') return `${v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} USD`
    if (unit === '%') return `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`
    if (unit === '/100') return `${v}/100`
    return `${v.toLocaleString('es-ES', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`
  }
  if (unit === 'fecha' && DATE.test(v)) return v.split('-').reverse().join('/')
  return String(v)
}
