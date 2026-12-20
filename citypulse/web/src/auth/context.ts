import { createContext, useContext } from 'react'
import type { AuthBackend, AuthUser } from './backend'

export type AuthState =
  | { status: 'unconfigured' }
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'denied'; user: AuthUser }
  | { status: 'admin'; user: AuthUser }
  | { status: 'error'; message: string }

export interface AuthContextValue {
  state: AuthState
  backend: AuthBackend | null
}

export const AuthContext = createContext<AuthContextValue>({ state: { status: 'unconfigured' }, backend: null })
export const useAuth = () => useContext(AuthContext)
