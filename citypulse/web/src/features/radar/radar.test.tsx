import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OpportunityDetail, RadarOverview } from '../../data/radar'
import { filterOpportunities } from './filter'
import { type RadarApi, RadarPage } from './RadarPage'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Datos de PRUEBA con la forma real de `radar_overview()` / `opportunity_detail()`; no son cifras reales.
const score = (value: number | null, status: 'computed' | 'insufficient_data' = 'computed', missing: string[] = []) =>
  ({ status, value, methodVersion: 'test-v1', inputs: value === null ? [] : [{ name: 'population', value: 1000, ref: 'x' }], missingInputs: missing })
const opp = (id: string, over: Record<string, unknown> = {}) => ({
  id, ruleKey: `R1:${id}`, cityId: 'nerja', sector: 'health', type: 'service_gap', name: `Oportunidad ${id}`,
  category: 'insufficient_evidence', status: 'open', analyzedAt: '2026-12-20T12:00:00Z', lastDetectedAt: '2026-12-20T12:00:00Z', staleSince: null,
  scores: { demand: score(60), competition: score(20), potential: score(70), evidenceQuality: score(20) }, ...over,
})
const overview = (opportunities = [opp('a'), opp('b', { cityId: 'torrox', category: 'medium', scores: { potential: score(80) } }), opp('c', { staleSince: '2026-12-21T00:00:00Z' })]) => RadarOverview.parse({
  generatedAt: '2026-12-20T12:00:00Z',
  cities: [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }],
  lastRun: { id: 'r', trigger: 'cron', status: 'succeeded', rulesetVersion: 'radar-rules-v1', startedAt: '2026-12-20T11:00:00Z', finishedAt: '2026-12-20T11:00:01Z', error: null,
    stats: { evaluated: 22, candidates: 3, skipped: [{ cityId: 'nerja', sector: 'leisure_culture', reason: 'Muestra demasiado pequeña' }] } },
  opportunities,
})
const detail = OpportunityDetail.parse({
  ...opp('a'), description: 'Descripción de prueba', cityName: 'Nerja', zoneId: null,
  detectedNeed: { text: 'Necesidad de prueba', nature: 'hypothesis', refs: [] },
  evidence: [{ text: 'Hecho de prueba', nature: 'fact', refs: ['r1'] }], dataUsed: ['r1', 'derived:x'],
  advantages: [], risks: [{ text: 'Riesgo de prueba', nature: 'hypothesis', refs: [] }],
  barriers: [{ text: 'Barrera de prueba', nature: 'hypothesis', refs: [] }], recommendations: [{ text: 'Recomendación de prueba', nature: 'hypothesis', refs: [] }],
  scores: { demand: score(60), competition: score(20), potential: score(70), evidenceQuality: score(null, 'insufficient_data', ['oldest_input_age_days']) },
  versions: 0, competitorCount: 1, competitors: [{ id: 'e1', name: 'Centro de prueba', sector: 'health', sourceId: 'osm.geofabrik', missing: false, lon: -3.8, lat: 36.7 }],
  sources: [{ kind: 'observation', ref: 'r1', indicator: 'Población empadronada', unit: 'personas', value: 12345, periodStart: '2026-01-01', periodEnd: '2026-01-01',
    nature: 'fact', source: 'Fuente de prueba', attribution: 'Atribución de prueba', license: 'CC BY 4.0', retrievedAt: '2026-12-20T00:00:00Z' }],
})

const api = (over: Partial<RadarApi> = {}): RadarApi => ({
  load: vi.fn(async () => ({ state: 'ready' as const, data: overview() })),
  detail: vi.fn(async () => ({ state: 'ready' as const, data: detail })),
  runNow: vi.fn(async () => ({ ok: true as const, detail: '22 combinaciones evaluadas · 3 oportunidades · 0 nuevas' })),
  setStatus: vi.fn(async () => null),
  ...over,
})

