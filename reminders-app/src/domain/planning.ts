/**
 * Planificación con los datos reales del usuario (sin IA y sin red):
 *
 *  - proposeDayPlan: reorganiza un día. Detecta solapamientos, tareas atrasadas
 *    y la prioridad/duración de cada una. Nunca mueve lo que tiene horario fijo
 *    ni las repeticiones (cambiar una serie entera no es una decisión menor).
 *    Devuelve una PROPUESTA: no cambia nada hasta que el usuario la acepta.
 *  - forecastLoad: predicción de sobrecarga para los próximos días.
 *  - rankNext: "¿qué hago primero?", con los motivos de cada puesto.
 */
import { addDays, parseTime, formatTime } from './dates';
import type { LocalDate, LocalTime, Occurrence, Priority, Reminder } from './types';

/** Duración supuesta cuando el usuario no ha indicado ninguna. */
export const DEFAULT_DURATION = 30;
const STEP = 5;

export interface Workday {
  start: LocalTime;
  end: LocalTime;
  /** Minutos de tareas al día que el usuario considera razonables. */
  capacityMin: number;
}
export const DEFAULT_WORKDAY: Workday = { start: '09:00', end: '21:00', capacityMin: 360 };

const PRIORITY_RANK: Record<Priority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

const toMin = (t: LocalTime) => {
  const { h, min } = parseTime(t);
  return h * 60 + min;
};
const toTime = (m: number): LocalTime => formatTime(Math.floor(m / 60), m % 60);
const roundUp = (m: number) => Math.ceil(m / STEP) * STEP;

export function durationOf(r: Pick<Reminder, 'durationMin'>): { min: number; estimated: boolean } {
  return r.durationMin ? { min: r.durationMin, estimated: false } : { min: DEFAULT_DURATION, estimated: true };
}

export interface PlanItem {
  reminderId: string;
  title: string;
  priority: Priority;
  before: { date: LocalDate; time: LocalTime };
  after: { date: LocalDate; time: LocalTime };
  durationMin: number;
  estimated: boolean;
  /** No se puede mover (horario fijo o repetición). */
  fixed: boolean;
  fixedReason?: 'locked' | 'recurring';
  changed: boolean;
  reason: string;
}

export interface DayPlan {
  date: LocalDate;
  items: PlanItem[];
  /** Pares que se solapaban en el horario original. */
  conflicts: [string, string][];
  totalMin: number;
  capacityMin: number;
  changes: number;
}

interface Block {
  start: number;
  end: number;
}

function overlaps(a: Block, b: Block) {
  return a.start < b.end && b.start < a.end;
}

/**
 * @param day       día a planificar
 * @param occurrences apariciones pendientes de ese día (incluidas las repetitivas)
 * @param overdue   tareas atrasadas de días anteriores (no repetitivas) que se pueden traer
 * @param nowMin    minutos desde medianoche si `day` es hoy; null si es un día futuro
 */
