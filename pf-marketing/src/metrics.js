// Métricas aportadas por el usuario (nunca inventadas), indicadores derivados y comparación con objetivos.
import { parseCsv } from './csv.js'
import { isDay } from './briefing.js'

export const METRICS = {
  impresiones: 'Impresiones', alcance: 'Alcance', clics: 'Clics', gasto: 'Gasto (€)', leads: 'Contactos', conversiones: 'Conversiones', reservas: 'Reservas', ventas: 'Ventas',
  ingresos: 'Ingresos (€)', seguidores: 'Seguidores nuevos', interacciones: 'Interacciones', visitas: 'Visitas a la web', llamadas: 'Llamadas', rutas: 'Solicitudes de ruta', enviados: 'Emails enviados', aperturas: 'Aperturas',
}
const ALIASES = { impressions: 'impresiones', reach: 'alcance', clicks: 'clics', spend: 'gasto', coste: 'gasto', cost: 'gasto', contactos: 'leads', conversions: 'conversiones', bookings: 'reservas', citas: 'reservas', sales: 'ventas', revenue: 'ingresos', followers: 'seguidores', engagements: 'interacciones', sessions: 'visitas', sesiones: 'visitas', calls: 'llamadas', opens: 'aperturas', sent: 'enviados' }
export const normMetric = (m) => {
  const k = String(m ?? '').trim().toLowerCase()
  return METRICS[k] ? k : ALIASES[k] ?? null
}

// Derivados: solo se calculan si existen los dos datos.
const DERIVED = {
  ctr: ['clics', 'impresiones', 100], cpc: ['gasto', 'clics', 1], cpl: ['gasto', 'leads', 1], cpa: ['gasto', 'conversiones', 1], conversion_rate: ['conversiones', 'clics', 100],
  engagement_rate: ['interacciones', 'alcance', 100], roas: ['ingresos', 'gasto', 1], open_rate: ['aperturas', 'enviados', 100],
}
export const DERIVED_LABEL = { ctr: 'CTR (%)', cpc: 'Coste por clic (€)', cpl: 'Coste por contacto (€)', cpa: 'Coste por conversión (€)', conversion_rate: 'Tasa de conversión (%)', engagement_rate: 'Tasa de interacción (%)', roas: 'ROAS (x)', open_rate: 'Apertura (%)' }
const LOWER_IS_BETTER = ['cpc', 'cpl', 'cpa']

export function totals(rows) {
  const t = {}
  for (const r of rows) t[r.metric] = (t[r.metric] ?? 0) + r.value
  return t
}
export function derive(t) {
  const out = {}
  for (const [k, [a, b, mul]] of Object.entries(DERIVED)) if (t[a] !== undefined && t[b]) out[k] = Math.round((t[a] / t[b]) * mul * 100) / 100
  // cpa con reservas o ventas si no hay «conversiones»
  if (out.cpa === undefined && t.gasto !== undefined && (t.reservas || t.ventas)) out.cpa = Math.round((t.gasto / (t.reservas || t.ventas)) * 100) / 100
  return out
}

const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000) + 1

// Compara cada indicador con su objetivo y con el ritmo esperado según el tiempo transcurrido.
export function compare(kpis, rows, { start, end, today }) {
  const t = totals(rows)
  const d = derive(t)
  const elapsed = start && end ? Math.max(0, Math.min(1, days(start, today < end ? today : end) / days(start, end))) : null
  return kpis.map((k) => {
    const actual = t[k.key] ?? d[k.key] ?? null
    const isDerived = d[k.key] !== undefined && t[k.key] === undefined
    const out = { key: k.key, label: k.label, unit: k.unit, target: k.target, actual, actualType: actual === null ? null : isDerived ? 'calculado a partir de datos aportados' : 'hecho (dato aportado)', projection: null, projectionType: null, progressPct: null, status: 'sin_datos' }
    if (actual === null) return out
    if (k.target === null || k.target === undefined) return { ...out, status: 'sin_objetivo' }
    if (LOWER_IS_BETTER.includes(k.key)) return { ...out, progressPct: Math.round((k.target / actual) * 100), status: actual <= k.target ? 'cumplido' : 'por_debajo' }
    out.progressPct = Math.round((actual / k.target) * 100)
    if (actual >= k.target) return { ...out, status: 'cumplido' }
    if (elapsed && !isDerived && elapsed > 0) {
      out.projection = Math.round(actual / elapsed)
      out.projectionType = 'estimación lineal (supone el mismo ritmo hasta el final)'
    }
    // Con proyección, el estado la sigue (coherente con lo que se muestra); sin ella, se compara con el tiempo transcurrido.
    if (out.projection !== null) out.status = out.projection >= k.target ? 'en_camino' : 'por_debajo'
    else out.status = elapsed === null ? 'por_debajo' : out.progressPct >= elapsed * 100 ? 'en_camino' : 'por_debajo'
    return out
  })
}
export const STATUS_LABEL = { cumplido: 'Cumplido', en_camino: 'En camino', por_debajo: 'Por debajo', sin_datos: 'Sin datos', sin_objetivo: 'Sin objetivo numérico' }

// Importación: columnas fecha;canal;metrica;valor[;fuente]
export function parseMetricsCsv(text) {
  const rows = parseCsv(text)
  if (!rows.length) return { items: [], errors: ['El CSV no tiene filas de datos'] }
  const keys = Object.keys(rows[0])
  const col = (names) => keys.find((h) => names.includes(h))
  const ci = { date: col(['fecha', 'date', 'dia']), channel: col(['canal', 'channel']), metric: col(['metrica', 'métrica', 'metric']), value: col(['valor', 'value']), source: col(['fuente', 'source']) }
  if (!ci.date || !ci.metric || !ci.value) return { items: [], errors: ['Faltan columnas: fecha, metrica y valor son obligatorias (canal y fuente opcionales)'] }
  const items = []
  const errors = []
  rows.forEach((r, i) => {
    const item = { date: r[ci.date], channel: (ci.channel && r[ci.channel]) || 'general', metric: r[ci.metric], value: r[ci.value], source: (ci.source && r[ci.source]) || null }
    const err = validateMetric(item)
    if (err) errors.push(`Fila ${i + 2}: ${err}`)
    else items.push({ ...item, metric: normMetric(item.metric), value: Number(String(item.value).replace(',', '.')) })
  })
  return { items, errors }
}
export function validateMetric(m) {
  if (!isDay(m.date)) return 'fecha con formato AAAA-MM-DD'
  if (!normMetric(m.metric)) return `métrica desconocida «${m.metric}» (válidas: ${Object.keys(METRICS).join(', ')})`
  const v = Number(String(m.value ?? '').replace(',', '.'))
  if (!Number.isFinite(v) || v < 0) return 'valor numérico no negativo'
  return null
}
