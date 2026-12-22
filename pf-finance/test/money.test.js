import test from 'node:test'
import assert from 'node:assert/strict'
import { MoneyError, divRound, fmt, median, microsToEurCents, parseAmount, parseRate, pct, sum, usdToMicros, vatCents } from '../src/money.js'

test('parseAmount: formatos españoles y estrictos', () => {
  const ok = { '1.234,56': 123456, '1234,56': 123456, '1234.56': 123456, '1 234,5': 123450, '12': 1200, '0,01': 1, '1.234': 123400, '1.234.567': 123456700, '1.5': 150, '99,9 €': 9990 }
  for (const [s, c] of Object.entries(ok)) assert.equal(parseAmount(s), c, s)
  assert.equal(parseAmount(19.99), 1999)
  assert.equal(parseAmount(0.1 + 0.2 === 0.3 ? 1 : 0.3), 30)
  for (const bad of ['', '-5', '1,234', '1,2,3', '12.345,678', 'abc', '1.23.4', '0', '0,00', 1.234, 1e21, NaN, '1e3']) assert.throws(() => parseAmount(bad), MoneyError, String(bad))
})

test('redondeo y porcentajes con enteros', () => {
  assert.equal(divRound(5, 2), 3)
  assert.equal(divRound(4, 3), 1)
  assert.equal(vatCents(1000, 21), 210)
  assert.equal(vatCents(1005, 21), 211) // 211,05 → 211
  assert.equal(vatCents(1002, 21), 210) // 210,42 → 210
  assert.equal(vatCents(1000, 0), 0)
  assert.throws(() => vatCents(1000, 18), MoneyError)
  assert.equal(pct(250, 1000), 25)
  assert.equal(pct(1, 3), 33.3)
  assert.equal(pct(-150, 1000), -15)
  assert.equal(pct(5, 0), null)
  assert.equal(sum([10, 20, 30]), 60)
  assert.equal(median([5, 1, 3]), 3)
  assert.equal(median([1, 2, 3, 4]), 3) // 2,5 → 3 (mitad hacia arriba)
  assert.equal(median([]), null)
})

test('formato y moneda extranjera', () => {
  assert.equal(fmt(123456), '1.234,56 €')
  assert.equal(fmt(-5), '−0,05 €')
  assert.equal(fmt(null), 'sin datos')
  assert.equal(usdToMicros('0.012345'), 12345)
  assert.equal(parseRate('0,92'), 9200)
  assert.equal(parseRate(''), null)
  assert.throws(() => parseRate('0,92345'), MoneyError)
  assert.equal(microsToEurCents(10_000_000, 9200), 920) // 10 USD × 0,92 = 9,20 €
  assert.equal(microsToEurCents(10_000_000, null), null)
  // Suma de muchos céntimos sin error de coma flotante (0,1 × 1000 = 100,00 € exactos)
  assert.equal(sum(Array(1000).fill(parseAmount('0,10'))), 10000)
})
