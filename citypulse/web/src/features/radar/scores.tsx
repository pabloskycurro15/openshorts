import type { ScoreKey, ScoreView } from '../../data/radar'
import { SCORE_HINT, SCORE_LABEL } from './scoreLabels'

/** Barra 0–100 con el valor en texto; sin valor muestra «sin datos» (nunca un cero inventado). */
export function ScoreBar({ kind, score, compact = false }: { kind: ScoreKey; score: ScoreView | undefined; compact?: boolean }) {
  const computed = score?.status === 'computed' && score.value !== null
  return (
    <div title={SCORE_HINT[kind]}>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-ink-500">{SCORE_LABEL[kind]}</span>
        <span className={computed ? 'font-medium text-ink-100' : 'text-ink-500'}>{computed ? score.value : 'sin datos'}</span>
      </div>
      <div className={`mt-1 overflow-hidden rounded-full bg-ink-800 ${compact ? 'h-1' : 'h-1.5'}`} role="meter" aria-label={SCORE_LABEL[kind]}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={computed ? score.value! : undefined} aria-valuetext={computed ? `${score.value} de 100` : 'sin datos'}>
        {computed && <div className={`h-full rounded-full ${kind === 'evidenceQuality' ? 'bg-ink-300' : 'bg-pulse-500'}`} style={{ width: `${score.value}%` }} />}
      </div>
    </div>
  )
}
