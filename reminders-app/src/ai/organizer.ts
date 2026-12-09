/**
 * Organizador inteligente. Envía a Gemini SOLO lo imprescindible de los
 * pendientes próximos (título, fecha, hora, categoría, prioridad) con
 * referencias cortas ("r1"…): ni ids internos ni notas. Las sugerencias
 * vuelven validadas y nunca se aplican sin confirmación del usuario.
 */
import { addDays, isValidLocalDate, isValidLocalTime, localDateOf, parseTime } from '../domain/dates';
import type { LocalDate, LocalTime, Occurrence, Priority, Reminder } from '../domain/types';
import { isPriority } from '../domain/validation';
import { categoryMeta, PRIORITY_META } from '../domain/catalog';
import { parseModelJson, type AiTransport } from './GeminiClient';
import { nowContext, ORGANIZER_SYSTEM_PROMPT } from './prompts';

export interface SuggestedChange {
  reminderId: string;
  title: string;
  action: 'reschedule' | 'set_priority';
  date: LocalDate | null;
  time: LocalTime | null;
  priority: Priority | null;
  reason: string;
}

export interface OrganizerResult {
  summary: string;
  order: { reminderId: string; title: string; reason: string }[];
  changes: SuggestedChange[];
  tips: string[];
  conflicts: Conflict[];
  sentCount: number;
}

export interface Conflict {
  date: LocalDate;
  a: Reminder;
  b: Reminder;
  minutesApart: number;
}

/** Conflictos de horario: dos apariciones el mismo día a menos de `windowMin` minutos. */
export function detectConflicts(occurrences: Occurrence[], windowMin = 30): Conflict[] {
  const pending = occurrences.filter((o) => !o.completed);
  const out: Conflict[] = [];
  for (let i = 0; i < pending.length; i++) {
    for (let j = i + 1; j < pending.length; j++) {
      const a = pending[i];
      const b = pending[j];
      if (a.date !== b.date || a.reminder.id === b.reminder.id) continue;
      const ta = parseTime(a.time);
      const tb = parseTime(b.time);
      const diff = Math.abs(ta.h * 60 + ta.min - (tb.h * 60 + tb.min));
      if (diff < windowMin) out.push({ date: a.date, a: a.reminder, b: b.reminder, minutesApart: diff });
    }
  }
  return out;
}

/** Payload mínimo que se enviará (se muestra al usuario antes de enviarlo). */
export function buildOrganizerPayload(reminders: Reminder[], now: Date, days = 7, max = 40) {
  const today = localDateOf(now);
  const end = addDays(today, days);
  const relevant = reminders
    .filter((r) => r.status === 'pending' && r.date <= end)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, max);
  const refs = new Map<string, Reminder>();
  const items = relevant.map((r, i) => {
    const ref = `r${i + 1}`;
    refs.set(ref, r);
    return {
      ref,
      title: r.title,
      date: r.date,
      time: r.time,
      category: categoryMeta(r.category).label,
      priority: PRIORITY_META[r.priority].label,
      overdue: r.date < today,
      repeats: r.recurrence.freq !== 'none',
    };
  });
  return { items, refs };
}

export async function organize(
  transport: AiTransport,
  reminders: Reminder[],
  occurrences: Occurrence[],
  now: Date,
  timeZone: string,
  memory = '',
): Promise<OrganizerResult> {
  const { items, refs } = buildOrganizerPayload(reminders, now);
  const conflicts = detectConflicts(occurrences);
  if (items.length === 0) {
    return { summary: 'No tienes tareas pendientes en los próximos 7 días. ¡Buen trabajo!', order: [], changes: [], tips: [], conflicts, sentCount: 0 };
  }
  const user = `${nowContext(now, timeZone)}\n${memory ? `${memory}\n` : ''}Tareas pendientes (próximos 7 días y vencidas):\n${JSON.stringify(items)}`;
  const raw = parseModelJson(await transport.generateJson(ORGANIZER_SYSTEM_PROMPT, user)) as Record<string, unknown>;
  return { ...validateOrganizerOutput(raw, refs, localDateOf(now)), conflicts, sentCount: items.length };
}

export function validateOrganizerOutput(raw: Record<string, unknown>, refs: Map<string, Reminder>, today: LocalDate) {
  const text = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const order = (Array.isArray(raw?.order) ? raw.order : [])
    .map((o: any) => ({ r: refs.get(o?.ref), reason: text(o?.reason, 200) }))
    .filter((x): x is { r: Reminder; reason: string } => !!x.r)
    .slice(0, 8)
    .map((x) => ({ reminderId: x.r.id, title: x.r.title, reason: x.reason }));

  const changes: SuggestedChange[] = [];
  for (const c of Array.isArray(raw?.changes) ? raw.changes : []) {
    const r = refs.get((c as any)?.ref);
    if (!r) continue; // la IA no puede referirse a tareas inexistentes
    const action = (c as any).action;
    if (action === 'reschedule') {
      const date = isValidLocalDate((c as any).date) && (c as any).date >= today ? (c as any).date : null;
      const time = isValidLocalTime((c as any).time) ? (c as any).time : null;
      if (!date && !time) continue;
      changes.push({ reminderId: r.id, title: r.title, action, date, time, priority: null, reason: text((c as any).reason, 200) });
    } else if (action === 'set_priority' && isPriority((c as any).priority) && (c as any).priority !== r.priority) {
      changes.push({ reminderId: r.id, title: r.title, action, date: null, time: null, priority: (c as any).priority, reason: text((c as any).reason, 200) });
    }
    if (changes.length >= 5) break;
  }
  const tips = (Array.isArray(raw?.tips) ? raw.tips : []).map((t) => text(t, 200)).filter(Boolean).slice(0, 3);
  return { summary: text(raw?.summary, 800) || 'Aquí tienes una propuesta de organización.', order, changes, tips };
}
