import { describe, expect, it } from 'vitest';
import { Opportunity } from './opportunity.ts';
import {
  adjustedDensity, COMPETITION_V1, DEMAND_V1, EVIDENCE_QUALITY_V1, generateRadar, POTENTIAL_V1,
  type RadarCityContext, type RadarContext, RADAR_SECTORS,
} from './radar.ts';
import { runScoreMethod, type ScoreInput } from './scoring.ts';

// Datos SINTÉTICOS de prueba: no son cifras reales de ningún municipio.
const inp = (name: string, value: number): ScoreInput => ({ name, value, ref: `test:${name}` });
const NOW = new Date('2026-12-20T12:00:00Z');
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function city(id: string, over: Partial<RadarCityContext> = {}, health = 20, food = 100): RadarCityContext {
  return {
    id, name: id.toUpperCase(),
    population: { value: 20_000, ref: `indicator_observations:${id}-pop`, sourceId: 'ine.padron', date: '2026-01-01' },
    populationPast: { value: 19_000, ref: `indicator_observations:${id}-pop21`, sourceId: 'ine.padron', date: '2021-01-01' },
    touristPlaces: { value: 10_000, ref: `indicator_observations:${id}-places`, sourceId: 'junta.rta', date: '2026-12-20' },
    osm: {
      ref: `ingestion_runs:${id}-osm`, sourceId: 'osm.geofabrik', date: '2026-12-07',
      sectors: { health: { count: health, ids: Array.from({ length: health }, (_, i) => uuid(i + 1)) }, food_drink: { count: food, ids: [] } },
    },
    coverage: { ratio: 0.5, official: 60, matched: 30, ref: `ingestion_runs:${id}-rta`, sourceId: 'junta.rta', date: '2026-12-20' },
    ...over,
  };
}

describe('métodos de puntuación v1', () => {
  it('demanda: escala logarítmica; sin población → insufficient_data', () => {
    expect(runScoreMethod(DEMAND_V1, [inp('population', 10_000)])).toMatchObject({ status: 'computed', value: 50 });
    expect(runScoreMethod(DEMAND_V1, [inp('population', 90_000), inp('tourist_places', 10_000)])).toMatchObject({ value: 100 });
    expect(runScoreMethod(DEMAND_V1, [inp('population', 800)])).toMatchObject({ value: 0 });
    const s = runScoreMethod(DEMAND_V1, [inp('tourist_places', 5000)]);
    expect(s).toMatchObject({ status: 'insufficient_data', value: null, missingInputs: ['population'] });
    expect(runScoreMethod(DEMAND_V1, [inp('population', 10_000)]).missingInputs).toEqual(['tourist_places']);
  });

  it('competencia: 50 = mediana de referencia; sin cobertura o sin referencia no se calcula', () => {
    const base = [inp('osm_count', 20), inp('demand_base', 20_000), inp('coverage_ratio', 0.5)];
    const m = adjustedDensity(20, 0.5, 20_000); // 2 por 1.000
    expect(m).toBe(2);
    expect(runScoreMethod(COMPETITION_V1, [...base, inp('peer_median_density', 2)])).toMatchObject({ value: 50 });
    expect(runScoreMethod(COMPETITION_V1, [...base, inp('peer_median_density', 4)])).toMatchObject({ value: 25 });
    expect(runScoreMethod(COMPETITION_V1, [...base, inp('peer_median_density', 0.5)])).toMatchObject({ value: 100 });
    expect(runScoreMethod(COMPETITION_V1, [inp('osm_count', 0), inp('demand_base', 1), inp('coverage_ratio', 1), inp('peer_median_density', 0)])).toMatchObject({ value: 50 });
    expect(runScoreMethod(COMPETITION_V1, [inp('osm_count', 20), inp('demand_base', 20_000), inp('peer_median_density', 2)]))
      .toMatchObject({ status: 'insufficient_data', missingInputs: ['coverage_ratio'] });
    expect(runScoreMethod(COMPETITION_V1, base)).toMatchObject({ status: 'insufficient_data', missingInputs: ['peer_median_density'] });
  });

  it('potencial: media de demanda y hueco de competencia; necesita ambas', () => {
    expect(runScoreMethod(POTENTIAL_V1, [inp('demand', 80), inp('competition', 20)])).toMatchObject({ value: 80 });
    expect(runScoreMethod(POTENTIAL_V1, [inp('demand', 80)])).toMatchObject({ status: 'insufficient_data', missingInputs: ['competition'] });
  });

  it('calidad de evidencia: componentes acotados; sin entradas obligatorias no se calcula', () => {
    const full = runScoreMethod(EVIDENCE_QUALITY_V1, [inp('independent_sources', 3), inp('oldest_input_age_days', 30),
      inp('coverage_ratio', 0.95), inp('coverage_sample', 80), inp('peer_count', 6)]);
    expect(full).toMatchObject({ value: 100 });
    // (30 fuentes + 0 frescura (≥ 3 años) + 0 cobertura) × 3/3 referencias
    const old = runScoreMethod(EVIDENCE_QUALITY_V1, [inp('independent_sources', 3), inp('oldest_input_age_days', 2000), inp('peer_count', 3)]);
    expect(old).toMatchObject({ value: 30, missingInputs: ['coverage_ratio', 'coverage_sample'] });
    // Una sola referencia divide por 3: nunca llega al umbral de categoría (40)
    const onePeer = runScoreMethod(EVIDENCE_QUALITY_V1, [inp('independent_sources', 3), inp('oldest_input_age_days', 0),
      inp('coverage_ratio', 1), inp('coverage_sample', 100), inp('peer_count', 1)]);
    expect(onePeer).toMatchObject({ value: 33 });
    // Reglas no comparativas: sin peer_count no se penaliza
    expect(runScoreMethod(EVIDENCE_QUALITY_V1, [inp('independent_sources', 3), inp('oldest_input_age_days', 0)])).toMatchObject({ value: 60 });
    expect(runScoreMethod(EVIDENCE_QUALITY_V1, [inp('independent_sources', 3)])).toMatchObject({ status: 'insufficient_data', missingInputs: ['oldest_input_age_days'] });
  });
});

