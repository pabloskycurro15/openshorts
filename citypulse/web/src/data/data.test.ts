import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { TEST_SNAPSHOT } from '../test/fixtures'
import { mergeSeries, topSectors } from '../charts/transform'
import { fetchDashboard, type SourceStatus } from './dashboard'
import { sourceHealth } from './sourceHealth'

const client = (data: unknown, error: { message: string } | null = null) =>
  ({ rpc: async () => ({ data, error }) }) as unknown as SupabaseClient

describe('fetchDashboard', () => {
  it('sin cliente → unconfigured (nunca datos simulados)', async () => {
    expect(await fetchDashboard(null)).toEqual({ state: 'unconfigured' })
  })
  it('propaga errores de la RPC', async () => {
    expect(await fetchDashboard(client(null, { message: 'permiso denegado' }))).toEqual({ state: 'error', message: 'permiso denegado' })
  })
  it('rechaza un payload que no cumple el contrato', async () => {
    const bad = structuredClone(TEST_SNAPSHOT) as unknown as { cities: { indicators: { nature: string }[] }[] }
    bad.cities[0]!.indicators[0]!.nature = 'guess'
    expect((await fetchDashboard(client(bad))).state).toBe('error')
  })
  it('acepta un payload válido', async () => {
    const r = await fetchDashboard(client(TEST_SNAPSHOT))
    expect(r.state).toBe('ready')
  })
})

describe('sourceHealth', () => {
  const now = new Date('2026-12-20T00:00:00Z')
  const base: SourceStatus = { id: 'x', name: 'x', updateFrequency: 'monthly', enabled: true, termsReviewed: true, lastRun: null }
  const run = (status: 'succeeded' | 'failed' | 'partial', finishedAt: string) =>
    ({ status, startedAt: null, finishedAt, error: null, recordsSeen: 1 })

  it('condiciones sin revisar no es un error', () => {
    expect(sourceHealth({ ...base, termsReviewed: false, enabled: false }, now).health).toBe('idle')
  })
  it('activada sin ejecuciones → atención', () => {
    expect(sourceHealth(base, now).health).toBe('warning')
  })
  it('fallo → crítico', () => {
    expect(sourceHealth({ ...base, lastRun: run('failed', '2026-12-19T00:00:00Z') }, now).health).toBe('critical')
  })
  it('respeta la frecuencia real: anual hace 6 meses está al día, mensual hace 60 días no', () => {
    expect(sourceHealth({ ...base, updateFrequency: 'annual', lastRun: run('succeeded', '2026-06-20T00:00:00Z') }, now).health).toBe('good')
    expect(sourceHealth({ ...base, lastRun: run('succeeded', '2026-10-21T00:00:00Z') }, now).label).toBe('Desactualizada')
  })
  it('irregular nunca se marca como desactualizada', () => {
    expect(sourceHealth({ ...base, updateFrequency: 'irregular', lastRun: run('succeeded', '2020-01-01T00:00:00Z') }, now).health).toBe('good')
  })
})

describe('transformaciones de gráficos', () => {
  it('agrupa a partir de la 7.ª categoría en "Resto"', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ sector: `s${i}`, count: 10 - i }))
    const out = topSectors(many)
    expect(out).toHaveLength(8)
    expect(out.at(-1)).toEqual({ label: 'Resto', count: 3 + 2 + 1 })
  })
  it('une series de ciudades por periodo, ordenadas', () => {
    const rows = mergeSeries([
      { cityId: 'nerja', indicatorCode: 'p', points: [{ periodEnd: '2025-01-01', value: 2, nature: 'fact', sourceId: 's' }] },
      { cityId: 'torrox', indicatorCode: 'p', points: [
        { periodEnd: '2024-01-01', value: 1, nature: 'estimate', sourceId: 's' },
        { periodEnd: '2025-01-01', value: 3, nature: 'fact', sourceId: 's' },
      ] },
    ])
    expect(rows.map((r) => r.periodEnd)).toEqual(['2024-01-01', '2025-01-01'])
    expect(rows[1]).toMatchObject({ nerja: 2, torrox: 3 })
    expect(rows[0]).toMatchObject({ torrox: 1, torrox__nature: 'estimate' })
    expect(rows[0]!.nerja).toBeUndefined()
  })
})
