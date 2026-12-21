import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { type Place, placesArgs, placesCsv, type PlacesResult } from '../../data/places'
import { type PlacesApi, PlacesPage } from './PlacesPage'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Negocios de PRUEBA: no corresponden a registros reales.
const place = (over: Partial<Place>): Place => ({
  ref: 'est:1', name: 'Peluquería Prueba', sector: 'personal_services', category: 'hairdresser', status: 'unknown',
  web: { status: 'not_listed', nature: 'unknown' }, isChain: false, address: { street: 'Calle Prueba', number: '3', postcode: '29780' },
  hasOpeningHours: true, checkedInSource: null, lon: -3.87, lat: 36.74, sourceRef: 'src:osm.geofabrik', originalId: 'node/1',
  lastSeenAt: '2026-12-20T00:00:00Z', ...over,
})
const result = (items: Place[]): PlacesResult => ({
  city: 'nerja', total: items.length, limit: 50, offset: 0, webCounts: { listed: 7, not_listed: items.length, not_tracked: 2 }, notes: [], items,
})

const prospects = {
  method: { version: 'digital-v1', rules: [], selection: 'Hasta 10 por municipio', excluded: 'Cadenas' },
  cities: ['nerja', 'torrox'], candidates: 42, marked: 1, offset: 0, limit: 20, nextOffset: 20 as number | null,
  notes: ['Las necesidades son HIPÓTESIS por categoría, no necesidades comprobadas del negocio.'],
  items: [{
    position: 1, tracking: null,
    ref: 'est:9', city: 'torrox', name: 'Bar Prospecto', sector: 'food_drink', category: 'bar', address: {}, web: { status: 'not_listed' as const, nature: 'unknown' as const },
    need: { code: 'restauracion', label: 'Web con carta digital, reservas online y gestión de reseñas', nature: 'hypothesis' as const },
    score: 70, scoreBreakdown: [{ rule: 'sin_web_anotada', points: 40, nature: 'unknown' as const, evidence: 'OpenStreetMap no tiene anotada una web' },
      { rule: 'categoria_restauracion', points: 30, nature: 'hypothesis' as const, evidence: 'Categoría «bar»' }],
    lon: -3.9, lat: 36.7, sourceRef: 'src:osm.geofabrik', originalId: 'node/9',
  }],
}

function api(over: Partial<PlacesApi> = {}): PlacesApi {
  return {
    cities: async () => ({ state: 'ready', data: [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }] }),
    search: vi.fn(async () => ({ state: 'ready' as const, data: result([place({})]) })),
    all: async () => ({ state: 'ready', data: [place({})] }),
    prospects: { load: vi.fn(async () => ({ state: 'ready' as const, data: prospects })), mark: vi.fn(async () => null) },
    ...over,
  }
}

describe('negocios', () => {
  it('por defecto busca «sin web registrada» sin cadenas y avisa de que no es lo mismo que no tener web', async () => {
    const a = api()
    render(<PlacesPage api={a} />)
    expect(await screen.findByText('Peluquería Prueba')).toBeInTheDocument()
    expect(a.search).toHaveBeenCalledWith(expect.objectContaining({ city: 'nerja', web: 'not_listed', excludeChains: true, limit: 50, offset: 0 }))
    expect(screen.getByRole('note')).toHaveTextContent('Sin web registrada no significa sin web')
    expect(screen.getByRole('link', { name: 'Verificar' })).toHaveAttribute('href', expect.stringContaining('duckduckgo.com'))
    expect(screen.getByRole('link', { name: 'Ficha OSM' })).toHaveAttribute('href', 'https://www.openstreetmap.org/node/1')
    expect(screen.getByRole('button', { name: /Web registrada · 7/ })).toBeInTheDocument()
  })

  it('cambia de municipio y de estado de web', async () => {
    const a = api()
    render(<PlacesPage api={a} />)
    await screen.findByText('Peluquería Prueba')
    fireEvent.click(screen.getAllByRole('button', { name: 'Torrox' })[1]!)
    await waitFor(() => expect(a.search).toHaveBeenLastCalledWith(expect.objectContaining({ city: 'torrox' })))
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
    await waitFor(() => expect(a.search).toHaveBeenLastCalledWith(expect.objectContaining({ city: 'torrox', web: undefined })))
  })

  it('una lista vacía no se presenta como ausencia de negocios', async () => {
    render(<PlacesPage api={api({ search: async () => ({ state: 'ready', data: result([]) }) })} />)
    expect(await screen.findByText('Ningún negocio registrado con estos filtros')).toBeInTheDocument()
    expect(screen.getByText(/no significa que no existan negocios/)).toBeInTheDocument()
  })

  it('traduce filtros a los parámetros de la búsqueda', () => {
    expect(placesArgs({ city: 'nerja', web: 'not_listed', excludeChains: true, query: '  bar ', street: '', sector: 'food_drink' }))
      .toEqual({ p_city: 'nerja', p_web: 'not_listed', p_chains: 'exclude', p_query: 'bar', p_sector: 'food_drink' })
  })

  it('CSV con separador «;», BOM y fórmulas neutralizadas', () => {
    const csv = placesCsv([place({ name: '=HYPERLINK("x")', web: { status: 'listed', nature: 'fact', url: 'https://a.test' } })], (s) => s)
    expect(csv.startsWith('\uFEFFnombre;sector;')).toBe(true)
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('Web registrada;https://a.test')
    expect(csv).not.toMatch(/tel[eé]fono|email/i)
  })
  it('muestra el top de prospectos con la necesidad como hipótesis y el desglose de la puntuación', async () => {
    const a = api()
    render(<PlacesPage api={a} />)
    expect(await screen.findByText('Bar Prospecto')).toBeInTheDocument()
    expect(a.prospects.load).toHaveBeenCalledWith({ cities: null, limit: 20, offset: 0, needs: null, includeMarked: false })
    expect(screen.getByText(/Web con carta digital/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '70 pts' }))
    expect(screen.getByText(/\+40 · OpenStreetMap no tiene anotada una web/)).toBeInTheDocument()
    expect(screen.getByText(/\(sin verificar\)/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Torrox' })[0]!)
    await waitFor(() => expect(a.prospects.load).toHaveBeenLastCalledWith(expect.objectContaining({ cities: ['torrox'] })))
  })

  it('ver más, filtrar por necesidad y mostrar marcados', async () => {
    const a = api()
    render(<PlacesPage api={a} />)
    await screen.findByText('Bar Prospecto')
    fireEvent.click(screen.getByRole('button', { name: 'Ver 20 más' }))
    await waitFor(() => expect(a.prospects.load).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 40 })))
    fireEvent.click(screen.getByRole('button', { name: 'Citas' }))
    await waitFor(() => expect(a.prospects.load).toHaveBeenLastCalledWith(expect.objectContaining({ needs: ['citas'], limit: 20 })))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar marcados' }))
    await waitFor(() => expect(a.prospects.load).toHaveBeenLastCalledWith(expect.objectContaining({ includeMarked: true })))
  })

  it('marcar un local lo registra y recarga la lista', async () => {
    const a = api()
    render(<PlacesPage api={a} />)
    await screen.findByText('Bar Prospecto')
    const calls = (a.prospects.load as ReturnType<typeof vi.fn>).mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Contactado' }))
    await waitFor(() => expect(a.prospects.mark).toHaveBeenCalledWith('est:9', 'contacted'))
    expect(await screen.findByText(/marcado como contactado y retirado de la lista/)).toBeInTheDocument()
    await waitFor(() => expect((a.prospects.load as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(calls))
  })
})
