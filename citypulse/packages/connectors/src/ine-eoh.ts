import type { ObservationRecord, PlannedRequest } from './types.ts';
import { INE_BASE, parseIneSeriesData, parseIneTimestamp, type IneSeriesPoint } from './ine.ts';

/**
 * INE — Encuesta de Ocupación Hotelera (EOH, operación 238), tabla «Viajeros y pernoctaciones
 * por puntos turísticos». Licencia CC BY 4.0. Publicación MENSUAL (los últimos meses son
 * provisionales y el INE los revisa: la ingesta registra la revisión).
 *
 * Sólo existe para los municipios que el INE trata como «punto turístico» (Nerja sí; Torrox
 * no). Si el municipio no figura, NO hay dato municipal: se deja constancia y no se estima.
 *
 * El INE publica las pernoctaciones de residentes en España y en el extranjero por separado;
 * el total que se guarda es la SUMA EXACTA de ambas para el mismo mes (identidad contable, sin
 * estimación). Si falta o es secreta una de las dos, ese mes no se guarda.
 */
export const EOH_OPERATION_ID = 238;
export const EOH_TABLE_NAME = 'Viajeros y pernoctaciones por puntos turísticos';
/** Meses pedidos (la serie empieza en 2005). */
export const EOH_MONTHS = 300;

export function planEohTables(): PlannedRequest {
  return { key: 'eoh-tables', url: `${INE_BASE}/TABLAS_OPERACION/${EOH_OPERATION_ID}`, method: 'GET' };
}

interface IneTableRow { Id: number; Nombre: string; Anyo_Periodo_ini?: string; Ultima_Modificacion?: string | number | null }

/**
 * El INE mantiene dos tablas con ese nombre (histórica desde 2005 y otra desde 2025) con las
 * MISMAS series; se usa la de inicio más antiguo.
 */
export function findEohTable(json: unknown): { id: number; updatedAt: string | null } {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (tablas EOH)');
  const matches = (json as IneTableRow[]).filter((t) => t.Nombre?.trim() === EOH_TABLE_NAME);
  if (matches.length === 0) throw new Error(`No se encuentra la tabla «${EOH_TABLE_NAME}»`);
  matches.sort((a, b) => Number(a.Anyo_Periodo_ini ?? 9999) - Number(b.Anyo_Periodo_ini ?? 9999) || a.Id - b.Id);
  const t = matches[0]!;
  return { id: t.Id, updatedAt: parseIneTimestamp(t.Ultima_Modificacion) };
}

export function planEohLatest(tableId: number): PlannedRequest {
  return { key: 'latest', url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=1&tip=AM`, method: 'GET' };
}

interface TableSeries { COD: string; MetaData?: Array<{ Id?: number; T3_Variable?: string; Nombre?: string }> }

/**
 * Series de pernoctaciones (total categorías) del punto turístico cuyo Id coincide con el Id
 * INE del municipio. `null` si el municipio no es punto turístico.
 */
export function findEohSeries(json: unknown, municipalityValueId: number): { spain: string; abroad: string } | null {
  if (!Array.isArray(json)) throw new Error('Respuesta del INE inesperada (datos EOH)');
  const pick = (residence: string) => (json as TableSeries[]).filter((s) => {
    const m = new Map((s.MetaData ?? []).map((x) => [x.T3_Variable ?? '', x]));
    return m.get('PUNTOS TURISTÍCOS')?.Id === municipalityValueId && m.get('Concepto turístico')?.Nombre === 'Pernoctaciones'
      && m.get('TIPO DE CATEGORIA')?.Nombre === 'Total categorías' && m.get('RESIDENCIA/ORIGEN')?.Nombre === residence;
  });
  const spain = pick('Residentes en España');
  const abroad = pick('Residentes en el Extranjero');
  if (spain.length === 0 && abroad.length === 0) return null;
  if (spain.length !== 1 || abroad.length !== 1) throw new Error(`Series EOH ambiguas para el punto ${municipalityValueId}`);
  return { spain: spain[0]!.COD, abroad: abroad[0]!.COD };
}

function lastDay(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

const key = (p: IneSeriesPoint) => `${p.year}-${String(p.period).padStart(2, '0')}`;

export function parseEoh(
  spainJson: unknown, abroadJson: unknown, cods: { spain: string; abroad: string }, sourceUpdatedAt: string | null,
): { observations: ObservationRecord[]; incompleteMonths: number } {
  const monthly = (p: IneSeriesPoint) => p.period >= 1 && p.period <= 12;
  const spain = new Map(parseIneSeriesData(spainJson, cods.spain).filter(monthly).map((p) => [key(p), p]));
  const abroad = new Map(parseIneSeriesData(abroadJson, cods.abroad).filter(monthly).map((p) => [key(p), p]));
  const observations: ObservationRecord[] = [];
  let incompleteMonths = 0;
  for (const k of new Set([...spain.keys(), ...abroad.keys()])) {
    const a = spain.get(k);
    const b = abroad.get(k);
    if (!a || !b) { incompleteMonths++; continue; }
    observations.push({
      indicatorCode: 'tourism.hotel_overnight_stays', periodStart: `${k}-01`, periodEnd: lastDay(a.year, a.period),
      value: a.value + b.value, nature: 'fact', originalId: `${cods.spain}+${cods.abroad}:${k}`, sourceUpdatedAt,
    });
  }
  if (observations.length === 0) throw new Error('Las series EOH no traen ningún mes completo');
  return { observations: observations.sort((x, y) => x.periodStart.localeCompare(y.periodStart)), incompleteMonths };
}
