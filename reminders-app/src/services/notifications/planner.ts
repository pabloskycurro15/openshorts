/**
 * Planificación pura de notificaciones (sin dependencias nativas, testeable).
 *
 * Estrategia: "ventana deslizante + conciliación".
 *  - Para cada recordatorio pendiente se calculan sus próximas apariciones
 *    futuras dentro de un horizonte (p. ej. 60 días).
 *  - Se ordenan todas por fecha y se toman las N primeras, donde N respeta el
 *    límite del sistema (iOS: 64 pendientes por app; Android: ~500 alarmas).
 *  - Cada notificación tiene un identificador determinista que incluye la
 *    aparición y un hash del contenido. Al sincronizar, se cancela lo que
 *    sobra y se programa lo que falta: nunca hay duplicados y editar un
 *    recordatorio reemplaza su aviso.
 *  - La ventana se rellena al abrir la app, tras cada cambio y mediante una
 *    tarea periódica en segundo plano.
 */
import { addDays, localDateOf, toInstant } from '../../domain/dates';
import { PRIORITY_META } from '../../domain/catalog';
import { firstOccurrenceOnOrAfter, nextOccurrenceAfter } from '../../domain/recurrence';
import type { Priority, Reminder } from '../../domain/types';

export const REMINDER_PREFIX = 'rem:';
/**
 * Los recordatorios urgentes son una alarma: insisten en estos minutos hasta que
 * se paran, se posponen o se completan. Solo las próximas apariciones insisten
 * tanto (el sistema limita cuántos avisos se pueden programar); las lejanas
 * llevan dos avisos y pasan a cinco cuando se acercan.
 */
export const ALARM_RINGS = [0, 1, 2, 3, 5];
export const ALARM_RINGS_FAR = [0, 2];
export const ALARM_FULL_OCCURRENCES = 3;

/** Identifica una aparición concreta (para recordar que su alarma ya se paró). */
export const alarmKey = (id: string, date: string, time: string) => `${id}:${date}T${time}`;
export const SNOOZE_PREFIX = 'snooze:';

export interface NotificationPrefs {
  sound: boolean;
  vibration: boolean;
}

export interface PlannedNotification {
  identifier: string;
  reminderId: string;
  date: string;
  time: string;
  fireAt: Date;
  title: string;
  body: string;
  channelId: string;
  priority: Priority;
}

export interface PlanOptions {
  maxTotal: number;
  horizonDays: number;
  /** Máximo por recordatorio, para que uno diario no acapare la cuota. */
  maxPerReminder: number;
  /** Alarmas ya paradas por el usuario (`alarmKey`): no vuelven a insistir. */
  stopped?: ReadonlySet<string>;
}

export const CHANNELS = {
  soundVibration: 'reminders_sound_vibration',
  sound: 'reminders_sound',
  vibration: 'reminders_vibration',
  silent: 'reminders_silent',
} as const;

export function channelFor(prefs: NotificationPrefs): string {
  if (prefs.sound && prefs.vibration) return CHANNELS.soundVibration;
  if (prefs.sound) return CHANNELS.sound;
  if (prefs.vibration) return CHANNELS.vibration;
  return CHANNELS.silent;
}

/** Hash djb2 corto para detectar cambios de contenido. */
export function contentHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function notificationBody(r: Reminder): string {
  const parts = [`${r.time}`];
  if (r.priority === 'high' || r.priority === 'urgent') parts.push(`Prioridad ${PRIORITY_META[r.priority].label.toLowerCase()}`);
  if (r.notes) parts.push(r.notes.length > 120 ? `${r.notes.slice(0, 117)}…` : r.notes);
  return parts.join(' · ');
}

export function planNotifications(
  reminders: Reminder[],
  now: Date,
  prefs: NotificationPrefs,
  opts: PlanOptions,
): PlannedNotification[] {
  const today = localDateOf(now);
  const horizon = addDays(today, opts.horizonDays);
  const channelId = channelFor(prefs);
  const all: PlannedNotification[] = [];

  for (const r of reminders) {
    if (r.status !== 'pending') continue;
    const title = r.priority === 'urgent' ? `🚨 ${r.title}` : r.title;
    const body = notificationBody(r);
    const hash = contentHash(`${title}|${body}|${channelId}|${r.priority}`);
    // Empieza en la aparición pendiente actual (puede estar vencida: se omite si ya pasó).
    let d: string | null = firstOccurrenceOnOrAfter(r, r.date);
    let count = 0;
    while (d && d <= horizon && count < opts.maxPerReminder) {
      const fireAt = toInstant(d, r.time);
      if (r.priority === 'urgent') {
        const rings = opts.stopped?.has(alarmKey(r.id, d, r.time)) ? [] : count < ALARM_FULL_OCCURRENCES ? ALARM_RINGS : ALARM_RINGS_FAR;
        let planned = 0;
        for (const min of rings) {
          const at = new Date(fireAt.getTime() + min * 60_000);
          // Al abrir la app a mitad de la alarma, los avisos que faltan se conservan.
          if (at.getTime() <= now.getTime()) continue;
          all.push({
            identifier: `${REMINDER_PREFIX}${r.id}:${d}T${r.time}:${hash}${min ? `:${min}` : ''}`,
            reminderId: r.id,
            date: d,
            time: r.time,
            fireAt: at,
            title,
            body: min ? `Sigue pendiente · ${body}` : `Alarma de Órbita · ${body}`,
            channelId,
            priority: r.priority,
          });
          planned++;
        }
        if (planned) count++;
      } else if (fireAt.getTime() > now.getTime()) {
        all.push({
          identifier: `${REMINDER_PREFIX}${r.id}:${d}T${r.time}:${hash}`,
          reminderId: r.id,
          date: d,
          time: r.time,
          fireAt,
          title,
          body,
          channelId,
          priority: r.priority,
        });
        count++;
      }
      d = r.recurrence.freq === 'none' ? null : nextOccurrenceAfter(r, d);
    }
  }

  all.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.identifier.localeCompare(b.identifier));
  return all.slice(0, opts.maxTotal);
}

export interface ReconcilePlan {
  toCancel: string[];
  toSchedule: PlannedNotification[];
  kept: number;
}

/**
 * Calcula qué cancelar y qué programar. Las notificaciones pospuestas
 * (`snooze:<id>:<ms>`) se conservan solo si su recordatorio sigue pendiente
 * y aún no han vencido.
 */
export function reconcile(
  existingIds: string[],
  desired: PlannedNotification[],
  pendingReminderIds: Set<string>,
  now: Date,
): ReconcilePlan {
  const desiredIds = new Set(desired.map((d) => d.identifier));
  const existing = new Set(existingIds);
  const toCancel: string[] = [];
  let kept = 0;

  for (const id of existingIds) {
    if (id.startsWith(REMINDER_PREFIX)) {
      if (desiredIds.has(id)) kept++;
      else toCancel.push(id);
    } else if (id.startsWith(SNOOZE_PREFIX)) {
      const [, reminderId, ms] = id.split(':');
      if (!pendingReminderIds.has(reminderId) || Number(ms) <= now.getTime()) toCancel.push(id);
    }
    // Identificadores ajenos (otros módulos) no se tocan.
  }
  const toSchedule = desired.filter((d) => !existing.has(d.identifier));
  return { toCancel, toSchedule, kept };
}
