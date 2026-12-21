import type { ObservationRecord, PlannedRequest } from './types.ts';
import { INE_BASE, parseIneSeriesData, parseIneTimestamp } from './ine.ts';

/**
 * INE — Atlas de Distribución de Renta de los Hogares (ADRH, operación 353), API Tempus3.
 * Licencia CC BY 4.0 (aviso legal del INE). Publicación ANUAL con unos dos años de desfase
 * (en otoño de 2026 se publicó la renta de 2024): la fecha del dato es el año de la renta,
 * no el de la publicación.
 *
 * Flujo: Id del municipio (vía Padrón) → series del municipio filtradas por ese Id →
 * serie «Dato base · Renta neta media por hogar» → datos.
 */
export const ADRH_OPERATION = 'ADRH';
export const ADRH_MEASURE = 'Renta neta media por hogar';
/** Años pedidos (la serie municipal empieza en 2015). */
export const ADRH_YEARS = 30;

export function planAdrhSeriesSearch(municipalityValueId: number): PlannedRequest {
  if (!Number.isInteger(municipalityValueId) || municipalityValueId <= 0) throw new Error('Identificador de municipio no válido');
  return { key: 'series', url: `${INE_BASE}/SERIE_METADATAOPERACION/${ADRH_OPERATION}?g1=19:${municipalityValueId}&p=12&det=2&tip=M`, method: 'GET' };
}

interface SeriesMeta {
  COD: string;
  Nombre?: string;
  MetaData?: Array<{ Variable?: { Nombre?: string }; T3_Variable?: string; Nombre?: string; Codigo?: string }>;
}

function variables(s: SeriesMeta): Map<string, { nombre: string; codigo: string }> {
  const m = new Map<string, { nombre: string; codigo: string }>();
  for (const x of s.MetaData ?? []) {
    const v = x.Variable?.Nombre ?? x.T3_Variable;
    if (v) m.set(v, { nombre: (x.Nombre ?? '').trim(), codigo: x.Codigo ?? '' });
  }
  return m;
}

/**
 * La serie municipal exacta: SÓLO las variables Municipios (= código INE), Tipo de dato
 * «Dato base» y la medida pedida. Cualquier desglose adicional (sexo, edad, nacionalidad)
 * la descarta. Exactamente una o error: nunca se elige «la más parecida».
 */
export function findAdrhSeries(json: unknown, ineCode: string, measure = ADRH_MEASURE): string {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (series ADRH)');
  const found = (json as SeriesMeta[]).filter((s) => {
    const v = variables(s);
    return v.size === 3 && v.get('Municipios')?.codigo === ineCode && v.get('Tipo de dato')?.nombre === 'Dato base'
      && v.get('SALDOS CONTABLES')?.nombre === measure;
  });
  if (found.length !== 1) throw new Error(`Se esperaba 1 serie ADRH «${measure}» para ${ineCode} y hay ${found.length}`);
  return found[0]!.COD;
}

/** Una observación por año de renta (periodo = año natural completo). */
export function parseAdrh(json: unknown, cod: string, sourceUpdatedAt: string | null): ObservationRecord[] {
  const points = parseIneSeriesData(json, cod).filter((p) => p.period === 28);
  if (points.length === 0) throw new Error(`La serie ${cod} no trae valores anuales publicados`);
  return points
    .map((p): ObservationRecord => ({
      indicatorCode: 'economy.household_income_mean', periodStart: `${p.year}-01-01`, periodEnd: `${p.year}-12-31`,
      value: p.value, nature: 'fact', originalId: `${cod}:${p.year}`, sourceUpdatedAt,
    }))
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart));
}

/** Última modificación de las tablas ADRH (todas comparten fecha de publicación). */
export function planAdrhTables(): PlannedRequest {
  return { key: 'adrh-tables', url: `${INE_BASE}/TABLAS_OPERACION/353`, method: 'GET' };
}

export function adrhUpdatedAt(json: unknown): string | null {
  if (!Array.isArray(json)) return null;
  let best: string | null = null;
  for (const t of json as Array<{ Ultima_Modificacion?: string | number | null }>) {
    const d = parseIneTimestamp(t.Ultima_Modificacion);
    if (d && (!best || d > best)) best = d;
  }
  return best;
}
