// Cálculos monetarios deterministas. Todo importe se guarda y se suma en CÉNTIMOS ENTEROS (sin coma flotante).
// Ningún cálculo usa modelos de IA. Cada función es pura y está cubierta por pruebas (test/money.test.js).

export class MoneyError extends Error {}

const MAX_CENTS = 100_000_000_00 // 100 millones de euros: límite de cordura por movimiento

// "1.234,56" · "1234,56" · "1234.56" · "1 234,56" · 1234.56 · "12" → céntimos. Nunca adivina: si es ambiguo, error.
// Regla: la coma es decimal. El punto es decimal solo si no hay coma y no va seguido de exactamente 3 dígitos
// formando grupos de miles ("1.234" = 1234 €; "1.5" = 1,50 €; "1.234.567" = 1 234 567 €).
export function parseAmount(input) {
  if (input === null || input === undefined || input === '') throw new MoneyError('Falta el importe')
  let s
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new MoneyError('Importe no válido')
    // Un número JSON usa el punto como decimal: como mucho 2 decimales (1.234 es un error, no 1 234 €).
    s = String(input)
    if (input < 0) throw new MoneyError('El importe debe ser positivo (el tipo ingreso/gasto ya indica el signo)')
    if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new MoneyError(`Importe no válido (máximo 2 decimales): ${input}`)
    const [a, b = ''] = s.split('.')
    const cents = Number(a) * 100 + Number(b.padEnd(2, '0'))
    if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) throw new MoneyError('Importe fuera de rango')
    if (cents === 0) throw new MoneyError('El importe no puede ser 0')
    return cents
  } else s = String(input).trim().replace(/\s|€|eur$/gi, '')
  if (!s) throw new MoneyError('Falta el importe')
  if (s.startsWith('-')) throw new MoneyError('El importe debe ser positivo (el tipo ingreso/gasto ya indica el signo)')
  let intPart
  let dec = ''
  if (s.includes(',')) {
    if ((s.match(/,/g) ?? []).length > 1) throw new MoneyError(`Importe no válido: ${input}`)
    const [a, b] = s.split(',')
    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(a) || !/^\d{0,2}$/.test(b)) throw new MoneyError(`Importe no válido (máximo 2 decimales): ${input}`)
    intPart = a.replace(/\./g, '')
    dec = b
  } else if (s.includes('.')) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) intPart = s.replace(/\./g, '')
    else if (/^\d+\.\d{1,2}$/.test(s)) [intPart, dec] = s.split('.')
    else throw new MoneyError(`Importe no válido (máximo 2 decimales): ${input}`)
  } else {
    if (!/^\d+$/.test(s)) throw new MoneyError(`Importe no válido: ${input}`)
    intPart = s
  }
  const cents = Number(intPart) * 100 + Number(dec.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) throw new MoneyError('Importe fuera de rango')
  if (cents === 0) throw new MoneyError('El importe no puede ser 0')
  return cents
}

// Redondeo «mitad hacia arriba» sobre enteros (sin flotantes): round(a / b) con a, b ≥ 0.
export function divRound(a, b) {
  if (b === 0) throw new MoneyError('División por cero')
  const q = Math.trunc(a / b)
  const r = a - q * b
  return 2 * r >= b ? q + 1 : q
}

export const VAT_RATES = [0, 4, 10, 21]
// IVA informativo sobre la base (no es una liquidación fiscal).
export function vatCents(netCents, pct) {
  if (pct === null || pct === undefined) return 0
  if (!VAT_RATES.includes(pct)) throw new MoneyError(`IVA no válido: usa ${VAT_RATES.join(', ')} %`)
  return divRound(netCents * pct, 100)
}

// Formato español: 123456 → "1.234,56 €". null → "sin datos".
export function fmt(cents) {
  if (cents === null || cents === undefined) return 'sin datos'
  const neg = cents < 0
  const a = Math.abs(cents)
  const e = String(Math.trunc(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${neg ? '−' : ''}${e},${String(a % 100).padStart(2, '0')} €`
}
export const toEur = (cents) => (cents === null || cents === undefined ? null : cents / 100)

// Porcentaje con 1 decimal, calculado con enteros. null si no hay base.
export function pct(part, base) {
  if (!base) return null
  const neg = (part < 0) !== (base < 0)
  const v = divRound(Math.abs(part) * 1000, Math.abs(base)) / 10
  return neg ? -v : v
}

// Microdólares (1 USD = 1 000 000) para costes de modelos: los registros de consumo traen fracciones de céntimo.
export function usdToMicros(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) throw new MoneyError('Coste en USD no válido')
  return Math.round(n * 1_000_000)
}
// Microdólares → céntimos de euro con un tipo de cambio dado por la persona (texto "0,92" → 9200 diezmilésimas).
export function microsToEurCents(micros, rate4) {
  if (!rate4) return null
  return divRound(micros * rate4, 1_000_000 * 100)
}
export function parseRate(v) {
  if (v === undefined || v === null || v === '') return null
  const s = String(v).trim().replace(',', '.')
  if (!/^\d+(\.\d{1,4})?$/.test(s)) throw new MoneyError('Tipo de cambio no válido (hasta 4 decimales)')
  const [a, b = ''] = s.split('.')
  const r = Number(a) * 10000 + Number(b.padEnd(4, '0'))
  if (!r || r > 100000) throw new MoneyError('Tipo de cambio fuera de rango')
  return r
}

// Suma segura de céntimos.
export function sum(list) {
  let t = 0
  for (const v of list) t += v
  if (!Number.isSafeInteger(t)) throw new MoneyError('Desbordamiento en la suma')
  return t
}
// Mediana entera (para detectar importes inusuales).
export function median(list) {
  if (!list.length) return null
  const s = [...list].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : divRound(s[m - 1] + s[m], 2)
}
