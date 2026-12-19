import type { ReactNode } from 'react'

export function TooltipBox({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-900/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-medium text-ink-100">{title}</p>
      {children}
    </div>
  )
}
