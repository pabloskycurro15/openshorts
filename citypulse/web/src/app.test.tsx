import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'
import { readEnv } from './config/env'
import { MODULES } from './modules/registry'

describe('configuración pública', () => {
  it('detecta variables ausentes', () => {
    expect(readEnv({})).toEqual({ state: 'missing', missing: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] })
  })
  it('rechaza secretos expuestos con prefijo VITE_', () => {
    const r = readEnv({ VITE_ANTHROPIC_API_KEY: 'x' })
    expect(r.state).toBe('invalid')
  })
  it('acepta configuración válida', () => {
    const r = readEnv({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'a'.repeat(40) })
    expect(r.state).toBe('configured')
  })
})

describe('rutas', () => {
  it('la navegación móvil tiene 4 módulos principales más «Más»', () => {
    expect(MODULES.filter((m) => m.primary).length).toBeLessThanOrEqual(4)
  })

  for (const m of MODULES.filter((x) => x.status === 'pending')) {
    it(`${m.path} declara honestamente que está pendiente`, () => {
      render(<MemoryRouter initialEntries={[m.path]}><App /></MemoryRouter>)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(m.label)
      expect(screen.getByRole('status')).toHaveTextContent('pendiente')
    })
  }

  it('en móvil, «Más» da acceso a todos los módulos que no están en la barra', () => {
    render(<MemoryRouter initialEntries={['/ajustes']}><App /></MemoryRouter>)
    const bar = screen.getByRole('navigation', { name: 'Navegación móvil' })
    const more = within(bar).getByRole('button', { name: /Más/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(more)
    const sheet = screen.getByRole('dialog', { name: 'Más módulos' })
    for (const m of MODULES.filter((x) => !x.primary)) expect(within(sheet).getByRole('link', { name: new RegExp(m.label) })).toHaveAttribute('href', m.path)
    fireEvent.click(within(sheet).getByRole('link', { name: /Informes/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('no hay inicio de sesión: /login lleva al inicio y no existe el asistente', () => {
    render(<MemoryRouter initialEntries={['/login']}><App /></MemoryRouter>)
    expect(screen.queryByLabelText(/contraseña/i)).toBeNull()
    expect(screen.getAllByRole('link', { name: /Centro de control/ })[0]).toHaveAttribute('href', '/')
    expect(MODULES.some((m) => m.path === '/asistente')).toBe(false)
  })

  it('la página de ajustes muestra el estado real de Supabase', () => {
    render(<MemoryRouter initialEntries={['/ajustes']}><App /></MemoryRouter>)
    expect(screen.getByText(/Faltan variables|Configurado/)).toBeInTheDocument()
  })
})
