import type { SupabaseClient } from '@supabase/supabase-js'

export interface AuthUser { id: string; email: string | null }

/** Interfaz mínima de autenticación (permite probar la UI sin red). */
export interface AuthBackend {
  getUser(): Promise<AuthUser | null>
  onChange(cb: (user: AuthUser | null) => void): () => void
  signIn(email: string, password: string): Promise<{ error: string | null }>
  signOut(): Promise<void>
  /** Consulta su propia fila en `app_admins` (RLS `self_select`). */
  isAdmin(userId: string): Promise<boolean>
}

const toUser = (u: { id: string; email?: string | null } | null | undefined): AuthUser | null =>
  u ? { id: u.id, email: u.email ?? null } : null

export function supabaseAuthBackend(client: SupabaseClient): AuthBackend {
  return {
    async getUser() {
      const { data } = await client.auth.getSession()
      return toUser(data.session?.user)
    },
    onChange(cb) {
      const { data } = client.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password })
      if (!error) return { error: null }
      // Mensaje genérico: no revelar si el email existe.
      return { error: error.status === 400 ? 'Credenciales incorrectas' : error.message }
    },
    async signOut() {
      await client.auth.signOut()
    },
    async isAdmin(userId) {
      const { data, error } = await client.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle()
      if (error) throw new Error(error.message)
      return data !== null
    },
  }
}
