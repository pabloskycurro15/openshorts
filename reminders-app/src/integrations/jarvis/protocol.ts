/**
 * Protocolo JARVIS ↔ app de recordatorios. Versión 1.
 * Documentación completa: docs/JARVIS_API.md
 *
 * Cualquier cambio incompatible debe incrementar JARVIS_API_MAJOR.
 */
import type { CategoryId, LocalDate, LocalTime, Priority, Recurrence, ReminderStatus } from '../../domain/types';

export const JARVIS_API_MAJOR = 1;
export const JARVIS_API_VERSION = '1.0';
export const JARVIS_API_PREFIX = `/api/v${JARVIS_API_MAJOR}`;

/** Representación pública de un recordatorio (estable entre versiones de la app). */
export interface ReminderDTO {
  id: string;
  title: string;
  notes: string;
  category: CategoryId;
  priority: Priority;
  startDate: LocalDate;
  /** Próxima aparición pendiente. */
  date: LocalDate;
  time: LocalTime;
  /** Zona horaria del dispositivo, para que JARVIS interprete fecha+hora. */
  timeZone: string;
  recurrence: Recurrence;
  status: ReminderStatus;
  completedAt: string | null;
  updatedAt: string;
}

export const JARVIS_OPERATIONS = [
  'getReminders',
  'getTodayTasks',
  'getNextReminder',
  'createReminder',
  'updateReminder',
  'completeReminder',
  'deleteReminder',
] as const;
export type JarvisOperation = (typeof JARVIS_OPERATIONS)[number];
export const WRITE_OPERATIONS: JarvisOperation[] = ['createReminder', 'updateReminder', 'completeReminder', 'deleteReminder'];

export interface JarvisCommand {
  id: string;
  op: JarvisOperation;
  params?: Record<string, unknown>;
}

export type JarvisErrorCode = 'bad_request' | 'not_found' | 'forbidden' | 'validation' | 'unsupported' | 'internal';

export type JarvisResult =
  | { id: string; ok: true; data: unknown }
  | { id: string; ok: false; error: { code: JarvisErrorCode; message: string } };

export type JarvisEventType = 'reminder.created' | 'reminder.updated' | 'reminder.completed' | 'reminder.deleted' | 'reminders.imported';

export interface JarvisEvent {
  id: string;
  type: JarvisEventType;
  occurredAt: string;
  reminder?: ReminderDTO;
  reminderId?: string;
  occurrenceDate?: LocalDate;
}

export interface HealthResponse {
  status: 'ok';
  apiVersion: string;
  name?: string;
}
