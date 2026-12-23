// Estadística descriptiva exacta y reproducible. Ninguna función rellena huecos.
export const round = (n, d = 6) => (n === null ? null : Number(n.toFixed(d)) + 0)
export const sum = (a) => {
  let s = 0
  let c = 0
  for (const v of a) {
    const y = v - c
    const t = s + y
    c = t - s - y
    s = t
  }
  return s
}
// Cuantil por interpolación lineal (el mismo método que PERCENTIL de una hoja de cálculo).
export const quantile = (sorted, q) => {
  const p = (sorted.length - 1) * q
  const i = Math.floor(p)
  return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * (p - i) : sorted[i]
}
export function describe(values) {
  const a = [...values].sort((x, y) => x - y)
  const n = a.length
  if (!n) return null
  const mean = sum(a) / n
  const [q1, median, q3] = [0.25, 0.5, 0.75].map((q) => quantile(a, q))
  return { n, sum: round(sum(a)), mean: round(mean), median: round(median), q1: round(q1), q3: round(q3), min: a[0], max: a[n - 1], sd: n > 1 ? round(Math.sqrt(sum(a.map((v) => (v - mean) ** 2)) / (n - 1))) : null }
}
// Regla de Tukey; con menos de 8 datos o sin dispersión no se señala nada.
export function outliers(pairs, d) {
  if (d.n < 8 || d.q3 === d.q1) return []
  const w = 1.5 * (d.q3 - d.q1)
  return pairs.filter((p) => p.value < d.q1 - w || p.value > d.q3 + w)
}
export function correlation(x, y) {
  const n = x.length
  const mx = sum(x) / n
  const my = sum(y) / n
  const sx = Math.sqrt(sum(x.map((v) => (v - mx) ** 2)))
  const sy = Math.sqrt(sum(y.map((v) => (v - my) ** 2)))
  return sx && sy ? sum(x.map((v, i) => (v - mx) * (y[i] - my))) / (sx * sy) : null
}
