import type { Health } from '../data/sourceHealth'

/** Paleta de estado reservada: nunca se usa para series. Siempre icono + texto. */
const STATUS: Record<Health, { color: string; icon: string; name: string }> = {
  good: { color: '#0aac23', icon: '✓', name: 'Correcto' },
  warning: { color: '#fbb315', icon: '!', name: 'Atención' },
  critical: { color: '#dc3c3d', icon: '✕', name: 'Error' },
  idle: { color: '#6b7280', icon: '–', name: 'Inactiva' },
}

export function StatusBadge({ health, label }: { health: Health; label?: string }) {
  const s = STATUS[health]
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-xs text-ink-300">
      <span
        aria-hidden
        className="grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-bold text-ink-950"
        style={{ backgroundColor: s.color }}
      >
        {s.icon}
      </span>
      <span className="truncate"><span className="sr-only">{s.name}: </span>{label ?? s.name}</span>
    </span>
  )
}
