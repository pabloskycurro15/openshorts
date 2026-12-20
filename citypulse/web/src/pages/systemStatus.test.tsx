import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EXPECTED_SCHEMA_VERSION, type SystemStatusResult } from '../data/systemStatus'
import { SystemStatus } from './SystemStatus'

const ready = (schemaVersion = EXPECTED_SCHEMA_VERSION): SystemStatusResult => ({
  state: 'ready', latencyMs: 42,
  data: {
    isAdmin: true, serverTime: '2026-12-21T00:00:00Z', postgres: '17.6', postgis: '3.3.7', schemaVersion,
    counts: { cities: 2, sources: 9, sourcesEnabled: 0, establishments: 0, indicatorObservations: 0, opportunities: 0 },
    lastIngestionAt: null,
  },
})

describe('página de estado', () => {
  it('muestra la comprobación real de la base de datos', async () => {
    render(<SystemStatus load={async () => ready()} />)
    expect(await screen.findByText(/PostgreSQL 17\.6 · PostGIS 3\.3\.7 · 42 ms/)).toBeInTheDocument()
    expect(screen.getByText(/2 ciudades · 9 fuentes \(0 activas\)/)).toBeInTheDocument()
  })
  it('detecta migraciones pendientes', async () => {
    render(<SystemStatus load={async () => ready('20261219000000')} />)
    expect(await screen.findByText(/el frontend espera/)).toBeInTheDocument()
  })
  it('informa de errores de conexión', async () => {
    render(<SystemStatus load={async () => ({ state: 'error', message: 'Failed to fetch' })} />)
    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument()
  })
})