describe('generateRadar (regla R1)', () => {
  const ctx = (a: Partial<RadarCityContext> = {}, aHealth = 8): RadarContext => ({ cities: [city('a', a, aHealth), city('b', {}, 20)] });

  it('detecta la carencia relativa y produce una ficha válida con los 13 campos', () => {
    const r = generateRadar(ctx(), NOW);
    expect(r.candidates.map((c) => c.ruleKey)).toEqual(['R1:a:health']);
    const c = r.candidates[0]!;
    expect(Opportunity.omit({ id: true }).safeParse(Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'ruleKey'))).success).toBe(true);
    expect(c.scores.competition).toMatchObject({ status: 'computed', value: 20 }); // 8 frente a 20 → 40 % de la mediana
    expect(c.scores.demand).toMatchObject({ value: 65 }); // 20.000 residentes (salud: sin plazas turísticas)
    expect(c.scores.potential).toMatchObject({ value: 73 });
    expect(c.competitors).toHaveLength(8);
    expect(c.zoneId).toBeNull();
    expect(c.detectedNeed.nature).toBe('hypothesis');
    expect(c.evidence.filter((e) => e.nature === 'fact').every((e) => e.refs.length > 0)).toBe(true);
    expect(c.recommendations.every((e) => e.nature === 'hypothesis')).toBe(true);
    expect(c.risks.some((e) => /sólo 1 municipio/.test(e.text))).toBe(true);
    expect(c.advantages.some((e) => /creció un 5,3 %/.test(e.text))).toBe(true);
    expect(c.disclaimer).toBe('hypothesis_for_study');
    expect(r.evaluated).toContainEqual({ cityId: 'b', sector: 'health' });
  });

  it('con un solo municipio de referencia: potencial calculado pero «evidencia insuficiente»', () => {
    const c = generateRadar(ctx(), NOW).candidates[0]!;
    // (30 + 30 × (1 − 263/1005) + 40 × 0,5/0,9) × 1/3 = 24,8
    expect(c.scores.evidenceQuality).toMatchObject({ status: 'computed', value: 25 });
    expect(c.category).toBe('insufficient_evidence');
    const three = generateRadar({ cities: [city('a', {}, 8), city('b', {}, 20), city('c', {}, 20), city('d', {}, 20)] }, NOW);
    const a = three.candidates.find((x) => x.ruleKey === 'R1:a:health')!;
    expect(a.scores.evidenceQuality).toMatchObject({ value: 74 });
    expect(a.category).toBe('high');
  });

  it('sin cobertura conocida no evalúa (ausencia de datos ≠ ausencia de negocios)', () => {
    const r = generateRadar(ctx({ coverage: null }, 0), NOW);
    expect(r.candidates.filter((c) => c.cityId === 'a')).toEqual([]);
    expect(r.evaluated.filter((e) => e.cityId === 'a')).toEqual([]);
    expect(r.skipped).toContainEqual({ cityId: 'a', sector: 'health', reason: expect.stringMatching(/Cobertura OSM desconocida/) });
  });

  it('sin referencia, sin población o con muestra pequeña: no hay candidato', () => {
    expect(generateRadar({ cities: [city('a', {}, 1)] }, NOW).skipped[0]?.reason).toMatch(/Sin municipios de referencia/);
    expect(generateRadar(ctx({ population: null }), NOW).skipped.some((s) => s.cityId === 'a' && /población/.test(s.reason))).toBe(true);
    const small = generateRadar({ cities: [city('a', {}, 1), city('b', {}, 4)] }, NOW);
    expect(small.skipped).toContainEqual({ cityId: 'a', sector: 'health', reason: expect.stringMatching(/Muestra demasiado pequeña/) });
  });

  it('sectores turísticos suman las plazas; cero elementos se marca como posible laguna', () => {
    const r = generateRadar({ cities: [city('a', {}, 20, 0), city('b', {}, 20, 100)] }, NOW);
    const food = r.candidates.find((c) => c.ruleKey === 'R1:a:food_drink')!;
    expect(food.scores.demand.inputs.map((i) => i.name)).toEqual(['population', 'tourist_places']);
    expect(food.risks.some((e) => /laguna de datos/.test(e.text))).toBe(true);
    expect(food.risks.some((e) => /estacionalidad/.test(e.text))).toBe(true);
  });

  it('determinista e independiente del orden de los municipios', () => {
    const a = generateRadar(ctx(), NOW);
    const b = generateRadar({ cities: [...ctx().cities].reverse() }, NOW);
    expect(JSON.stringify(a.candidates)).toBe(JSON.stringify(b.candidates));
    expect(RADAR_SECTORS).not.toContain('accommodation');
  });
});
