/**
 * Datos ampliados de un recordatorio: perfil, duración estimada, horario
 * bloqueado, subtareas y viaje. Se guardan aparte (columna `extra`) para no
 * romper los datos antiguos: lo que falte toma su valor por defecto.
 */
export const PROFILES = ['personal', 'work', 'study', 'family', 'travel'] as const;
export type ProfileId = (typeof PROFILES)[number];

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface ReminderExtras {
  profile: ProfileId;
  /** Minutos estimados; null = sin estimar. */
  durationMin: number | null;
  /** Horario fijo: el planificador nunca lo mueve. */
  locked: boolean;
  subtasks: Subtask[];
  /** Viaje al que pertenece (Modo viaje), o null. */
  tripId: string | null;
}

export const SUBTASK_MAX = 40;
export const SUBTASK_TITLE_MAX = 160;
export const DURATION_MAX = 24 * 60;

export const DEFAULT_EXTRAS: ReminderExtras = { profile: 'personal', durationMin: null, locked: false, subtasks: [], tripId: null };

export function isProfileId(v: unknown): v is ProfileId {
  return typeof v === 'string' && (PROFILES as readonly string[]).includes(v);
}

/** Normaliza (sin fallar) lo que venga de la base, de la nube o de una copia. */
export function normalizeExtras(raw: unknown, fallback: ReminderExtras = DEFAULT_EXTRAS): ReminderExtras {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ReminderExtras, unknown>>;
  const profile = isProfileId(r.profile) ? r.profile : fallback.profile;
  const d = r.durationMin === null ? null : typeof r.durationMin === 'number' && Number.isFinite(r.durationMin) ? Math.round(r.durationMin) : fallback.durationMin;
  const durationMin = d === null ? null : Math.min(Math.max(d, 1), DURATION_MAX);
  const locked = typeof r.locked === 'boolean' ? r.locked : fallback.locked;
  const subtasks = Array.isArray(r.subtasks)
    ? r.subtasks
        .filter((s): s is Subtask => !!s && typeof s === 'object' && typeof (s as Subtask).title === 'string' && (s as Subtask).title.trim().length > 0)
        .slice(0, SUBTASK_MAX)
        .map((s, i) => ({
          id: typeof s.id === 'string' && /^[\w-]{1,64}$/.test(s.id) ? s.id : `st${i}-${Math.random().toString(36).slice(2, 8)}`,
          title: s.title.trim().replace(/\s+/g, ' ').slice(0, SUBTASK_TITLE_MAX),
          done: s.done === true,
        }))
    : fallback.subtasks;
  const tripId = r.tripId === null ? null : typeof r.tripId === 'string' && /^[\w-]{1,64}$/.test(r.tripId) ? r.tripId : fallback.tripId;
  return { profile, durationMin, locked, subtasks, tripId };
}

export function pickExtras(r: ReminderExtras): ReminderExtras {
  return { profile: r.profile, durationMin: r.durationMin, locked: r.locked, subtasks: r.subtasks, tripId: r.tripId };
}
