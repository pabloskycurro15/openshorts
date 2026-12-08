/**
 * Convierte la salida (no confiable) de Gemini en una orden validada.
 * Cualquier campo inválido se descarta; si falta algo imprescindible se marca
 * como "missing" para que el asistente pregunte en vez de suponer.
 */
import { localDateOf, localTimeOf } from '../domain/dates';
import type { CategoryId, LocalDate, LocalTime, Priority, Recurrence, Weekday } from '../domain/types';
import { NO_RECURRENCE } from '../domain/types';
import { isCategoryId, isPriority, TITLE_MAX } from '../domain/validation';
import { ambiguousTimeOptions, resolveDateExpr, resolveTime, type DateExpr } from './dateResolver';

export interface ReminderDraft {
  title: string;
  notes: string;
  category: CategoryId;
  priority: Priority;
  date: LocalDate | null;
  time: LocalTime | null;
  recurrence: Recurrence;
}

export type MissingField = 'title' | 'date' | 'time';

export type AssistantCommand =
  | { type: 'create'; draft: ReminderDraft; missing: MissingField[]; timeOptions: LocalTime[]; question: string | null }
  | { type: 'list_today' }
  | { type: 'next' }
  | { type: 'list_pending' }
  | { type: 'list_date'; date: LocalDate }
  | { type: 'complete'; target: string }
  | { type: 'delete'; target: string }
  | { type: 'reschedule'; target: string; date: LocalDate | null; time: LocalTime | null }
  | { type: 'organize' }
  | { type: 'reply'; text: string }
  | { type: 'unknown'; question: string | null };

const INTENTS = [
  'create_reminder',
  'list_today',
  'next_reminder',
  'list_pending',
  'list_date',
  'complete_reminder',
  'delete_reminder',
  'reschedule_reminder',
  'organize',
  'smalltalk',
  'unknown',
] as const;

const str = (v: unknown, max = 500): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function parseRecurrence(raw: unknown, today: LocalDate): Recurrence {
  if (!raw || typeof raw !== 'object') return { ...NO_RECURRENCE };
  const r = raw as Record<string, unknown>;
  const freq = r.freq;
  if (freq !== 'daily' && freq !== 'weekly' && freq !== 'monthly') return { ...NO_RECURRENCE };
  const interval = Number.isInteger(r.interval) && (r.interval as number) >= 1 && (r.interval as number) <= 365 ? (r.interval as number) : 1;
  const weekdays = Array.isArray(r.weekdays)
    ? (Array.from(new Set(r.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))) as Weekday[]).sort()
    : [];
  const until = resolveDateExpr(r.until as DateExpr, today);
  return { freq, interval, weekdays: freq === 'weekly' ? weekdays : [], until: until && until >= today ? until : null };
}

export function interpretCommand(raw: unknown, now: Date): AssistantCommand {
  if (!raw || typeof raw !== 'object') return { type: 'unknown', question: null };
  const o = raw as Record<string, unknown>;
  const intent = (INTENTS as readonly string[]).includes(o.intent as string) ? (o.intent as (typeof INTENTS)[number]) : 'unknown';
  const today = localDateOf(now);
  const question = str(o.question, 300);
  const date = resolveDateExpr(o.date as DateExpr, today);
  const time = resolveTime(o.time as { hour: number; minute: number });
  const target = str(o.target, 120);

  switch (intent) {
    case 'create_reminder': {
      const rawTitle = str(o.title, TITLE_MAX);
      const recurrence = parseRecurrence(o.recurrence, today);
      let finalDate = date;
      if (!finalDate && recurrence.freq !== 'none') {
        // Repetitivo sin fecha de inicio: hoy si la hora aún no ha pasado, si no mañana.
        finalDate = time && time > localTimeOf(now) ? today : localDateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      }
      const missing: MissingField[] = [];
      if (!rawTitle) missing.push('title');
      if (!finalDate) missing.push('date');
      if (!time) missing.push('time');
      const timeOptions = time && o.timeAmbiguous === true ? ambiguousTimeOptions(time) : [];
      const draft: ReminderDraft = {
        title: rawTitle ? capitalize(rawTitle) : '',
        notes: str(o.notes, 2000) ?? '',
        category: isCategoryId(o.category) && !String(o.category).startsWith('custom:') ? (o.category as CategoryId) : 'other',
        priority: isPriority(o.priority) ? o.priority : 'medium',
        date: finalDate,
        time,
        recurrence,
      };
      return { type: 'create', draft, missing, timeOptions: timeOptions.length > 1 ? timeOptions : [], question };
    }
    case 'list_today':
      return { type: 'list_today' };
    case 'next_reminder':
      return { type: 'next' };
    case 'list_pending':
      return { type: 'list_pending' };
    case 'list_date':
      return date ? { type: 'list_date', date } : { type: 'list_today' };
    case 'complete_reminder':
      return target ? { type: 'complete', target } : { type: 'unknown', question: question ?? '¿Qué tarea quieres marcar como completada?' };
    case 'delete_reminder':
      return target ? { type: 'delete', target } : { type: 'unknown', question: question ?? '¿Qué recordatorio quieres eliminar?' };
    case 'reschedule_reminder':
      if (!target) return { type: 'unknown', question: question ?? '¿Qué recordatorio quieres cambiar?' };
      if (!date && !time) return { type: 'unknown', question: question ?? '¿A qué fecha u hora lo cambio?' };
      return { type: 'reschedule', target, date, time };
    case 'organize':
      return { type: 'organize' };
    case 'smalltalk':
      return { type: 'reply', text: str(o.reply, 600) ?? '¡Aquí estoy! ¿En qué te ayudo con tus recordatorios?' };
    default:
      return { type: 'unknown', question };
  }
}

/**
 * Intérprete local mínimo (sin IA) para consultas frecuentes. Permite usar el
 * asistente de voz para consultar aunque Gemini no esté configurado.
 */
export function interpretLocally(text: string, now: Date): AssistantCommand | null {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[¿?¡!.,]/g, ' ')
    .trim();
  const today = localDateOf(now);
  const completeMatch = /^(?:marca(?:r)?(?: como)? (?:completad[ao]|hech[ao])|completa(?:r)?|he (?:terminado|hecho)|ya (?:he )?(?:hecho|terminado))\s+(?:la tarea de |el recordatorio de |la tarea |el recordatorio |la |el )?(.+)$/.exec(s);
  if (completeMatch) {
    const target = completeMatch[1].replace(/\s*(como )?(completad[ao]|hech[ao])$/, '').trim();
    if (target) return { type: 'complete', target };
  }
  const markAsMatch = /^marca(?:r)? (?:la tarea de |el recordatorio de |la |el )?(.+?) como (?:completad[ao]|hech[ao])$/.exec(s);
  if (markAsMatch) return { type: 'complete', target: markAsMatch[1] };
  if (/\bproxim[oa] recordatorio\b|\bque (me )?toca\b|\bsiguiente recordatorio\b/.test(s)) return { type: 'next' };
  if (/\bpendientes?\b/.test(s)) return { type: 'list_pending' };
  if (/\bmanana\b/.test(s) && /\bque tengo\b/.test(s) && !/recuerdame/.test(s)) {
    return { type: 'list_date', date: resolveDateExpr({ kind: 'relative_days', amount: 1 }, today)! };
  }
  if (/\bhoy\b/.test(s) && /\b(que|tengo|tareas|hacer)\b/.test(s) && !/recuerdame|anade|crea/.test(s)) return { type: 'list_today' };
  if (/\borganiza|resume|resumen\b/.test(s)) return { type: 'organize' };
  return null;
}
