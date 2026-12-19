import type { DataNature, Sector } from '@citypulse/domain'

export const NATURE_LABEL: Record<DataNature, string> = { fact: 'Hecho', estimate: 'Estimación', hypothesis: 'Hipótesis' }

export const SECTOR_LABEL: Record<Sector, string> = {
  food_drink: 'Restauración', accommodation: 'Alojamiento', retail_food: 'Comercio alimentación',
  retail_other: 'Otro comercio', health: 'Salud', education: 'Educación', personal_services: 'Servicios personales',
  professional: 'Servicios profesionales', leisure_culture: 'Ocio y cultura', sport: 'Deporte',
  transport: 'Transporte', public_services: 'Servicios públicos', finance: 'Banca y seguros',
  automotive: 'Automoción', other: 'Otros', unclassified: 'Sin clasificar',
}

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
