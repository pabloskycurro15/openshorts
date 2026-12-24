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

/** Pantallas a las que el asistente puede llevar al usuario. */
export const APP_SCREENS = ['home', 'calendar', 'assistant', 'settings', 'notifications', 'ai', 'voice', 'categories', 'jarvis', 'sync', 'about', 'new', 'memory', 'plan', 'tools', 'trips', 'scan', 'automations', 'profiles', 'backups'] as const;
export type AppScreen = (typeof APP_SCREENS)[number];

/** Colores de acento con nombre (los mismos que en Ajustes). */
export const ACCENT_NAMES: Record<string, string> = {
  verde: '#34E89E',
  menta: '#5CF2D6',
  lima: '#B8F35A',
  azul: '#4FC3F7',
  naranja: '#FF8A5C',
  rosa: '#FF5C8A',
  amarillo: '#E8E46A',
  lila: '#C3A6FF',
};

export type SettingChange =
  | { key: 'theme'; value: 'dark' | 'light' | 'system' }
  | { key: 'sound' | 'vibration' | 'speak'; value: boolean }
  | { key: 'accent'; value: string };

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
  | { type: 'navigate'; screen: AppScreen; date: LocalDate | null }
  | { type: 'set_setting'; change: SettingChange }
  | { type: 'list_category'; category: CategoryId }
  | { type: 'list_overdue' }
  | { type: 'search'; target: string }
  | { type: 'sync_now' }
  | { type: 'need_agenda' }
  | { type: 'unknown'; question: string | null };

/** Las respuestas del asistente pueden ser largas (explicaciones, planes de estudio…). */
export const REPLY_MAX = 8000;
/** Órdenes que se atienden de una sola vez. */
export const MAX_ACTIONS = 25;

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
  'navigate',
  'set_setting',
  'list_category',
  'list_overdue',
  'search',
  'sync_now',
  'need_agenda',
  'smalltalk',
  'unknown',
] as const;

function parseSetting(raw: unknown): SettingChange | null {
  if (!raw || typeof raw !== 'object') return null;
  const { key, value } = raw as { key?: unknown; value?: unknown };
  if (key === 'theme' && (value === 'dark' || value === 'light' || value === 'system')) return { key, value };
  if ((key === 'sound' || key === 'vibration' || key === 'speak') && typeof value === 'boolean') return { key, value };
  if (key === 'accent' && typeof value === 'string') {
    const named = ACCENT_NAMES[value.toLowerCase()];
    const hex = named ?? (/^#[0-9a-f]{6}$/i.test(value) ? value : null);
    return hex ? { key, value: hex } : null;
  }
  return null;
}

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
    case 'navigate': {
      const screen = (APP_SCREENS as readonly string[]).includes(o.screen as string) ? (o.screen as AppScreen) : null;
      return screen ? { type: 'navigate', screen, date } : { type: 'unknown', question: question ?? '¿Qué pantalla quieres abrir?' };
    }
    case 'set_setting': {
      const change = parseSetting(o.setting);
      return change ? { type: 'set_setting', change } : { type: 'unknown', question: question ?? '¿Qué ajuste quieres cambiar?' };
    }
    case 'list_category':
      return isCategoryId(o.category) && !String(o.category).startsWith('custom:') ? { type: 'list_category', category: o.category as CategoryId } : { type: 'list_pending' };
    case 'list_overdue':
      return { type: 'list_overdue' };
    case 'search':
      return target ? { type: 'search', target } : { type: 'unknown', question: question ?? '¿Qué quieres que busque?' };
    case 'sync_now':
      return { type: 'sync_now' };
    case 'need_agenda':
      return { type: 'need_agenda' };
    case 'smalltalk':
      return { type: 'reply', text: str(o.reply, REPLY_MAX) ?? '¡Aquí estoy! ¿En qué te ayudo con tus recordatorios?' };
    default:
      return { type: 'unknown', question };
  }
}

export interface AssistantReply {
  /** Texto de la IA para el usuario (vacío si solo hay órdenes). */
  reply: string;
  commands: AssistantCommand[];
  /** Datos que la IA propone recordar (sin validar; ver `newMemories`). */
  remember: unknown;
}

/** Respuesta completa del asistente: texto, varias órdenes y recuerdos. Admite también una orden suelta. */
export function interpretReply(raw: unknown, now: Date): AssistantReply {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(o.actions)) return { reply: '', commands: [interpretCommand(raw, now)], remember: o.remember };
  return {
    reply: str(o.reply, REPLY_MAX) ?? '',
    commands: o.actions.slice(0, MAX_ACTIONS).map((a) => interpretCommand(a, now)),
    remember: o.remember,
  };
}

/**
 * Intérprete local mínimo (sin IA) para consultas frecuentes. Permite usar el
 * asistente de voz para consultar aunque Gemini no esté configurado.
 */
