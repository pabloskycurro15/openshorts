import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DataCenter, OsmCoverage } from '../../data/geo'
import { type DataCenterApi, DataCenterPage } from './DataCenterPage'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Datos de PRUEBA con la forma real de `data_center()`; no son cifras reales.
const center = (rtaEnabled = true) => DataCenter.parse({
  generatedAt: '2026-12-20T12:00:00Z',
  cities: [{ id: 'nerja', name: 'Nerja', hasBoundary: false }, { id: 'torrox', name: 'Torrox', hasBoundary: false }],
  sources: [
    {
      id: 'junta.rta', name: 'Registro de prueba', publisher: 'Junta', kind: 'public_registry', homepage: null, license: 'CC BY 4.0',
      attribution: 'Fuente: prueba', updateFrequency: 'irregular', termsReviewed: true, termsNotes: 'Notas de prueba', enabled: rtaEnabled,
      schedules: [{ cityId: 'nerja', cron: '23 4 * * 2', description: 'Semanal', enabled: true }],
      establishments: 10, missing: '1', observations: 4,
      runs: [
        { id: 'r2', cityId: 'nerja', status: 'succeeded', startedAt: null, finishedAt: null, recordsSeen: 10, recordsInserted: 0, recordsUpdated: 0, error: null,
          stats: { totals: { establishments: { inserted: 0, changed: 0 }, observations: { inserted: 0, revised: 0, unchanged: 4 }, missing: 0 } }, createdAt: '2026-12-20T11:40:00Z' },
        { id: 'r1', cityId: 'nerja', status: 'failed', startedAt: null, finishedAt: null, recordsSeen: 0, recordsInserted: 0, recordsUpdated: 0,
          error: 'HTTP 400 en prueba', stats: null, createdAt: '2026-12-20T11:19:00Z' },
      ],
    },
    {
      id: 'osm.geofabrik', name: 'OSM extracto de prueba', publisher: 'OSM', kind: 'open_data', homepage: null, license: 'ODbL 1.0',
      attribution: '© prueba', updateFrequency: 'weekly', termsReviewed: true, termsNotes: null, enabled: true,
      schedules: [{ cityId: 'torrox', cron: '37 2 * * 1', description: 'Semanal', enabled: true, runner: 'github_actions' }],
      establishments: 0, missing: 0, observations: 0, runs: [],
    },
    {
      id: 'sepe.paro', name: 'Paro de prueba', publisher: 'SEPE', kind: 'official_statistics', homepage: null, license: null,
      attribution: 'Fuente: SEPE', updateFrequency: 'monthly', termsReviewed: false, termsNotes: null, enabled: false,
      schedules: [], establishments: 0, missing: 0, observations: 0, runs: [],
    },
  ],
})

const emptyCoverage = OsmCoverage.parse({ cityId: 'nerja', osmRetrievedAt: null, sectors: [],
  reference: { sector: 'accommodation', sourceId: 'junta.rta', official: 40, matched: 0, method: 'Método de prueba' } })
const coverage = OsmCoverage.parse({ cityId: 'nerja', osmRetrievedAt: '2026-12-20T03:00:00Z',
  sectors: [{ sector: 'food_drink', osm: 50, withName: 45, withOpeningHours: 10, withWebsite: '5' }],
  reference: { sector: 'accommodation', sourceId: 'junta.rta', official: 40, matched: 30, method: 'Método de prueba' } })

const api = (over: Partial<DataCenterApi> = {}): DataCenterApi => ({
  load: vi.fn(async () => ({ state: 'ready' as const, data: center() })),
  coverage: vi.fn(async () => ({ state: 'ready' as const, data: emptyCoverage })),
  runNow: vi.fn(async () => ({ ok: true as const, status: 'succeeded', detail: '' })),
  setSource: vi.fn(async () => null),
  setSchedule: vi.fn(async () => null),
  ...over,
})

const card = (name: string) => screen.getByText(name).closest('section') as HTMLElement

