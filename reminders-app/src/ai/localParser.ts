/**
 * Intérprete local (sin IA) para CREAR recordatorios a partir de frases en
 * español. Cubre los casos más habituales:
 *
 *   "Recuérdame mañana a las 18:00 llamar a mamá"
 *   "Apunta examen de historia el viernes a las 9 y media, urgente"
 *   "Recuérdame ir al gimnasio todos los lunes y miércoles a las 7 de la tarde"
 *   "Añade dentista el 15 de enero a las 10"
 *
 * Produce la misma estructura que devolvería Gemini y la pasa por
 * `interpretCommand`, así que se valida y resuelve igual. Lo que no entiende
 * no lo inventa: deja el campo vacío y el asistente lo pregunta.
 */
import type { LocalDate, LocalTime, Weekday } from '../domain/types';
import { localDateOf } from '../domain/dates';
import { interpretCommand, type AssistantCommand } from './commands';
import { ambiguousTimeOptions, parseSpanishTime, resolveDateExpr, type DateExpr } from './dateResolver';

const WEEKDAYS: Record<string, Weekday> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
const WD = '(lunes|martes|miercoles|jueves|viernes|sabado|domingo)';
const HOUR_WORD = '(?:\\d{1,2}(?:[:.h]\\d{2})?|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)';

const TRIGGER =
  /^\s*[¿¡]?\s*(?:por favor,?\s+)?(?:recuerdame|recordarme|recuerda(?:me)?|avisame|anade|anademe|apunta(?:me)?|crea(?:me)?|pon(?:me)?|programa|tengo(?=\s+(?:un|una)\s))\b(?:\s+(?:un|una)?\s*(?:recordatorio|aviso|tarea|alarma))?(?:\s+(?:para|de|que))?\b/;

/** Minúsculas y sin tildes, conservando la longitud para poder recortar el texto original. */
function aligned(text: string): string {
  return [...text]
    .map((ch) => {
      const n = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      return n.length === 1 ? n : ch.toLowerCase().charAt(0) || ' ';
    })
    .join('');
}

interface Span {
  start: number;
  end: number;
}

class Scanner {
  readonly spans: Span[] = [];
  constructor(public s: string) {}

  /** Busca `re` en el texto aún no consumido; si coincide, lo marca como consumido. */
  take(re: RegExp): RegExpExecArray | null {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(this.s))) {
      const start = m.index;
      const end = start + m[0].length;
      if (m[0].length === 0) {
        g.lastIndex++;
        continue;
      }
      this.spans.push({ start, end });
      this.s = this.s.slice(0, start) + ' '.repeat(end - start) + this.s.slice(end);
      return m;
    }
    return null;
  }
}

export interface LocalWhen {
  date: DateExpr | null;
  time: { time: LocalTime; ambiguous: boolean } | null;
  recurrence: { freq: 'daily' | 'weekly' | 'monthly'; interval: number; weekdays: Weekday[] } | null;
  priority: 'high' | 'urgent' | null;
}

