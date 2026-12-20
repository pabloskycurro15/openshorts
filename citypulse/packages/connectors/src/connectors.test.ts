import { describe, expect, it } from 'vitest';
import { OSM_TAG_FILTERS } from '@citypulse/domain';
import ineData from './fixtures/ine-2882-extract.json' with { type: 'json' };
import ineTables from './fixtures/ine-tables-extract.json' with { type: 'json' };
import {
  buildBoundaryQuery, buildPoiQuery, findProvinceTable, overpassAreaId, parseBoundary, parseIneTimestamp,
  parsePadron, parsePois, parseRta, parseRtaUpdated, planOverpass, planRta, rtaMunicipality, rtaTreatment,
} from './index.ts';

const NERJA = { id: 'nerja', name: 'Nerja', ineCode: '29075', province: 'Málaga', osmRelationId: 345092 };

describe('Overpass', () => {
  it('construye la consulta por área administrativa con los filtros de la taxonomía', () => {
    expect(overpassAreaId(345092)).toBe(3600345092);
    const q = buildPoiQuery(NERJA);
    expect(q).toContain('area(id:3600345092)->.a;');
    expect(q).toContain('nwr(area.a)["shop"];');
    expect(q).toContain('out center tags;');
    // No se piden elementos que no son establecimientos
    expect(q).not.toMatch(/\batm\b|viewpoint|bench/);
    expect(OSM_TAG_FILTERS.find((f) => f.key === 'office')?.values).toBe('*');
    expect(buildBoundaryQuery(NERJA)).toContain('relation(345092);');
  });

  it('exige un User-Agent ASCII (con acentos Overpass responde 406)', () => {
    expect(() => planOverpass(NERJA, 'CityPulse (análisis)')).toThrow(/ASCII/);
    const [b] = planOverpass(NERJA, 'CityPulse/1.0 (private analysis tool)');
    expect(b!.headers).toMatchObject({ 'User-Agent': 'CityPulse/1.0 (private analysis tool)', Accept: 'application/json' });
  });

  it('normaliza POIs: centro de vías, sector, sin contactos personales, sin duplicados', () => {
    // Datos sintéticos de prueba con la forma de la respuesta de Overpass.
    const res = {
      osm3s: { timestamp_osm_base: '2026-12-20T10:00:00Z' },
      elements: [
        { type: 'node', id: 1, lat: 36.75, lon: -3.87, tags: { amenity: 'restaurant', name: ' Prueba ', phone: '+34 600', 'contact:email': 'a@b.c', 'addr:street': 'Calle X' } },
        { type: 'way', id: 2, center: { lat: 36.76, lon: -3.88 }, tags: { shop: 'supermarket' } },
        { type: 'node', id: 1, lat: 36.75, lon: -3.87, tags: { amenity: 'restaurant' } },
        { type: 'relation', id: 3, tags: { shop: 'bakery' } },
      ],
    };
    const { records, stats, sourceUpdatedAt } = parsePois(res);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ originalId: 'node/1', name: 'Prueba', sector: 'food_drink', status: 'unknown', lon: -3.87, lat: 36.75 });
    expect(records[0]!.attributes).toEqual({ amenity: 'restaurant', name: ' Prueba ', 'addr:street': 'Calle X' });
    expect(records[1]).toMatchObject({ originalId: 'way/2', name: null, sector: 'retail_food' });
    expect(stats.withoutCoords).toBe(1);
    expect(sourceUpdatedAt).toBe('2026-12-20T10:00:00Z');
  });

  it('rechaza resultados cortados por tiempo (evita marcar negocios como desaparecidos)', () => {
    expect(() => parsePois({ elements: [], remark: 'runtime error: Query timed out in "query" at line 3' })).toThrow(/incompleto/);
    expect(() => parsePois({ foo: 1 })).toThrow();
  });

  it('extrae las líneas del límite municipal', () => {
    const res = { elements: [{ type: 'relation', id: 345092, members: [
      { type: 'way', ref: 1, role: 'outer', geometry: [{ lat: 36.7, lon: -3.9 }, { lat: 36.8, lon: -3.9 }] },
      { type: 'node', ref: 9, role: 'admin_centre' },
    ] }] };
    expect(parseBoundary(res, 345092)).toEqual({ type: 'MultiLineString', coordinates: [[[-3.9, 36.7], [-3.9, 36.8]]] });
    expect(() => parseBoundary(res, 1)).toThrow();
  });
});

