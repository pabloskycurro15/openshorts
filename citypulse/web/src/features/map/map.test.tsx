import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EstablishmentDetail, type EstablishmentFeature, MapFeatures } from '../../data/geo'
import { DetailSheet } from './DetailSheet'
import { filterFeatures, sectorCounts } from './filters'
import { MapPage } from './MapPage'

// Nunca se llama a Supabase real desde los tests.
vi.mock('../../lib/supabase', () => ({ supabase: null }))

// MapLibre necesita WebGL (no existe en jsdom): se sustituye por una lista de puntos clicables.
vi.mock('./MapView', () => ({
  default: ({ points, onSelect }: { points: EstablishmentFeature[]; onSelect: (id: string) => void }) => (
    <ul aria-label="puntos">{points.map((p) => <li key={p.properties.id}><button type="button" onClick={() => onSelect(p.properties.id)}>{p.properties.name ?? p.properties.id}</button></li>)}</ul>
  ),
}))

const feat = (id: string, sourceId: string, sector: string, missing = false, name: string | null = id): EstablishmentFeature => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [-3.87, 36.75] },
  properties: { id, name, sector, sourceId, status: sourceId === 'junta.rta' ? 'active' : 'unknown', missing },
})

// Datos de PRUEBA (nombres ficticios), no establecimientos reales.
const FEATURES = [
  feat('a', 'junta.rta', 'accommodation', false, 'Hotel de prueba'),
  feat('b', 'junta.rta', 'food_drink'),
  feat('c', 'osm.overpass', 'food_drink'),
  feat('d', 'osm.overpass', 'retail_other', true),
]

const DATA = MapFeatures.parse({
  cityId: 'nerja', name: 'Nerja', bbox: [-3.95, 36.72, -3.78, 36.82], boundary: null,
  establishments: { type: 'FeatureCollection', features: FEATURES },
  sources: [
    { id: 'junta.rta', name: 'Registro de prueba', attribution: 'Fuente: prueba', license: 'CC BY 4.0', retrievedAt: '2026-12-20T11:25:00Z', count: 2 },
    { id: 'osm.overpass', name: 'OSM de prueba', attribution: '© prueba', license: 'ODbL 1.0', retrievedAt: '2026-12-19T03:00:00Z', count: '2' },
  ],
})

describe('filtros del mapa', () => {
  const all = { sources: new Set(['junta.rta', 'osm.overpass']), sectors: new Set<string>(), showMissing: false }

  it('oculta por defecto los desaparecidos de la fuente', () => {
    expect(filterFeatures(FEATURES, all).map((f) => f.properties.id)).toEqual(['a', 'b', 'c'])
    expect(filterFeatures(FEATURES, { ...all, showMissing: true })).toHaveLength(4)
  })

  it('filtra por fuente y sector', () => {
    expect(filterFeatures(FEATURES, { ...all, sources: new Set(['osm.overpass']) }).map((f) => f.properties.id)).toEqual(['c'])
    expect(filterFeatures(FEATURES, { ...all, sectors: new Set(['food_drink']) }).map((f) => f.properties.id)).toEqual(['b', 'c'])
  })

  it('cuenta sectores respetando fuente y desaparecidos', () => {
    expect(sectorCounts(FEATURES, all)).toEqual([{ sector: 'food_drink', count: 2 }, { sector: 'accommodation', count: 1 }])
  })
})

describe('MapPage', () => {
  it('sin Supabase no dibuja puntos de ejemplo', async () => {
    render(<MapPage fetcher={async () => ({ state: 'unconfigured' })} />)
    expect(await screen.findByText('Sin conexión a la base de datos')).toBeInTheDocument()
    expect(screen.queryByLabelText('puntos')).not.toBeInTheDocument()
  })

  it('muestra fuentes con atribución, filtra y cambia de ciudad', async () => {
    const fetcher = vi.fn(async (cityId: string) => ({ state: 'ready' as const, data: { ...DATA, cityId, name: cityId } }))
    render(<MapPage fetcher={fetcher} />)
    expect(await screen.findByText(/^3 de 4 puntos visibles · límite municipal aún no cargado/)).toBeInTheDocument()
    expect(screen.getByText(/Registro de prueba: obtenido .* Fuente: prueba · CC BY 4.0/)).toBeInTheDocument()
    expect(screen.getByText(/viviendas de uso turístico no se dibujan/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /OSM de prueba/ }))
    expect(screen.getByText(/^2 de 4 puntos visibles/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Desaparecidos de la fuente · 1/ }))
    fireEvent.click(screen.getByRole('button', { name: /OSM de prueba/ }))
    expect(screen.getByText(/^4 de 4 puntos visibles/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Torrox/ }))
    await waitFor(() => expect(fetcher).toHaveBeenLastCalledWith('torrox'))
  })

  it('error: muestra el motivo y permite reintentar', async () => {
    const fetcher = vi.fn(async () => ({ state: 'error' as const, message: 'permiso denegado' }))
    render(<MapPage fetcher={fetcher} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('permiso denegado')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  })
})

describe('DetailSheet', () => {
  const detail = EstablishmentDetail.parse({
    id: 'a', name: 'Hotel de prueba', sector: 'accommodation', status: 'active', cityId: 'nerja', lon: -3.87, lat: 36.75,
    attributes: { object_type: 'Establecimiento Hotelero', places: 40, category: null }, originalId: 'rta/1',
    firstSeenAt: '2026-12-20T11:25:00Z', lastSeenAt: '2026-12-20T11:30:00Z', missingSince: '2026-12-21T00:00:00Z', versions: 1,
    provenance: { sourceId: 'junta.rta', sourceName: 'Registro de prueba', attribution: 'Fuente: prueba', license: 'CC BY 4.0',
      homepage: 'https://example.org', retrievedAt: '2026-12-20T11:25:00Z', sourceUpdatedAt: '2026-12-20T04:09:05Z', ingestionRunId: 'r1' },
  })

  it('ficha con atributos, aviso de desaparecido y procedencia completa', async () => {
    const onClose = vi.fn()
    render(<DetailSheet id="a" onClose={onClose} fetcher={async () => ({ state: 'ready', data: detail })} />)
    expect(await screen.findByRole('heading', { name: 'Hotel de prueba' })).toBeInTheDocument()
    expect(screen.getByText('Plazas declaradas').nextSibling).toHaveTextContent('40')
    expect(screen.queryByText('Categoría')).not.toBeInTheDocument() // atributos vacíos no se muestran
    expect(screen.getByText(/Registro ≠ actividad efectiva/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Ya no aparece en la fuente/)
    const prov = screen.getByRole('region', { name: 'Procedencia' })
    expect(prov).toHaveTextContent('Registro de prueba · licencia CC BY 4.0')
    expect(prov).toHaveTextContent('rta/1')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar ficha' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('abre la ficha al pulsar un punto', async () => {
    render(<MapPage fetcher={async () => ({ state: 'ready', data: DATA })} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Hotel de prueba' }))
    expect(await screen.findByRole('complementary', { name: 'Ficha del establecimiento' })).toBeInTheDocument()
  })
})
