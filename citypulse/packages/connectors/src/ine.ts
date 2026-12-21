import type { ConnectorCity, ObservationRecord, PlannedRequest } from './types.ts';
import { normalizeName } from './util.ts';

/**
 * INE — Cifras oficiales de población (Revisión del Padrón Municipal), API Tempus3.
 * Licencia CC BY 4.0: citar "Fuente: INE" y la fecha de última actualización.
 * Publicación ANUAL (cifras a 1 de enero): comprobar con más frecuencia sólo
 * detecta antes la publicación; la ingesta es idempotente.
 */
export const INE_BASE = 'https://servicios.ine.es/wstempus/js/ES';
export const PADRON_OPERATION_ID = 22;
/** Años de histórico que se piden (la serie municipal empieza en 1996). */
export const PADRON_YEARS = 40;

export function planPadronTables(): PlannedRequest {
  return { key: 'tables', url: `${INE_BASE}/TABLAS_OPERACION/${PADRON_OPERATION_ID}`, method: 'GET' };
}

export function planPadronData(tableId: number): PlannedRequest {
  return { key: 'data', url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=${PADRON_YEARS}&tip=AM`, method: 'GET' };
}

interface IneTable { Id: number; Nombre: string; Ultima_Modificacion?: string | number | null }

/** Tabla "<Provincia>: Población por municipios y sexo." de la operación del Padrón. */
export function findProvinceTable(json: unknown, province: string): { id: number; updatedAt: string | null } {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (lista de tablas)');
  const want = normalizeName(province);
  const matches = (json as IneTable[]).filter((t) => {
    const [prov, rest] = t.Nombre.split(':');
    return prov !== undefined && rest !== undefined && normalizeName(prov) === want && /municipios y sexo/i.test(rest);
  });
  if (matches.length !== 1) throw new Error(`Se esperaba 1 tabla de municipios para "${province}" y hay ${matches.length}`);
  const t = matches[0]!;
  return { id: t.Id, updatedAt: parseIneTimestamp(t.Ultima_Modificacion) };
}

const MONTHS: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };

/** Acepta milisegundos epoch o el formato "Fri Dec 04 11:00:00 CET 2026". */
export function parseIneTimestamp(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return new Date(v).toISOString();
  const m = /^\w{3} (\w{3}) (\d{2}) (\d{2}):(\d{2}):(\d{2}) (CET|CEST) (\d{4})$/.exec(v.trim());
  if (!m || !MONTHS[m[1]!]) return null;
  const offset = m[6] === 'CEST' ? '+02:00' : '+01:00';
  return new Date(`${m[7]}-${MONTHS[m[1]!]}-${m[2]}T${m[3]}:${m[4]}:${m[5]}${offset}`).toISOString();
}

interface IneSeries {
  COD: string;
  Nombre: string;
  MetaData?: Array<{ T3_Variable?: string; Variable?: { Nombre?: string }; Codigo?: string; Nombre?: string }>;
  Data?: Array<{ Anyo?: number; Valor?: number | null; Secreto?: boolean }>;
}

function meta(s: IneSeries, variable: string): string | undefined {
  return s.MetaData?.find((m) => (m.T3_Variable ?? m.Variable?.Nombre) === variable)?.Codigo;
}

/**
 * Serie "Total habitantes" del municipio, identificada por su CÓDIGO INE (no por el
 * nombre, que puede repetirse o cambiar). Devuelve una observación por año publicado.
 */
export function parsePadron(json: unknown, city: Pick<ConnectorCity, 'ineCode'>, sourceUpdatedAt: string | null): ObservationRecord[] {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (datos de tabla)');
  const candidates = (json as IneSeries[]).filter(
    (s) => meta(s, 'Municipios') === city.ineCode && meta(s, 'Sexo') === '0' && (meta(s, 'Tamaño de los municipios') ?? '0') === '0',
  );
  if (candidates.length !== 1) throw new Error(`Se esperaba 1 serie total para el municipio ${city.ineCode} y hay ${candidates.length}`);
  const s = candidates[0]!;
  const out: ObservationRecord[] = [];
  for (const d of s.Data ?? []) {
    if (d.Secreto || d.Valor === null || d.Valor === undefined || !d.Anyo) continue;
    const day = `${d.Anyo}-01-01`;
    out.push({ indicatorCode: 'population.total', periodStart: day, periodEnd: day, value: d.Valor, nature: 'fact', originalId: `${s.COD}:${d.Anyo}`, sourceUpdatedAt });
  }
  if (out.length === 0) throw new Error(`La serie ${s.COD} no trae valores publicados`);
  return out.sort((a, b) => a.periodStart.localeCompare(b.periodStart));
}

// ── Utilidades comunes a otras operaciones del INE (ADRH, EOH) ─────────────────

/** Último año de la tabla provincial del Padrón: sirve para resolver el Id INE del municipio. */
export function planPadronLatest(tableId: number): PlannedRequest {
  return { key: 'municipality', url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=1&tip=AM`, method: 'GET' };
}

/**
 * Id interno de Tempus3 del valor «Municipios» con ese código INE. Es el que aceptan los
 * filtros (`g1=19:<id>`) y el que usan otras operaciones (p. ej. puntos turísticos de la EOH).
 * Se resuelve desde la tabla del Padrón porque la lista completa de municipios del INE es
 * demasiado lenta (>150 s) para una Edge Function.
 */
export function findMunicipalityValueId(json: unknown, ineCode: string): number {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (datos del Padrón)');
  const ids = new Set<number>();
  for (const s of json as Array<{ MetaData?: Array<{ Id?: number; T3_Variable?: string; Codigo?: string }> }>) {
    const m = s.MetaData?.find((x) => x.T3_Variable === 'Municipios' && x.Codigo === ineCode);
    if (m?.Id !== undefined) ids.add(m.Id);
  }
  if (ids.size !== 1) throw new Error(`Se esperaba 1 identificador INE para el municipio ${ineCode} y hay ${ids.size}`);
  return [...ids][0]!;
}

export function planIneSeries(key: string, cod: string, nult: number): PlannedRequest {
  if (!/^[A-Z0-9]{3,20}$/.test(cod)) throw new Error(`Código de serie INE no válido: ${cod}`);
  return { key, url: `${INE_BASE}/DATOS_SERIE/${cod}?nult=${nult}`, method: 'GET' };
}

export interface IneSeriesPoint { year: number; period: number; value: number }

/**
 * Puntos publicados de una serie (`DATOS_SERIE`, sin `tip`): omite secretos y vacíos.
 * `period` es FK_Periodo del INE: 1–12 para meses; 28 para el dato anual.
 */
export function parseIneSeriesData(json: unknown, cod: string): IneSeriesPoint[] {
  const s = json as { COD?: string; Data?: Array<{ Anyo?: number; FK_Periodo?: number; Valor?: number | null; Secreto?: boolean }> } | null;
  if (!s || typeof s !== 'object' || s.COD !== cod || !Array.isArray(s.Data)) throw new Error(`Respuesta del INE inesperada (serie ${cod})`);
  const out: IneSeriesPoint[] = [];
  for (const d of s.Data) {
    if (d.Secreto || d.Valor === null || d.Valor === undefined || !d.Anyo || d.FK_Periodo === undefined) continue;
    out.push({ year: d.Anyo, period: d.FK_Periodo, value: d.Valor });
  }
  return out;
}
