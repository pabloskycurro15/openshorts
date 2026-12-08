/**
 * Utilidades de fecha basadas en fechas de calendario locales (`YYYY-MM-DD`).
 *
 * Por qué: un recordatorio "todos los días a las 8:00" debe sonar a las 8:00 de
 * la hora local aunque cambie el horario de verano. Por eso guardamos fecha y
 * hora "de pared" y solo convertimos a instante (Date) en la zona horaria
 * actual del dispositivo en el momento de programar la notificación.
 *
 * La aritmética de días se hace con números de día en UTC (sin DST), así que
 * sumar días nunca produce saltos de 23/25 horas.
 */
import type { LocalDate, LocalTime, Weekday } from './types';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MS_PER_DAY = 86_400_000;

export interface DateParts {
  y: number;
  m: number; // 1-12
  d: number;
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export function isValidLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1970 || y > 2200 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function isValidLocalTime(value: unknown): value is LocalTime {
  return typeof value === 'string' && TIME_RE.test(value);
}

export function parseDate(value: LocalDate): DateParts {
  const m = DATE_RE.exec(value);
  if (!m) throw new Error(`Fecha no válida: ${value}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

export function parseTime(value: LocalTime): { h: number; min: number } {
  const m = TIME_RE.exec(value);
  if (!m) throw new Error(`Hora no válida: ${value}`);
  return { h: Number(m[1]), min: Number(m[2]) };
}

export function formatDateParts(p: DateParts): LocalDate {
  return `${pad(p.y, 4)}-${pad(p.m)}-${pad(p.d)}`;
}

export function formatTime(h: number, min: number): LocalTime {
  return `${pad(h)}:${pad(min)}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Número de día absoluto (días desde 1970-01-01), independiente de DST. */
export function toDayNumber(date: LocalDate): number {
  const { y, m, d } = parseDate(date);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromDayNumber(n: number): LocalDate {
  const dt = new Date(n * MS_PER_DAY);
  return formatDateParts({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Suma meses fijando el día (recortado al último día si el mes es más corto). */
export function addMonthsClamped(date: LocalDate, months: number, anchorDay?: number): LocalDate {
  const { y, m, d } = parseDate(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return formatDateParts({ y: ny, m: nm, d: day });
}

export function diffDays(a: LocalDate, b: LocalDate): number {
  return toDayNumber(a) - toDayNumber(b);
}

export function weekdayOf(date: LocalDate): Weekday {
  // 1970-01-01 fue jueves (4).
  return ((((toDayNumber(date) + 4) % 7) + 7) % 7) as Weekday;
}

/** Lunes de la semana de `date` (semana europea: lunes a domingo). */
export function startOfWeekMonday(date: LocalDate): LocalDate {
  const wd = weekdayOf(date);
  const offset = (wd + 6) % 7; // lunes=0 … domingo=6
  return addDays(date, -offset);
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0; // el formato ISO ordena lexicográficamente
}

export function maxDate(a: LocalDate, b: LocalDate): LocalDate {
  return a >= b ? a : b;
}

/** Fecha local (zona del dispositivo) de un instante. */
export function localDateOf(instant: Date): LocalDate {
  return formatDateParts({ y: instant.getFullYear(), m: instant.getMonth() + 1, d: instant.getDate() });
}

export function localTimeOf(instant: Date): LocalTime {
  return formatTime(instant.getHours(), instant.getMinutes());
}

/**
 * Convierte fecha + hora de pared a un instante en la zona horaria actual del
 * dispositivo. Si la hora no existe (salto de DST de primavera), el motor JS la
 * desplaza hacia delante (p. ej. 02:30 → 03:30), que es el comportamiento deseado
 * para un recordatorio: sonar en vez de perderse.
 */
export function toInstant(date: LocalDate, time: LocalTime): Date {
  const { y, m, d } = parseDate(date);
  const { h, min } = parseTime(time);
  return new Date(y, m - 1, d, h, min, 0, 0);
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Fecha de inicio de mes y número de días para dibujar el calendario mensual. */
export function monthMatrix(year: number, month: number): LocalDate[][] {
  const first = formatDateParts({ y: year, m: month, d: 1 });
  let cursor = startOfWeekMonday(first);
  const weeks: LocalDate[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: LocalDate[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  // Recorta la última semana si es enteramente del mes siguiente.
  const last = weeks[weeks.length - 1];
  if (parseDate(last[0]).m !== month) weeks.pop();
  return weeks;
}