describe('filterOpportunities', () => {
  it('filtra por ciudad, categoría, estado y vigencia; ordena por potencial', () => {
    const all = overview().opportunities
    const base = { city: null, categories: new Set<string>(), status: 'open' as const, showStale: false }
    expect(filterOpportunities(all, base).map((o) => o.id)).toEqual(['b', 'a'])
    expect(filterOpportunities(all, { ...base, showStale: true }).map((o) => o.id)).toEqual(['b', 'a', 'c'])
    expect(filterOpportunities(all, { ...base, city: 'nerja' }).map((o) => o.id)).toEqual(['a'])
    expect(filterOpportunities(all, { ...base, categories: new Set(['medium']) }).map((o) => o.id)).toEqual(['b'])
    expect(filterOpportunities(all, { ...base, status: 'dismissed' })).toEqual([])
  })
})

describe('RadarPage', () => {
  it('lista con puntuaciones, aviso de hipótesis y último cálculo; «sin datos» en lugar de ceros', async () => {
    render(<RadarPage api={api()} />)
    expect(await screen.findByText('Oportunidad a')).toBeInTheDocument()
    expect(screen.getByText(/no probabilidades/)).toBeInTheDocument()
    expect(screen.getByText(/22 combinaciones municipio–sector evaluadas · 3 oportunidades/)).toBeInTheDocument()
    expect(screen.getByText(/1 sin evaluar por falta de datos/)).toBeInTheDocument()
    expect(screen.queryByText('Oportunidad c')).not.toBeInTheDocument() // ya no detectada: oculta por defecto
    const b = screen.getByText('Oportunidad b').closest('button') as HTMLElement
    expect(within(b).getAllByText('sin datos')).toHaveLength(3)
    expect(within(b).getByRole('meter', { name: 'Potencial' })).toHaveAttribute('aria-valuenow', '80')
    fireEvent.click(screen.getByRole('button', { name: 'Ya no detectadas' }))
    expect(screen.getByText('Oportunidad c')).toBeInTheDocument()
  })

  it('ficha con los 13 campos, fuentes resueltas, puntuación no calculable explicada y cambio de estado', async () => {
    const a = api()
    render(<RadarPage api={a} />)
    fireEvent.click((await screen.findByText('Oportunidad a')).closest('button')!)
    const sheet = await screen.findByRole('complementary', { name: 'Ficha de la oportunidad' })
    await within(sheet).findByText('Descripción de prueba')
    const fields = ['Nombre', 'Descripción', 'Ciudad', 'Zona', 'Necesidad detectada', 'Evidencias', 'Datos utilizados', 'Competidores en la zona · 1',
      'Ventajas', 'Riesgos', 'Barreras de entrada', 'Recomendaciones', 'Fecha de análisis']
    for (const f of fields) expect(within(sheet).getByRole('region', { name: f })).toBeInTheDocument()
    expect(within(sheet).getByText(/Población empadronada: 12\.345 personas/)).toBeInTheDocument()
    expect(within(sheet).getByText(/1 valores derivados/)).toBeInTheDocument()
    expect(within(sheet).getByText('Centro de prueba')).toBeInTheDocument()
    expect(within(sheet).getByText(/No calculable: falta Antigüedad del dato más viejo/)).toBeInTheDocument()
    expect(within(sheet).getByText('Ninguna ventaja respaldada por los datos disponibles.')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Descartada' }))
    await waitFor(() => expect(a.setStatus).toHaveBeenCalledWith('a', 'dismissed'))
    await waitFor(() => expect(a.load).toHaveBeenCalledTimes(2))
  })

  it('recalcular: llama a la función y muestra el resultado; lista vacía explicada', async () => {
    const a = api({ load: vi.fn(async () => ({ state: 'ready' as const, data: overview([]) })) })
    render(<RadarPage api={a} />)
    expect(await screen.findByText('Ninguna oportunidad detectada')).toBeInTheDocument()
    expect(screen.getByText(/no significa que no haya oportunidades/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Recalcular ahora' }))
    expect(await screen.findByText(/Radar recalculado: 22 combinaciones evaluadas/)).toBeInTheDocument()
    expect(a.runNow).toHaveBeenCalledTimes(1)
  })
})
