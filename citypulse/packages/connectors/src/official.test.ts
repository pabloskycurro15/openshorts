import { describe, expect, it } from 'vitest';
import padronLatest from './fixtures/ine-2882-latest-extract.json' with { type: 'json' };
import ineTables from './fixtures/ine-tables-extract.json' with { type: 'json' };
import adrhSeries from './fixtures/ine-adrh-series-nerja-extract.json' with { type: 'json' };
import adrhData from './fixtures/ine-adrh-94942.json' with { type: 'json' };
import eohTables from './fixtures/ine-eoh-tables-extract.json' with { type: 'json' };
import eohLatest from './fixtures/ine-eoh-2078-latest-extract.json' with { type: 'json' };
import eot2765 from './fixtures/ine-eot2765-extract.json' with { type: 'json' };
import eot2766 from './fixtures/ine-eot2766-extract.json' with { type: 'json' };
import sepeFixture from './fixtures/sepe-paro-extract.json' with { type: 'json' };
import iecaTerritory from './fixtures/ieca-territorio-extract.json' with { type: 'json' };
import iecaYears from './fixtures/ieca-temporal-extract.json' with { type: 'json' };
import iecaLatest from './fixtures/ieca-289-nerja-latest.json' with { type: 'json' };
import ieca2024 from './fixtures/ieca-289-nerja-2024.json' with { type: 'json' };
import iecaEmpty from './fixtures/ieca-289-torrox-2026-empty.json' with { type: 'json' };
import {
  findAdrhSeries, findEohSeries, findEohTable, findMunicipalityValueId, parseAdrh, parseEoh, parseSepeParo,
  planAdrhSeriesSearch, planIneSeries, findIecaMunicipality, iecaYearIds, parseIecaEstablishments, planIecaEstablishments, planSepeParo, runIngestion, httpDateToIso, type IngestDeps, type PlannedRequest,
} from './index.ts';

const NERJA = { id: 'nerja', name: 'Nerja', ineCode: '29075', province: 'Málaga', osmRelationId: 345092 };
const TORROX = { id: 'torrox', name: 'Torrox', ineCode: '29091', province: 'Málaga', osmRelationId: 345185 };
const sepeCsv = sepeFixture.csv;

describe('INE: identificador del municipio', () => {
  it('se resuelve por CÓDIGO INE desde el Padrón', () => {
    expect(findMunicipalityValueId(padronLatest, '29075')).toBe(2828);
    expect(findMunicipalityValueId(padronLatest, '29091')).toBe(2629);
    expect(() => findMunicipalityValueId(padronLatest, '99999')).toThrow(/hay 0/);
  });
  it('rechaza códigos de serie raros (no se construyen URLs con texto arbitrario)', () => {
    expect(planIneSeries('d', 'ADRH94942', 5).url).toMatch(/DATOS_SERIE\/ADRH94942\?nult=5$/);
    expect(() => planIneSeries('d', '../x', 5)).toThrow();
    expect(() => planAdrhSeriesSearch(0)).toThrow();
  });
});

describe('INE ADRH (renta)', () => {
  it('elige la única serie municipal «Dato base · Renta neta media por hogar»', () => {
    expect(findAdrhSeries(adrhSeries, '29075')).toBe('ADRH94942');
    expect(() => findAdrhSeries(adrhSeries, '29091')).toThrow(/hay 0/);
  });
  it('una observación por año de renta, con el periodo del año completo', () => {
    const obs = parseAdrh(adrhData, 'ADRH94942', '2026-10-15T07:00:00.000Z');
    expect(obs[0]).toEqual({
      indicatorCode: 'economy.household_income_mean', periodStart: '2015-01-01', periodEnd: '2015-12-31', value: 19807,
      nature: 'fact', originalId: 'ADRH94942:2015', sourceUpdatedAt: '2026-10-15T07:00:00.000Z',
    });
    expect(obs.at(-1)).toMatchObject({ periodStart: '2024-01-01', value: 32434 });
    expect(() => parseAdrh(adrhData, 'ADRH1', null)).toThrow(/inesperada/);
  });
});

