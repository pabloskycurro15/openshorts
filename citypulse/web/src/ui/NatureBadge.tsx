import type { DataNature } from '@citypulse/domain'
import { NATURE_LABEL } from '../lib/labels'

const STYLE: Record<DataNature, string> = {
  fact: 'border-ink-500 text-ink-100',
  estimate: 'border-pulse-500/60 text-pulse-400',
  hypothesis: 'border-dashed border-ink-300 text-ink-300',
}
const GLYPH: Record<DataNature, string> = { fact: '●', estimate: '◐', hypothesis: '○' }

/** Insignia obligatoria junto a cualquier dato: hecho, estimación o hipótesis (glifo + texto, nunca sólo color). */
export function NatureBadge({ nature }: { nature: DataNature }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-none ${STYLE[nature]}`}>
      <span aria-hidden>{GLYPH[nature]}</span>
      {NATURE_LABEL[nature]}
    </span>
  )
}