export function proposeDayPlan(day: LocalDate, occurrences: Occurrence[], overdue: Reminder[], workday: Workday, nowMin: number | null): DayPlan {
  const winStart = Math.max(toMin(workday.start), nowMin === null ? 0 : roundUp(nowMin));
  const winEnd = Math.max(toMin(workday.end), winStart);

  type Cand = { r: Reminder; date: LocalDate; time: LocalTime; dur: number; est: boolean; fixed: boolean; fixedReason?: 'locked' | 'recurring'; overdueDays: number };
  const cands: Cand[] = [];
  for (const o of occurrences) {
    if (o.completed) continue;
    const { min, estimated } = durationOf(o.reminder);
    const recurring = o.reminder.recurrence.freq !== 'none';
    const fixed = o.reminder.locked || recurring;
    cands.push({ r: o.reminder, date: o.date, time: o.time, dur: min, est: estimated, fixed, fixedReason: o.reminder.locked ? 'locked' : recurring ? 'recurring' : undefined, overdueDays: 0 });
  }
  const seen = new Set(cands.map((c) => c.r.id));
  for (const r of overdue) {
    if (seen.has(r.id) || r.status !== 'pending' || r.recurrence.freq !== 'none' || r.date >= day || r.locked) continue;
    const { min, estimated } = durationOf(r);
    const overdueDays = Math.round((Date.parse(`${day}T12:00:00`) - Date.parse(`${r.date}T12:00:00`)) / 86_400_000);
    cands.push({ r, date: r.date, time: r.time, dur: min, est: estimated, fixed: false, overdueDays });
  }

  // Solapamientos del horario original (solo entre tareas del propio día).
  const conflicts: [string, string][] = [];
  const sameDay = cands.filter((c) => c.date === day).sort((a, b) => a.time.localeCompare(b.time));
  for (let i = 0; i < sameDay.length; i++) {
    for (let j = i + 1; j < sameDay.length; j++) {
      const a = { start: toMin(sameDay[i].time), end: toMin(sameDay[i].time) + sameDay[i].dur };
      const b = { start: toMin(sameDay[j].time), end: toMin(sameDay[j].time) + sameDay[j].dur };
      if (overlaps(a, b)) conflicts.push([sameDay[i].r.id, sameDay[j].r.id]);
    }
  }

  // Primero se reservan los bloques fijos.
  const occupied: Block[] = cands.filter((c) => c.fixed).map((c) => ({ start: toMin(c.time), end: toMin(c.time) + c.dur }));
  const score = (c: Cand) => PRIORITY_RANK[c.r.priority] * 100 + Math.min(c.overdueDays, 7) * 20 + (c.r.category === 'exam' ? 15 : 0) - toMin(c.time) / 1440;
  const movable = cands.filter((c) => !c.fixed).sort((a, b) => score(b) - score(a));

  const fits = (b: Block) => b.start >= winStart && b.end <= winEnd && !occupied.some((o) => overlaps(o, b));
  /** Hueco libre más cercano a `pref` (primero hacia después, luego hacia antes). */
  const nearestFree = (dur: number, pref: number): number | null => {
    const base = Math.min(Math.max(winStart, Math.ceil(pref / STEP) * STEP), winEnd);
    for (let k = 0; base + k * STEP <= winEnd || base - k * STEP >= winStart; k++) {
      const later = base + k * STEP;
      if (later + dur <= winEnd && fits({ start: later, end: later + dur })) return later;
      const earlier = base - k * STEP;
      if (k > 0 && earlier >= winStart && fits({ start: earlier, end: earlier + dur })) return earlier;
    }
    return null;
  };

  const placed = new Map<string, { date: LocalDate; time: LocalTime; reason: string }>();
  for (const c of movable) {
    const orig = { start: toMin(c.time), end: toMin(c.time) + c.dur };
    if (c.date === day && fits(orig)) {
      occupied.push(orig);
      placed.set(c.r.id, { date: day, time: c.time, reason: 'Se queda donde estaba' });
      continue;
    }
    const why =
      c.date < day
        ? `Atrasada ${c.overdueDays === 1 ? '1 día' : `${c.overdueDays} días`}`
        : nowMin !== null && orig.start < winStart
          ? 'Su hora ya pasó'
          : orig.start < toMin(workday.start) || orig.end > winEnd
            ? 'Fuera de tu horario'
            : 'Se solapaba con otra tarea';
    // Si solo chocaba con otra tarea, se busca lo más cerca posible de su hora; si no, lo antes posible.
    const s = nearestFree(c.dur, why === 'Se solapaba con otra tarea' ? orig.start : winStart);
    if (s !== null) {
      occupied.push({ start: s, end: s + c.dur });
      placed.set(c.r.id, { date: day, time: toTime(s), reason: `${why}: hueco libre a las ${toTime(s)}` });
    } else {
      // No cabe hoy: se propone el día siguiente a la misma hora (o al inicio de la jornada).
      const t = c.date === day && orig.start >= toMin(workday.start) && orig.end <= toMin(workday.end) ? c.time : workday.start;
      placed.set(c.r.id, { date: addDays(day, 1), time: t, reason: `${why}; hoy no queda hueco, pasa a mañana` });
    }
  }

  const items: PlanItem[] = cands.map((c) => {
    const p = placed.get(c.r.id);
    const after = c.fixed || !p ? { date: c.date, time: c.time } : { date: p.date, time: p.time };
    const changed = after.date !== c.date || after.time !== c.time;
    return {
      reminderId: c.r.id,
      title: c.r.title,
      priority: c.r.priority,
      before: { date: c.date, time: c.time },
      after,
      durationMin: c.dur,
      estimated: c.est,
      fixed: c.fixed,
      fixedReason: c.fixedReason,
      changed,
      reason: c.fixed ? (c.fixedReason === 'locked' ? 'Horario fijo: no se toca' : 'Se repite: no se mueve la serie') : (p?.reason ?? ''),
    };
  });
  items.sort((a, b) => (a.after.date + a.after.time).localeCompare(b.after.date + b.after.time));
  const today = items.filter((i) => i.after.date === day);
  return {
    date: day,
    items,
    conflicts,
    totalMin: today.reduce((s, i) => s + i.durationMin, 0),
    capacityMin: workday.capacityMin,
    changes: items.filter((i) => i.changed).length,
  };
}

// ---------------------------------------------------------------- Sobrecarga

export type LoadLevel = 'free' | 'ok' | 'busy' | 'overloaded';

export interface DayLoad {
  date: LocalDate;
  count: number;
  minutes: number;
  /** Cuántas de las duraciones son estimadas. */
  estimated: number;
  important: number;
  level: LoadLevel;
}

export interface LoadAdvice {
  date: LocalDate;
  text: string;
  /** Movimiento sugerido (tarea movible de menor prioridad hacia el día más ligero). */
  move?: { reminderId: string; title: string; to: LocalDate };
}

export function levelFor(minutes: number, count: number, capacity: number): LoadLevel {
  if (count === 0) return 'free';
  if (minutes > capacity || count > 12) return 'overloaded';
  if (minutes > capacity * 0.75 || count > 8) return 'busy';
  return 'ok';
}

