/** Formato de fechas en español sin depender de Intl (consistente en Hermes/Android/iOS). */
import { addDays, diffDays, parseDate, weekdayOf } from '../domain/dates';
import type { LocalDate } from '../domain/types';

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const WEEKDAYS_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export function formatLongDate(date: LocalDate): string {
  const { d, m, y } = parseDate(date);
  return `${WEEKDAYS[weekdayOf(date)]}, ${d} de ${MONTHS[m - 1]} de ${y}`;
}

export function formatMonthYear(y: number, m: number): string {
  return `${MONTHS[m - 1].charAt(0).toUpperCase()}${MONTHS[m - 1].slice(1)} ${y}`;
}

/** "hoy", "mañana", "ayer", "el viernes 11 de diciembre", "el 3 de marzo de 2027". */
export function formatRelativeDate(date: LocalDate, today: LocalDate): string {
  const diff = diffDays(date, today);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === 2) return 'pasado mañana';
  if (diff === -1) return 'ayer';
  const { d, m, y } = parseDate(date);
  const { y: ty } = parseDate(today);
  const base = `${d} de ${MONTHS[m - 1]}${y !== ty ? ` de ${y}` : ''}`;
  if (diff > 0 && diff < 7) return `el ${WEEKDAYS[weekdayOf(date)]} ${base}`;
  return `el ${base}`;
}

export function formatShortDate(date: LocalDate, today: LocalDate): string {
  const diff = diffDays(date, today);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  if (diff === -1) return 'Ayer';
  const { d, m } = parseDate(date);
  return `${WEEKDAYS[weekdayOf(date)].slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

/** "en 25 min", "en 3 h", "hace 2 h". */
export function formatCountdown(target: Date, now: Date): string {
  const mins = Math.round((target.getTime() - now.getTime()) / 60000);
  const abs = Math.abs(mins);
  const txt = abs < 60 ? `${abs} min` : abs < 48 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} días`;
  if (abs === 0) return 'ahora';
  return mins > 0 ? `en ${txt}` : `hace ${txt}`;
}

export function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

export { addDays };
