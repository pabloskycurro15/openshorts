/**
 * Validación de datos de recordatorios. Se aplica a TODAS las vías de entrada:
 * formulario, asistente IA, importación de copias de seguridad y JARVIS.
 */
import { isValidLocalDate, isValidLocalTime } from './dates';
import {
  BUILTIN_CATEGORIES,
  NO_RECURRENCE,
  PRIORITIES,
  RECURRENCE_FREQUENCIES,
  type CategoryId,
  type Priority,
  type Recurrence,
  type ReminderInput,
  type Weekday,
} from './types';

export const TITLE_MAX = 200;
export const NOTES_MAX = 2000;

export type ValidationErrors = Partial<Record<'title' | 'notes' | 'category' | 'priority' | 'date' | 'time' | 'recurrence', string>>;

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: ValidationErrors };

export interface NormalizedReminderInput {
  title: string;
  notes: string;
  category: CategoryId;
  priority: Priority;
  date: string;
  time: string;
  recurrence: Recurrence;
}

export function isCategoryId(value: unknown): value is CategoryId {
  if (typeof value !== 'string') return false;
  if ((BUILTIN_CATEGORIES as readonly string[]).includes(value)) return true;
  return /^custom:[A-Za-z0-9-]{1,64}$/.test(value);
}

export function isPriority(value: unknown): value is Priority {
  return typeof value === 'string' && (PRIORITIES as readonly string[]).includes(value);
}

export function validateRecurrence(value: unknown, startDate?: string): ValidationResult<Recurrence> {
  if (value == null) return { ok: true, value: { ...NO_RECURRENCE } };
  if (typeof value !== 'object') return { ok: false, errors: { recurrence: 'Repetición no válida' } };
  const r = value as Partial<Recurrence>;
  if (!r.freq || !(RECURRENCE_FREQUENCIES as readonly string[]).includes(r.freq)) {
    return { ok: false, errors: { recurrence: 'Tipo de repetición no válido' } };
  }
  const interval = r.interval ?? 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
    return { ok: false, errors: { recurrence: 'El intervalo debe estar entre 1 y 365' } };
  }
  const weekdays = Array.isArray(r.weekdays) ? r.weekdays : [];
  if (!weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    return { ok: false, errors: { recurrence: 'Días de la semana no válidos' } };
  }
  const until = r.until ?? null;
  if (until !== null && !isValidLocalDate(until)) {
    return { ok: false, errors: { recurrence: 'Fecha de finalización no válida' } };
  }
  if (until && startDate && until < startDate) {
    return { ok: false, errors: { recurrence: 'La fecha de finalización es anterior al inicio' } };
  }
  const uniqueDays = Array.from(new Set(weekdays)).sort() as Weekday[];
  return {
    ok: true,
    value: {
      freq: r.freq,
      interval: r.freq === 'none' ? 1 : interval,
      weekdays: r.freq === 'weekly' ? uniqueDays : [],
      until: r.freq === 'none' ? null : until,
    },
  };
}

export function validateReminderInput(input: unknown): ValidationResult<NormalizedReminderInput> {
  const errors: ValidationErrors = {};
  if (!input || typeof input !== 'object') {
    return { ok: false, errors: { title: 'Datos no válidos' } };
  }
  const i = input as Partial<ReminderInput>;

  const title = typeof i.title === 'string' ? i.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) errors.title = 'El título es obligatorio';
  else if (title.length > TITLE_MAX) errors.title = `Máximo ${TITLE_MAX} caracteres`;

  const notes = typeof i.notes === 'string' ? i.notes.trim() : '';
  if (notes.length > NOTES_MAX) errors.notes = `Máximo ${NOTES_MAX} caracteres`;

  const category = i.category ?? 'other';
  if (!isCategoryId(category)) errors.category = 'Categoría no válida';

  const priority = i.priority ?? 'medium';
  if (!isPriority(priority)) errors.priority = 'Prioridad no válida';

  if (!isValidLocalDate(i.date)) errors.date = 'Fecha no válida';
  if (!isValidLocalTime(i.time)) errors.time = 'Hora no válida';

  const rec = validateRecurrence(i.recurrence, isValidLocalDate(i.date) ? i.date : undefined);
  if (!rec.ok) Object.assign(errors, rec.errors);

  if (Object.keys(errors).length > 0 || !rec.ok) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      notes,
      category: category as CategoryId,
      priority: priority as Priority,
      date: i.date as string,
      time: i.time as string,
      recurrence: rec.value,
    },
  };
}
