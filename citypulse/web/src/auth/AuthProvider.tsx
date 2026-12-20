import { useEffect, useState, type ReactNode } from 'react'
import type { AuthBackend, AuthUser } from './backend'
import { AuthContext, type AuthState } from './context'

export function AuthProvider({ backend, children }: { backend: AuthBackend | null; children: ReactNode }) {
  const [state, setState] = useState<AuthState>(backend ? { status: 'loading' } : { status: 'unconfigured' })

  useEffect(() => {
    if (!backend) return
    let cancelled = false
    const resolve = async (user: AuthUser | null) => {
      if (!user) { if (!cancelled) setState({ status: 'signed_out' }); return }
      try {
        const admin = await backend.isAdmin(user.id)
        if (!cancelled) setState(admin ? { status: 'admin', user } : { status: 'denied', user })
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e instanceof Error ? e.message : String(e) })
      }
    }
    backend.getUser().then(resolve, (e: unknown) => !cancelled && setState({ status: 'error', message: String(e) }))
    const off = backend.onChange((u) => { void resolve(u) })
    return () => { cancelled = true; off() }
  }, [backend])

  return <AuthContext.Provider value={{ state, backend }}>{children}</AuthContext.Provider>
}
