import { describe, expect, it } from 'vitest';
import {
  COMPARATOR_METRICS, type ComparatorCity, compareCities, populationChange, sectorComparison,
} from './index.ts';

// Datos SINTÉTICOS con la forma de `city_comparison()`; no son cifras reales.
const obs = (id: string, code: string, value: number, periodEnd = '2026-12-01', sourceId = 'junta.rta') =>
  ({ id, code, value, nature: 'fact' as const, method: null, periodStart: periodEnd, periodEnd, sourceId });
const pop = (id: string, year: number, value: number) =>
  ({ id, periodStart: `${year}-01-01`, periodEnd: `${year}-01-01`, value, nature: 'fact' as const, sourceId: 'ine.padron' });

const full: ComparatorCity = {
  id: 'a', name: 'A',
  area: { km2: 50, runId: 'run-b' },
  latest: [
    obs('p26', 'population.total', 20000, '2026-01-01', 'ine.padron'),
    obs('pl', 'accommodation.registered_places', 10000),
    obs('vp', 'accommodation.vut_places', 4000),
    obs('vu', 'accommodation.vut_units', 900),
    obs('re', 'accommodation.registered_establishments', 50),
    obs('osm', 'business.osm_pois_total', 400, '2026-12-01', 'osm.geofabrik'),
    obs('inc', 'economy.household_income_mean', 30000, '2024-12-31', 'ine.adrh'),
    obs('par', 'employment.registered_unemployed', 1000, '2026-11-30', 'sepe.paro'),
  ],
  population: [pop('p16', 2016, 16000), pop('p21', 2021, 19000), pop('p26', 2026, 20000)],
  establishments: [{ sourceId: 'osm.geofabrik', runId: 'run-o', total: 400, sectors: { health: 10, food_drink: 0 } }],
  coverage: { official: 100, matched: 50, rtaRunId: 'run-r', osmRunId: 'run-o' },
};
const empty: ComparatorCity = { id: 'b', name: 'B', area: null, latest: [], population: [], establishments: [], coverage: null };

const byId = (rows: ReturnType<typeof compareCities>, id: string) => rows.find((r) => r.metric.id === id)!;

describe('comparador v1', () => {
  const rows = compareCities([full, empty]);

  it('valores observados: hecho con la referencia a su observación', () => {
    expect(byId(rows, 'population').values.a).toEqual({ status: 'ok', value: 20000, nature: 'fact', refs: ['indicator_observations:p26'], formula: null, date: '2026-01-01' });
  });

  it('derivados de la misma fuente y fecha son hechos; los que mezclan fuentes, estimaciones', () => {
    const share = byId(rows, 'vut_share').values.a!;
    expect(share).toMatchObject({ status: 'ok', value: 40, nature: 'fact', refs: ['indicator_observations:vp', 'indicator_observations:pl'] });
    const ppt = byId(rows, 'places_per_1000').values.a!;
    expect(ppt).toMatchObject({ status: 'ok', value: 500, nature: 'estimate' });
    expect(byId(rows, 'density').values.a).toMatchObject({ status: 'ok', value: 400, nature: 'estimate', refs: ['indicator_observations:p26', 'ingestion_runs:run-b'] });
    expect(byId(rows, 'area').values.a).toMatchObject({ nature: 'estimate', value: 50 });
  });

  it('variación de población con la misma fuente exactamente N años antes', () => {
    expect(byId(rows, 'population_change_5y').values.a).toMatchObject({ value: (1000 / 19000) * 100, nature: 'fact', refs: ['indicator_observations:p26', 'indicator_observations:p21'] });
    expect(byId(rows, 'population_change_10y').values.a).toMatchObject({ value: 25 });
    expect(populationChange({ ...full, population: [pop('x', 2026, 1), pop('y', 2020, 1)] }, 5)).toEqual({ status: 'missing', missing: ['population.total 2021'] });
  });

  it('renta y paro: hechos con su fecha; parados por 1.000 es estimación (no es tasa de paro)', () => {
    expect(byId(rows, 'household_income').values.a).toMatchObject({ status: 'ok', value: 30000, nature: 'fact', date: '2024-12-31' });
    expect(byId(rows, 'unemployed_per_1000').values.a).toMatchObject({ status: 'ok', value: 50, nature: 'estimate', date: '2026-11-30' });
    // Sin punto turístico de la EOH: falta el dato, no es cero.
    expect(byId(rows, 'hotel_overnight_stays').values.a).toEqual({ status: 'missing', missing: ['tourism.hotel_overnight_stays'] });
  });

  it('cobertura y densidad ajustada de OSM son estimaciones con todas sus referencias', () => {
    expect(byId(rows, 'osm_coverage').values.a).toMatchObject({ value: 50, nature: 'estimate', refs: ['ingestion_runs:run-r', 'ingestion_runs:run-o'] });
    // 400 / 0,5 / 20 = 40
    expect(byId(rows, 'osm_per_1000_adjusted').values.a).toMatchObject({ value: 40, nature: 'estimate' });
  });

  it('sin datos ⇒ missing con lo que falta, nunca cero', () => {
    for (const r of rows) expect(r.values.b!.status, r.metric.id).toBe('missing');
    expect(byId(rows, 'density').values.b).toEqual({ status: 'missing', missing: ['population.total', 'límite municipal'] });
    expect(byId(rows, 'osm_per_1000_adjusted').values.b).toEqual({ status: 'missing', missing: ['business.osm_pois_total', 'population.total', 'cobertura OSM'] });
  });

  it('sectores: recuento en OSM (hecho, 0 si OSM existe) y ajustado; sin OSM ⇒ missing', () => {
    const s = sectorComparison([full, empty]);
    expect(s.find((r) => r.sector === 'accommodation')).toBeUndefined();
    const health = s.find((r) => r.sector === 'health')!;
    expect(health.values.a!.count).toMatchObject({ status: 'ok', value: 10, nature: 'fact', refs: ['ingestion_runs:run-o'] });
    expect(health.values.a!.adjusted).toMatchObject({ status: 'ok', value: 1, nature: 'estimate' });
    expect(s.find((r) => r.sector === 'sport')!.values.a!.count).toMatchObject({ status: 'ok', value: 0 });
    expect(health.values.b!.count).toEqual({ status: 'missing', missing: ['osm.geofabrik'] });
  });

  it('cada métrica tiene etiqueta, unidad y descripción; ids únicos', () => {
    expect(new Set(COMPARATOR_METRICS.map((m) => m.id)).size).toBe(COMPARATOR_METRICS.length);
    for (const m of COMPARATOR_METRICS) expect(m.label && m.unit && m.description).toBeTruthy();
  });
});
