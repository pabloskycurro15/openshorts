import type { ObservationRecord, PlannedRequest } from './types.ts';

/**
 * IECA — Directorio de Empresas y Establecimientos con actividad económica en Andalucía.
 * Consulta BADEA 289 «Establecimientos por sector de actividad y municipio» (CNAE-2009) vía la
 * API REST pública del IECA. Licencia CC BY 4.0 (Portal de Datos Abiertos de la Junta).
 *
 * Publicación ANUAL, con datos referidos a 1 de enero del año. Desde la referencia 2021 la
 * serie incluye las secciones A (agricultura) y O (Administración pública): los años anteriores
 * no son comparables y no se cargan.
 *
 * Es el recuento OFICIAL de establecimientos: sirve de referencia para medir cuánto recoge
 * OpenStreetMap. Un año aún no publicado llega con valores vacíos: se ignora, no es cero.
 */
export const IECA_API = 'https://www.juntadeandalucia.es/institutodeestadisticaycartografia/intranet/admin/rest/v1.0';
export const IECA_ESTABLISHMENTS_QUERY = 289;
/** Primer año comparable (cambio de cobertura sectorial en 2021). */
export const IECA_FIRST_YEAR = 2021;
/**
 * La API de BADEA tarda ~8 s por consulta, pero a veces no responde: se corta a los 40 s y se
 * reintenta una vez, para no agotar el tiempo de la Edge Function en una sola petición.
 */
const TIMEOUT_MS = 40_000;

const id = (v: number) => {
  if (!Number.isInteger(v) || v <= 0) throw new Error(`Identificador IECA no válido: ${v}`);
  return v;
};

export function planIecaTerritory(): PlannedRequest {
  return { key: 'territory', url: `${IECA_API}/jerarquia/425?consultaId=${IECA_ESTABLISHMENTS_QUERY}&alias=D_TERRITORIO_0`, method: 'GET', timeoutMs: TIMEOUT_MS };
}

export function planIecaYears(): PlannedRequest {
  return { key: 'years', url: `${IECA_API}/jerarquia/2?consultaId=${IECA_ESTABLISHMENTS_QUERY}&alias=D_TEMPORAL_0`, method: 'GET', timeoutMs: TIMEOUT_MS };
}

/** Sin año: la consulta devuelve el último publicado. La API sólo admite UN año por petición. */
export function planIecaEstablishments(territoryId: number, yearId?: number): PlannedRequest {
  const year = yearId === undefined ? '' : `&D_TEMPORAL_0=${id(yearId)}`;
  return {
    key: yearId === undefined ? 'latest' : `year-${yearId}`,
    url: `${IECA_API}/consulta/${IECA_ESTABLISHMENTS_QUERY}?D_TERRITORIO_0=${id(territoryId)}${year}`, method: 'GET', timeoutMs: TIMEOUT_MS,
  };
}

interface Member { id?: number; cod?: string; levelId?: number; children?: Member[] }

function members(json: unknown): Member[] {
  const root = (json as { data?: Member } | null)?.data;
  if (!root || typeof root !== 'object') throw new Error('Respuesta del IECA inesperada (jerarquía)');
  const out: Member[] = [];
  const walk = (n: Member) => { out.push(n); for (const c of n.children ?? []) walk(c); };
  walk(root);
  return out;
}

/** Miembro «Municipios» (nivel 580) con el código INE dado. Exactamente uno o error. */
export function findIecaMunicipality(json: unknown, ineCode: string): number {
  const found = members(json).filter((m) => m.levelId === 580 && m.cod === ineCode && typeof m.id === 'number');
  if (found.length !== 1) throw new Error(`Se esperaba 1 municipio IECA con código ${ineCode} y hay ${found.length}`);
  return found[0]!.id!;
}

/** Identificadores de los años [desde, hasta] en la jerarquía temporal. */
export function iecaYearIds(json: unknown, from: number, to: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const m of members(json)) {
    if (typeof m.id !== 'number' || !/^\d{4}$/.test(m.cod ?? '')) continue;
    const y = Number(m.cod);
    if (y >= from && y <= to) out.set(y, m.id);
  }
  return out;
}

type Cell = { cod?: string[]; des?: string; val?: string };

export interface IecaYear {
  year: number;
  total: number;
  /** Desglose por sector del IECA (sus 10 grandes sectores, no la taxonomía de CITYPULSE). */
  sectors: Record<string, number>;
}

/**
 * Filas de la consulta 289 para UN municipio. Valida el municipio de cada fila. Devuelve
 * `null` si el año aún no está publicado (todas las celdas vacías).
 */
export function parseIecaEstablishments(json: unknown, ineCode: string): IecaYear | null {
  const rows = (json as { data?: Cell[][] } | null)?.data;
  if (!Array.isArray(rows)) throw new Error('Respuesta del IECA inesperada (datos)');
  let year: number | null = null;
  let total: number | null = null;
  const sectors: Record<string, number> = {};
  let empty = 0;
  for (const r of rows) {
    const [activity, territory, period, value] = r;
    if (territory?.cod?.at(-1) !== ineCode) throw new Error(`Fila de otro municipio en la respuesta del IECA: ${territory?.des ?? '?'}`);
    const y = Number(period?.cod?.[0]);
    if (!Number.isInteger(y)) throw new Error('Fila del IECA sin año');
    if (year !== null && y !== year) throw new Error('La respuesta del IECA mezcla años');
    year = y;
    const raw = (value?.val ?? '').trim();
    if (raw === '') { empty++; continue; }
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0) throw new Error(`Valor no válido en el IECA: ${raw}`);
    const cod = activity?.cod ?? [];
    if (cod.length === 1 && cod[0] === '00') total = v;
    else sectors[activity?.des?.trim() || cod.join('.')] = v;
  }
  if (year === null) throw new Error('El IECA no devolvió filas');
  if (empty === rows.length) return null;
  if (total === null) throw new Error(`El IECA no trae el TOTAL de ${year}`);
  const sum = Object.values(sectors).reduce((a, b) => a + b, 0);
  if (Object.keys(sectors).length > 0 && sum !== total) throw new Error(`Los sectores del IECA (${sum}) no suman el total (${total}) en ${year}`);
  return { year, total, sectors };
}

export function iecaObservation(y: IecaYear, ineCode: string): ObservationRecord {
  const day = `${y.year}-01-01`;
  return {
    indicatorCode: 'business.establishments_total', periodStart: day, periodEnd: day, value: y.total, nature: 'fact',
    originalId: `ieca:${IECA_ESTABLISHMENTS_QUERY}:${ineCode}:${y.year}`, sourceUpdatedAt: null,
  };
}
