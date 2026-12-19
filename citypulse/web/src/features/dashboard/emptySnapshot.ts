import { SEED_CITIES } from '@citypulse/domain'
import type { DashboardSnapshot } from '../../data/dashboard'

/** Marca temporal neutra: nunca se muestra (la cabecera dice "Sin datos conectados"). */
const EMPTY_GENERATED_AT = '1970-01-01T00:00:00.000Z'

/** Estructura vacía con las ciudades verificadas: permite ver el centro de control sin inventar cifras. */
export function emptySnapshot(): DashboardSnapshot {
  return {
    generatedAt: EMPTY_GENERATED_AT,
    cities: SEED_CITIES.map((c) => ({
      id: c.id, name: c.name, ineCode: c.ineCode, indicators: [], establishments: [],
      opportunities: { open: 0, byCategory: {} },
    })),
    series: [], sources: [], activity: [], unreadNotifications: 0,
  }
}

