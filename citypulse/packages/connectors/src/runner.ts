import { assertOsmExtract, parseOsmExtractBoundary, parseOsmExtractPois } from './geofabrik.ts';
import { findMunicipalityValueId, findProvinceTable, parsePadron, planIneSeries, planPadronData, planPadronLatest, planPadronTables } from './ine.ts';
import { ADRH_YEARS, adrhUpdatedAt, findAdrhSeries, parseAdrh, planAdrhSeriesSearch, planAdrhTables } from './ine-adrh.ts';
import { EOH_MONTHS, findEohSeries, findEohTable, parseEoh, planEohLatest, planEohTables } from './ine-eoh.ts';
import { httpDateToIso, parseSepeParo, planSepeParo } from './sepe.ts';
import {
  findIecaMunicipality, IECA_FIRST_YEAR, iecaObservation, iecaYearIds, parseIecaEstablishments, planIecaEstablishments,
  planIecaTerritory, planIecaYears, type IecaYear,
} from './ieca.ts';
import { parseBoundary, parsePois, planOverpass } from './overpass.ts';
import { parseRta, parseRtaUpdated, planRta } from './rta.ts';
import type { ConnectorCity, EstablishmentRecord, ObservationRecord, PlannedRequest } from './types.ts';
import { chunk, isoDate } from './util.ts';

/** Versión del código de conectores (se guarda en cada ejecución para trazabilidad). */
export const CONNECTORS_VERSION = '1.2.0';
const BATCH = 400;
/** Tiempo máximo antes de dejar de pedir años anteriores al IECA (la Edge Function tiene ~150 s). */
const IECA_TIME_BUDGET_MS = 90_000;

/** `json` es el JSON ya interpretado o, con `responseType: 'text'`, el texto decodificado. */
export interface FetchedJson { json: unknown; bytes: Uint8Array<ArrayBuffer>; lastModified?: string | null }

/** Dependencias de E/S: las aporta la Edge Function (red, Storage, RPC con service_role). */
export interface IngestDeps {
  fetchJson(req: PlannedRequest): Promise<FetchedJson>;
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T>;
  /** Comprime y guarda la instantánea; devuelve sha256 y tamaño de los bytes originales. */
  saveSnapshot(path: string, data: Uint8Array<ArrayBuffer>): Promise<{ sha256: string; bytes: number }>;
  now(): Date;
  userAgent: string;
}

