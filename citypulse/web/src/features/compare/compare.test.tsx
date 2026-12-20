import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CityComparison } from '../../data/comparator'
import { project } from './mapProjection'
import { ComparePage } from './ComparePage'
import { resolveRef } from './resolveRef'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Datos de PRUEBA con la forma de `city_comparison()`; no son cifras reales.
const square = (x: number) => ({ type: 'MultiPolygon' as const, coordinates: [[[[x, 36.7], [x + 0.1, 36.7], [x + 0.1, 36.8], [x, 36.8], [x, 36.7]]]] })
const obs = (id: string, code: string, value: number, sourceId = 'junta.rta', periodEnd = '2026-12-01') =>
  ({ id, code, value, nature: 'fact', method: null, periodStart: periodEnd, periodEnd, sourceId, retrievedAt: '2026-12-02T00:00:00Z' })
const pop = (id: string, y: number, v: number) => ({ id, periodStart: `${y}-01-01`, periodEnd: `${y}-01-01`, value: v, nature: 'fact', sourceId: 'ine.padron' })
const data = CityComparison.parse({
  generatedAt: '2026-12-20T12:00:00Z',
  definitions: [
    { code: 'population.total', name: 'Población empadronada', unit: 'personas', topic: 'population', description: 'x', hasData: true },
    { code: 'accommodation.registered_places', name: 'Plazas registradas', unit: 'plazas', topic: 'accommodation', description: 'x', hasData: true },
    { code: 'employment.registered_unemployed', name: 'Paro registrado', unit: 'personas', topic: 'employment', description: 'x', hasData: false },
  ],
  sources: [
    { id: 'ine.padron', name: 'INE Padrón', publisher: 'INE', homepage: 'https://www.ine.es', license: 'CC BY 4.0', attribution: 'Fuente: INE' },
    { id: 'osm.geofabrik', name: 'OpenStreetMap', publisher: 'OSM', homepage: 'https://www.openstreetmap.org', license: 'ODbL', attribution: '© OSM' },
  ],
  runs: [{ id: 'run-b', sourceId: 'osm.geofabrik', cityId: 'nerja', startedAt: null, finishedAt: '2026-12-20T10:00:00Z', dataAt: '2026-12-19T00:00:00Z' }],
  cities: [
    { id: 'nerja', name: 'Nerja', ineCode: '29075', area: { km2: 80, runId: 'run-b' }, boundary: square(-3.9),
      latest: [obs('n26', 'population.total', 12345, 'ine.padron', '2026-01-01'), obs('npl', 'accommodation.registered_places', 5000)],
      population: [pop('n21', 2021, 11000), pop('n26', 2026, 12345)], establishments: [{ sourceId: 'osm.geofabrik', runId: 'run-b', total: 3, sectors: { health: 3 } }], coverage: null },
    { id: 'torrox', name: 'Torrox', ineCode: '29091', area: null, boundary: null, latest: [], population: [], establishments: [], coverage: null },
    { id: 'frigiliana', name: 'Frigiliana', ineCode: '29053', area: null, boundary: null, latest: [], population: [], establishments: [], coverage: null },
  ],
})
const load = () => Promise.resolve({ state: 'ready' as const, data })