function scanWhen(sc: Scanner): LocalWhen {
  // 1) Hora (primero, para que "de la mañana" no se lea como "mañana" = fecha).
  let time: LocalWhen['time'] = null;
  const timeRe = new RegExp(
    `\\b(?:a\\s+)?(?:las?|sobre las|hacia las)\\s+${HOUR_WORD}(?:\\s+(?:y media|y cuarto|menos cuarto|en punto|y \\d{1,2}))?(?:\\s+(?:de la (?:manana|tarde|noche|madrugada)|del mediodia|h|horas|pm|am|p\\.m\\.|a\\.m\\.))?`,
  );
  const tm = sc.take(timeRe) ?? sc.take(/\b(?:a\s+las\s+)?\d{1,2}[:.]\d{2}\b(?:\s*h)?/) ?? sc.take(/\b(?:al|a)\s+(?:mediodia|medianoche)\b/);
  if (tm) time = parseSpanishTime(tm[0]);

  // Franja del día sin hora ("esta tarde") → resuelve la ambigüedad a.m./p.m.
  const part = sc.take(/\b(?:esta|por la|de la)\s+(manana|tarde|noche)\b/);
  if (time?.ambiguous && part && part[1] !== 'manana') {
    const [h, m] = time.time.split(':').map(Number);
    time = { time: `${String(h + 12).padStart(2, '0')}:${String(m).padStart(2, '0')}`, ambiguous: false };
  } else if (time?.ambiguous && part?.[1] === 'manana') {
    time = { ...time, ambiguous: false };
  }

  // 2) Repetición.
  let recurrence: LocalWhen['recurrence'] = null;
  const everyN = sc.take(/\bcada\s+(\d{1,3})\s+(dias|semanas|meses)\b/);
  if (everyN) {
    const n = Number(everyN[1]);
    recurrence = { freq: everyN[2] === 'dias' ? 'daily' : everyN[2] === 'semanas' ? 'weekly' : 'monthly', interval: n, weekdays: [] };
  } else if (sc.take(/\b(?:todos los dias|cada dia|a diario|diariamente)\b/)) {
    recurrence = { freq: 'daily', interval: 1, weekdays: [] };
  } else if (sc.take(/\b(?:todos los dias laborables|de lunes a viernes|entre semana)\b/)) {
    recurrence = { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] };
  } else {
    const days = sc.take(new RegExp(`\\b(?:todos los|cada)\\s+${WD}s?((?:\\s*(?:,|y)\\s*(?:los\\s+)?${WD}s?)*)`));
    if (days) {
      const names = days[0].match(new RegExp(WD, 'g')) ?? [];
      recurrence = { freq: 'weekly', interval: 1, weekdays: [...new Set(names.map((n) => WEEKDAYS[n]))].sort() as Weekday[] };
    } else if (sc.take(/\b(?:cada semana|todas las semanas|semanalmente)\b/)) {
      recurrence = { freq: 'weekly', interval: 1, weekdays: [] };
    } else if (sc.take(/\b(?:cada mes|todos los meses|mensualmente)\b/)) {
      recurrence = { freq: 'monthly', interval: 1, weekdays: [] };
    }
  }

  // 3) Fecha.
  let date: DateExpr | null = null;
  let m: RegExpExecArray | null;
  if (sc.take(/\bpasado\s+manana\b/)) date = { kind: 'relative_days', amount: 2 };
  else if (sc.take(/\bmanana\b/)) date = { kind: 'relative_days', amount: 1 };
  else if (sc.take(/\bhoy\b/)) date = { kind: 'relative_days', amount: 0 };
  else if ((m = sc.take(/\bdentro de\s+(\d{1,3}|un|una|dos|tres)\s+(dias?|semanas?|mes(?:es)?)\b/))) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : ({ un: 1, una: 1, dos: 2, tres: 3 } as Record<string, number>)[m[1]];
    date = { kind: m[2].startsWith('dia') ? 'relative_days' : m[2].startsWith('semana') ? 'relative_weeks' : 'relative_months', amount: n };
  } else if ((m = sc.take(new RegExp(`\\b(?:el\\s+)?(?:proximo\\s+)?${WD}(\\s+(?:que viene|de la semana que viene|de la proxima semana))?\\b`)))) {
    date = { kind: 'weekday', weekday: WEEKDAYS[m[1]], nextWeek: !!m[2] && /semana/.test(m[2]) };
  } else if ((m = sc.take(/\b(?:el\s+)?(?:dia\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de|del)\s+(\d{4}))?\b/))) {
    date = { kind: 'day_of_month', day: Number(m[1]), month: MONTHS[m[2]], year: m[3] ? Number(m[3]) : null };
  } else if ((m = sc.take(/\b(?:el\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
    date = { kind: 'day_of_month', day: Number(m[1]), month: Number(m[2]), year: y };
  } else if ((m = sc.take(/\b(?:el\s+)?dia\s+(\d{1,2})\b/))) {
    date = { kind: 'day_of_month', day: Number(m[1]) };
  } else if (sc.take(/\b(?:la\s+)?(?:semana que viene|proxima semana)\b/)) {
    date = { kind: 'relative_weeks', amount: 1 };
  }

  // 4) Prioridad.
  let priority: LocalWhen['priority'] = null;
  if (sc.take(/\b(?:es\s+)?(?:muy\s+)?urgente\b|\bprioridad\s+(?:maxima|urgente)\b/)) priority = 'urgent';
  else if (sc.take(/\b(?:es\s+)?(?:muy\s+)?importante\b|\bprioridad\s+alta\b|\bcon prioridad\b/)) priority = 'high';

  return { date, time, recurrence, priority };
}

/** Solo la parte de "cuándo" (para responder a "¿qué día?" / "¿a qué hora?"). */
export function parseWhenLocally(text: string, now: Date): { date: LocalDate | null; time: { time: LocalTime; ambiguous: boolean } | null } {
  const w = scanWhen(new Scanner(aligned(text)));
  return { date: resolveDateExpr(w.date, localDateOf(now)), time: w.time };
}

function guessCategory(s: string): string {
  if (/\bexamen|\bprueba de\b|\bparcial\b|\bselectividad\b/.test(s)) return 'exam';
  if (/\bdeberes\b|\btarea de\b|\bentregar\b|\btrabajo de\b/.test(s)) return 'homework';
  if (/\bestudiar\b|\brepasar\b|\bclase de\b/.test(s)) return 'study';
  if (/\bcita\b|\bmedico\b|\bdentista\b|\bdoctor|\bpeluqueria\b|\breunion\b/.test(s)) return 'appointment';
  if (/\bcumpleanos\b|\bfiesta\b|\bconcierto\b|\bboda\b|\bcena con\b/.test(s)) return 'event';
  if (/\bgimnasio\b|\bcorrer\b|\bmeditar\b|\bentrenar\b|\bbeber agua\b|\bleer\b/.test(s)) return 'habit';
  return 'other';
}

/** Interpreta una orden de creación. Devuelve null si la frase no empieza como una orden de crear. */
export function parseLocalCreate(text: string, now: Date): AssistantCommand | null {
  const original = text.trim();
  const sc = new Scanner(aligned(original));
  const trig = sc.take(TRIGGER);
  if (!trig || trig.index > 3) return null;

  const when = scanWhen(sc);

  // Título: el texto original sin las partes reconocidas.
  const al = aligned(original);
  let title = '';
  for (let i = 0; i < original.length; i++) title += sc.s[i] === ' ' && al[i] !== ' ' ? ' ' : original[i];
  title = title
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:¿?¡!-]+|[\s,.;:¿?¡!-]+$/g, '')
    .replace(/^(?:que\s+)?(?:tengo\s+que|tienes\s+que|hay\s+que|debo|que)\s+/i, '')
    .replace(/^(?:de|para|a|el|la|un|una)\s+/i, '')
    .replace(/\s+(?:y|a|para|de|el|la|en|,)$/i, '')
    .replace(/\s+,/g, ',')
    .trim();

  const raw = {
    intent: 'create_reminder',
    title: title || null,
    date: when.date,
    time: when.time ? { hour: Number(when.time.time.slice(0, 2)), minute: Number(when.time.time.slice(3)) } : null,
    timeAmbiguous: when.time?.ambiguous === true,
    recurrence: when.recurrence,
    priority: when.priority ?? 'medium',
    category: guessCategory(aligned(title)),
  };
  const cmd = interpretCommand(raw, now);
  if (cmd.type === 'create' && when.time?.ambiguous) {
    const opts = ambiguousTimeOptions(when.time.time);
    return { ...cmd, timeOptions: opts.length > 1 ? opts : [] };
  }
  return cmd;
}
