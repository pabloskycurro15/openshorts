// Datos de PRUEBA (sólo para tests). No se usan en la aplicación.
import type { DashboardSnapshot } from '../data/dashboard'

export const TEST_SNAPSHOT: DashboardSnapshot = {
  generatedAt: '2026-12-20T10:00:00.000Z',
  cities: [
    {
      id: 'nerja', name: 'Nerja', ineCode: '29075',
      indicators: [
        {
          code: 'population.total', name: 'Población empadronada', unit: 'personas', topic: 'population',
          value: 12345, nature: 'fact', method: null, periodStart: '2025-01-01', periodEnd: '2025-01-01',
          observationId: 'obs-1',
          provenance: { sourceId: 'test.src', sourceName: 'Fuente de prueba', attribution: 'x', retrievedAt: '2026-12-01T00:00:00Z', sourceUpdatedAt: null },
        },
        {
          code: 'employment.registered_unemployed', name: 'Paro registrado', unit: 'personas', topic: 'employment',
          value: 777, nature: 'estimate', method: 'Interpolación de prueba', periodStart: '2026-11-01', periodEnd: '2026-11-30',
          observationId: 'obs-2',
          provenance: { sourceId: 'test.src', sourceName: 'Fuente de prueba', attribution: 'x', retrievedAt: '2026-12-01T00:00:00Z', sourceUpdatedAt: '2026-12-02T00:00:00Z' },
        },
      ],
      establishments: [
        { sourceId: 'osm.overpass', sourceName: 'OSM prueba', total: 30, retrievedAt: '2026-12-01T00:00:00Z',
          bySector: [{ sector: 'food_drink', count: 20 }, { sector: 'health', count: 10 }] },
      ],
      opportunities: { open: 2, byCategory: { medium: 1, insufficient_evidence: 1 } },
    },
    { id: 'torrox', name: 'Torrox', ineCode: '29091', indicators: [], establishments: [], opportunities: { open: 0, byCategory: {} } },
  ],
  series: [
    { cityId: 'nerja', indicatorCode: 'population.total', points: [
      { periodEnd: '2024-01-01', value: 12000, nature: 'fact', sourceId: 'test.src' },
      { periodEnd: '2025-01-01', value: 12345, nature: 'fact', sourceId: 'test.src' },
    ] },
  ],
  sources: [
    { id: 'a', name: 'Fuente sin revisar', updateFrequency: 'annual', enabled: false, termsReviewed: false, lastRun: null },
    { id: 'b', name: 'Fuente con error', updateFrequency: 'monthly', enabled: true, termsReviewed: true,
      lastRun: { status: 'failed', startedAt: null, finishedAt: '2026-12-19T00:00:00Z', error: 'timeout', recordsSeen: 0 } },
  ],
  activity: [{ kind: 'ingestion', id: 'r1', at: '2026-12-20T09:00:00Z', status: 'failed', title: 'Fuente con error', detail: 'timeout' }],
  unreadNotifications: 3,
}