describe('ComparePage', () => {
  it('tabla con valores, «sin datos» y la lista de indicadores sin fuente', async () => {
    render(<ComparePage load={load} />)
    expect(await screen.findByRole('button', { name: /Nerja, Población empadronada: 12\.345 \(Hecho\)/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Torrox, Población empadronada: sin datos/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nerja, Densidad de población: 154 \(Estimación\)/ })).toBeInTheDocument()
    expect(screen.getByText(/Sin fuente conectada todavía.*Paro registrado/)).toBeInTheDocument()
  })

  it('cada valor abre su observación con fuente y licencia; los derivados muestran la fórmula', async () => {
    render(<ComparePage load={load} />)
    fireEvent.click(await screen.findByRole('button', { name: /Nerja, Población empadronada: 12\.345/ }))
    let sheet = screen.getByRole('complementary', { name: 'Procedencia del valor' })
    expect(within(sheet).getByText(/Población empadronada: 12\.345/)).toBeInTheDocument()
    expect(within(sheet).getByRole('link', { name: 'INE Padrón' })).toHaveAttribute('href', 'https://www.ine.es')
    expect(within(sheet).getByText(/Licencia CC BY 4\.0/)).toBeInTheDocument()
    expect(within(sheet).getByText('indicator_observations:n26')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Nerja, Variación de población en 5 años/ }))
    sheet = screen.getByRole('complementary', { name: 'Procedencia del valor' })
    expect(within(sheet).getByText('(P2026 − P2021) / P2021 × 100')).toBeInTheDocument()
    expect(within(sheet).getByText('Registros de origen (2)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Nerja, Superficie del término municipal/ }))
    sheet = screen.getByRole('complementary', { name: 'Procedencia del valor' })
    expect(within(sheet).getByText('Ejecución de ingesta')).toBeInTheDocument()
    expect(within(sheet).getByText(/datos a/)).toBeInTheDocument()
  })

  it('un valor que falta explica qué falta', async () => {
    render(<ComparePage load={load} />)
    fireEvent.click(await screen.findByRole('button', { name: /Torrox, Densidad de población: sin datos/ }))
    const sheet = screen.getByRole('complementary', { name: 'Procedencia del valor' })
    expect(within(sheet).getByText(/Falta: población empadronada \(INE\), límite municipal/)).toBeInTheDocument()
  })

  it('selección de municipios: mínimo dos', async () => {
    render(<ComparePage load={load} />)
    await screen.findByRole('button', { name: /Nerja, Población empadronada/ })
    const group = screen.getByRole('group', { name: 'Municipios comparados' })
    fireEvent.click(within(group).getByRole('button', { name: 'Frigiliana' }))
    expect(screen.queryByRole('button', { name: /Frigiliana, Población empadronada/ })).not.toBeInTheDocument()
    fireEvent.click(within(group).getByRole('button', { name: 'Torrox' })) // dejaría uno: se ignora
    expect(screen.getByRole('button', { name: /Torrox, Población empadronada/ })).toBeInTheDocument()
  })

  it('mapa: municipio rotulado con su valor, pulsable; sin límite se cita', async () => {
    render(<ComparePage load={load} />)
    const map = await screen.findByRole('group', { name: 'Mapa: Densidad de población' })
    fireEvent.click(within(map).getByRole('button', { name: 'Nerja: 154' }))
    expect(screen.getByRole('complementary', { name: 'Procedencia del valor' })).toBeInTheDocument()
    expect(screen.getByText(/Sin límite cargado: Torrox, Frigiliana/)).toBeInTheDocument()
  })
})

describe('utilidades', () => {
  it('resuelve referencias a observaciones y ejecuciones', () => {
    expect(resolveRef('indicator_observations:n21', data)).toMatchObject({ kind: 'observation', value: 11000, sourceId: 'ine.padron' })
    expect(resolveRef('ingestion_runs:run-b', data)).toMatchObject({ kind: 'run', sourceId: 'osm.geofabrik' })
    expect(resolveRef('ingestion_runs:nope', data)).toEqual({ kind: 'unknown', ref: 'ingestion_runs:nope' })
  })
  it('proyección: conserva la proporción y encaja en el ancho', () => {
    const p = project([square(-3.9)], 100, 0)!
    expect(p.width).toBe(100)
    // 0,1° de latitud frente a 0,1°·cos(36,75°) de longitud
    expect(p.height).toBeCloseTo(100 / Math.cos((36.75 * Math.PI) / 180), 0)
    expect(p.path(square(-3.9))).toMatch(/^M0\.0 /)
  })
})
