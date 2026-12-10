/**
 * Automatizaciones: reglas "cuando pase X, si se cumple Y, haz Z" que el
 * usuario crea y controla. La lógica es determinista y está aquí (pura y
 * probada); el motor que la ejecuta vive en services/AutomationEngine.
 */
import { addDays, isValidLocalTime } from './dates';
import { isProfileId, SUBTASK_MAX, SUBTASK_TITLE_MAX, type ProfileId } from './extras';
import type { CategoryId, LocalDate, LocalTime, Priority, Reminder, ReminderInput, ReminderPatch } from './types';
import { PRIORITIES } from './types';

export type TriggerType = 'created' | 'completed' | 'daily';
export interface Trigger {
  type: TriggerType;
  /** Solo para `daily`. */
  time?: LocalTime;
}

export interface Conditions {
  profile?: ProfileId | null;
  category?: CategoryId | null;
  priority?: Priority | null;
  titleContains?: string | null;
}

export type Action =
  | { type: 'set_priority'; priority: Priority }
  | { type: 'set_profile'; profile: ProfileId }
  | { type: 'set_duration'; minutes: number }
  | { type: 'add_subtasks'; items: string[] }
  | { type: 'lock' }
  | { type: 'create_followup'; title: string; days: number; time: LocalTime }
  | { type: 'move_overdue_today' }
  | { type: 'raise_due_soon'; days: number; priority: Priority }
  | { type: 'suggest_reschedule' };

export type ActionType = Action['type'];

export interface RunEntry {
  at: string;
  ok: boolean;
  summary: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  conditions: Conditions;
  action: Action;
  history: RunEntry[];
  /** Último día en que se ejecutó una regla diaria. */
  lastRunDate: LocalDate | null;
  createdAt: string;
}

export const HISTORY_MAX = 20;
export const RULE_NAME_MAX = 80;

export const TRIGGER_LABEL: Record<TriggerType, string> = {
  created: 'Al crear un recordatorio',
  completed: 'Al completar un recordatorio',
  daily: 'Cada día a una hora',
};

export const ACTION_LABEL: Record<ActionType, string> = {
  set_priority: 'Cambiar la prioridad',
  set_profile: 'Asignar a un perfil',
  set_duration: 'Poner una duración',
  add_subtasks: 'Añadir subtareas',
  lock: 'Fijar su horario',
  create_followup: 'Crear un recordatorio de seguimiento',
  move_overdue_today: 'Pasar a hoy las tareas atrasadas',
  raise_due_soon: 'Subir la prioridad de lo que vence pronto',
  suggest_reschedule: 'Sugerir nueva fecha a lo atrasado',
};

export const DAILY_ACTIONS: ActionType[] = ['move_overdue_today', 'raise_due_soon', 'suggest_reschedule'];
const PRIORITY_RANK: Record<Priority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

