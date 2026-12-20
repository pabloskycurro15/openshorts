import { describe, expect, it } from 'vitest';
// Generado con scripts/osm-extract.sh a partir de fixtures/osm-extract-synthetic.osm (datos SINTÉTICOS).
import extract from './fixtures/osm-extract-synthetic.json' with { type: 'json' };
import {
  assertOsmExtract, osmOriginalId, parseOsmExtractBoundary, parseOsmExtractPois, representativePoint, runIngestion,
  type IngestDeps,
} from './index.ts';

const NERJA = { id: 'nerja', name: 'Nerja', ineCode: '29075', province: 'Málaga', osmRelationId: 345092 };
const TORROX = { ...NERJA, id: 'torrox', name: 'Torrox', osmRelationId: 347400 };
const clone = () => structuredClone(extract) as Record<string, unknown> & { pois: Array<Record<string, unknown>> };

describe('Extracto de Geofabrik (osmium)', () => {
  it('traduce los identificadores de osmium a los de OSM', () => {
    expect(osmOriginalId('n10')).toBe('node/10');
    expect(osmOriginalId('w200')).toBe('way/200');
    expect(osmOriginalId('a400')).toBe('way/200');
    expect(osmOriginalId('a690185')).toBe('relation/345092');
    expect(osmOriginalId('x1')).toBeNull();
    expect(osmOriginalId(undefined)).toBeNull();
  });

  it('clasifica, descarta lo no reconocido, usa el área de las vías cerradas y no guarda contactos', () => {
    const { records, stats } = parseOsmExtractPois(assertOsmExtract(extract, NERJA));
    expect(records.map((r) => [r.originalId, r.sector, r.name])).toEqual([
      ['node/10', 'food_drink', 'Prueba Restaurante'],
      ['way/200', 'retail_food', 'Prueba Super'],
    ]);
    expect(stats).toMatchObject({ features: 4, records: 2, notMatched: 1 }); // el banco
    const superm = records[1]!;
    expect(superm.lon).toBeCloseTo(-3.8695, 6); // centroide del edificio, no un vértice de la línea
    expect(superm.lat).toBeCloseTo(36.7605, 6);
    expect(superm.status).toBe('unknown');
    // Aunque el cliente los enviara, el conector no conserva contactos
    const p = clone();
    p.pois[0]!.properties = {
      amenity: 'restaurant', phone: '1', 'contact:email': 'x', email: 'y', 'emergency:phone': '2', 'phone:mobile': '3',
      'contact:instagram': 'z', operator: 'Persona', owner: 'Persona', website: 'https://ejemplo.invalid', 'operator:type': 'private',
    };
    expect(parseOsmExtractPois(assertOsmExtract(p, NERJA)).records[0]!.attributes)
      .toEqual({ amenity: 'restaurant', website: 'https://ejemplo.invalid', 'operator:type': 'private' });
  });

  it('convierte el límite (relación) en anillos para PostGIS', () => {
    const b = parseOsmExtractBoundary(assertOsmExtract(extract, NERJA));
    expect(b.type).toBe('MultiLineString');
    expect(b.coordinates).toHaveLength(1);
    expect(b.coordinates[0]).toHaveLength(5);
    const p = clone(); (p.boundary as { id: string }).id = 'a400';
    expect(() => parseOsmExtractBoundary(assertOsmExtract(p, NERJA))).toThrow(/no es la relación/);
  });

  it('rechaza envíos de otra ciudad, de otro formato o desmesurados', () => {
    expect(() => assertOsmExtract(extract, TORROX)).toThrow(/relación 345092/);
    expect(() => assertOsmExtract({ ...clone(), format: 'otro' }, NERJA)).toThrow(/Formato/);
    expect(() => assertOsmExtract({ ...clone(), extractedAt: 'ayer' }, NERJA)).toThrow(/extractedAt/);
    expect(() => assertOsmExtract({ ...clone(), pois: Array.from({ length: 50_001 }, () => ({})) }, NERJA)).toThrow(/máximo/);
  });

  it('punto representativo de cada geometría', () => {
    expect(representativePoint({ type: 'Point', coordinates: [1, 2] })).toEqual([1, 2]);
    expect(representativePoint({ type: 'LineString', coordinates: [[0, 0], [1, 1], [2, 2]] })).toEqual([1, 1]);
    expect(representativePoint({ type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] })).toEqual([1, 1]);
    expect(representativePoint({ type: 'GeometryCollection', coordinates: [] })).toBeNull();
    expect(representativePoint(null)).toBeNull();
  });
});

describe('runIngestion con datos enviados (osm.geofabrik)', () => {
  function deps() {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const d: IngestDeps = {
      userAgent: 'test', now: () => new Date('2026-12-21T03:20:00Z'),
      async fetchJson() { throw new Error('no debe descargar nada'); },
      async saveSnapshot(_p, data) { return { sha256: 'x', bytes: data.length }; },
      async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
        calls.push({ fn, args });
        if (fn === 'ingest_begin') return 'run-9' as T;
        if (fn === 'ingest_establishments') return { received: (args.p_records as unknown[]).length, inserted: 2, changed: 0, outOfBounds: 0 } as T;
        if (fn === 'ingest_mark_missing') return 0 as T;
        if (fn === 'ingest_observations') return { inserted: 1, revised: 0, unchanged: 0 } as T;
        return { changed: true } as T;
      },
    };
    return { d, calls };
  }

  it('carga límite, establecimientos, desaparecidos y recuento sin hacer peticiones', async () => {
    const { d, calls } = deps();
    const s = await runIngestion('osm.geofabrik', NERJA, d, 'push', extract);
    expect(s.status).toBe('succeeded');
    expect(calls.map((c) => c.fn)).toEqual([
      'ingest_begin', 'ingest_raw_snapshot', 'ingest_city_boundary', 'ingest_establishments', 'ingest_mark_missing', 'ingest_observations', 'ingest_finish',
    ]);
    expect(calls[0]!.args.p_params).toMatchObject({ trigger: 'push' });
    expect(calls[5]!.args.p_records).toEqual([expect.objectContaining({ indicatorCode: 'business.osm_pois_total', value: 2, periodEnd: '2026-12-21' })]);
  });

  it('un extracto vacío falla sin marcar todo como desaparecido', async () => {
    const { d, calls } = deps();
    const s = await runIngestion('osm.geofabrik', NERJA, d, 'push', { ...clone(), pois: [] });
    expect(s.status).toBe('failed');
    expect(calls.map((c) => c.fn)).not.toContain('ingest_mark_missing');
  });

  it('un envío de otra ciudad queda registrado como fallido', async () => {
    const { d } = deps();
    const s = await runIngestion('osm.geofabrik', TORROX, d, 'push', extract);
    expect(s).toMatchObject({ status: 'failed', error: expect.stringMatching(/relación 345092/) });
  });

  it('fuentes con y sin datos enviados no se confunden', async () => {
    const { d } = deps();
    await expect(runIngestion('osm.geofabrik', NERJA, d, 'cron')).rejects.toThrow(/necesita los datos/);
    await expect(runIngestion('ine.padron', NERJA, d, 'push', {})).rejects.toThrow(/no admite datos/);
  });
});
