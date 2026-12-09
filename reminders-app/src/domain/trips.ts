/**
 * Modo viaje. Todo lo que hay en un viaje lo escribe el usuario: Órbita NO
 * consulta aerolíneas ni hoteles y NUNCA inventa reservas. El "plan con IA"
 * es una sugerencia de texto que el usuario puede guardar o descartar.
 */
import { diffDays, isValidLocalDate, isValidLocalTime } from './dates';
import type { LocalDate, LocalTime } from './types';

/** Días de `a` a `b` (b - a). */
const daysFrom = (a: string, b: string) => diffDays(b, a);

export const TRIP_TEXT_MAX = 160;
export const TRIP_NOTES_MAX = 4000;
export const TRIP_LIST_MAX = 100;

export interface TripTransport {
  id: string;
  mode: 'plane' | 'train' | 'bus' | 'car' | 'boat' | 'other';
  from: string;
  to: string;
  date: LocalDate | null;
  time: LocalTime | null;
  /** Localizador o referencia que el usuario copia de su confirmación. */
  reference: string;
}

export interface TripBooking {
  id: string;
  kind: 'lodging' | 'car' | 'activity' | 'restaurant' | 'other';
  name: string;
  date: LocalDate | null;
  reference: string;
}

export interface CheckItem {
  id: string;
  title: string;
  done: boolean;
}

export interface TripActivity {
  id: string;
  title: string;
  date: LocalDate | null;
  time: LocalTime | null;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  startDate: LocalDate;
  endDate: LocalDate;
  transports: TripTransport[];
  bookings: TripBooking[];
  packing: CheckItem[];
  /** Documentos necesarios (pasaporte, visado, seguro…) como lista de control. */
  documents: CheckItem[];
  activities: TripActivity[];
  notes: string;
  /** Sugerencia de la IA guardada por el usuario (texto), o null. */
  aiPlan: string | null;
  createdAt: string;
}

export const TRANSPORT_LABEL: Record<TripTransport['mode'], string> = { plane: 'Avión', train: 'Tren', bus: 'Autobús', car: 'Coche', boat: 'Barco', other: 'Otro' };
export const BOOKING_LABEL: Record<TripBooking['kind'], string> = { lodging: 'Alojamiento', car: 'Coche de alquiler', activity: 'Actividad', restaurant: 'Restaurante', other: 'Otra' };

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const idOk = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{1,64}$/.test(s);
const optDate = (s: unknown) => (isValidLocalDate(s) ? (s as string) : null);
const optTime = (s: unknown) => (isValidLocalTime(s) ? (s as string) : null);
const list = <T>(raw: unknown, f: (x: Record<string, unknown>) => T | null): T[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && idOk((x as { id?: unknown }).id))
    .map(f)
    .filter((x): x is T => x !== null)
    .slice(0, TRIP_LIST_MAX);

export function validateTripBasics(raw: { name?: unknown; destination?: unknown; startDate?: unknown; endDate?: unknown }): { ok: true } | { ok: false; error: string } {
  if (!clean(raw.name, TRIP_TEXT_MAX)) return { ok: false, error: 'Ponle un nombre al viaje' };
  if (!clean(raw.destination, TRIP_TEXT_MAX)) return { ok: false, error: 'Indica el destino' };
  if (!isValidLocalDate(raw.startDate) || !isValidLocalDate(raw.endDate)) return { ok: false, error: 'Fechas no válidas' };
  if ((raw.endDate as string) < (raw.startDate as string)) return { ok: false, error: 'La vuelta no puede ser antes de la ida' };
  if (daysFrom(raw.startDate as string, raw.endDate as string) > 366) return { ok: false, error: 'El viaje no puede durar más de un año' };
  return { ok: true };
}

export function normalizeTrip(raw: unknown, id: string): Trip | null {
  const r = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null;
  if (!r || !validateTripBasics(r).ok) return null;
  const modes = Object.keys(TRANSPORT_LABEL);
  const kinds = Object.keys(BOOKING_LABEL);
  const check = (x: Record<string, unknown>): CheckItem | null => (clean(x.title, TRIP_TEXT_MAX) ? { id: x.id as string, title: clean(x.title, TRIP_TEXT_MAX), done: x.done === true } : null);
  return {
    id,
    name: clean(r.name, TRIP_TEXT_MAX),
    destination: clean(r.destination, TRIP_TEXT_MAX),
    startDate: r.startDate as string,
    endDate: r.endDate as string,
    transports: list(r.transports, (x) => ({
      id: x.id as string,
      mode: (modes.includes(x.mode as string) ? x.mode : 'other') as TripTransport['mode'],
      from: clean(x.from, TRIP_TEXT_MAX),
      to: clean(x.to, TRIP_TEXT_MAX),
      date: optDate(x.date),
      time: optTime(x.time),
      reference: clean(x.reference, 60),
    })),
    // Reservas y actividades se conservan aunque aún no tengan nombre (el usuario las está escribiendo).
    bookings: list(r.bookings, (x) => ({ id: x.id as string, kind: (kinds.includes(x.kind as string) ? x.kind : 'other') as TripBooking['kind'], name: clean(x.name, TRIP_TEXT_MAX), date: optDate(x.date), reference: clean(x.reference, 60) })),
    packing: list(r.packing, check),
    documents: list(r.documents, check),
    activities: list(r.activities, (x) => ({ id: x.id as string, title: clean(x.title, TRIP_TEXT_MAX), date: optDate(x.date), time: optTime(x.time) })),
    notes: typeof r.notes === 'string' ? r.notes.slice(0, TRIP_NOTES_MAX) : '',
    aiPlan: typeof r.aiPlan === 'string' && r.aiPlan.trim() ? r.aiPlan.slice(0, TRIP_NOTES_MAX) : null,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
  };
}