export function forecastLoad(occurrences: Occurrence[], from: LocalDate, days: number, capacityMin: number): { days: DayLoad[]; advice: LoadAdvice[] } {
  const loads: DayLoad[] = [];
  const byDay = new Map<LocalDate, Occurrence[]>();
  for (const o of occurrences) {
    if (o.completed) continue;
    const list = byDay.get(o.date) ?? [];
    list.push(o);
    byDay.set(o.date, list);
  }
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const list = byDay.get(date) ?? [];
    let minutes = 0;
    let estimated = 0;
    for (const o of list) {
      const d = durationOf(o.reminder);
      minutes += d.min;
      if (d.estimated) estimated++;
    }
    const important = list.filter((o) => PRIORITY_RANK[o.reminder.priority] >= 2).length;
    loads.push({ date, count: list.length, minutes, estimated, important, level: levelFor(minutes, list.length, capacityMin) });
  }

  const advice: LoadAdvice[] = [];
  for (const d of loads) {
    if (d.level !== 'overloaded' && d.level !== 'busy') continue;
    const lighter = loads.filter((x) => x.date > d.date && (x.level === 'free' || x.level === 'ok')).sort((a, b) => a.minutes - b.minutes)[0];
    const candidates = (byDay.get(d.date) ?? [])
      .filter((o) => o.reminder.recurrence.freq === 'none' && !o.reminder.locked && PRIORITY_RANK[o.reminder.priority] <= 1)
      .sort((a, b) => PRIORITY_RANK[a.reminder.priority] - PRIORITY_RANK[b.reminder.priority]);
    const hours = Math.round((d.minutes / 60) * 10) / 10;
    if (d.level === 'overloaded') {
      const c = candidates[0];
      advice.push({
        date: d.date,
        text: c && lighter
          ? `Ese día suma unas ${hours} h. Si te ayuda, "${c.reminder.title}" podría ir a un día más tranquilo.`
          : `Ese día suma unas ${hours} h. Quizá convenga reservar algo de margen o repartir alguna tarea.`,
        move: c && lighter ? { reminderId: c.reminder.id, title: c.reminder.title, to: lighter.date } : undefined,
      });
    } else {
      advice.push({ date: d.date, text: `Día con bastante actividad (${d.count} tareas, unas ${hours} h). Puede venir bien dejar huecos entre ellas.` });
    }
  }
  return { days: loads, advice };
}

// ---------------------------------------------------------------- ¿Qué hago primero?

export interface Ranked {
  reminder: Reminder;
  score: number;
  reasons: string[];
}

export function rankNext(pending: Reminder[], today: LocalDate, nowMin: number, limit = 5): Ranked[] {
  const out: Ranked[] = [];
  for (const r of pending) {
    if (r.status !== 'pending' || r.date > addDays(today, 2)) continue;
    const reasons: string[] = [];
    let score = PRIORITY_RANK[r.priority] * 12;
    if (r.priority === 'urgent') reasons.push('Es urgente');
    else if (r.priority === 'high') reasons.push('Prioridad alta');
    const t = toMin(r.time);
    if (r.date < today) {
      const days = Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${r.date}T12:00:00`)) / 86_400_000);
      score += 30 + Math.min(days, 7) * 3;
      reasons.push(days === 1 ? 'Lleva 1 día pendiente' : `Lleva ${days} días pendiente`);
    } else if (r.date === today) {
      const until = t - nowMin;
      if (until < 0) {
        score += 26;
        reasons.push('Su hora de hoy ya pasó');
      } else if (until <= 120) {
        score += 30 - Math.floor(until / 10);
        reasons.push(until <= 15 ? 'Empieza ahora mismo' : `Empieza en ${until < 60 ? `${until} min` : `${Math.round(until / 6) / 10} h`}`);
      } else {
        score += 12;
        reasons.push('Es para hoy');
      }
      if (r.locked && until >= 0 && until <= 60) {
        score += 10;
        reasons.push('Tiene hora fija');
      }
    } else {
      score += r.date === addDays(today, 1) ? 4 : 1;
      reasons.push(r.date === addDays(today, 1) ? 'Es para mañana' : 'Es para pasado mañana');
    }
    if (r.category === 'exam') {
      score += 6;
      reasons.push('Es un examen');
    }
    if (r.durationMin && r.durationMin <= 15) {
      score += 5;
      reasons.push('Es rápida');
    }
    const total = r.subtasks.length;
    const done = r.subtasks.filter((s) => s.done).length;
    if (total > 0 && done > 0 && done < total) {
      score += 4;
      reasons.push(`Ya llevas ${done} de ${total} pasos`);
    }
    out.push({ reminder: r, score, reasons });
  }
  out.sort((a, b) => b.score - a.score || (a.reminder.date + a.reminder.time).localeCompare(b.reminder.date + b.reminder.time));
  return out.slice(0, limit);
}

export { toMin as timeToMinutes, toTime as minutesToTime };
