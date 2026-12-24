/**
 * Memoria de preferencias. Son notas que el usuario controla por completo:
 * puede verlas, editarlas, desactivarlas o borrarlas.
 *  - Lo que Órbita detecta en tus datos (en el dispositivo) solo se SUGIERE.
 *  - Lo que le cuentas al asistente y conviene recordar se guarda avisándote en
 *    la propia respuesta, con un botón para deshacerlo.
 *
 * Las memorias activas se añaden como contexto a las peticiones de IA que
 * haces tú (asistente, organizar, dividir tareas, plan de viaje), y solo si la
 * memoria está activada en ajustes.
 */
import { BUILTIN_CATEGORY_META } from './catalog';
import { PROFILE_META } from './profiles';
import type { BuiltinCategoryId, Completion, Reminder } from './types';

export const MEMORY_TEXT_MAX = 500;
export const MEMORY_CONTEXT_MAX = 12_000;

export type MemoryKind = 'preference' | 'routine' | 'fact';
export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = { preference: 'Preferencia', routine: 'Rutina', fact: 'Dato' };

export interface MemoryItem {
  id: string;
  text: string;
  kind: MemoryKind;
  enabled: boolean;
  source: 'manual' | 'learned';
  /** Clave del patrón aprendido (evita sugerirlo de nuevo). */
  key: string | null;
  createdAt: string;
}

export interface MemorySuggestion {
  key: string;
  text: string;
  kind: MemoryKind;
  evidence: string;
}

export function validateMemoryText(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const t = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!t) return { ok: false, error: 'Escribe algo que recordar' };
  if (t.length > MEMORY_TEXT_MAX) return { ok: false, error: `Máximo ${MEMORY_TEXT_MAX} caracteres` };
  return { ok: true, value: t };
}

export function normalizeMemory(raw: unknown, id: string): MemoryItem | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Partial<MemoryItem> | null;
  if (!r) return null;
  const v = validateMemoryText(r.text);
  if (!v.ok) return null;
  return {
    id,
    text: v.value,
    kind: r.kind === 'routine' || r.kind === 'fact' ? r.kind : 'preference',
    enabled: r.enabled !== false,
    source: r.source === 'learned' ? 'learned' : 'manual',
    key: typeof r.key === 'string' ? r.key.slice(0, 80) : null,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
  };
}

const partOfDay = (h: number) => (h < 6 ? 'de madrugada' : h < 13 ? 'por la mañana' : h < 20 ? 'por la tarde' : 'por la noche');
const WEEKDAY_NAMES = ['los domingos', 'los lunes', 'los martes', 'los miércoles', 'los jueves', 'los viernes', 'los sábados'];
const WEEKDAY_ONE = ['el domingo', 'el lunes', 'el martes', 'el miércoles', 'el jueves', 'el viernes', 'el sábado'];

/** Patrones detectados en los datos del propio usuario (nunca se envían fuera). */
export function learnSuggestions(reminders: Reminder[], completions: Completion[], known: Set<string>): MemorySuggestion[] {
  const out: MemorySuggestion[] = [];
  const push = (s: MemorySuggestion) => {
    if (!known.has(s.key)) out.push(s);
  };

  // 1. Hora habitual por categoría (≥3 recordatorios con la misma hora).
  const byCat = new Map<string, Map<string, number>>();
  for (const r of reminders) {
    const m = byCat.get(r.category) ?? new Map<string, number>();
    m.set(r.time, (m.get(r.time) ?? 0) + 1);
    byCat.set(r.category, m);
  }
  for (const [cat, times] of byCat) {
    if (cat.startsWith('custom:')) continue;
    const [time, n] = [...times.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    const total = [...times.values()].reduce((a, b) => a + b, 0);
    if (n >= 3 && n / total >= 0.5) {
      const label = BUILTIN_CATEGORY_META[cat as BuiltinCategoryId]?.label ?? cat;
      push({ key: `cat-time:${cat}:${time}`, kind: 'preference', text: `Suelo poner "${label}" a las ${time}.`, evidence: `${n} de ${total} recordatorios de esa categoría` });
    }
  }

  // 2. Momento del día en que más completas tareas.
  const hours = completions.map((c) => new Date(c.completedAt).getHours()).filter((h) => Number.isFinite(h));
  if (hours.length >= 8) {
    const buckets = new Map<string, number>();
    for (const h of hours) buckets.set(partOfDay(h), (buckets.get(partOfDay(h)) ?? 0) + 1);
    const [part, n] = [...buckets.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n / hours.length >= 0.5) push({ key: `done-part:${part}`, kind: 'routine', text: `Rindo más ${part}.`, evidence: `${n} de ${hours.length} tareas completadas ${part}` });
  }

  // 3. Día de la semana con más tareas completadas.
  if (completions.length >= 10) {
    const days = new Map<number, number>();
    for (const c of completions) {
      const d = new Date(`${c.occurrenceDate}T12:00:00`).getDay();
      days.set(d, (days.get(d) ?? 0) + 1);
    }
    const [d, n] = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n / completions.length >= 0.3) push({ key: `busy-day:${d}`, kind: 'routine', text: `Mi día más productivo suele ser ${WEEKDAY_ONE[d]}.`, evidence: `${n} de ${completions.length} tareas completadas ${WEEKDAY_NAMES[d]}` });
  }

  // 4. Perfil principal.
  if (reminders.length >= 6) {
    const counts = new Map<string, number>();
    for (const r of reminders) counts.set(r.profile, (counts.get(r.profile) ?? 0) + 1);
    const [p, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n / reminders.length >= 0.6 && p in PROFILE_META) {
      push({ key: `main-profile:${p}`, kind: 'fact', text: `La mayoría de mis tareas son de ${PROFILE_META[p as keyof typeof PROFILE_META].label.toLowerCase()}.`, evidence: `${n} de ${reminders.length} recordatorios` });
    }
  }

  // 5. Duración habitual cuando se indica.
  const durs = reminders.map((r) => r.durationMin).filter((d): d is number => typeof d === 'number');
  if (durs.length >= 5) {
    const sorted = [...durs].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    push({ key: `duration:${median}`, kind: 'preference', text: `Mis tareas suelen durar unos ${median} minutos.`, evidence: `mediana de ${durs.length} tareas con duración` });
  }
  return out;
}

const memoryKey = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Recuerdos que propone el asistente: se validan y se descartan los que ya existen. */
export function newMemories(raw: unknown, existing: MemoryItem[]): { text: string; kind: MemoryKind }[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(existing.map((m) => memoryKey(m.text)));
  const out: { text: string; kind: MemoryKind }[] = [];
  for (const x of raw) {
    const r = (x && typeof x === 'object' ? x : {}) as { text?: unknown; kind?: unknown };
    const v = validateMemoryText(r.text);
    if (!v.ok || known.has(memoryKey(v.value))) continue;
    known.add(memoryKey(v.value));
    out.push({ text: v.value, kind: r.kind === 'routine' || r.kind === 'preference' ? r.kind : 'fact' });
    if (out.length >= 5) break;
  }
  return out;
}

/** Texto de contexto para la IA con las memorias activas (limitado en tamaño). */
export function memoryContext(items: MemoryItem[]): string {
  const lines: string[] = [];
  let size = 0;
  for (const m of items) {
    if (!m.enabled) continue;
    const line = `- ${m.text}`;
    if (size + line.length > MEMORY_CONTEXT_MAX) break;
    lines.push(line);
    size += line.length + 1;
  }
  return lines.length ? `Preferencias que el usuario ha guardado (tenlas en cuenta si son relevantes):\n${lines.join('\n')}` : '';
}