describe('INE EOH (pernoctaciones por punto turístico)', () => {
  it('usa la tabla histórica (la de inicio más antiguo)', () => {
    expect(findEohTable(eohTables).id).toBe(2078);
  });
  it('Nerja es punto turístico; Torrox no (null, sin estimar nada)', () => {
    expect(findEohSeries(eohLatest, 2828)).toEqual({ spain: 'EOT2765', abroad: 'EOT2766' });
    expect(findEohSeries(eohLatest, 2629)).toBeNull();
  });
  it('total mensual = residentes en España + extranjero del mismo mes', () => {
    const r = parseEoh(eot2765, eot2766, { spain: 'EOT2765', abroad: 'EOT2766' }, null);
    const oct = r.observations.find((o) => o.periodStart === '2026-10-01');
    expect(oct).toMatchObject({ periodEnd: '2026-10-31', value: 10580 + 76978, originalId: 'EOT2765+EOT2766:2026-10' });
    expect(r.observations.find((o) => o.periodStart === '2026-02-01')?.periodEnd).toBe('2026-02-28');
  });
  it('si falta una de las dos partes, ese mes no se guarda', () => {
    const cut = { ...eot2766, Data: eot2766.Data.slice(1) };
    const r = parseEoh(eot2765, cut, { spain: 'EOT2765', abroad: 'EOT2766' }, null);
    expect(r.incompleteMonths).toBe(1);
    expect(r.observations).toHaveLength(eot2765.Data.length - 1);
  });
});

describe('SEPE paro registrado', () => {
  it('lee por nombre de columna y filtra por código INE', () => {
    const r = parseSepeParo(sepeCsv, '29075', '2026-12-09T11:56:08.000Z');
    expect(r.observations[0]).toEqual({
      indicatorCode: 'employment.registered_unemployed', periodStart: '2026-01-01', periodEnd: '2026-01-31', value: 1210,
      nature: 'fact', originalId: 'sepe:paro:29075:202601', sourceUpdatedAt: '2026-12-09T11:56:08.000Z',
    });
    expect(r.rows.every((l) => l.includes(';29075;'))).toBe(true);
    expect(parseSepeParo(sepeCsv, '29091', null).observations[0]?.value).toBe(1201);
  });
  it('«<5» es secreto estadístico: no se guarda como número', () => {
    const csv = sepeCsv.replace(/(202601;[^\n]*;29075;Nerja;)1210;/, '$1<5;');
    const r = parseSepeParo(csv, '29075', null);
    expect(r.suppressed).toBe(1);
    expect(r.observations.some((o) => o.periodStart === '2026-01-01')).toBe(false);
  });
  it('un formato desconocido es un error, no una suposición', () => {
    expect(() => parseSepeParo('a;b;c\n1;2;3', '29075', null)).toThrow(/cabecera/);
    expect(() => parseSepeParo({}, '29075', null)).toThrow(/CSV/);
    expect(planSepeParo(2026)).toMatchObject({ responseType: 'text', charset: 'windows-1252' });
    expect(httpDateToIso('Wed, 09 Dec 2026 11:56:08 GMT')).toBe('2026-12-09T11:56:08.000Z');
  });
});

describe('IECA directorio de establecimientos', () => {
  it('municipio por código INE en la jerarquía territorial', () => {
    expect(findIecaMunicipality(iecaTerritory, '29075')).toBe(2986);
    expect(findIecaMunicipality(iecaTerritory, '29091')).toBe(3003);
    expect(() => findIecaMunicipality(iecaTerritory, '29')).toThrow(/hay 0/);
  });
  it('identificadores de años', () => {
    expect([...iecaYearIds(iecaYears, 2021, 2024)]).toEqual(expect.arrayContaining([[2021, 180175], [2024, 180232]]));
    expect(iecaYearIds(iecaYears, 2021, 2024).size).toBe(4);
  });
  it('total y sectores, que deben sumar el total', () => {
    const y = parseIecaEstablishments(iecaLatest, '29075')!;
    expect(y).toMatchObject({ year: 2025, total: 2603 });
    expect(y.sectors['Hostelería']).toBe(455);
    expect(parseIecaEstablishments(ieca2024, '29075')).toMatchObject({ year: 2024, total: 2511 });
    const broken = { data: iecaLatest.data.map((r) => r[0]!.des === 'Hostelería' ? [r[0], r[1], r[2], { val: '1.0', format: '1' }] : r) };
    expect(() => parseIecaEstablishments(broken, '29075')).toThrow(/no suman/);
  });
  it('año no publicado ⇒ null (no cero); fila de otro municipio ⇒ error', () => {
    expect(parseIecaEstablishments(iecaEmpty, '29091')).toBeNull();
    expect(() => parseIecaEstablishments(iecaLatest, '29091')).toThrow(/otro municipio/);
    expect(planIecaEstablishments(2986, 180232).url).toMatch(/consulta\/289\?D_TERRITORIO_0=2986&D_TEMPORAL_0=180232$/);
  });
});