describe('INE Padrón', () => {
  it('localiza la tabla provincial y su fecha de actualización', () => {
    const t = findProvinceTable(ineTables, 'Málaga');
    expect(t.id).toBe(2882);
    expect(t.updatedAt).toBe('2026-12-04T10:00:00.000Z');
    expect(() => findProvinceTable(ineTables, 'Granada')).toThrow(/0/);
  });

  it('interpreta las fechas del INE (CET/CEST y epoch)', () => {
    expect(parseIneTimestamp('Mon Jul 01 09:00:00 CEST 2024')).toBe('2024-07-01T07:00:00.000Z');
    expect(parseIneTimestamp(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(parseIneTimestamp('basura')).toBeNull();
  });

  it('elige la serie por código INE (no por nombre) y devuelve hechos por año', () => {
    // Extracto REAL de la tabla 2882 (datos públicos del INE).
    const obs = parsePadron(ineData, NERJA, '2026-12-04T10:00:00.000Z');
    expect(obs.map((o) => o.periodStart)).toEqual(['2025-01-01', '2026-01-01']);
    expect(obs[1]).toEqual({
      indicatorCode: 'population.total', periodStart: '2026-01-01', periodEnd: '2026-01-01', value: 21693,
      nature: 'fact', originalId: 'DPOP13687:2026', sourceUpdatedAt: '2026-12-04T10:00:00.000Z',
    });
    expect(parsePadron(ineData, { ineCode: '29091' }, null).at(-1)?.value).toBe(22523);
    expect(() => parsePadron(ineData, { ineCode: '99999' }, null)).toThrow(/hay 0/);
  });
});

describe('OpenRTA', () => {
  it('pide el municipio normalizado y sin límite de 1000 registros', () => {
    expect(rtaMunicipality({ name: 'Torrox' })).toBe('TORROX');
    const [, search] = planRta({ name: 'Nerja' });
    expect(search!.url).toContain('municipality=NERJA');
    expect(search!.url).toContain('size=10000'); // la API rechaza tamaños mayores (HTTP 400)
  });

  it('clasifica tipos: viviendas sólo agregadas, guías excluidos, desconocidos prudentes', () => {
    expect(rtaTreatment('Vivienda de uso turístico')).toEqual({ kind: 'aggregate', accommodation: true, vut: true });
    expect(rtaTreatment('Casa rural').kind).toBe('aggregate');
    expect(rtaTreatment('Guía de turismo').kind).toBe('exclude');
    expect(rtaTreatment('Establecimiento Hotelero')).toMatchObject({ kind: 'point', sector: 'accommodation' });
    expect(rtaTreatment('Tipo nuevo').kind).toBe('aggregate');
  });

  // Filas SINTÉTICAS con la forma de la API (no se guardan datos reales del registro: contienen datos personales).
  const rows = [
    { id: 1, objects_type_id: 'Establecimiento Hotelero', name: 'HOTEL PRUEBA', group: 'Hotel', categories: '3 Estrellas', modalities: 'Playa', municipalities: 'NERJA', coord_x: '421812.7', coord_y: '4066983.3', srid: '25830', tot_gen_places: 40, tot_gen_ua: 20, holder: 'PERSONA', email: 'x@y.z', identification_doc_num: '000' },
    { id: 2, objects_type_id: 'Vivienda de uso turístico', name: 'CASA DE PEPE', municipalities: 'NERJA', coord_x: '1', coord_y: '2', srid: '25830', tot_gen_places: 4, holder: 'PEPE' },
    { id: 3, objects_type_id: 'Vivienda de uso turístico', municipalities: 'NERJA', tot_gen_places: null },
    { id: 4, objects_type_id: 'Guía de turismo', name: 'NOMBRE PERSONA', municipalities: 'NERJA' },
    { id: 5, objects_type_id: 'Apartamento turístico', name: 'APTOS SIN COORDS', municipalities: 'NERJA', tot_gen_places: 10 },
    { id: 6, objects_type_id: 'Agencia de viajes', name: 'AGENCIA', municipalities: 'NERJA', coord_x: '421000', coord_y: '4066000', srid: '25830' },
    { id: 7, objects_type_id: 'Establecimiento Hotelero', municipalities: 'FRIGILIANA', tot_gen_places: 99 },
  ];

  it('agrega viviendas, publica puntos sólo de negocios y no guarda datos personales', () => {
    const p = parseRta({ hits: 7, total_hits: 7, results: rows }, { name: 'Nerja' }, '2026-12-20', '2026-12-20T04:09:05.000Z');
    expect(p.establishments.map((e) => e.originalId)).toEqual(['rta/1', 'rta/6']);
    expect(p.establishments[0]).toMatchObject({ sector: 'accommodation', status: 'active', x: 421812.7, y: 4066983.3, srid: 25830 });
    const serialized = JSON.stringify([p.establishments, p.minimized]);
    for (const pii of ['PERSONA', 'PEPE', 'CASA DE PEPE', 'x@y.z', 'identification_doc_num', 'holder']) expect(serialized).not.toContain(pii);
    const v = Object.fromEntries(p.observations.map((o) => [o.indicatorCode, o.value]));
    expect(v).toEqual({
      'accommodation.registered_places': 54, // 40 + 4 + 10 (la vivienda sin plazas no suma)
      'accommodation.vut_units': 2,
      'accommodation.vut_places': 4,
      'accommodation.registered_establishments': 2, // hotel + apartamentos (aunque sin coordenadas)
    });
    expect(p.observations[0]).toMatchObject({ periodStart: '2026-12-20', nature: 'fact', originalId: 'openrta:accommodation.registered_places:NERJA:2026-12-20' });
    expect(p.stats).toMatchObject({ excluded: 1, otherMunicipality: 1, withoutCoords: 1, placesMissing: 1 });
  });

  it('rechaza listados truncados', () => {
    expect(() => parseRta({ hits: 1000, total_hits: 4633, results: rows }, { name: 'Nerja' }, '2026-12-20', null)).toThrow(/incompleto/);
    expect(parseRtaUpdated({ date: '2026-12-20T04:09:05.000Z' })).toBe('2026-12-20T04:09:05.000Z');
    expect(parseRtaUpdated({})).toBeNull();
  });
});