/** Acciones válidas para cada disparador. */
export function actionsFor(trigger: TriggerType): ActionType[] {
  if (trigger === 'daily') return DAILY_ACTIONS;
  if (trigger === 'completed') return ['create_followup'];
  return ['set_priority', 'set_profile', 'set_duration', 'add_subtasks', 'lock', 'create_followup'];
}

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function validateRule(raw: Partial<Rule>): { ok: true; value: Omit<Rule, 'id' | 'createdAt' | 'history' | 'lastRunDate'> } | { ok: false; error: string } {
  const name = clean(raw.name, RULE_NAME_MAX + 1);
  if (!name) return { ok: false, error: 'Ponle un nombre a la regla' };
  if (name.length > RULE_NAME_MAX) return { ok: false, error: 'El nombre es demasiado largo' };
  const t = raw.trigger;
  if (!t || !['created', 'completed', 'daily'].includes(t.type)) return { ok: false, error: 'Elige cuándo se ejecuta' };
  if (t.type === 'daily' && !isValidLocalTime(t.time)) return { ok: false, error: 'Indica una hora válida' };
  const trigger: Trigger = t.type === 'daily' ? { type: 'daily', time: t.time } : { type: t.type };

  const c = raw.conditions ?? {};
  const conditions: Conditions = {
    profile: isProfileId(c.profile) ? c.profile : null,
    category: typeof c.category === 'string' && c.category ? (c.category as CategoryId) : null,
    priority: typeof c.priority === 'string' && (PRIORITIES as readonly string[]).includes(c.priority) ? c.priority : null,
    titleContains: clean(c.titleContains, 60) || null,
  };

  const a = raw.action as Action | undefined;
  if (!a || !actionsFor(trigger.type).includes(a.type)) return { ok: false, error: 'Esa acción no está disponible para ese momento' };
  let action: Action;
  switch (a.type) {
    case 'set_priority':
      if (!(PRIORITIES as readonly string[]).includes(a.priority)) return { ok: false, error: 'Prioridad no válida' };
      action = { type: a.type, priority: a.priority };
      break;
    case 'set_profile':
      if (!isProfileId(a.profile)) return { ok: false, error: 'Perfil no válido' };
      action = { type: a.type, profile: a.profile };
      break;
    case 'set_duration': {
      const m = Math.round(Number(a.minutes));
      if (!Number.isFinite(m) || m < 1 || m > 1440) return { ok: false, error: 'Duración entre 1 y 1440 minutos' };
      action = { type: a.type, minutes: m };
      break;
    }
    case 'add_subtasks': {
      const items = (Array.isArray(a.items) ? a.items : []).map((s) => clean(s, SUBTASK_TITLE_MAX)).filter(Boolean).slice(0, SUBTASK_MAX);
      if (!items.length) return { ok: false, error: 'Añade al menos una subtarea' };
      action = { type: a.type, items };
      break;
    }
    case 'lock':
      action = { type: 'lock' };
      break;
    case 'create_followup': {
      const title = clean(a.title, 200);
      const days = Math.round(Number(a.days));
      if (!title) return { ok: false, error: 'Escribe el título del seguimiento' };
      if (!Number.isFinite(days) || days < 0 || days > 365) return { ok: false, error: 'Días entre 0 y 365' };
      if (!isValidLocalTime(a.time)) return { ok: false, error: 'Hora no válida' };
      action = { type: a.type, title, days, time: a.time };
      break;
    }
    case 'move_overdue_today':
    case 'suggest_reschedule':
      action = { type: a.type };
      break;
    case 'raise_due_soon': {
      const days = Math.round(Number(a.days));
      if (!Number.isFinite(days) || days < 0 || days > 30) return { ok: false, error: 'Días entre 0 y 30' };
      if (!(PRIORITIES as readonly string[]).includes(a.priority)) return { ok: false, error: 'Prioridad no válida' };
      action = { type: a.type, days, priority: a.priority };
      break;
    }
    default:
      return { ok: false, error: 'Acción desconocida' };
  }
  return { ok: true, value: { name, enabled: raw.enabled !== false, trigger, conditions, action } };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function matchesConditions(c: Conditions, r: Reminder): boolean {
  if (c.profile && r.profile !== c.profile) return false;
  if (c.category && r.category !== c.category) return false;
  if (c.priority && r.priority !== c.priority) return false;
  if (c.titleContains && !norm(r.title).includes(norm(c.titleContains))) return false;
  return true;
}

export type Effect =
  | { kind: 'patch'; reminderId: string; patch: ReminderPatch; summary: string }
  | { kind: 'create'; input: ReminderInput; summary: string }
  | { kind: 'none'; summary: string };

/** Qué haría la regla sobre un recordatorio concreto (sin aplicarlo). */
export function effectFor(rule: Rule, r: Reminder, today: LocalDate): Effect {
  const a = rule.action;
  switch (a.type) {
    case 'set_priority':
      return r.priority === a.priority ? { kind: 'none', summary: `"${r.title}" ya tenía esa prioridad` } : { kind: 'patch', reminderId: r.id, patch: { priority: a.priority }, summary: `Prioridad de "${r.title}" → ${a.priority}` };
    case 'set_profile':
      return r.profile === a.profile ? { kind: 'none', summary: `"${r.title}" ya estaba en ese perfil` } : { kind: 'patch', reminderId: r.id, patch: { profile: a.profile }, summary: `"${r.title}" → perfil ${a.profile}` };
    case 'set_duration':
      return { kind: 'patch', reminderId: r.id, patch: { durationMin: a.minutes }, summary: `Duración de "${r.title}" → ${a.minutes} min` };
    case 'add_subtasks': {
      const have = new Set(r.subtasks.map((s) => norm(s.title)));
      const add = a.items.filter((t) => !have.has(norm(t)));
      if (!add.length) return { kind: 'none', summary: `"${r.title}" ya tenía esas subtareas` };
      const subtasks = [...r.subtasks, ...add.map((title, i) => ({ id: `auto${Date.now().toString(36)}${i}`, title, done: false }))].slice(0, SUBTASK_MAX);
      return { kind: 'patch', reminderId: r.id, patch: { subtasks }, summary: `${add.length} subtareas añadidas a "${r.title}"` };
    }
    case 'lock':
      return r.locked ? { kind: 'none', summary: `"${r.title}" ya tenía horario fijo` } : { kind: 'patch', reminderId: r.id, patch: { locked: true }, summary: `Horario de "${r.title}" fijado` };
    case 'create_followup': {
      const title = a.title.replace(/\{titulo\}/gi, r.title).slice(0, 200);
      return {
        kind: 'create',
        input: { title, date: addDays(today, a.days), time: a.time, category: r.category, priority: r.priority, profile: r.profile, tripId: r.tripId },
        summary: `Creado "${title}" para ${a.days === 0 ? 'hoy' : `dentro de ${a.days} días`} a las ${a.time}`,
      };
    }
    case 'move_overdue_today':
    case 'raise_due_soon':
    case 'suggest_reschedule':
      return { kind: 'none', summary: '' };
  }
}

/** Para `raise_due_soon`: pendientes que vencen entre hoy y hoy+N días con prioridad menor que la indicada. */
export function dueSoonToRaise(rule: Rule, pending: Reminder[], today: LocalDate): Reminder[] {
  const a = rule.action;
  if (a.type !== 'raise_due_soon') return [];
  const limit = addDays(today, a.days);
  return pending.filter(
    (r) => r.status === 'pending' && r.date >= today && r.date <= limit && PRIORITY_RANK[r.priority] < PRIORITY_RANK[a.priority] && matchesConditions(rule.conditions, r),
  );
}

/**
 * Para `suggest_reschedule`: propone (no aplica) el día con menos carga de los
 * próximos 7 para cada tarea atrasada movible. `loadByDay` = tareas por día.
 */
export function rescheduleSuggestions(rule: Rule, pending: Reminder[], loadByDay: Map<LocalDate, number>, today: LocalDate): { reminder: Reminder; to: LocalDate }[] {
  const load = new Map(loadByDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return overdueToMove(rule, pending, today).map((reminder) => {
    let best = days[0];
    for (const d of days) if ((load.get(d) ?? 0) < (load.get(best) ?? 0)) best = d;
    load.set(best, (load.get(best) ?? 0) + 1);
    return { reminder, to: best };
  });
}

/** Para `move_overdue_today`: tareas atrasadas movibles (no repetitivas, sin horario fijo). */
export function overdueToMove(rule: Rule, pending: Reminder[], today: LocalDate): Reminder[] {
  return pending.filter((r) => r.status === 'pending' && r.date < today && r.recurrence.freq === 'none' && !r.locked && matchesConditions(rule.conditions, r));
}

/** ¿Toca ejecutar una regla diaria? (una vez al día, a partir de su hora). */
export function dailyDue(rule: Rule, today: LocalDate, nowTime: LocalTime): boolean {
  return rule.enabled && rule.trigger.type === 'daily' && !!rule.trigger.time && nowTime >= rule.trigger.time && rule.lastRunDate !== today;
}

export function withRun(rule: Rule, entry: RunEntry): Rule {
  return { ...rule, history: [entry, ...rule.history].slice(0, HISTORY_MAX) };
}

export function normalizeRule(raw: unknown, id: string): Rule | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Partial<Rule> | null;
  if (!r) return null;
  const v = validateRule(r);
  if (!v.ok) return null;
  const history = Array.isArray(r.history)
    ? r.history.filter((h): h is RunEntry => !!h && typeof h.at === 'string' && typeof h.summary === 'string').slice(0, HISTORY_MAX).map((h) => ({ at: h.at, ok: h.ok !== false, summary: h.summary.slice(0, 300) }))
    : [];
  return { id, ...v.value, history, lastRunDate: typeof r.lastRunDate === 'string' ? r.lastRunDate : null, createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString() };
}

export function describeRule(rule: Rule, categoryLabel: (c: CategoryId) => string, profileLabel: (p: ProfileId) => string): string {
  const when = rule.trigger.type === 'daily' ? `Cada día a las ${rule.trigger.time}` : TRIGGER_LABEL[rule.trigger.type];
  const conds: string[] = [];
  if (rule.conditions.profile) conds.push(`perfil ${profileLabel(rule.conditions.profile)}`);
  if (rule.conditions.category) conds.push(`categoría ${categoryLabel(rule.conditions.category)}`);
  if (rule.conditions.priority) conds.push(`prioridad ${rule.conditions.priority}`);
  if (rule.conditions.titleContains) conds.push(`título con "${rule.conditions.titleContains}"`);
  return `${when}${conds.length ? ` (${conds.join(', ')})` : ''} → ${ACTION_LABEL[rule.action.type].toLowerCase()}`;
}
