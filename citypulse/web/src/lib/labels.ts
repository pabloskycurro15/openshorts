import { SECTOR_LABEL } from '@citypulse/domain'
import type { DataNature } from '@citypulse/domain'

export const NATURE_LABEL: Record<DataNature, string> = { fact: 'Hecho', estimate: 'Estimación', hypothesis: 'Hipótesis' }

export { SECTOR_LABEL } from '@citypulse/domain'

export const sectorLabel = (s: string) => (SECTOR_LABEL as Record<string, string>)[s] ?? s

export const CATEGORY_LABEL: Record<string, string> = {
  high: 'Potencial alto', medium: 'Potencial medio', low: 'Potencial bajo', insufficient_evidence: 'Evidencia insuficiente',
}

/** Colores de serie por ciudad (validados con el validador de paleta sobre las superficies oscuras). */
export const CITY_COLOR: Record<string, string> = { nerja: '#e76624', torrox: '#338ced' }
export const cityColor = (id: string) => CITY_COLOR[id] ?? '#9aa3af'

/** Estados de actividad (ingestas, avisos, oportunidades) en español. */
export const ACTIVITY_STATUS_LABEL: Record<string, string> = {
  queued: 'en cola', running: 'en curso', succeeded: 'correcta', partial: 'parcial', failed: 'fallida',
  data_updated: 'datos actualizados', relevant_change: 'cambio relevante', new_opportunity: 'nueva oportunidad',
  connection_problem: 'problema de conexión', update_error: 'error de actualización',
  ...CATEGORY_LABEL,
}
