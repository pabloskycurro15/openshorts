/**
 * Resolución LOCAL de expresiones de fecha/hora.
 *
 * Gemini no calcula fechas: devuelve una expresión estructurada ("dentro de 2
 * semanas", "próximo viernes"…) y la app la convierte a fecha con el reloj y la
 * zona horaria del dispositivo. Así el resultado es determinista y verificable.
 */
import {
  addDays,
  addMonthsClamped,
  daysInMonth,
  formatDateParts,
  formatTime,
  isValidLocalDate,
  parseDate,
  startOfWeekMonday,
  weekdayOf,
} from '../domain/dates';
import type { LocalDate, LocalTime } from '../domain/types';

export type DateExprKind =
  | 'none'
  | 'absolute'
  | 'relative_days'
  | 'relative_weeks'
  | 'relative_months'
  | 'weekday'
  | 'day_of_month';

export interface DateExpr {
  kind: DateExprKind;
  /** absolute: YYYY-MM-DD */
  date?: string | null;
  /** relative_*: cantidad (0 = hoy, 1 = mañana…) */
  amount?: number | null;
  /** weekday: 0 domingo … 6 sábado */
  weekday?: number | null;
  /** weekday: true = "de la semana que viene" */
  nextWeek?: boolean | null;
  /** day_of_month */
  day?: number | null;
  month?: number | null;
  year?: number | null;
}

/** Devuelve la fecha resuelta o `null` si la expresión no es válida / no hay fecha. */
export function resolveDateExpr(expr: DateExpr | null | undefined, today: LocalDate): LocalDate | null {
  if (!expr || typeof expr !== 'object') return null;
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);
  switch (expr.kind) {
    case 'absolute':
      return isValidLocalDate(expr.date) ? expr.date : null;
    case 'relative_days': {
      const n = int(expr.amount);
      return n !== null && n >= 0 && n <= 3650 ? addDays(today, n) : null;
    }
    case 'relative_weeks': {
      const n = int(expr.amount);
      return n !== null && n >= 0 && n <= 520 ? addDays(today, n * 7) : null;
    }
    case 'relative_months': {
      const n = int(expr.amount);
      return n !== null && n >= 0 && n <= 120 ? addMonthsClamped(today, n) : null;
    }
    case 'weekday': {
      const wd = int(expr.weekday);
      if (wd === null || wd < 0 || wd > 6) return null;
      if (expr.nextWeek) {
        // Día indicado de la semana siguiente (lunes a domingo).
        const nextMonday = addDays(startOfWeekMonday(today), 7);
        return addDays(nextMonday, (wd + 6) % 7);
      }
      // Próxima vez que llegue ese día, estrictamente después de hoy.
      const diff = (wd - weekdayOf(today) + 7) % 7 || 7;
      return addDays(today, diff);
    }
    case 'day_of_month': {
      const d = int(expr.day);
      if (d === null || d < 1 || d > 31) return null;
      const t = parseDate(today);
      const month = int(expr.month);
      const year = int(expr.year);
      if (month !== null) {
        if (month < 1 || month > 12) return null;
        let y = year ?? t.y;
        let candidate = formatDateParts({ y, m: month, d });
        if (!isValidLocalDate(candidate)) return null;
        if (year === null && candidate < today) {
          y += 1;
          candidate = formatDateParts({ y, m: month, d: Math.min(d, daysInMonth(y, month)) });
        }
        return candidate;
      }
      // Solo el día: este mes si no ha pasado, si no el siguiente.
      let y = t.y;
      let m = t.m;
      if (d < t.d) {
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
      if (d > daysInMonth(y, m)) return null;
      return formatDateParts({ y, m, d });
    }
    default:
      return null;
  }
}

export interface AiTime {
  hour: number;
  minute: number;
}

export function resolveTime(t: AiTime | null | undefined): LocalTime | null {
  if (!t || typeof t !== 'object') return null;
  const { hour, minute } = t;
  if (!Number.isInteger(hour) || !Number.isInteger(minute ?? 0)) return null;
  const min = minute ?? 0;
  if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
  return formatTime(hour, min);
}

/** Para "a las seis" sin contexto: ofrece 06:00 y 18:00. */
export function ambiguousTimeOptions(time: LocalTime): LocalTime[] {
  const h = Number(time.slice(0, 2));
  const m = time.slice(3);
  if (h >= 1 && h <= 11) return [`${String(h).padStart(2, '0')}:${m}`, `${h + 12}:${m}`];
  if (h >= 13 && h <= 23) return [`${String(h - 12).padStart(2, '0')}:${m}`, time];
  return [time];
}

// --------- Analizador local de horas en español (sin IA) ---------
const NUMBER_WORDS: Record<string, number> = {
  una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};

/**
 * Interpreta respuestas como "a las 5 de la tarde", "17:30", "a las ocho y media",
 * "las nueve menos cuarto de la noche". Devuelve `{ time, ambiguous }` o `null`.
 */
export function parseSpanishTime(text: string): { time: LocalTime; ambiguous: boolean } | null {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  const hhmm = /\b([01]?\d|2[0-3])[:.h]([0-5]\d)\b/.exec(s);
  let hour: number | null = null;
  let minute = 0;
  if (hhmm) {
    hour = Number(hhmm[1]);
    minute = Number(hhmm[2]);
  } else {
    const m = /\b(?:a\s+)?las?\s+(\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b(?:\s+(y media|y cuarto|menos cuarto|en punto|y (\d{1,2})))?/.exec(s);
    if (!m) {
      if (/\bmediodia\b/.test(s)) return { time: '12:00', ambiguous: false };
      if (/\bmedianoche\b/.test(s)) return { time: '00:00', ambiguous: false };
      return null;
    }
    hour = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]];
    if (m[2] === 'y media') minute = 30;
    else if (m[2] === 'y cuarto') minute = 15;
    else if (m[2] === 'menos cuarto') {
      minute = 45;
      hour = hour - 1 <= 0 ? 12 : hour - 1;
    } else if (m[3]) minute = Number(m[3]);
  }
  if (hour === null || hour > 23 || minute > 59) return null;
  let ambiguous = false;
  if (/de la (tarde|noche)|\bpm\b|p\.m\./.test(s)) {
    if (hour < 12) hour += 12;
  } else if (/de la (manana|madrugada)|\bam\b|a\.m\./.test(s)) {
    if (hour === 12) hour = 0;
  } else if (/del mediodia/.test(s)) {
    // "a la una del mediodía" → 13:00
    if (hour < 6) hour += 12;
  } else if (!hhmm && hour >= 1 && hour <= 11) {
    ambiguous = true;
  }
  return { time: formatTime(hour, minute), ambiguous };
}