function normalizeOrder(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,]/g, ' ')
    .trim();
}

/** Órdenes sobre la app (navegar, ajustes, búsquedas). Tienen prioridad sobre "crear". */
export function interpretAppCommandLocally(text: string): AssistantCommand | null {
  const s = normalizeOrder(text);
  // "Recuérdame…", "tengo un examen…": es crear, no una orden sobre la app.
  if (/\b(recuerdame|recordar|anade|anadir|apunta|apuntame|crea|crear|avisame)\b|\btengo (un|una)\b|\brecordatorio (de|para)\b/.test(s)) return null;
  return interpretAppCommand(s);
}

export function interpretLocally(text: string, now: Date): AssistantCommand | null {
  const s = normalizeOrder(text);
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
  return interpretAppCommand(s);
}

const SCREEN_WORDS: [RegExp, AppScreen][] = [
  [/\b(calendario|agenda)\b/, 'calendar'],
  [/\bnotificaciones|avisos\b/, 'notifications'],
  [/\b(inteligencia artificial|gemini|cerebro|ia)\b/, 'ai'],
  [/\b(ajustes de voz|voz)\b/, 'voice'],
  [/\bcategorias\b/, 'categories'],
  [/\bjarvis\b/, 'jarvis'],
  [/\b(sincronizacion|nube|base de datos)\b/, 'sync'],
  [/\b(acerca de|informacion de la app)\b/, 'about'],
  [/\b(ajustes|configuracion|opciones)\b/, 'settings'],
  [/\b(inicio|pantalla principal|home)\b/, 'home'],
  [/\b(nuevo recordatorio|formulario)\b/, 'new'],
];

const CATEGORY_WORDS: [RegExp, CategoryId][] = [
  [/\bexamenes?\b/, 'exam'],
  [/\bdeberes|entregas?\b/, 'homework'],
  [/\bestudios?|estudiar\b/, 'study'],
  [/\bcitas?\b/, 'appointment'],
  [/\beventos?\b/, 'event'],
  [/\bhabitos?\b/, 'habit'],
  [/\btareas diarias|rutinas?\b/, 'daily'],
];

/** Órdenes sobre la propia app (navegar, ajustes, búsquedas). `s` ya viene normalizado. */
function interpretAppCommand(s: string): AssistantCommand | null {
  const verbOpen = /^(abre|abrir|abreme|ve a|vete a|ir a|llevame a|muestrame|muestra|ensename|quiero ver)\b/;
  if (verbOpen.test(s)) {
    for (const [re, screen] of SCREEN_WORDS) if (re.test(s)) return { type: 'navigate', screen, date: null };
  }
  const theme = /\b(modo|tema)\s+(oscuro|noche|claro|dia|del sistema|automatico)\b/.exec(s);
  if (theme) {
    const v = theme[2];
    return { type: 'set_setting', change: { key: 'theme', value: v === 'oscuro' || v === 'noche' ? 'dark' : v === 'claro' || v === 'dia' ? 'light' : 'system' } };
  }
  const off = /\b(desactiva|quita|apaga|silencia|sin)\b/.test(s);
  const on = /\b(activa|pon|enciende|con)\b/.test(s);
  if (/\bsonido\b/.test(s) && (on || off)) return { type: 'set_setting', change: { key: 'sound', value: !off } };
  if (/\bvibracion\b/.test(s) && (on || off)) return { type: 'set_setting', change: { key: 'vibration', value: !off } };
  if (/\b(respuestas habladas|leer en voz alta|hablar las respuestas)\b/.test(s) && (on || off)) return { type: 'set_setting', change: { key: 'speak', value: !off } };
  if (/^silencio\b|^callate\b/.test(s)) return { type: 'set_setting', change: { key: 'speak', value: false } };
  const color = /\bcolor\b.*\b(verde|menta|lima|azul|naranja|rosa|amarillo|lila)\b/.exec(s);
  if (color) return { type: 'set_setting', change: { key: 'accent', value: ACCENT_NAMES[color[1]] } };
  if (/\b(vencid|atrasad|se me ha pasado|olvidad)/.test(s)) return { type: 'list_overdue' };
  if (/\bsincroniza/.test(s)) return { type: 'sync_now' };
  const search = /^(busca|buscar|buscame|encuentra)\s+(?:el |la |los |las |un |una )?(?:recordatorio (?:de |del )?)?(.+)$/.exec(s);
  if (search) return { type: 'search', target: search[2].trim() };
  if (/\b(que|cuales|cuantos|cuantas|tengo)\b/.test(s)) {
    for (const [re, category] of CATEGORY_WORDS) if (re.test(s)) return { type: 'list_category', category };
  }
  return null;
}
