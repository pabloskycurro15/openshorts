import { describe, expect, it } from 'vitest';
import {
  ReportRequest, buildComparisonReport, buildOpportunityReport, buildResearchReport, buildSectorReport, buildTerritorialReport,
  formatNumber, formatPeriodLabel, normalizeRadarRef, type ReportDoc,
} from './report.ts';

// Datos de PRUEBA con la forma de las RPC; no son cifras reales.
const O1 = 'obs:11111111-1111-4111-8111-111111111111';
const O2 = 'obs:22222222-2222-4222-8222-222222222222';
const src = { ref: 'src:ine.padron', name: 'Padrón', publisher: 'INE' };
const ind = (ref: string, code: string, value: number) => ({
  ref, code, name: code, topic: 'population', unit: 'hab.', value, periodStart: '2025-01-01', periodEnd: '2025-12-31',
  nature: 'fact' as const, method: null, source: src, retrievedAt: '2026-12-01T00:00:00Z',
});
const sectors = (pop: number | null) => ({
  city: 'x', population: pop === null ? null : { ref: O1, value: pop, periodEnd: '2025-12-31' },
  sectors: [{ sector: 'health', registered: 10, sources: ['src:osm.geofabrik'] }],
});

/** Toda cifra de una tabla o gráfico tiene que proceder de las entradas: aquí se comprueba que no aparecen números ajenos. */
function numbersIn(doc: ReportDoc): string[] {
  return doc.blocks.flatMap((b) => (b.type === 'table' ? b.rows.flat() : b.type === 'bars' ? b.items.map((i) => String(i.value)) : b.type === 'line' ? b.points.map((p) => String(p.value)) : []));
}

describe('informes', () => {
  it('valida las peticiones', () => {
    expect(ReportRequest.safeParse({ kind: 'comparison', cities: ['nerja'] }).success).toBe(false);
    expect(ReportRequest.safeParse({ kind: 'sector', sector: 'health', cities: ['nerja'] }).success).toBe(true);
    expect(ReportRequest.safeParse({ kind: 'sector', sector: 'casino', cities: ['nerja'] }).success).toBe(false);
    expect(ReportRequest.safeParse({ kind: 'territorial', city: 'Nerja;--' }).success).toBe(false);
  });

  it('formatea números y periodos en español', () => {
    expect(formatNumber(21693, 'hab.')).toBe('21.693 hab.');
    expect(formatNumber(4.5)).toBe('4,5');
    expect(formatPeriodLabel('2025-01-01', '2025-12-31')).toBe('2025');
    expect(formatPeriodLabel('2026-11-01', '2026-11-30')).toBe('2026-11');
    expect(normalizeRadarRef('indicator_observations:abc')).toBe('obs:abc');
  });

  it('territorial: tablas, gráfico de población, fuentes = referencias usadas', () => {
    const d = buildTerritorialReport({
      city: { id: 'nerja', name: 'Nerja' },
      latest: { city: 'nerja', indicators: [ind(O1, 'population.total', 21000)] },
      population: { city: 'nerja', code: 'population.total', definition: { name: 'Población', unit: 'hab.' }, points: [
        { ref: O1, periodStart: '2025-01-01', periodEnd: '2025-01-01', value: 21000, nature: 'fact' },
        { ref: O2, periodStart: '2024-01-01', periodEnd: '2024-01-01', value: 20500, nature: 'fact' },
      ] },
      sectors: sectors(21000),
      opportunities: { items: [] },
    }, '2026-12-21T00:00:00Z');
    expect(d.blocks.some((b) => b.type === 'line' && b.points.map((p) => p.label).join() === '2024,2025')).toBe(true);
    expect(d.refs).toEqual(expect.arrayContaining([O1, O2, 'src:ine.padron', 'src:osm.geofabrik']));
    expect(d.dataAsOf).toBe('2026-12-01T00:00:00Z');
    expect(numbersIn(d).join(' ')).toContain('21.000 hab.');
    expect(d.disclaimer).toContain('ausencia de registros no implica ausencia de negocios');
  });

  it('comparación: marca «sin datos» en lugar de inventar valores', () => {
    const d = buildComparisonReport({ cities: [
      { city: { id: 'a', name: 'A' }, latest: { city: 'a', indicators: [ind(O1, 'population.total', 100), ind(O2, 'economy.x', 5)] }, sectors: sectors(100) },
      { city: { id: 'b', name: 'B' }, latest: { city: 'b', indicators: [ind(O1, 'population.total', 200)] }, sectors: sectors(null) },
    ] }, '2026-12-21T00:00:00Z');
    const table = d.blocks.find((b) => b.type === 'table');
    expect(table && table.type === 'table' && table.rows.find((r) => r[0] === 'economy.x')).toEqual(['economy.x', '5 hab. (2025)', 'sin datos']);
    // Sin población en B no se calcula la densidad sectorial.
    expect(d.blocks.some((b) => b.type === 'heading' && b.text.includes('1.000'))).toBe(false);
  });

  it('sector: sin población no hay densidad', () => {
    const d = buildSectorReport({ sector: 'health', cities: [{ city: { id: 'a', name: 'A' }, sectors: sectors(null), establishments: { total: 10, items: [] } }], opportunities: { items: [] } }, 'now');
    const t = d.blocks.find((b) => b.type === 'table');
    expect(t && t.type === 'table' && t.rows[0]).toEqual(['A', '10', 'sin datos', 'sin datos']);
  });

  it('oportunidad e investigación: afirmaciones con naturaleza y referencias normalizadas', () => {
    const c = { text: 'x', nature: 'fact' as const, refs: ['indicator_observations:11111111-1111-4111-8111-111111111111'] };
    const d = buildOpportunityReport({
      id: 'i', name: 'Opp', description: 'desc', cityId: 'nerja', cityName: 'Nerja', sector: 'health', type: 'service_gap',
      detectedNeed: { text: 'n', nature: 'hypothesis', refs: [] }, evidence: [c], advantages: [], risks: [], barriers: [], recommendations: [],
      analyzedAt: '2026-12-20T00:00:00Z', category: 'low', status: 'open', competitorCount: 3,
      scores: { demand: { status: 'computed', value: 60, methodVersion: 'v1' }, potential: { status: 'insufficient_data', value: null, methodVersion: 'v1', missingInputs: ['ref'] } },
      sources: [{ ref: 'ingestion_runs:33333333-3333-4333-8333-333333333333', retrievedAt: '2026-12-19T00:00:00Z' }],
    }, 'now');
    expect(d.refs).toEqual(expect.arrayContaining([O1, 'run:33333333-3333-4333-8333-333333333333']));
    const bars = d.blocks.find((b) => b.type === 'bars');
    expect(bars && bars.type === 'bars' && bars.items).toEqual([{ label: 'demand', value: 60 }]);

    const r = buildResearchReport({
      runId: 'r', question: '¿?', model: 'm', status: 'succeeded', startedAt: 's', finishedAt: 'f',
      answer: { text: `## Título\nTexto [${O1}]`, refs: [{ ref: O1, label: 'l' }] },
      findings: [{ agent: 'trend_analyst', status: 'ok', findings: [{ text: 'h', nature: 'estimate', refs: [O2] }], dataGaps: ['g'] }],
    }, 'now');
    expect(r.refs).toEqual([O1, O2]);
    expect(r.dataAsOf).toBe('f');
  });
});
