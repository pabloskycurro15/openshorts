import type { ReminderEvent } from '../../services/ReminderService';
import { toDTO } from './JarvisCommandHandler';
import type { JarvisEvent } from './protocol';

/** Traduce un evento interno al formato público de JARVIS. */
export function toJarvisEvent(e: ReminderEvent, id: string, now: Date, timeZone: string): JarvisEvent {
  const base = { id, occurredAt: now.toISOString() };
  switch (e.type) {
    case 'created':
      return { ...base, type: 'reminder.created', reminder: toDTO(e.reminder, timeZone) };
    case 'updated':
    case 'uncompleted':
      return { ...base, type: 'reminder.updated', reminder: toDTO(e.reminder, timeZone) };
    case 'completed':
      return { ...base, type: 'reminder.completed', reminder: toDTO(e.reminder, timeZone), occurrenceDate: e.occurrenceDate };
    case 'deleted':
      return { ...base, type: 'reminder.deleted', reminderId: e.id };
    case 'imported':
    case 'synced':
      return { ...base, type: 'reminders.imported' };
  }
}
