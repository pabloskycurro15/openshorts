/**
 * Herramientas de IA que el usuario lanza a mano (nunca en segundo plano):
 * dividir una tarea en subtareas, plan de viaje, segunda opinión sobre qué
 * hacer primero y lectura de documentos (escáner).
 *
 * Solo se envía lo imprescindible de cada petición y todo lo que vuelve se
 * valida: la IA propone, el usuario decide.
 */
import { categoryMeta, PRIORITY_META } from '../domain/catalog';
import { isValidLocalDate, isValidLocalTime } from '../domain/dates';
import { SUBTASK_MAX, SUBTASK_TITLE_MAX } from '../domain/extras';
import type { Ranked } from '../domain/planning';
import { parseTripPlan, TRIP_PLAN_SYSTEM, tripPromptData, type Trip, type TripPlanSuggestion } from '../domain/trips';
import type { LocalDate, LocalTime, Reminder } from '../domain/types';
import { AppError } from '../utils/errors';
import { parseModelJson, type AiTransport } from './GeminiClient';

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// ------------------------------------------------------------ Subtareas

export const DECOMPOSE_SYSTEM = `Divides una tarea en pasos concretos y accionables, en español.
Responde SOLO con JSON: {"subtasks":["paso 1","paso 2",...]}.
- Entre 3 y 8 pasos, en orden lógico, cada uno de menos de 12 palabras.
- No repitas el título. No inventes datos (fechas, nombres, lugares) que no aparezcan en la tarea.`;

export function parseSubtasks(raw: unknown): string[] {
  const list = (raw as { subtasks?: unknown })?.subtasks;
  if (!Array.isArray(list)) throw new AppError('ai_bad_response', 'La IA no devolvió una lista de pasos');
  const out = [...new Set(list.map((s) => clean(s, SUBTASK_TITLE_MAX)).filter(Boolean))].slice(0, Math.min(8, SUBTASK_MAX));
  if (!out.length) throw new AppError('ai_bad_response', 'La IA no propuso ningún paso');
  return out;
}

export async function decomposeTask(transport: AiTransport, r: Pick<Reminder, 'title' | 'notes' | 'category' | 'durationMin'>, memory = ''): Promise<string[]> {
  const user = [
    memory,
    `Tarea: ${r.title}`,
    r.notes ? `Notas: ${r.notes.slice(0, 500)}` : '',
    `Tipo: ${categoryMeta(r.category).label}`,
    r.durationMin ? `Tiempo disponible: ${r.durationMin} minutos` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return parseSubtasks(parseModelJson(await transport.generateJson(DECOMPOSE_SYSTEM, user)));
}

// ------------------------------------------------------------ Viaje

export async function suggestTripPlan(transport: AiTransport, trip: Trip, memory = ''): Promise<TripPlanSuggestion> {
  const user = [memory, tripPromptData(trip)].filter(Boolean).join('\n');
  const plan = parseTripPlan(parseModelJson(await transport.generateJson(TRIP_PLAN_SYSTEM, user)), trip);
  if (!plan.days.length && !plan.packing.length) throw new AppError('ai_bad_response', 'La IA no devolvió un plan utilizable');
  return plan;
}

// ------------------------------------------------------------ ¿Qué hago primero? (opinión)

export const DECIDE_SYSTEM = `Ayudas a decidir qué tarea hacer primero. Recibes candidatas con "ref" y datos objetivos.
Responde SOLO con JSON: {"ref":"r1","why":"una o dos frases"}.
Tono cercano y sin juzgar. Usa solo los datos dados; no inventes plazos.`;

export async function secondOpinion(transport: AiTransport, ranked: Ranked[], nowText: string, memory = ''): Promise<{ reminderId: string; why: string }> {
  const refs = new Map<string, string>();
  const items = ranked.slice(0, 6).map((x, i) => {
    refs.set(`r${i + 1}`, x.reminder.id);
    return { ref: `r${i + 1}`, title: x.reminder.title, date: x.reminder.date, time: x.reminder.time, priority: PRIORITY_META[x.reminder.priority].label, minutes: x.reminder.durationMin, motivos: x.reasons };
  });
  const raw = parseModelJson(await transport.generateJson(DECIDE_SYSTEM, [memory, nowText, JSON.stringify(items)].filter(Boolean).join('\n'))) as { ref?: unknown; why?: unknown };
  const id = typeof raw.ref === 'string' ? refs.get(raw.ref) : undefined;
  if (!id) throw new AppError('ai_bad_response', 'La IA no eligió ninguna tarea válida');
  return { reminderId: id, why: clean(raw.why, 300) || 'Sin explicación' };
}

// ------------------------------------------------------------ Escáner de documentos

export const SCAN_MIME = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export type ScanMime = (typeof SCAN_MIME)[number];
/** Tamaño máximo del archivo (el servidor aplica el mismo límite). */
export const SCAN_MAX_BYTES = 4 * 1024 * 1024;

export interface ScanItem {
  title: string;
  date: LocalDate | '';
  time: LocalTime | '';
  kind: 'appointment' | 'deadline' | 'event' | 'task';
  notes: string;
  /** 0..1 según la propia IA (orientativo). */
  confidence: number;
}

/** Comprueba tipo (por firma de bytes, no por extensión) y tamaño antes de enviar. */
export function sniffScanMime(bytes: Uint8Array): ScanMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf';
  return null;
}

export function parseScanItems(raw: unknown): ScanItem[] {
  const list = (raw as { items?: unknown })?.items;
  if (!Array.isArray(list)) return [];
  const kinds = ['appointment', 'deadline', 'event', 'task'];
  return list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      title: clean(x.title, 200),
      date: isValidLocalDate(x.date) ? (x.date as string) : '',
      time: isValidLocalTime(x.time) ? (x.time as string) : '',
      kind: (kinds.includes(x.kind as string) ? x.kind : 'task') as ScanItem['kind'],
      notes: clean(x.notes, 500),
      confidence: typeof x.confidence === 'number' && x.confidence >= 0 && x.confidence <= 1 ? x.confidence : 0.5,
    }))
    .filter((x) => x.title)
    .slice(0, 30);
}

/** Envía el documento al servidor (que lo pasa a Gemini y no lo guarda). */
export async function scanDocument(baseUrl: string, token: string | null, file: { mime: ScanMime; base64: string }, today: LocalDate, timeZone: string): Promise<ScanItem[]> {
  if (!token) throw new AppError('ai_not_configured', 'Inicia sesión para usar el escáner');
  let res: Response;
  try {
    res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/v1/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mime: file.mime, data: file.base64, today, timeZone }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new AppError('ai_network', e instanceof Error ? e.message : 'Fallo de red');
  }
  const body = (await res.json().catch(() => null)) as { items?: unknown; error?: string } | null;
  if (res.status === 401) throw new AppError('ai_auth', 'Sesión caducada');
  if (res.status === 429) throw new AppError('ai_rate_limited', 'Límite de uso alcanzado');
  if (res.status === 413) throw new AppError('validation', 'El archivo es demasiado grande (máximo 4 MB)');
  if (res.status === 415) throw new AppError('validation', 'Formato no admitido: usa JPG, PNG o PDF');
  if (res.status === 503 && body?.error === 'not_configured') throw new AppError('ai_not_configured', 'El escáner no está configurado en el servidor');
  if (!res.ok || !body) throw new AppError('ai_unavailable', `El escáner no respondió bien (${res.status})`);
  return parseScanItems(body);
}
