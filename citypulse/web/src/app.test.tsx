import { render, screen } from '@testing-library/react'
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
  it('la navegación móvil no supera 5 elementos', () => {
    expect(MODULES.filter((m) => m.primary).length).toBeLessThanOrEqual(5)
  })

  for (const m of MODULES.filter((x) => x.status === 'pending')) {
    it(`${m.path} declara honestamente que está pendiente`, () => {
      render(<MemoryRouter initialEntries={[m.path]}><App /></MemoryRouter>)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(m.label)
      expect(screen.getByRole('status')).toHaveTextContent('pendiente')
    })
  }

  it('la página de ajustes muestra el estado real de Supabase', () => {
    render(<MemoryRouter initialEntries={['/ajustes']}><App /></MemoryRouter>)
    expect(screen.getByText(/Faltan variables|Configurado/)).toBeInTheDocument()
  })
})
