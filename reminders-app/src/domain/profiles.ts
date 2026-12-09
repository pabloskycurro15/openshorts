/**
 * Perfiles de vida (Personal, Trabajo, Estudios, Familia, Viajes).
 * Cada recordatorio pertenece a uno. La configuración de cada perfil
 * (color, categorías preferidas, preferencias) y sus objetivos se guardan
 * como documentos (DocStore) y se sincronizan con la cuenta.
 */
import { addDays, isValidLocalTime } from './dates';
import { isProfileId, PROFILES, type ProfileId } from './extras';
import type { CategoryId, Completion, LocalDate, Priority, Reminder } from './types';
import { PRIORITIES } from './types';

export interface ProfileMeta {
  id: ProfileId;
  label: string;
  icon: string;
  color: string;
}

export const PROFILE_META: Record<ProfileId, ProfileMeta> = {
  personal: { id: 'personal', label: 'Personal', icon: 'person-outline', color: '#34E89E' },
  work: { id: 'work', label: 'Trabajo', icon: 'briefcase-outline', color: '#4FC3F7' },
  study: { id: 'study', label: 'Estudios', icon: 'school-outline', color: '#C3A6FF' },
  family: { id: 'family', label: 'Familia', icon: 'home-outline', color: '#FF8A5C' },
  travel: { id: 'travel', label: 'Viajes', icon: 'airplane-outline', color: '#FFB648' },
};

/** Preferencias de un perfil (documento `profile/<id>`). */
export interface ProfileConfig {
  color: string;
  /** Categorías que se ofrecen primero en este perfil (vacío = todas). */
  categories: CategoryId[];
  defaultPriority: Priority;
  /** Hora por defecto para recordatorios nuevos en este perfil; null = la general. */
  defaultTime: string | null;
}

export function defaultProfileConfig(id: ProfileId): ProfileConfig {
  return { color: PROFILE_META[id].color, categories: [], defaultPriority: 'medium', defaultTime: null };
}

export function normalizeProfileConfig(id: ProfileId, raw: unknown): ProfileConfig {
  const d = defaultProfileConfig(id);
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ProfileConfig, unknown>>;
  return {
    color: typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : d.color,
    categories: Array.isArray(r.categories) ? (r.categories.filter((c) => typeof c === 'string' && c.length <= 80).slice(0, 30) as CategoryId[]) : d.categories,
    defaultPriority: typeof r.defaultPriority === 'string' && (PRIORITIES as readonly string[]).includes(r.defaultPriority) ? (r.defaultPriority as Priority) : d.defaultPriority,
    defaultTime: isValidLocalTime(r.defaultTime) ? (r.defaultTime as string) : null,
  };
}

/** Objetivo de un perfil (documento `goal/<id>`). */
export interface Goal {
  id: string;
  profile: ProfileId;
  title: string;
  /**
   * `completions`: se mide solo, contando tareas completadas del perfil en el periodo.
   * `manual`: el usuario anota el progreso.
   */
  metric: 'completions' | 'manual';
  target: number;
  period: 'week' | 'month';
  /** Solo para `manual`. */
  progress: number;
  createdAt: string;
}

export const GOAL_TITLE_MAX = 120;

export function validateGoal(raw: Partial<Goal>): { ok: true; value: Omit<Goal, 'id' | 'createdAt'> } | { ok: false; error: string } {
  const title = typeof raw.title === 'string' ? raw.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) return { ok: false, error: 'Escribe el objetivo' };
  if (title.length > GOAL_TITLE_MAX) return { ok: false, error: 'El título es demasiado largo' };
  if (!isProfileId(raw.profile)) return { ok: false, error: 'Perfil no válido' };
  const target = Math.round(Number(raw.target));
  if (!Number.isFinite(target) || target < 1 || target > 1000) return { ok: false, error: 'La meta debe estar entre 1 y 1000' };
  const metric = raw.metric === 'manual' ? 'manual' : 'completions';
  const period = raw.period === 'month' ? 'month' : 'week';
  const progress = Math.max(0, Math.min(10000, Math.round(Number(raw.progress) || 0)));
  return { ok: true, value: { title, profile: raw.profile, target, metric, period, progress } };
}

/** Primer día del periodo actual (semana desde el lunes, o mes). */
export function periodStart(period: Goal['period'], today: LocalDate): LocalDate {
  if (period === 'month') return `${today.slice(0, 8)}01`;
  const d = new Date(`${today}T12:00:00`);
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  return addDays(today, -dow);
}

export interface GoalProgress {
  done: number;
  target: number;
  ratio: number;
  reached: boolean;
}

export function goalProgress(goal: Goal, reminders: Reminder[], completions: Completion[], today: LocalDate): GoalProgress {
  let done = goal.progress;
  if (goal.metric === 'completions') {
    const from = periodStart(goal.period, today);
    const inProfile = new Set(reminders.filter((r) => r.profile === goal.profile).map((r) => r.id));
    done = completions.filter((c) => inProfile.has(c.reminderId) && c.occurrenceDate >= from && c.occurrenceDate <= today).length;
  }
  const ratio = Math.min(1, done / goal.target);
  return { done, target: goal.target, ratio, reached: done >= goal.target };
}

export interface ProfileStats {
  profile: ProfileId;
  pending: number;
  overdue: number;
  completed7d: number;
  completed30d: number;
  /** Completadas en cada uno de los últimos 7 días (de más antiguo a hoy). */
  last7: number[];
}

export function profileStats(profile: ProfileId, reminders: Reminder[], completions: Completion[], today: LocalDate): ProfileStats {
  const mine = reminders.filter((r) => r.profile === profile);
  const ids = new Set(mine.map((r) => r.id));
  const pending = mine.filter((r) => r.status === 'pending');
  const comps = completions.filter((c) => ids.has(c.reminderId));
  const since = (days: number) => comps.filter((c) => c.occurrenceDate > addDays(today, -days) && c.occurrenceDate <= today).length;
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return comps.filter((c) => c.occurrenceDate === d).length;
  });
  return {
    profile,
    pending: pending.length,
    overdue: pending.filter((r) => r.date < today).length,
    completed7d: since(7),
    completed30d: since(30),
    last7,
  };
}

/** Filtro por perfil activo ('all' = todos). */
export function inProfile<T extends { profile: ProfileId }>(items: T[], active: ProfileId | 'all'): T[] {
  return active === 'all' ? items : items.filter((r) => r.profile === active);
}

export function isActiveProfile(v: unknown): v is ProfileId | 'all' {
  return v === 'all' || isProfileId(v);
}

export { PROFILES };
