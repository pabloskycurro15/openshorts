import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context'

/**
 * Protege la aplicación. Sin Supabase configurado no hay datos que proteger y la
 * app muestra sus avisos de "sin conexión"; en cuanto hay configuración, sólo el
 * administrador entra. (La protección real está en RLS; esto es la experiencia.)
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { state, backend } = useAuth()
  const location = useLocation()
  switch (state.status) {
    case 'unconfigured':
    case 'admin':
      return <>{children}</>
    case 'loading':
      return <div className="grid h-full place-items-center text-sm text-ink-500" aria-busy="true">Comprobando sesión…</div>
    case 'signed_out':
      return <Navigate to="/login" replace state={{ from: location.pathname }} />
    case 'denied':
      return (
        <div className="grid h-full place-items-center p-6">
          <div role="alert" className="max-w-sm rounded-2xl border border-ink-700 bg-ink-900 p-6 text-center">
            <p className="font-medium">Acceso restringido</p>
            <p className="mt-1 text-sm text-ink-300">
              La cuenta {state.user.email ?? ''} no es administradora de CITYPULSE.
            </p>
            <button type="button" onClick={() => void backend?.signOut()} className="cp-press mt-4 rounded-lg border border-ink-700 px-3 py-1.5 text-sm hover:border-pulse-500">
              Cerrar sesión
            </button>
          </div>
        </div>
      )
    case 'error':
      return <div role="alert" className="p-6 text-sm text-red-300">No se pudo comprobar el acceso: {state.message}</div>
  }
}
