import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { TEST_SNAPSHOT } from '../../test/fixtures'
import { DashboardView } from './DashboardPage'

const renderView = (result: Parameters<typeof DashboardView>[0]['result'], onRetry = () => {}) =>
  render(<MemoryRouter><DashboardView result={result} onRetry={onRetry} /></MemoryRouter>)

describe('DashboardView', () => {
  it('sin Supabase: muestra estructura y aviso, sin ninguna cifra', () => {
    const { container } = renderView({ state: 'unconfigured' })
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión a la base de datos')
    expect(screen.getByText('Nerja')).toBeInTheDocument()
    expect(screen.getByText('Torrox')).toBeInTheDocument()
    expect(screen.getAllByText(/^Sin datos\./).length).toBe(12) // 6 indicadores × 2 ciudades
    // Ningún número aparte de los códigos INE y los textos de fase
    const text = (container.textContent ?? '').replace(/INE \d{5}/g, '').replace(/Fase \d+/g, '')
    expect(text).not.toMatch(/\d{2,}/)
  })

  it('con datos: valor, naturaleza, procedencia y método de las estimaciones', () => {
    renderView({ state: 'ready', data: TEST_SNAPSHOT })
    const pop = screen.getAllByText('Población', { selector: 'p' })[0]!.closest('div.cp-lift') as HTMLElement
    expect(within(pop).getByText('12.345')).toBeInTheDocument()
    expect(within(pop).getByText('Hecho')).toBeInTheDocument()
    expect(within(pop).getByText('Fuente de prueba')).toBeInTheDocument()
    const paro = screen.getAllByText('Paro registrado', { selector: 'p' })[0]!.closest('div.cp-lift') as HTMLElement
    expect(within(paro).getByText('Estimación')).toBeInTheDocument()
    expect(within(paro).getByText(/Método: Interpolación de prueba/)).toBeInTheDocument()
    expect(screen.getByText(/30 registros activos\. Muestra de la fuente, no censo/)).toBeInTheDocument()
    expect(screen.getByText('3 avisos sin leer')).toBeInTheDocument()
  })

  it('estado de fuentes con icono y texto, distinguiendo pendiente de error', () => {
    renderView({ state: 'ready', data: TEST_SNAPSHOT })
    expect(screen.getByText('Condiciones de uso sin revisar')).toBeInTheDocument()
    expect(screen.getByText('Error: timeout')).toBeInTheDocument()
    expect(screen.getByText('fallida')).toBeInTheDocument()
  })

  it('vista de tabla accesible para la evolución', () => {
    renderView({ state: 'ready', data: TEST_SNAPSHOT })
    fireEvent.click(screen.getByRole('button', { name: 'Ver tabla' }))
    const table = screen.getByRole('table')
    expect(within(table).getByText('12.345 (Hecho)')).toBeInTheDocument()
  })

  it('indicador sin serie muestra estado vacío explicativo', () => {
    renderView({ state: 'ready', data: TEST_SNAPSHOT })
    fireEvent.click(screen.getByRole('tab', { name: 'Afiliación' }))
    expect(screen.getByText('Sin serie histórica')).toBeInTheDocument()
  })

  it('error con reintento', () => {
    const onRetry = vi.fn()
    renderView({ state: 'error', message: 'fallo de red' }, onRetry)
    expect(screen.getByRole('alert')).toHaveTextContent('fallo de red')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
