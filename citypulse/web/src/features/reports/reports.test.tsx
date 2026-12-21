import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { type NotificationsApi, NotificationsPage } from '../notifications/NotificationsPage'
import { type ReportsApi, ReportsPage } from './ReportsPage'
import { buildRequest } from './request'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Identificadores de PRUEBA: no corresponden a registros reales.
const OPP = '33333333-3333-4333-8333-333333333333'
const REP = '44444444-4444-4444-8444-444444444444'
const options = {
  cities: [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }],
  opportunities: [{ id: OPP, name: 'Oportunidad de prueba', city_id: 'nerja' }],
  runs: [],
}
const blank = { city: '', cities: [], sector: '', opportunityId: '', runId: '' }

function reportsApi(over: Partial<ReportsApi> = {}): ReportsApi {
  return {
    list: async () => ({ state: 'ready', data: [] }),
    options: async () => ({ state: 'ready', data: options }),
    create: async () => ({ id: REP, title: 'Informe territorial: Nerja', sources: 3, unresolved: 0, bytes: 1000 }),
    downloadUrl: async () => 'https://example.org/firmada.pdf',
    ...over,
  }
}

describe('formulario de informes', () => {
  it('valida cada tipo antes de llamar al servidor', () => {
    expect(buildRequest('territorial', blank)).toBe('Elige un municipio')
    expect(buildRequest('territorial', { ...blank, city: 'nerja' })).toEqual({ kind: 'territorial', city: 'nerja' })
    expect(buildRequest('comparison', { ...blank, cities: ['nerja'] })).toBe('Elige entre 2 y 6 municipios')
    expect(buildRequest('sector', { ...blank, cities: ['nerja'], sector: 'inventado' })).toBe('Elige un sector')
    expect(buildRequest('sector', { ...blank, cities: ['nerja'], sector: 'health' })).toEqual({ kind: 'sector', sector: 'health', cities: ['nerja'] })
    expect(buildRequest('research', blank)).toBe('Elige una consulta del asistente')
  })

  it('genera un informe, recarga la lista y explica cuando no hay consultas', async () => {
    const create = vi.fn(reportsApi().create)
    let calls = 0
    const list: ReportsApi['list'] = async () => (++calls > 1
      ? { state: 'ready', data: [{ id: REP, kind: 'territorial', title: 'Informe territorial: Nerja', sources_cited: ['src:ine.padron'], data_as_of: '2026-01-01T00:00:00Z', created_at: new Date().toISOString() }] }
      : { state: 'ready', data: [] })
    render(<MemoryRouter><ReportsPage api={reportsApi({ create, list })} /></MemoryRouter>)
    expect(await screen.findByText('Todavía no hay informes')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Generar PDF' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({ kind: 'territorial', city: 'nerja' }))
    expect(await screen.findByRole('status')).toHaveTextContent('3 fuentes citadas')
    expect(await screen.findByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Informe de investigación' }))
    expect(screen.getByText('Sin consultas completadas')).toBeInTheDocument()
  })

  it('muestra el error del servidor sin inventar un informe', async () => {
    render(<MemoryRouter><ReportsPage api={reportsApi({ create: async () => { throw new Error('Se requiere sesión de administrador') } })} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Generar PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Se requiere sesión de administrador')
    expect(screen.queryByRole('status')).toBeNull()
  })
})

function notificationsApi(over: Partial<NotificationsApi> = {}): NotificationsApi {
  return {
    list: async () => ({
      state: 'ready', data: [
        { id: 'n1', kind: 'relevant_change', title: 'Nerja · Paro: baja 12.0%', body: 'Valor 900 frente a 1023', link: '/comparar', occurrences: 1, read_at: null, created_at: '2026-12-20T00:00:00Z', last_seen_at: '2026-12-20T00:00:00Z' },
        { id: 'n2', kind: 'connection_problem', title: 'Sin datos recientes: SEPE', body: null, link: 'https://malicioso.example', occurrences: 3, read_at: null, created_at: '2026-12-01T00:00:00Z', last_seen_at: '2026-12-20T00:00:00Z' },
      ],
    }),
    markRead: async () => null,
    ...over,
  }
}

describe('notificaciones', () => {
  it('lista avisos con tipo y ocurrencias; sólo enlaza rutas internas', async () => {
    render(<MemoryRouter><NotificationsPage api={notificationsApi()} /></MemoryRouter>)
    expect(await screen.findByText('Cambio relevante')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nerja · Paro: baja 12.0%' })).toHaveAttribute('href', '/comparar')
    expect(screen.queryByRole('link', { name: 'Sin datos recientes: SEPE' })).toBeNull()
    expect(screen.getByText(/3 veces/)).toBeInTheDocument()
  })

  it('marca uno o todos como leídos y cambia el filtro', async () => {
    const markRead = vi.fn(async () => null)
    const list = vi.fn(notificationsApi().list)
    render(<MemoryRouter><NotificationsPage api={notificationsApi({ markRead, list })} /></MemoryRouter>)
    const item = (await screen.findByText('Cambio relevante')).closest('li')!
    fireEvent.click(within(item).getByRole('button', { name: /Marcar como leído/ }))
    await waitFor(() => expect(markRead).toHaveBeenCalledWith(['n1']))
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todo como leído' }))
    await waitFor(() => expect(markRead).toHaveBeenCalledWith(null))
    fireEvent.click(screen.getByRole('radio', { name: 'Todos' }))
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(false))
  })

  it('explica cuándo se generan los avisos si no hay ninguno', async () => {
    render(<MemoryRouter><NotificationsPage api={notificationsApi({ list: async () => ({ state: 'ready', data: [] }) })} /></MemoryRouter>)
    expect(await screen.findByText('No hay avisos sin leer')).toBeInTheDocument()
    expect(screen.getByText(/escaneo diario/)).toBeInTheDocument()
  })
})

describe('integraciones (API v1)', () => {
  it('crea una clave, la muestra una sola vez y permite revocar', async () => {
    const { IntegrationsPanel } = await import('../integrations/IntegrationsPanel')
    const KEY = `cp_0a1b2c3d_${'e'.repeat(64)}`
    const create = vi.fn(async (name: string) => ({ id: 'c1', name, prefix: '0a1b2c3d', key: KEY }))
    const revoke = vi.fn(async () => null)
    let n = 0
    const list = async () => ({
      state: 'ready' as const,
      data: { clients: ++n > 1 ? [{ id: 'c1', name: 'JARVIS', key_prefix: '0a1b2c3d', scopes: ['stats:read'], active: true, created_at: new Date().toISOString(), revoked_at: null }] : [], callsLast24h: { c1: 3 } },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<IntegrationsPanel api={{ list, create, revoke }} />)
    expect(await screen.findByText('No hay claves de integración')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Crear clave' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pon un nombre')
    fireEvent.change(screen.getByLabelText('Nombre del cliente'), { target: { value: 'JARVIS' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear clave' }))
    expect(await screen.findByText(KEY)).toBeInTheDocument()
    expect(create).toHaveBeenCalledWith('JARVIS', ['stats:read', 'data_status:read'])
    expect(await screen.findByText(/3 llamadas en 24 h/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ya la he guardado' }))
    expect(screen.queryByText(KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Revocar' }))
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('c1'))
  })
})
