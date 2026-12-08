/**
 * Cálculo de apariciones de recordatorios repetitivos.
 *
 * Todas las funciones trabajan con fechas de calendario locales, de modo que
 * los cambios de hora (DST) y la duración variable de los meses no afectan al
 * resultado. Las apariciones se calculan siempre desde el ancla (`startDate`)
 * y no encadenando la anterior, para evitar derivas (31 ene → 28 feb → 28 mar).
 */
import {
  addDays,
  addMonthsClamped,
  diffDays,
  maxDate,
  parseDate,
  startOfWeekMonday,
  weekdayOf,
} from './dates';
import type { LocalDate, Recurrence } from './types';

export interface RecurringLike {
  startDate: LocalDate;
  recurrence: Recurrence;
}

/** Salvaguarda para bucles día a día (≈ 10 años). */
const MAX_SCAN_DAYS = 3660;

function effectiveWeekdays(item: RecurringLike): number[] {
  const wds = item.recurrence.weekdays;
  return wds.length > 0 ? wds : [weekdayOf(item.startDate)];
}

/** ¿Es `date` una aparición de la regla? */
export function isOccurrence(item: RecurringLike, date: LocalDate): boolean {
  const { startDate, recurrence: r } = item;
  if (date < startDate) return false;
  if (r.until && date > r.until) return false;
  const interval = Math.max(1, Math.floor(r.interval || 1));
  switch (r.freq) {
    case 'none':
      return date === startDate;
    case 'daily':
      return diffDays(date, startDate) % interval === 0;
    case 'weekly': {
      if (!effectiveWeekdays(item).includes(weekdayOf(date))) return false;
      const weeks = Math.floor(diffDays(startOfWeekMonday(date), startOfWeekMonday(startDate)) / 7);
      return weeks % interval === 0;
    }
    case 'monthly': {
      const s = parseDate(startDate);
      const t = parseDate(date);
      const months = (t.y - s.y) * 12 + (t.m - s.m);
      if (months < 0 || months % interval !== 0) return false;
      return addMonthsClamped(startDate, months, s.d) === date;
    }
    default:
      return false;
  }
}

/** Primera aparición en o después de `from`, o `null` si ya no hay más. */
export function firstOccurrenceOnOrAfter(item: RecurringLike, from: LocalDate): LocalDate | null {
  const { startDate, recurrence: r } = item;
  const begin = maxDate(from, startDate);
  const interval = Math.max(1, Math.floor(r.interval || 1));
  let candidate: LocalDate | null = null;

  switch (r.freq) {
    case 'none':
      candidate = startDate >= from ? startDate : null;
      break;
    case 'daily': {
      const k = Math.ceil(diffDays(begin, startDate) / interval);
      candidate = addDays(startDate, k * interval);
      break;
    }
    case 'weekly': {
      let d = begin;
      for (let i = 0; i < MAX_SCAN_DAYS; i++) {
        if (r.until && d > r.until) return null;
        if (isOccurrence(item, d)) {
          candidate = d;
          break;
        }
        d = addDays(d, 1);
      }
      break;
    }
    case 'monthly': {
      const s = parseDate(startDate);
      const b = parseDate(begin);
      let k = Math.max(0, Math.floor(((b.y - s.y) * 12 + (b.m - s.m)) / interval) - 1);
      for (let i = 0; i < 1200; i++, k++) {
        const d = addMonthsClamped(startDate, k * interval, s.d);
        if (d >= begin) {
          candidate = d;
          break;
        }
      }
      break;
    }
  }

  if (candidate && r.until && candidate > r.until) return null;
  return candidate;
}

/** Primera aparición estrictamente posterior a `date`. */
export function nextOccurrenceAfter(item: RecurringLike, date: LocalDate): LocalDate | null {
  return firstOccurrenceOnOrAfter(item, addDays(date, 1));
}

/** Apariciones entre `from` y `to` (ambas inclusive), como máximo `limit`. */
export function occurrencesBetween(
  item: RecurringLike,
  from: LocalDate,
  to: LocalDate,
  limit = 1000,
): LocalDate[] {
  const out: LocalDate[] = [];
  let d = firstOccurrenceOnOrAfter(item, from);
  while (d && d <= to && out.length < limit) {
    out.push(d);
    d = nextOccurrenceAfter(item, d);
  }
  return out;
}

const WEEKDAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Descripción legible en español de una regla. */
export function describeRecurrence(item: RecurringLike): string {
  const r = item.recurrence;
  const n = Math.max(1, r.interval);
  let text: string;
  switch (r.freq) {
    case 'none':
      return 'No se repite';
    case 'daily':
      text = n === 1 ? 'Cada día' : `Cada ${n} días`;
      break;
    case 'weekly': {
      const days = effectiveWeekdays(item)
        .slice()
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        .map((d) => WEEKDAY_NAMES[d]);
      const base = n === 1 ? 'Cada semana' : `Cada ${n} semanas`;
      text = days.length === 7 && n === 1 ? 'Cada día' : `${base}: ${days.join(', ')}`;
      break;
    }
    case 'monthly': {
      const day = parseDate(item.startDate).d;
      text = `${n === 1 ? 'Cada mes' : `Cada ${n} meses`}, el día ${day}`;
      break;
    }
  }
  return r.until ? `${text} hasta el ${r.until.split('-').reverse().join('/')}` : text;
}
