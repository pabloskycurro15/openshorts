import type { ObservationRecord, PlannedRequest } from './types.ts';

/**
 * SEPE — Paro registrado por municipios (datos abiertos). Un CSV por año natural, que el SEPE
 * amplía cada mes (publicación mensual, primeros días del mes siguiente). Reutilización
 * conforme a la Ley 37/2007 y al aviso legal del SEPE, citando la fuente.
 *
 * Se piden el año en curso y el anterior (en enero el dato de diciembre está en el anterior).
 * Los valores inferiores a 5 se publican como «<5» por secreto estadístico: no se guardan.
 */
export const SEPE_PARO_URL = (year: number) =>
  `https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos/Paro_por_municipios_${year}_csv.csv`;
/** Primer año con fichero publicado en este formato que se usa como suelo de seguridad. */
const MIN_YEAR = 2006;

export function planSepeParo(year: number): PlannedRequest {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > 2100) throw new Error(`Año no válido: ${year}`);
  return { key: `paro-${year}`, url: SEPE_PARO_URL(year), method: 'GET', responseType: 'text', charset: 'windows-1252' };
}

function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function lastDay(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export interface SepeParsed {
  observations: ObservationRecord[];
  /** Filas del municipio tal cual (para la instantánea minimizada: sólo ese municipio). */
  rows: string[];
  suppressed: number;
}

/**
 * Busca la cabecera por nombre (no por posición) y filtra por el código INE de 5 dígitos.
 * Un formato inesperado es un error: nunca se interpreta una columna por aproximación.
 */
export function parseSepeParo(text: unknown, ineCode: string, sourceUpdatedAt: string | null): SepeParsed {
  if (typeof text !== 'string') throw new Error('Respuesta del SEPE inesperada (se esperaba CSV)');
  const lines = text.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => norm(l).startsWith('codigo mes'));
  if (headerIdx < 0) throw new Error('CSV del SEPE sin cabecera reconocible');
  const header = lines[headerIdx]!.split(';').map(norm);
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`CSV del SEPE sin la columna «${name}»`);
    return i;
  };
  const cMonth = col('codigo mes');
  const cMun = col('codigo municipio');
  const cTotal = col('total paro registrado');
  const observations: ObservationRecord[] = [];
  const rows: string[] = [];
  let suppressed = 0;
  for (const line of lines.slice(headerIdx + 1)) {
    if (!line.trim()) continue;
    const f = line.split(';');
    if ((f[cMun] ?? '').trim() !== ineCode) continue;
    rows.push(line);
    const ym = (f[cMonth] ?? '').trim();
    if (!/^\d{6}$/.test(ym)) throw new Error(`Mes no válido en el CSV del SEPE: ${ym}`);
    const raw = (f[cTotal] ?? '').trim();
    if (raw.startsWith('<')) { suppressed++; continue; }
    if (!/^\d+$/.test(raw)) throw new Error(`Valor no válido en el CSV del SEPE (${ym}): ${raw}`);
    const year = Number(ym.slice(0, 4));
    const month = Number(ym.slice(4));
    observations.push({
      indicatorCode: 'employment.registered_unemployed', periodStart: `${ym.slice(0, 4)}-${ym.slice(4)}-01`,
      periodEnd: lastDay(year, month), value: Number(raw), nature: 'fact', originalId: `sepe:paro:${ineCode}:${ym}`, sourceUpdatedAt,
    });
  }
  return { observations, rows, suppressed };
}

/** `Last-Modified` HTTP → ISO, o null. */
export function httpDateToIso(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
