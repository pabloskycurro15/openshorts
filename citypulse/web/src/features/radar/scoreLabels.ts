import type { OpportunitySummary, ScoreKey } from '../../data/radar'

export const SCORE_LABEL: Record<ScoreKey, string> = {
  demand: 'Demanda', competition: 'Competencia', potential: 'Potencial', evidenceQuality: 'Calidad de la evidencia',
}
export const SCORE_HINT: Record<ScoreKey, string> = {
  demand: 'Tamaño del público potencial (escala logarítmica de residentes y, en sectores turísticos, plazas registradas).',
  competition: 'Oferta existente frente a los municipios de referencia: 50 = igual a la mediana; más alto = más oferta.',
  potential: 'Media de la demanda y del hueco de competencia (100 − competencia).',
  evidenceQuality: 'Fuentes, frescura, cobertura de OSM y número de municipios de referencia. Por debajo de 40 no se categoriza.',
}
/** Nombre legible de cada entrada de los métodos v1 (docs/07-metodos-puntuacion.md). */
export const INPUT_LABEL: Record<string, string> = {
  population: 'Población', tourist_places: 'Plazas turísticas registradas', osm_count: 'Elementos en OSM',
  demand_base: 'Base de demanda (personas)', coverage_ratio: 'Cobertura OSM estimada', peer_median_density: 'Mediana de densidad de referencia',
  demand: 'Demanda', competition: 'Competencia', independent_sources: 'Fuentes independientes',
  oldest_input_age_days: 'Antigüedad del dato más viejo (días)', coverage_sample: 'Muestra de la cobertura (alojamientos)', peer_count: 'Municipios de referencia',
}

export const CATEGORY_STYLE: Record<OpportunitySummary['category'], string> = {
  high: 'border-pulse-500/70 bg-pulse-500/15 text-pulse-400',
  medium: 'border-pulse-500/40 text-pulse-400',
  low: 'border-ink-500 text-ink-300',
  insufficient_evidence: 'border-dashed border-ink-500 text-ink-300',
}

export function formatInput(name: string, value: number): string {
  if (name === 'coverage_ratio') return `${Math.round(value * 100)} %`
  if (name === 'peer_median_density') return `${value.toLocaleString('es-ES', { maximumFractionDigits: 2 })} por 1.000`
  return value.toLocaleString('es-ES', { maximumFractionDigits: 2 })
}
