import type { ReactNode } from 'react'

export function Panel({ title, action, children, className = '', delay = 0 }: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  /** Retardo de entrada escalonada (ms). */
  delay?: number
}) {
  return (
    <section
      className={`cp-panel cp-enter rounded-2xl border border-ink-700/80 bg-ink-900/80 p-5 ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-medium tracking-wide text-ink-100">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}