export type TripPhase = 'upcoming' | 'ongoing' | 'past';

export function tripPhase(t: Pick<Trip, 'startDate' | 'endDate'>, today: LocalDate): TripPhase {
  if (today < t.startDate) return 'upcoming';
  if (today > t.endDate) return 'past';
  return 'ongoing';
}

/** Texto de cuenta atrás ("Faltan 12 días", "Día 2 de 5", "Terminado"). */
export function tripCountdown(t: Pick<Trip, 'startDate' | 'endDate'>, today: LocalDate): string {
  const phase = tripPhase(t, today);
  if (phase === 'upcoming') {
    const d = daysFrom(today, t.startDate);
    return d === 1 ? 'Sales mañana' : `Faltan ${d} días`;
  }
  if (phase === 'ongoing') return `Día ${daysFrom(t.startDate, today) + 1} de ${daysFrom(t.startDate, t.endDate) + 1}`;
  return 'Viaje terminado';
}

export function checklistProgress(items: CheckItem[]): { done: number; total: number } {
  return { done: items.filter((i) => i.done).length, total: items.length };
}

/**
 * Datos que se envían a la IA para el plan: destino, fechas, actividades y
 * transportes (sin localizadores ni referencias de reserva).
 */
export function tripPromptData(t: Trip): string {
  const lines = [`Destino: ${t.destination}`, `Fechas: del ${t.startDate} al ${t.endDate} (${daysFrom(t.startDate, t.endDate) + 1} días)`];
  if (t.transports.length) lines.push(`Transportes ya decididos: ${t.transports.map((x) => `${TRANSPORT_LABEL[x.mode]} ${x.from}→${x.to}${x.date ? ` el ${x.date}${x.time ? ` ${x.time}` : ''}` : ''}`).join('; ')}`);
  if (t.bookings.some((b) => b.name)) lines.push(`Reservas que el usuario YA tiene: ${t.bookings.filter((b) => b.name).map((b) => `${BOOKING_LABEL[b.kind]}${b.date ? ` (${b.date})` : ''}`).join('; ')}`);
  if (t.activities.some((a) => a.title)) lines.push(`Actividades que quiere hacer: ${t.activities.filter((a) => a.title).map((a) => a.title + (a.date ? ` (${a.date})` : '')).join('; ')}`);
  return lines.join('\n');
}

export const TRIP_PLAN_SYSTEM = `Eres un asistente de viajes. Responde SOLO con JSON: {"days":[{"date":"YYYY-MM-DD","items":["..."]}],"packing":["..."],"tips":["..."]}.
Reglas estrictas:
- Es una SUGERENCIA orientativa. No inventes reservas, horarios de vuelos, precios, nombres de hoteles ni confirmaciones.
- No afirmes que algo está reservado salvo lo que el usuario indica que YA tiene.
- Como mucho 6 elementos por día, 15 para el equipaje y 5 consejos. Frases cortas en español.
- Las fechas deben estar dentro del viaje.`;

export interface TripPlanSuggestion {
  days: { date: LocalDate; items: string[] }[];
  packing: string[];
  tips: string[];
}

export function parseTripPlan(raw: unknown, t: Pick<Trip, 'startDate' | 'endDate'>): TripPlanSuggestion {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const strs = (x: unknown, n: number) => (Array.isArray(x) ? x.map((s) => clean(s, 200)).filter(Boolean).slice(0, n) : []);
  const days = (Array.isArray(r.days) ? r.days : [])
    .filter((d): d is { date: string; items: unknown } => !!d && typeof d === 'object' && isValidLocalDate((d as { date?: unknown }).date))
    .filter((d) => d.date >= t.startDate && d.date <= t.endDate)
    .map((d) => ({ date: d.date, items: strs(d.items, 6) }))
    .filter((d) => d.items.length)
    .slice(0, 60);
  return { days, packing: strs(r.packing, 15), tips: strs(r.tips, 5) };
}

export function planToText(p: TripPlanSuggestion): string {
  const parts: string[] = [];
  for (const d of p.days) parts.push(`${d.date}\n${d.items.map((i) => `• ${i}`).join('\n')}`);
  if (p.tips.length) parts.push(`Consejos\n${p.tips.map((i) => `• ${i}`).join('\n')}`);
  return parts.join('\n\n');
}
