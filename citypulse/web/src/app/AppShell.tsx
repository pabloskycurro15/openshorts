import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { MODULES } from '../modules/registry'

const linkBase = 'flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200'
const linkState = ({ isActive }: { isActive: boolean }) =>
  `${linkBase} ${isActive ? 'bg-pulse-500/10 text-pulse-400 shadow-glow' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100'}`

export function AppShell() {
  const primary = MODULES.filter((m) => m.primary)
  const { state, backend } = useAuth()
  return (
    <div className="flex h-full">
      {/* Escritorio: barra lateral */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-ink-800 bg-ink-900/80 p-4 md:flex" aria-label="Navegación principal">
        <div className="mb-8 flex items-center gap-2 px-2">
          <span className="size-2.5 animate-pulse rounded-full bg-pulse-500 shadow-glow" aria-hidden />
          <span className="text-lg font-semibold tracking-wide">CITYPULSE</span>
        </div>
        <nav className="flex flex-col gap-1">
          {MODULES.map((m) => (
            <NavLink key={m.id} to={m.path} end={m.path === '/'} className={linkState}>
              <span aria-hidden className="w-4 text-center">{m.icon}</span>
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-2 px-2 text-xs text-ink-500">
          {state.status === 'admin' && (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate" title={state.user.email ?? ''}>{state.user.email}</span>
              <button type="button" onClick={() => void backend?.signOut()} className="shrink-0 text-ink-300 hover:text-pulse-400">Salir</button>
            </div>
          )}
          <p>Uso privado · Nerja · Torrox</p>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto pb-20 md:pb-0">
        <Outlet />
      </main>

      {/* Móvil: barra inferior */}
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-ink-800 bg-ink-900/95 backdrop-blur md:hidden" aria-label="Navegación móvil">
        {primary.map((m) => (
          <NavLink
            key={m.id}
            to={m.path}
            end={m.path === '/'}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'text-pulse-400' : 'text-ink-300'}`}
          >
            <span aria-hidden className="text-base">{m.icon}</span>
            {m.short}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