function deps(responses: Record<string, unknown>, statuses: Record<string, number> = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const d: IngestDeps = {
    userAgent: 'test',
    now: () => new Date('2026-12-21T12:00:00Z'),
    async fetchJson(req: PlannedRequest) {
      if (statuses[req.key]) throw Object.assign(new Error(`HTTP ${statuses[req.key]}`), { status: statuses[req.key] });
      const json = responses[req.key];
      if (json === undefined) throw new Error(`HTTP 503 en ${req.url}`);
      return { json, bytes: new TextEncoder().encode(typeof json === 'string' ? json : JSON.stringify(json)), lastModified: null };
    },
    async saveSnapshot(_p, data) { return { sha256: 'x', bytes: data.length }; },
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (fn === 'ingest_begin') return 'run-1' as T;
      if (fn === 'ingest_observations') return { inserted: (args.p_records as unknown[]).length, revised: 0, unchanged: 0 } as T;
      return null as T;
    },
  };
  return { d, calls };
}

describe('runIngestion con las fuentes oficiales', () => {
  it('ADRH: de código INE a observaciones', async () => {
    const { d } = deps({ tables: ineTables, municipality: padronLatest, series: adrhSeries, 'adrh-tables': [{ Ultima_Modificacion: 'Thu Oct 15 09:00:00 CEST 2026' }], data: adrhData });
    const s = await runIngestion('ine.adrh', NERJA, d, 'manual');
    expect(s.status).toBe('succeeded');
    expect(s.stats).toMatchObject({ ineMunicipalityId: 2828, series: 'ADRH94942', sourceUpdatedAt: '2026-10-15T07:00:00.000Z' });
  });
  it('EOH en Nerja: suma ambas residencias', async () => {
    const { d } = deps({ tables: ineTables, municipality: padronLatest, 'eoh-tables': eohTables, latest: eohLatest, spain: eot2765, abroad: eot2766 });
    const s = await runIngestion('ine.eoh', NERJA, d, 'cron');
    expect(s.status).toBe('succeeded');
    expect(s.stats).toMatchObject({ published: true, table: 2078, incompleteMonths: 0 });
  });
  it('EOH en Torrox: termina bien, sin observaciones y diciendo por qué', async () => {
    const { d, calls } = deps({ tables: ineTables, municipality: padronLatest, 'eoh-tables': eohTables, latest: eohLatest });
    const s = await runIngestion('ine.eoh', TORROX, d, 'cron');
    expect(s.status).toBe('succeeded');
    expect(s.stats.published).toBe(false);
    expect(calls.some((c) => c.fn === 'ingest_observations')).toBe(false);
  });
  it('SEPE: el fichero del año en curso puede no existir aún (404) sin fallar', async () => {
    const { d } = deps({ 'paro-2025': sepeCsv }, { 'paro-2026': 404 });
    const s = await runIngestion('sepe.paro', NERJA, d, 'cron');
    expect(s.status).toBe('succeeded');
    expect(s.stats.file2026).toBe('no publicado todavía');
  });
  it('IECA: último año + años anteriores comparables, cada uno una observación a 1 de enero', async () => {
    const r: Record<string, unknown> = { territory: iecaTerritory, latest: iecaLatest, years: iecaYears, 'year-180232': ieca2024 };
    const { d, calls } = deps(r);
    const s = await runIngestion('ieca.establecimientos', NERJA, d, 'cron');
    // 2021-2023 no están en las respuestas simuladas: avisos, ejecución parcial, nada inventado.
    expect(s.status).toBe('partial');
    expect(s.stats).toMatchObject({ iecaTerritoryId: 2986, latestYear: 2025, years: [2024, 2025] });
    const recs = calls.find((c) => c.fn === 'ingest_observations')!.args.p_records as Array<{ periodStart: string; value: number }>;
    expect(recs.map((x) => [x.periodStart, x.value])).toEqual([['2024-01-01', 2511], ['2025-01-01', 2603]]);
  });
  it('IECA: agotado el presupuesto de tiempo, deja de pedir años y lo avisa', async () => {
    const r: Record<string, unknown> = { territory: iecaTerritory, latest: iecaLatest, years: iecaYears, 'year-180232': ieca2024 };
    const { d } = deps(r);
    let t = Date.parse('2026-12-21T12:00:00Z');
    d.now = () => new Date((t += 50_000)); // cada consulta del reloj avanza 50 s
    const s = await runIngestion('ieca.establecimientos', NERJA, d, 'cron');
    expect(s.status).toBe('partial');
    expect(s.warnings.join(' ')).toMatch(/IECA lento: años 2023, 2022, 2021 no cargados/);
    expect(s.stats.years).toEqual([2024, 2025]);
  });
  it('SEPE: un 404 del año ANTERIOR sí es un fallo', async () => {
    const { d } = deps({ 'paro-2026': sepeCsv }, { 'paro-2025': 404 });
    expect((await runIngestion('sepe.paro', NERJA, d, 'cron')).status).toBe('failed');
  });
});