interface RunContext {
  city: ConnectorCity;
  runId: string;
  deps: IngestDeps;
  stats: Record<string, unknown>;
  /** Avisos no fatales: la ejecución termina como `partial`. */
  warnings: string[];
  /** Datos ENVIADOS por el cliente (fuentes «push»); `undefined` en las que descargan. */
  payload: unknown;
  snapshot(key: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  upsertEstablishments(records: EstablishmentRecord[]): Promise<void>;
  markMissing(): Promise<void>;
  observations(records: ObservationRecord[]): Promise<void>;
}

type Connector = (ctx: RunContext) => Promise<void>;

/** Recuento de elementos OSM clasificados: hecho sobre el CONTENIDO de OSM, no sobre el tejido empresarial. */
async function osmPoisObservation(ctx: RunContext, count: number, sourceUpdatedAt: string | null) {
  const day = isoDate(ctx.deps.now());
  await ctx.observations([{
    indicatorCode: 'business.osm_pois_total', periodStart: day, periodEnd: day, value: count, nature: 'fact',
    originalId: `osm:pois:${ctx.city.osmRelationId}:${day}`, sourceUpdatedAt,
  }]);
}

const encoder = new TextEncoder();

const osm: Connector = async (ctx) => {
  const [boundaryReq, poisReq] = planOverpass(ctx.city, ctx.deps.userAgent);
  try {
    const b = await ctx.deps.fetchJson(boundaryReq!);
    await ctx.snapshot('boundary', b.bytes);
    ctx.stats.boundary = await ctx.deps.rpc('ingest_city_boundary', { p_run_id: ctx.runId, p_geojson: parseBoundary(b.json, ctx.city.osmRelationId) });
  } catch (e) {
    ctx.warnings.push(`Límite municipal no actualizado: ${errorMessage(e)}`);
  }
  const p = await ctx.deps.fetchJson(poisReq!);
  await ctx.snapshot('pois', p.bytes);
  const parsed = parsePois(p.json);
  ctx.stats.parse = parsed.stats;
  await ctx.upsertEstablishments(parsed.records.map((r) => ({ ...r, sourceUpdatedAt: parsed.sourceUpdatedAt })));
  await ctx.markMissing();
  await osmPoisObservation(ctx, parsed.records.filter((r) => r.sector !== 'unclassified').length, parsed.sourceUpdatedAt);
};

/** Extracto de Geofabrik recortado y enviado por GitHub Actions (ver geofabrik.ts). */
const osmGeofabrik: Connector = async (ctx) => {
  const payload = assertOsmExtract(ctx.payload, ctx.city);
  const parsed = parseOsmExtractPois(payload);
  ctx.stats.parse = parsed.stats;
  ctx.stats.osmTimestamp = parsed.sourceUpdatedAt;
  ctx.stats.extractedAt = payload.extractedAt;
  // Instantánea de lo que se ha usado (sin etiquetas de contacto); el extracto original
  // es público y reproducible por su marca temporal.
  await ctx.snapshot('records', encoder.encode(JSON.stringify({ osmTimestamp: parsed.sourceUpdatedAt, records: parsed.records })));
  try {
    ctx.stats.boundary = await ctx.deps.rpc('ingest_city_boundary', { p_run_id: ctx.runId, p_geojson: parseOsmExtractBoundary(payload) });
  } catch (e) {
    ctx.warnings.push(`Límite municipal no actualizado: ${errorMessage(e)}`);
  }
  // Un extracto vacío o casi vacío indica un recorte fallido: no se marca todo como desaparecido.
  if (parsed.records.length === 0) throw new Error('El extracto no contiene ningún elemento reconocido: no se modifica nada');
  await ctx.upsertEstablishments(parsed.records.map((r) => ({ ...r, sourceUpdatedAt: parsed.sourceUpdatedAt })));
  await ctx.markMissing();
  await osmPoisObservation(ctx, parsed.records.length, parsed.sourceUpdatedAt);
};

const inePadron: Connector = async (ctx) => {
  const tables = await ctx.deps.fetchJson(planPadronTables());
  const table = findProvinceTable(tables.json, ctx.city.province);
  ctx.stats.table = table.id;
  const data = await ctx.deps.fetchJson(planPadronData(table.id));
  await ctx.snapshot('data', data.bytes);
  await ctx.observations(parsePadron(data.json, ctx.city, table.updatedAt));
};

const rta: Connector = async (ctx) => {
  const [updatedReq, searchReq] = planRta(ctx.city);
  const updated = parseRtaUpdated((await ctx.deps.fetchJson(updatedReq!)).json);
  const res = await ctx.deps.fetchJson(searchReq!);
  const parsed = parseRta(res.json, ctx.city, isoDate(ctx.deps.now()), updated);
  ctx.stats.parse = parsed.stats;
  ctx.stats.sourceUpdatedAt = updated;
  // La respuesta original contiene datos personales de titulares: se guarda SÓLO la copia minimizada.
  await ctx.snapshot('minimized', encoder.encode(JSON.stringify(parsed.minimized)));
  await ctx.upsertEstablishments(parsed.establishments);
  await ctx.markMissing();
  await ctx.observations(parsed.observations);
};

/** Id interno de Tempus3 del municipio, resuelto desde la tabla provincial del Padrón. */
async function ineMunicipalityId(ctx: RunContext): Promise<number> {
  const tables = await ctx.deps.fetchJson(planPadronTables());
  const table = findProvinceTable(tables.json, ctx.city.province);
  const latest = await ctx.deps.fetchJson(planPadronLatest(table.id));
  const id = findMunicipalityValueId(latest.json, ctx.city.ineCode);
  ctx.stats.ineMunicipalityId = id;
  return id;
}

const ineAdrh: Connector = async (ctx) => {
  const municipality = await ineMunicipalityId(ctx);
  const series = await ctx.deps.fetchJson(planAdrhSeriesSearch(municipality));
  const cod = findAdrhSeries(series.json, ctx.city.ineCode);
  ctx.stats.series = cod;
  let updatedAt: string | null = null;
  try {
    updatedAt = adrhUpdatedAt((await ctx.deps.fetchJson(planAdrhTables())).json);
  } catch (e) {
    ctx.warnings.push(`Fecha de publicación ADRH no disponible: ${errorMessage(e)}`);
  }
  ctx.stats.sourceUpdatedAt = updatedAt;
  const data = await ctx.deps.fetchJson(planIneSeries('data', cod, ADRH_YEARS));
  await ctx.snapshot('data', data.bytes);
  await ctx.observations(parseAdrh(data.json, cod, updatedAt));
};

const ineEoh: Connector = async (ctx) => {
  const municipality = await ineMunicipalityId(ctx);
  const table = findEohTable((await ctx.deps.fetchJson(planEohTables())).json);
  ctx.stats.table = table.id;
  ctx.stats.sourceUpdatedAt = table.updatedAt;
  const latest = await ctx.deps.fetchJson(planEohLatest(table.id));
  const cods = findEohSeries(latest.json, municipality);
  if (!cods) {
    // No es un fallo: el INE no publica datos hoteleros de este municipio. No se estima nada.
    ctx.stats.published = false;
    ctx.stats.note = 'El municipio no figura como punto turístico en la EOH: no hay dato municipal publicado.';
    return;
  }
  ctx.stats.published = true;
  ctx.stats.series = cods;
  const spain = await ctx.deps.fetchJson(planIneSeries('spain', cods.spain, EOH_MONTHS));
  const abroad = await ctx.deps.fetchJson(planIneSeries('abroad', cods.abroad, EOH_MONTHS));
  await ctx.snapshot('spain', spain.bytes);
  await ctx.snapshot('abroad', abroad.bytes);
  const parsed = parseEoh(spain.json, abroad.json, cods, table.updatedAt);
  ctx.stats.incompleteMonths = parsed.incompleteMonths;
  await ctx.observations(parsed.observations);
};

const sepeParo: Connector = async (ctx) => {
  const year = ctx.deps.now().getUTCFullYear();
  let suppressed = 0;
  let total = 0;
  for (const y of [year - 1, year]) {
    let res: FetchedJson;
    try {
      res = await ctx.deps.fetchJson(planSepeParo(y));
    } catch (e) {
      // El fichero del año en curso no existe hasta que se publica enero (principios de febrero).
      if (y === year && (e as { status?: number }).status === 404) { ctx.stats[`file${y}`] = 'no publicado todavía'; continue; }
      throw e;
    }
    const updatedAt = httpDateToIso(res.lastModified);
    const parsed = parseSepeParo(res.json, ctx.city.ineCode, updatedAt);
    if (parsed.rows.length === 0) throw new Error(`El fichero ${y} del SEPE no contiene el municipio ${ctx.city.ineCode}`);
    // Instantánea minimizada: sólo las filas del municipio (el fichero completo pesa ~10 MB y es reproducible).
    await ctx.snapshot(`paro-${y}`, encoder.encode(JSON.stringify({ year: y, lastModified: updatedAt, rows: parsed.rows })));
    ctx.stats[`file${y}`] = { lastModified: updatedAt, months: parsed.rows.length };
    suppressed += parsed.suppressed;
    total += parsed.observations.length;
    await ctx.observations(parsed.observations);
  }
  if (total === 0 && suppressed === 0) throw new Error('El SEPE no devolvió ningún mes para el municipio');
  if (suppressed > 0) ctx.stats.suppressed = suppressed;
};

const iecaEstablishments: Connector = async (ctx) => {
  const started = ctx.deps.now().getTime();
  const territory = findIecaMunicipality((await ctx.deps.fetchJson(planIecaTerritory())).json, ctx.city.ineCode);
  ctx.stats.iecaTerritoryId = territory;
  const latestRes = await ctx.deps.fetchJson(planIecaEstablishments(territory));
  const latest = parseIecaEstablishments(latestRes.json, ctx.city.ineCode);
  if (!latest) throw new Error('El IECA no devuelve ningún año publicado para el municipio');
  const years: IecaYear[] = [latest];
  // Años anteriores comparables (uno por petición: la API no admite varios a la vez).
  const ids = iecaYearIds((await ctx.deps.fetchJson(planIecaYears())).json, IECA_FIRST_YEAR, latest.year - 1);
  // Del más reciente al más antiguo, con presupuesto de tiempo (la API de BADEA es lenta e
  // irregular): lo que no dé tiempo se avisa y se intenta en la siguiente ejecución.
  const pending = [...ids].sort((a, b) => b[0] - a[0]);
  for (const [i, [y, yearId]] of pending.entries()) {
    if (ctx.deps.now().getTime() - started > IECA_TIME_BUDGET_MS) {
      ctx.warnings.push(`IECA lento: años ${pending.slice(i).map((p) => p[0]).join(', ')} no cargados en esta ejecución`);
      break;
    }
    try {
      const parsed = parseIecaEstablishments((await ctx.deps.fetchJson(planIecaEstablishments(territory, yearId))).json, ctx.city.ineCode);
      if (parsed) years.push(parsed);
    } catch (e) {
      ctx.warnings.push(`IECA ${y} no cargado: ${errorMessage(e)}`);
    }
  }
  years.sort((a, b) => a.year - b.year);
  ctx.stats.latestYear = latest.year;
  ctx.stats.years = years.map((y) => y.year);
  // Instantánea con el desglose sectorial (público y sin datos personales).
  await ctx.snapshot('establishments', encoder.encode(JSON.stringify({ query: 289, ineCode: ctx.city.ineCode, years })));
  await ctx.observations(years.map((y) => iecaObservation(y, ctx.city.ineCode)));
};

export const CONNECTORS: Readonly<Record<string, Connector>> = {
  'osm.overpass': osm,
  'ine.padron': inePadron,
  'ine.adrh': ineAdrh,
  'ine.eoh': ineEoh,
  'sepe.paro': sepeParo,
  'ieca.establecimientos': iecaEstablishments,
  'junta.rta': rta,
  'osm.geofabrik': osmGeofabrik,
};

/** Fuentes cuyos datos llegan en la petición (no se pueden lanzar desde la app ni desde pg_cron). */
export const PUSH_SOURCES: ReadonlySet<string> = new Set(['osm.geofabrik']);

export function hasConnector(sourceId: string): boolean {
  return Object.hasOwn(CONNECTORS, sourceId);
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export interface RunSummary {
  runId: string;
  status: 'succeeded' | 'partial' | 'failed';
  stats: Record<string, unknown>;
  warnings: string[];
  error?: string;
}

/**
 * Ejecuta un conector para una ciudad. `ingest_begin` falla (y no se crea ejecución)
 * si la fuente no está activada o ya hay otra ejecución en curso: ese error se propaga.
 */
export async function runIngestion(
  sourceId: string, city: ConnectorCity, deps: IngestDeps, trigger: 'cron' | 'manual' | 'push', payload?: unknown,
): Promise<RunSummary> {
  const connector = CONNECTORS[sourceId];
  if (!connector) throw new Error(`No hay conector implementado para ${sourceId}`);
  if (PUSH_SOURCES.has(sourceId) !== (payload !== undefined)) {
    throw new Error(PUSH_SOURCES.has(sourceId) ? `${sourceId} necesita los datos en la petición` : `${sourceId} no admite datos en la petición`);
  }
  const runId = await deps.rpc<string>('ingest_begin', {
    p_source_id: sourceId, p_city_id: city.id, p_params: { trigger, connectorsVersion: CONNECTORS_VERSION },
  });
  const day = isoDate(deps.now());
  const totals = { establishments: { received: 0, inserted: 0, changed: 0, outOfBounds: 0 }, missing: 0, observations: { inserted: 0, revised: 0, unchanged: 0 } };
  const ctx: RunContext = {
    city, runId, deps, payload, stats: { totals }, warnings: [],
    async snapshot(key, data) {
      const path = `${sourceId}/${city.id}/${day}/${runId}-${key}.json.gz`;
      try {
        const s = await deps.saveSnapshot(path, data);
        await deps.rpc('ingest_raw_snapshot', { p_run_id: runId, p_storage_path: path, p_sha256: s.sha256, p_bytes: s.bytes });
      } catch (e) {
        ctx.warnings.push(`Instantánea "${key}" no guardada: ${errorMessage(e)}`);
      }
    },
    async upsertEstablishments(records) {
      for (const batch of chunk(records, BATCH)) {
        const r = await deps.rpc<Record<string, number>>('ingest_establishments', { p_run_id: runId, p_records: batch });
        totals.establishments.received += r.received ?? 0;
        totals.establishments.inserted += r.inserted ?? 0;
        totals.establishments.changed += r.changed ?? 0;
        totals.establishments.outOfBounds += r.outOfBounds ?? 0;
      }
    },
    async markMissing() {
      totals.missing += await deps.rpc<number>('ingest_mark_missing', { p_run_id: runId });
    },
    async observations(records) {
      for (const batch of chunk(records, BATCH)) {
        const r = await deps.rpc<Record<string, number>>('ingest_observations', { p_run_id: runId, p_records: batch });
        totals.observations.inserted += r.inserted ?? 0;
        totals.observations.revised += r.revised ?? 0;
        totals.observations.unchanged += r.unchanged ?? 0;
      }
    },
  };
  try {
    await connector(ctx);
    const status = ctx.warnings.length > 0 ? 'partial' : 'succeeded';
    const stats = { ...ctx.stats, warnings: ctx.warnings };
    await deps.rpc('ingest_finish', { p_run_id: runId, p_status: status, p_error: ctx.warnings.join(' | ') || null, p_stats: stats });
    return { runId, status, stats, warnings: ctx.warnings };
  } catch (e) {
    const error = errorMessage(e);
    const stats = { ...ctx.stats, warnings: ctx.warnings };
    try {
      await deps.rpc('ingest_finish', { p_run_id: runId, p_status: 'failed', p_error: error, p_stats: stats });
    } catch {
      // Si ni siquiera se puede cerrar, ingest_begin la liberará a los 30 minutos.
    }
    return { runId, status: 'failed', stats, warnings: ctx.warnings, error };
  }
}
