import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { countUnreadNotifications } from '../data/reports'
import { supabase } from '../lib/supabase'
import { MODULES } from '../modules/registry'

const linkBase = 'flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200'
const linkState = ({ isActive }: { isActive: boolean }) =>
  `${linkBase} ${isActive ? 'bg-pulse-500/10 text-pulse-400 shadow-glow' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100'}`

/** Avisos sin leer (se refresca al cambiar de página y cada 2 minutos). */
function useUnread(enabled: boolean): number {
  const [n, setN] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    if (!enabled) return
    let alive = true
    const load = () => void countUnreadNotifications(supabase).then((c) => { if (alive && c !== null) setN(c) })
    load()
    const t = setInterval(load, 120_000)
    return () => { alive = false; clearInterval(t) }
  }, [enabled, pathname])
  return n
}

function Badge({ n }: { n: number }) {
  if (n <= 0) return null
  return <span className="ml-auto min-w-5 rounded-full bg-pulse-500 px-1.5 text-center text-[10px] font-semibold leading-5 text-ink-950" aria-label={`${n} sin leer`}>{n > 99 ? '99+' : n}</span>
}

export function AppShell() {
  const primary = MODULES.filter((m) => m.primary)
  const secondary = MODULES.filter((m) => !m.primary)
  const { state, backend } = useAuth()
  const unread = useUnread(state.status === 'admin')
  const { pathname } = useLocation()
  // El panel queda abierto sólo en la ruta donde se abrió: navegar lo cierra sin efectos.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const moreOpen = openAt === pathname
  const setMoreOpen = (open: boolean) => setOpenAt(open ? pathname : null)
  const secondaryActive = secondary.some((m) => pathname === m.path || pathname.startsWith(`${m.path}/`))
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
              {m.id === 'notifications' && <Badge n={unread} />}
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

      <main className="flex-1 overflow-y-auto pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <Outlet />
      </main>

      {/* Móvil: panel «Más» con el resto de módulos */}
      {moreOpen && (
        <div className="fixed inset-0 z-20 md:hidden" role="dialog" aria-modal="true" aria-label="Más módulos">
          <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm" onClick={() => setMoreOpen(false)} />
          <nav className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-ink-700 bg-ink-900 p-3 pb-[calc(5rem+env(safe-area-inset-bottom))]">
            <ul className="grid grid-cols-2 gap-2">
              {secondary.map((m) => (
                <li key={m.id}>
                  <NavLink to={m.path} className={({ isActive }) => `flex items-center gap-2 rounded-xl border px-3 py-3 text-sm ${isActive ? 'border-pulse-500/50 bg-pulse-500/10 text-pulse-400' : 'border-ink-800 text-ink-300'}`}>
                    <span aria-hidden className="w-4 text-center">{m.icon}</span>
                    {m.label}
                    {m.id === 'notifications' && <Badge n={unread} />}
                  </NavLink>
                </li>
              ))}
            </ul>
            {state.status === 'admin' && (
              <button type="button" onClick={() => void backend?.signOut()} className="mt-3 w-full rounded-xl border border-ink-800 py-2 text-xs text-ink-500">Cerrar sesión</button>
            )}
          </nav>
        </div>
      )}

      {/* Móvil: barra inferior (4 módulos principales + «Más») */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-ink-800 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Navegación móvil">
        {primary.map((m) => (
          <NavLink
            key={m.id}
            to={m.path}
            end={m.path === '/'}
            className={({ isActive }) => `flex min-h-12 flex-col items-center justify-center gap-0.5 py-2 text-[11px] ${isActive && !moreOpen ? 'text-pulse-400' : 'text-ink-300'}`}
          >
            <span aria-hidden className="text-base">{m.icon}</span>
            {m.short}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}
          className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 py-2 text-[11px] ${moreOpen || secondaryActive ? 'text-pulse-400' : 'text-ink-300'}`}>
          <span aria-hidden className="text-base">☰</span>
          Más
          {unread > 0 && <span aria-label={`${unread} avisos sin leer`} className="absolute right-[calc(50%-1rem)] top-1.5 size-2 rounded-full bg-pulse-500 shadow-glow" />}
        </button>
      </nav>
    </div>
  )
}
