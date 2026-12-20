import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './AuthProvider'
import type { AuthBackend, AuthUser } from './backend'
import { RequireAdmin } from './RequireAdmin'
import { LoginPage } from '../pages/LoginPage'

function fakeBackend(opts: { user: AuthUser | null; admin: boolean; signInError?: string }) {
  let listener: ((u: AuthUser | null) => void) | null = null
  let user = opts.user
  const backend: AuthBackend = {
    getUser: async () => user,
    onChange: (cb) => { listener = cb; return () => { listener = null } },
    signIn: vi.fn(async () => {
      if (opts.signInError) return { error: opts.signInError }
      user = { id: 'u1', email: 'admin@example.test' }
      listener?.(user)
      return { error: null }
    }),
    signOut: vi.fn(async () => { user = null; listener?.(null) }),
    isAdmin: async () => opts.admin,
  }
  return backend
}

const app = (backend: AuthBackend | null, path = '/') =>
  render(
    <AuthProvider backend={backend}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<RequireAdmin><p>ZONA PRIVADA</p></RequireAdmin>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )

describe('autenticación y acceso', () => {
  it('sin Supabase configurado no bloquea (no hay datos que proteger)', () => {
    app(null)
    expect(screen.getByText('ZONA PRIVADA')).toBeInTheDocument()
  })

  it('sin sesión redirige al login, sin enlace de registro', async () => {
    app(fakeBackend({ user: null, admin: false }))
    expect(await screen.findByRole('heading', { name: 'CITYPULSE' })).toBeInTheDocument()
    expect(screen.queryByText('ZONA PRIVADA')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /regist/i })).not.toBeInTheDocument()
  })

  it('login correcto de un administrador da acceso', async () => {
    const b = fakeBackend({ user: null, admin: true })
    app(b)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: ' admin@example.test ' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'secreto' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Entrar' })) })
    expect(b.signIn).toHaveBeenCalledWith('admin@example.test', 'secreto')
    expect(await screen.findByText('ZONA PRIVADA')).toBeInTheDocument()
  })

  it('credenciales incorrectas muestran error', async () => {
    app(fakeBackend({ user: null, admin: true, signInError: 'Credenciales incorrectas' }))
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'x@example.test' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'mal' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Entrar' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('Credenciales incorrectas')
  })

  it('usuario autenticado que no es admin queda bloqueado y puede salir', async () => {
    const b = fakeBackend({ user: { id: 'u2', email: 'otro@example.test' }, admin: false })
    app(b)
    expect(await screen.findByRole('alert')).toHaveTextContent('no es administradora')
    expect(screen.queryByText('ZONA PRIVADA')).not.toBeInTheDocument()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' })) })
    await waitFor(() => expect(b.signOut).toHaveBeenCalled())
  })
})
