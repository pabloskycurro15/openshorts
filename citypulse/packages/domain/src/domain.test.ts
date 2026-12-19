import { describe, expect, it } from 'vitest';
import {
  Attributed, Claim, City, IndicatorObservation, Opportunity, Provenance, SEED_CITIES,
  canActivateConnector, categorize, effectiveSyncFrequency, runScoreMethod, sectorFromOsmTags,
  type ScoreMethod,
} from './index.ts';
import { z } from 'zod';

const prov = {
  sourceId: 'ine.padron',
  retrievedAt: '2026-12-19T10:00:00+01:00',
  sourceUpdatedAt: null,
  originalId: null,
  ingestionRunId: null,
};

describe('procedencia', () => {
  it('exige los campos de procedencia', () => {
    expect(Provenance.safeParse(prov).success).toBe(true);
    const { sourceId: _omit, ...sinFuente } = prov;
    expect(Provenance.safeParse(sinFuente).success).toBe(false);
  });

  it('rechaza estimaciones sin método', () => {
    const A = Attributed(z.number());
    expect(A.safeParse({ value: 1, nature: 'fact', provenance: prov, method: null }).success).toBe(true);
    expect(A.safeParse({ value: 1, nature: 'estimate', provenance: prov, method: null }).success).toBe(false);
  });

  it('un hecho debe citar registros', () => {
    expect(Claim.safeParse({ text: 'x', nature: 'fact', refs: [] }).success).toBe(false);
    expect(Claim.safeParse({ text: 'x', nature: 'hypothesis', refs: [] }).success).toBe(true);
  });
});

describe('ciudades semilla', () => {
  it('son válidas y no contienen cifras de población', () => {
    for (const c of SEED_CITIES) {
      expect(City.parse(c)).toEqual(c);
      expect(Object.keys(c)).not.toContain('population');
    }
  });
});

describe('fuentes', () => {
  it('nunca sincroniza más a menudo que la publicación de la fuente', () => {
    expect(effectiveSyncFrequency({ updateFrequency: 'continuous' })).toBe('daily');
    expect(effectiveSyncFrequency({ updateFrequency: 'annual' })).toBe('annual');
    expect(effectiveSyncFrequency({ updateFrequency: 'monthly' })).toBe('monthly');
  });
  it('no activa conectores sin revisar condiciones de uso', () => {
    expect(canActivateConnector({ termsReviewed: false })).toBe(false);
  });
});

describe('taxonomía OSM', () => {
  it('clasifica etiquetas conocidas y deja el resto sin clasificar', () => {
    expect(sectorFromOsmTags({ amenity: 'restaurant' })).toBe('food_drink');
    expect(sectorFromOsmTags({ shop: 'bakery' })).toBe('retail_food');
    expect(sectorFromOsmTags({ shop: 'books' })).toBe('retail_other');
    expect(sectorFromOsmTags({ healthcare: 'physiotherapist' })).toBe('health');
    expect(sectorFromOsmTags({ highway: 'bus_stop' })).toBe('unclassified');
  });
});

describe('puntuación', () => {
  const method: ScoreMethod = {
    kind: 'demand',
    version: 'test-1',
    required: ['population'],
    optional: ['tourists'],
    compute: (i) => (i.population ?? 0) / 1000,
  };

  it('no calcula si falta una entrada obligatoria', () => {
    const s = runScoreMethod(method, [{ name: 'tourists', value: 5, ref: 'r1' }]);
    expect(s.status).toBe('insufficient_data');
    expect(s.value).toBeNull();
    expect(s.missingInputs).toEqual(['population']);
  });

  it('calcula, acota a 0–100 y declara entradas opcionales ausentes', () => {
    const s = runScoreMethod(method, [{ name: 'population', value: 250_000, ref: 'r2' }]);
    expect(s).toMatchObject({ status: 'computed', value: 100, missingInputs: ['tourists'] });
  });

  it('no categoriza el potencial sin evidencia suficiente', () => {
    const pot = runScoreMethod({ ...method, kind: 'potential' }, [{ name: 'population', value: 80_000, ref: 'r' }]);
    const evLow = runScoreMethod({ ...method, kind: 'evidence_quality' }, [{ name: 'population', value: 10_000, ref: 'r' }]);
    const evOk = runScoreMethod({ ...method, kind: 'evidence_quality' }, [{ name: 'population', value: 90_000, ref: 'r' }]);
    expect(categorize(pot, evLow)).toBe('insufficient_evidence');
    expect(categorize(pot, evOk)).toBe('high');
  });
});

describe('observaciones de indicadores', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    indicatorCode: 'population.total',
    cityId: 'nerja',
    periodStart: '2025-01-01',
    periodEnd: '2025-01-01',
    value: 1,
    nature: 'fact' as const,
    method: null,
    provenance: prov,
    supersedesId: null,
  };
  it('valida periodo y método', () => {
    expect(IndicatorObservation.safeParse(base).success).toBe(true);
    expect(IndicatorObservation.safeParse({ ...base, periodEnd: '2024-01-01' }).success).toBe(false);
    expect(IndicatorObservation.safeParse({ ...base, nature: 'estimate' }).success).toBe(false);
  });
});

describe('oportunidad', () => {
  it('exige el aviso de hipótesis y evidencias', () => {
    const shape = Opportunity.safeParse({ disclaimer: 'guaranteed' });
    expect(shape.success).toBe(false);
  });
});
