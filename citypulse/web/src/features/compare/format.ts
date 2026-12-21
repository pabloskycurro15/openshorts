import type { DataNature, MetricResult } from '@citypulse/domain'

/** Valor con sus decimales y unidad, en formato español. */
export function formatMetric(value: number, unit: string, decimals: number): string {
  const n = value.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return unit === '%' ? `${n} %` : n
}

export const NATURE_GLYPH: Record<DataNature, string> = { fact: '●', estimate: '◐', hypothesis: '○' }

/** Lo que se muestra al abrir la procedencia de un valor. */
export interface ProvenanceTarget {
  title: string
  cityName: string
  unit: string
  decimals: number
  description: string | null
  result: MetricResult
}

/** Etiquetas legibles de las entradas que pueden faltar. */
export const MISSING_LABEL: Record<string, string> = {
  'population.total': 'población empadronada (INE)',
  'accommodation.registered_places': 'plazas registradas (Registro de Turismo)',
  'accommodation.vut_places': 'plazas en viviendas turísticas',
  'accommodation.vut_units': 'viviendas turísticas registradas',
  'accommodation.registered_establishments': 'alojamientos reglados',
  'business.osm_pois_total': 'elementos de OpenStreetMap',
  'osm.geofabrik': 'datos de OpenStreetMap',
  'economy.household_income_mean': 'renta media por hogar (INE, ADRH)',
  'employment.registered_unemployed': 'paro registrado (SEPE)',
  'business.establishments_total': 'directorio de establecimientos (IECA)',
  'tourism.hotel_overnight_stays': 'pernoctaciones hoteleras (INE, EOH): el INE sólo las publica para puntos turísticos',
  'límite municipal': 'límite municipal',
  'cobertura OSM': 'cobertura estimada de OSM (requiere OSM y Registro de Turismo)',
}
export const missingLabel = (m: string) => MISSING_LABEL[m] ?? m
