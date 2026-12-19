import type { ReactNode } from 'react'

/** Estado sin datos. Explica QUÉ falta y POR QUÉ, en lugar de mostrar ceros. */
export function EmptyState({ title, children, compact = false }: { title: string; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={`rounded-xl border border-dashed border-ink-700 text-center ${compact ? 'px-3 py-4' : 'px-4 py-8'}`}>
      <p className="text-sm font-medium text-ink-300">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-xs text-ink-500">{children}</div>}
    </div>
  )
}
