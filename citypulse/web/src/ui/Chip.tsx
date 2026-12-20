import type { ReactNode } from 'react'

/** Filtro conmutable (aria-pressed). El color es un apoyo: el texto siempre identifica la opción. */
export function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: ReactNode; color?: string }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`cp-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors ${
        active ? 'border-pulse-500/70 bg-pulse-500/10 text-ink-100' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}>
      {color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  )
}
