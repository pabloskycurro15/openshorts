import type { EstablishmentFeature } from '../../data/geo'

export interface MapFilters {
  sources: ReadonlySet<string>
  /** Vacío = todos los sectores. */
  sectors: ReadonlySet<string>
  showMissing: boolean
}

export function filterFeatures(features: readonly EstablishmentFeature[], f: MapFilters): EstablishmentFeature[] {
  return features.filter((x) => {
    const p = x.properties
    if (!f.sources.has(p.sourceId)) return false
    if (f.sectors.size > 0 && !f.sectors.has(p.sector)) return false
    if (p.missing && !f.showMissing) return false
    return true
  })
}

/** Recuento por sector (de los puntos que pasan el filtro de fuente/desaparecidos), de mayor a menor. */
export function sectorCounts(features: readonly EstablishmentFeature[], f: Omit<MapFilters, 'sectors'>) {
  const m = new Map<string, number>()
  for (const x of features) {
    if (!f.sources.has(x.properties.sourceId) || (x.properties.missing && !f.showMissing)) continue
    m.set(x.properties.sector, (m.get(x.properties.sector) ?? 0) + 1)
  }
  return [...m].map(([sector, count]) => ({ sector, count })).sort((a, b) => b.count - a.count || a.sector.localeCompare(b.sector))
}

/**
 * Color por FUENTE (no por sector): 16 tonos de sector no se distinguen en un mapa;
 * el sector se filtra con los chips. Validado sobre el fondo oscuro del mapa base.
 */
export const SOURCE_COLOR: Record<string, string> = {
  'junta.rta': '#f08a3c',
  'osm.overpass': '#4aa3ff',
  'osm.geofabrik': '#4aa3ff',
}
export const sourceColor = (id: string) => SOURCE_COLOR[id] ?? '#b8c0cc'
