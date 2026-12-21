import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'

export function LoginPage() {
  const { state, backend } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (state.status === 'admin' || state.status === 'unconfigured') return <Navigate to={from} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!backend) return
    setBusy(true)
    setError(null)
    const r = await backend.signIn(email.trim(), password)
    setBusy(false)
    if (r.error) setError(r.error)
  }

  return (
    <main className="grid min-h-full place-items-center p-6">
      <form onSubmit={onSubmit} className="cp-enter w-full max-w-sm rounded-2xl border border-ink-700 bg-ink-900/90 p-7 shadow-glow" aria-labelledby="login-title">
        <div className="mb-6 flex items-center gap-2">
          <span className="size-2.5 animate-pulse rounded-full bg-pulse-500 shadow-glow" aria-hidden />
          <h1 id="login-title" className="text-lg font-semibold tracking-wide">CITYPULSE</h1>
        </div>
        <p className="mb-5 text-sm text-ink-300">Acceso privado del administrador.</p>
        <label className="block text-xs text-ink-300" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm outline-none transition-colors focus:border-pulse-500" />
        <label className="mt-4 block text-xs text-ink-300" htmlFor="password">Contraseña</label>
        <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm outline-none transition-colors focus:border-pulse-500" />
        {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
        {state.status === 'denied' && (
          <div role="alert" className="mt-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
            La cuenta {state.user.email ?? ''} no es administradora de CITYPULSE.{' '}
            <button type="button" onClick={() => void backend?.signOut()} className="underline">Cerrar sesión</button>
          </div>
        )}
        <button type="submit" disabled={busy}
          className="cp-press mt-6 w-full rounded-lg bg-pulse-500 py-2 text-sm font-medium text-ink-950 transition-colors hover:bg-pulse-400 disabled:opacity-60">
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="mt-4 text-center text-[11px] text-ink-500">No hay registro público. El acceso lo concede el administrador del proyecto.</p>
      </form>
    </main>
  )
}
