export type ModuleStatus = 'pending' | 'in_progress' | 'done'

export interface ModuleDef {
  id: string
  path: string
  label: string
  /** Etiqueta corta para la barra inferior en móvil. */
  short: string
  icon: string
  phase: number
  status: ModuleStatus
  summary: string
  /** Aparece en la barra inferior móvil (máx. 5). */
  primary: boolean
}

/**
 * Registro único de módulos. El estado refleja la realidad del código:
 * un módulo sólo pasa a `done` cuando está conectado a datos reales y probado.
 */
export const MODULES: readonly ModuleDef[] = [
  { id: 'dashboard', path: '/', label: 'Centro de control', short: 'Inicio', icon: '◉', phase: 2, status: 'in_progress', primary: true,
    summary: 'Resumen de Nerja y Torrox, indicadores con procedencia, actividad y estado de datos.' },
  { id: 'map', path: '/mapa', label: 'City Map', short: 'Mapa', icon: '⌖', phase: 4, status: 'in_progress', primary: true,
    summary: 'Mapa MapLibre con capas por fuente, filtros por sector y ciudad, y fichas con procedencia. Mapas de calor pendientes.' },
  { id: 'radar', path: '/radar', label: 'Opportunity Radar', short: 'Radar', icon: '◎', phase: 5, status: 'in_progress', primary: true,
    summary: 'Hipótesis por reglas deterministas (v1: densidad frente a municipios de referencia), fichas de 13 campos y puntuaciones explicadas.' },
  { id: 'compare', path: '/comparar', label: 'City Comparator', short: 'Comparar', icon: '⇄', phase: 6, status: 'in_progress', primary: false,
    summary: 'Indicadores, evolución, sectores OSM y mapa de los municipios; cada valor abre su observación, fuente y fórmula.' },
  { id: 'places', path: '/negocios', label: 'Negocios', short: 'Negocios', icon: '◫', phase: 12, status: 'in_progress', primary: true,
    summary: 'Locales registrados con estado de web (registrada / sin registrar / la fuente no la registra), filtros y CSV. Misma búsqueda que /v1/places para JARVIS.' },
  { id: 'data', path: '/datos', label: 'Data Center', short: 'Datos', icon: '▤', phase: 4, status: 'in_progress', primary: false,
    summary: 'Conectores, ejecuciones de ingesta, procedencia e histórico.' },
  { id: 'reports', path: '/informes', label: 'Informes', short: 'Informes', icon: '▧', phase: 8, status: 'in_progress', primary: false,
    summary: 'PDF territorial, comparativo, sectorial y de oportunidad: tablas, gráficos, naturaleza del dato, fuentes verificadas y fecha. Bucket privado, URL firmada y máximo 30 informes al día.' },
  { id: 'notifications', path: '/avisos', label: 'Notificaciones', short: 'Avisos', icon: '◔', phase: 8, status: 'in_progress', primary: false,
    summary: 'Avisos agrupados de ingestas, errores, oportunidades nuevas, cambios ≥10 % y fuentes sin datos recientes (escaneo diario).' },
  { id: 'settings', path: '/ajustes', label: 'Configuración', short: 'Ajustes', icon: '⚙', phase: 1, status: 'in_progress', primary: false,
    summary: 'Estado de conexiones, base de datos e integraciones (API v1 para JARVIS).' },
] as const
