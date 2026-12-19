import { Link } from 'react-router-dom'

export function QuickAction({ to, icon, title, subtitle }: { to: string; icon: string; title: string; subtitle: string }) {
  return (
    <Link
      to={to}
      className="cp-lift group flex items-center gap-4 rounded-xl border border-ink-800 bg-ink-950/60 p-4 outline-none focus-visible:shadow-glow"
    >
      <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-pulse-500/10 text-lg text-pulse-400 transition-transform duration-300 group-hover:scale-110">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink-100">{title}</span>
        <span className="block truncate text-xs text-ink-500">{subtitle}</span>
      </span>
      <span aria-hidden className="ml-auto text-ink-500 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-pulse-400">→</span>
    </Link>
  )
}
