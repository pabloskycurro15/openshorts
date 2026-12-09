/**
 * Tipos del dominio. Este módulo no depende de React Native ni de Expo,
 * por lo que puede probarse en Node y reutilizarse desde cualquier capa
 * (UI, asistente, integración JARVIS).
 */

import type { ReminderExtras } from './extras';

/** Fecha local de calendario, formato `YYYY-MM-DD` (sin zona horaria). */
export type LocalDate = string;
/** Hora local de reloj, formato `HH:mm` (24 h). */
export type LocalTime = string;

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const BUILTIN_CATEGORIES = [
  'study',
  'exam',
  'homework',
  'appointment',
  'event',
  'habit',
  'daily',
  'other',
] as const;
export type BuiltinCategoryId = (typeof BUILTIN_CATEGORIES)[number];
/** Id de categoría: una de las predefinidas o `custom:<uuid>` para las personalizadas. */
export type CategoryId = BuiltinCategoryId | `custom:${string}`;

export interface CustomCategory {
  id: `custom:${string}`;
  name: string;
  color: string;
}

export const RECURRENCE_FREQUENCIES = ['none', 'daily', 'weekly', 'monthly'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** 0 = domingo … 6 = sábado (igual que `Date#getDay`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Regla de repetición.
 * - `daily` + `interval` N  → cada N días ("cada día" es N = 1).
 * - `weekly` + `weekdays`   → días concretos de la semana, cada `interval` semanas.
 * - `monthly`               → el mismo día del mes que `startDate`, cada `interval` meses.
 *   Si el mes no tiene ese día (p. ej. 31), se usa el último día del mes.
 * - `until`                 → fecha final inclusiva; `null` = sin fin.
 */
export interface Recurrence {
  freq: RecurrenceFrequency;
  interval: number;
  weekdays: Weekday[];
  until: LocalDate | null;
}

export const NO_RECURRENCE: Recurrence = { freq: 'none', interval: 1, weekdays: [], until: null };

export type ReminderStatus = 'pending' | 'completed';

export interface Reminder extends ReminderExtras {
  id: string;
  title: string;
  notes: string;
  category: CategoryId;
  priority: Priority;
  /** Primera fecha (ancla de la repetición). */
  startDate: LocalDate;
  /** Fecha de la próxima aparición pendiente (en no repetitivos = startDate). */
  date: LocalDate;
  time: LocalTime;
  recurrence: Recurrence;
  status: ReminderStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Datos que el usuario (o la IA, o JARVIS) puede proporcionar al crear un recordatorio. */
export interface ReminderInput {
  title: string;
  notes?: string;
  category?: CategoryId;
  priority?: Priority;
  date: LocalDate;
  time: LocalTime;
  recurrence?: Recurrence;
  profile?: ReminderExtras['profile'];
  durationMin?: number | null;
  locked?: boolean;
  subtasks?: ReminderExtras['subtasks'];
  tripId?: string | null;
}

export type ReminderPatch = Partial<ReminderInput>;

/** Una aparición concreta (para calendario y listas). */
export interface Occurrence {
  reminder: Reminder;
  date: LocalDate;
  time: LocalTime;
  completed: boolean;
}

export interface Completion {
  reminderId: string;
  occurrenceDate: LocalDate;
  completedAt: string;
}