describe('DataCenterPage', () => {
  it('fuentes con condiciones, recuentos e historial legible', async () => {
    render(<DataCenterPage api={api()} />)
    await screen.findByText('Registro de prueba')
    const rta = card('Registro de prueba')
    expect(within(rta).getByText('Nerja · correcta')).toBeInTheDocument()
    expect(within(rta).getByText(/obs\.: 0 nuevas, 0 revisadas, 4 sin cambios/)).toBeInTheDocument()
    expect(within(rta).getByText('HTTP 400 en prueba')).toBeInTheDocument()
    const sepe = card('Paro de prueba')
    expect(within(sepe).getByText(/sin revisar: no se puede activar/)).toBeInTheDocument()
    expect(within(sepe).getByRole('switch')).toBeDisabled()
    expect(within(sepe).getByText('Conector no implementado todavía.')).toBeInTheDocument()
  })

  it('cobertura OSM vacía: explica que falta la fuente, no los negocios', async () => {
    render(<DataCenterPage api={api()} />)
    expect(await screen.findByText('Sin datos de OpenStreetMap')).toBeInTheDocument()
    expect(screen.getByText(/No significa que no haya negocios/)).toBeInTheDocument()
    expect(screen.queryByText(/equivalente en OSM/)).not.toBeInTheDocument() // «0 de 40» engañaría
  })

  it('cobertura OSM con datos: completitud por sector y estimación marcada como tal', async () => {
    render(<DataCenterPage api={api({ coverage: vi.fn(async () => ({ state: 'ready' as const, data: coverage })) })} />)
    const row = (await screen.findByText('Restauración')).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('Restauración5090 %20 %10 %')
    expect(screen.getByText('Estimación')).toBeInTheDocument()
    expect(screen.getByText(/equivalente en OSM: 30 de 40/)).toHaveTextContent('(75 %)')
  })

  it('ejecutar ahora: llama a la función con fuente y ciudad y muestra el resultado', async () => {
    const a = api({ runNow: vi.fn(async () => ({ ok: false as const, message: 'Ya hay una ejecución en curso' })) })
    render(<DataCenterPage api={a} />)
    await screen.findByText('Registro de prueba')
    fireEvent.click(within(card('Registro de prueba')).getByRole('button', { name: 'Ejecutar ahora' }))
    expect(await screen.findByText('Nerja: Ya hay una ejecución en curso')).toBeInTheDocument()
    expect(a.runNow).toHaveBeenCalledWith('junta.rta', 'nerja')
    await waitFor(() => expect(a.load).toHaveBeenCalledTimes(2)) // recarga sin perder el mensaje
    expect(screen.getByText('Nerja: Ya hay una ejecución en curso')).toBeInTheDocument()
  })

  it('fuente enviada desde GitHub Actions: sin «Ejecutar ahora», con programación pausable', async () => {
    const a = api()
    render(<DataCenterPage api={a} />)
    await screen.findByText('OSM extracto de prueba')
    const osm = card('OSM extracto de prueba')
    expect(within(osm).queryByRole('button', { name: 'Ejecutar ahora' })).not.toBeInTheDocument()
    expect(within(osm).getByText('Se ejecuta desde GitHub Actions')).toBeInTheDocument()
    expect(within(card('Registro de prueba')).getByText('Semanal')).toBeInTheDocument() // runner por defecto: pg_cron
    fireEvent.click(within(osm).getByRole('switch', { name: 'Programada' }))
    await waitFor(() => expect(a.setSchedule).toHaveBeenCalledWith('osm.geofabrik', 'torrox', false))
  })

  it('no permite ejecutar una fuente inactiva; los interruptores guardan el cambio', async () => {
    const a = api({ load: vi.fn(async () => ({ state: 'ready' as const, data: center(false) })) })
    render(<DataCenterPage api={a} />)
    await screen.findByText('Registro de prueba')
    const rta = card('Registro de prueba')
    expect(within(rta).getByRole('button', { name: 'Ejecutar ahora' })).toBeDisabled()
    fireEvent.click(within(rta).getByRole('switch', { name: 'Inactiva' }))
    await waitFor(() => expect(a.setSource).toHaveBeenCalledWith('junta.rta', true))
    fireEvent.click(within(rta).getByRole('switch', { name: 'Programada' }))
    await waitFor(() => expect(a.setSchedule).toHaveBeenCalledWith('junta.rta', 'nerja', false))
  })
})
