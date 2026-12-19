import type { UpdateFrequency } from '@citypulse/domain'
import type { SourceStatus } from './dashboard'

export type Health = 'good' | 'warning' | 'critical' | 'idle'

export interface SourceHealth {
  health: Health
  label: string
}

/** Días máximos sin una ejecución correcta antes de considerar la fuente desactualizada. */
const STALE_AFTER_DAYS: Record<UpdateFrequency, number | null> = {
  continuous: 2, daily: 2, weekly: 10, monthly: 45, quarterly: 120, annual: 400, irregular: null,
}

const DAY = 86_400_000

/**
 * Estado de una fuente. Distingue "no configurada" de "con problemas":
 * una fuente sin revisar condiciones no es un error, es trabajo pendiente.
 */
export function sourceHealth(s: SourceStatus, now: Date): SourceHealth {
  if (!s.termsReviewed) return { health: 'idle', label: 'Condiciones de uso sin revisar' }
  if (!s.enabled) return { health: 'idle', label: 'Desactivada' }
  const run = s.lastRun
  if (!run) return { health: 'warning', label: 'Activada, sin ejecuciones' }
  if (run.status === 'failed') return { health: 'critical', label: run.error ? `Error: ${run.error}` : 'Última ejecución fallida' }
  if (run.status === 'queued' || run.status === 'running') return { health: 'idle', label: 'En curso' }
  const limit = STALE_AFTER_DAYS[s.updateFrequency]
  const finished = run.finishedAt ? new Date(run.finishedAt).getTime() : null
  if (limit !== null && finished !== null && now.getTime() - finished > limit * DAY) {
    return { health: 'warning', label: 'Desactualizada' }
  }
  if (run.status === 'partial') return { health: 'warning', label: 'Última ejecución parcial' }
  return { health: 'good', label: 'Al día' }
}
