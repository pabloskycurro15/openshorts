import type { EstablishmentSummary, Series } from '../data/dashboard'
import { sectorLabel } from '../lib/labels'

const MAX_BARS = 7

/** Agrupa a partir de la 7.ª categoría en "Resto" (nunca más categorías que barras legibles). */
export function topSectors(bySector: EstablishmentSummary['bySector']) {
  const sorted = [...bySector].sort((a, b) => b.count - a.count)
  const head = sorted.slice(0, MAX_BARS).map((s) => ({ label: sectorLabel(s.sector), count: s.count }))
  const rest = sorted.slice(MAX_BARS).reduce((n, s) => n + s.count, 0)
  return rest > 0 ? [...head, { label: 'Resto', count: rest }] : head
}

export type Row = { periodEnd: string; [key: string]: number | string | undefined }

/** Une las series de varias ciudades en filas por periodo (para un único eje Y compartido). */
export function mergeSeries(series: Series[]): Row[] {
  const rows = new Map<string, Row>()
  for (const s of series) {
    for (const p of s.points) {
      const row = rows.get(p.periodEnd) ?? { periodEnd: p.periodEnd }
      row[s.cityId] = p.value
      row[`${s.cityId}__nature`] = p.nature
      rows.set(p.periodEnd, row)
    }
  }
  return [...rows.values()].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
}

