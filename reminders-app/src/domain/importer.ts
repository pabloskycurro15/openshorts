/**
 * Importador universal: CSV, JSON e iCalendar (.ics, exportable desde Google
 * Calendar, Outlook, Apple Calendario…). Todo se procesa EN EL DISPOSITIVO.
 * No hay conexión directa con ninguna app externa: el usuario exporta su
 * archivo allí y lo abre aquí. El resultado es una vista previa editable;
 * nada se guarda hasta que el usuario lo confirma.
 */
import { formatTime, isValidLocalDate, isValidLocalTime, localDateOf, localTimeOf } from './dates';
import { NO_RECURRENCE, type CategoryId, type LocalDate, type LocalTime, type Priority, type Recurrence, type Reminder, type Weekday } from './types';
import { isCategoryId, isPriority, NOTES_MAX, TITLE_MAX } from './validation';

export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export type ImportFormat = 'csv' | 'json' | 'ics';

export interface ImportRow {
  key: string;
  title: string;
  date: LocalDate | '';
  time: LocalTime | '';
  notes: string;
  category: CategoryId;
  priority: Priority;
  recurrence: Recurrence;
  /** Avisos que no impiden importar (p. ej. hora por defecto). */
  warnings: string[];
  duplicate: boolean;
  selected: boolean;
}

export interface ImportResult {
  format: ImportFormat;
  rows: ImportRow[];
  /** Filas que no se pudieron leer en absoluto. */
  skipped: number;
}

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();

const ALIASES: Record<'title' | 'date' | 'time' | 'notes' | 'category' | 'priority', string[]> = {
  title: ['title', 'titulo', 'tarea', 'task', 'asunto', 'subject', 'name', 'nombre', 'summary', 'content', 'recordatorio'],
  date: ['date', 'fecha', 'due', 'due date', 'fecha limite', 'start date', 'fecha de inicio', 'dia', 'deadline', 'vencimiento'],
  time: ['time', 'hora', 'start time', 'hora de inicio'],
  notes: ['notes', 'notas', 'description', 'descripcion', 'detalles', 'details', 'nota'],
  category: ['category', 'categoria'],
  priority: ['priority', 'prioridad'],
};

function fieldFor(header: string): keyof typeof ALIASES | null {
  const h = strip(header);
  for (const [k, list] of Object.entries(ALIASES)) if (list.includes(h)) return k as keyof typeof ALIASES;
  return null;
}

/** Fechas: AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA, DD.MM.AAAA (formato español), con hora opcional. */
export function parseLooseDateTime(raw: string): { date: LocalDate | null; time: LocalTime | null } {
  const s = raw.trim();
  if (!s) return { date: null, time: null };
  let date: string | null = null;
  let rest = s;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(.*))?$/.exec(s);
  if (m) {
    date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    rest = m[4] ?? '';
  } else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[\s,]+(.*))?$/.exec(s))) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    date = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    rest = m[4] ?? '';
  } else {
    rest = s;
  }
  if (date && !isValidLocalDate(date)) date = null;
  return { date, time: parseLooseTime(rest) };
}

export function parseLooseTime(raw: string): LocalTime | null {
  const m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2}(?:\.\d+)?)?\s*(am|pm|a\.m\.|p\.m\.)?\s*(z|[+-]\d{2}:?\d{2})?$/i.exec(raw.trim());
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ampm = m[3]?.toLowerCase().replace(/\./g, '');
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return formatTime(h, min);
}

const PRIORITY_WORDS: Record<string, Priority> = { baja: 'low', low: 'low', media: 'medium', medium: 'medium', normal: 'medium', alta: 'high', high: 'high', urgente: 'urgent', urgent: 'urgent', '1': 'urgent', '2': 'high', '3': 'medium', '4': 'low' };

interface RawRow {
  title?: string;
  date?: string;
  time?: string;
  notes?: string;
  category?: string;
  priority?: string;
  recurrence?: Recurrence;
}

function buildRow(raw: RawRow, i: number, defaultTime: LocalTime): ImportRow {
  const warnings: string[] = [];
  const dt = parseLooseDateTime(raw.date ?? '');
  let time = dt.time ?? (raw.time ? parseLooseTime(raw.time) : null);
  if (!time) {
    time = defaultTime;
    warnings.push(`Sin hora: se usará ${defaultTime}`);
  }
  const cat = (raw.category ?? '').trim();
  const pr = strip(raw.priority ?? '');
  const title = (raw.title ?? '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
  return {
    key: `r${i}`,
    title,
    date: dt.date ?? '',
    time,
    notes: (raw.notes ?? '').trim().slice(0, NOTES_MAX),
    category: isCategoryId(cat) ? cat : 'other',
    priority: isPriority(pr) ? pr : (PRIORITY_WORDS[pr] ?? 'medium'),
    recurrence: raw.recurrence ?? { ...NO_RECURRENCE },
    warnings,
    duplicate: false,
    selected: true,
  };
}

// ------------------------------------------------------------------ CSV

export function parseCsvText(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 1 ? counts[0][0] : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function fromCsv(text: string, defaultTime: LocalTime): ImportResult {
  const table = parseCsvText(text.replace(/^﻿/, ''));
  if (table.length < 2) throw new Error('El CSV no tiene filas de datos (la primera fila debe ser la cabecera).');
  const fields = table[0].map(fieldFor);
  if (!fields.includes('title')) throw new Error('No encuentro la columna del título. Usa una cabecera como "título", "tarea" o "title".');
  const rows = table.slice(1, IMPORT_MAX_ROWS + 1).map((cells, i) => {
    const raw: RawRow = {};
    fields.forEach((f, j) => {
      if (f && cells[j] !== undefined) raw[f] = cells[j];
    });
    return buildRow(raw, i, defaultTime);
  });
  return { format: 'csv', rows, skipped: Math.max(0, table.length - 1 - IMPORT_MAX_ROWS) };
}

// ------------------------------------------------------------------ JSON

function fromJson(text: string, defaultTime: LocalTime): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es JSON válido.');
  }
  const obj = data as Record<string, unknown>;
  const arr = Array.isArray(data) ? data : Array.isArray(obj?.reminders) ? obj.reminders : Array.isArray(obj?.items) ? obj.items : Array.isArray(obj?.tasks) ? obj.tasks : null;
  if (!arr) throw new Error('No encuentro una lista de tareas en el JSON (se espera una lista, o "reminders", "items" o "tasks").');
  let skipped = 0;
  const rows: ImportRow[] = [];
  arr.slice(0, IMPORT_MAX_ROWS).forEach((it, i) => {
    if (!it || typeof it !== 'object') {
      skipped++;
      return;
    }
    const raw: RawRow = {};
    for (const [k, v] of Object.entries(it as Record<string, unknown>)) {
      const f = k === 'startDate' ? 'date' : fieldFor(k.replace(/([a-z])([A-Z])/g, '$1 $2'));
      if (f && (typeof v === 'string' || typeof v === 'number') && raw[f] === undefined) raw[f] = String(v);
    }
    const rec = (it as { recurrence?: Recurrence }).recurrence;
    if (rec && typeof rec === 'object' && ['none', 'daily', 'weekly', 'monthly'].includes(rec.freq)) raw.recurrence = { freq: rec.freq, interval: Number(rec.interval) || 1, weekdays: Array.isArray(rec.weekdays) ? rec.weekdays : [], until: rec.until ?? null };
    rows.push(buildRow(raw, i, defaultTime));
  });
  return { format: 'json', rows, skipped: skipped + Math.max(0, arr.length - IMPORT_MAX_ROWS) };
}

// ------------------------------------------------------------------ ICS

function unfoldIcs(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}
const unescapeIcs = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** DTSTART/DUE: fecha (VALUE=DATE), hora flotante o UTC (…Z, se pasa a hora local). */
export function parseIcsDate(value: string): { date: LocalDate | null; time: LocalTime | null } {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return { date: null, time: null };
  if (m[7]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    return { date: localDateOf(d), time: localTimeOf(d) };
  }
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  return { date: isValidLocalDate(date) ? date : null, time: m[4] ? `${m[4]}:${m[5]}` : null };
}

const BYDAY: Record<string, Weekday> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

export function parseRrule(rule: string): { recurrence: Recurrence; supported: boolean } {
  const parts = Object.fromEntries(rule.split(';').map((p) => p.split('=') as [string, string]));
  const freqs: Record<string, Recurrence['freq']> = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly' };
  const freq = freqs[parts.FREQ ?? ''] as Recurrence['freq'] | undefined;
  if (!freq) return { recurrence: { ...NO_RECURRENCE }, supported: false };
  const interval = Math.min(365, Math.max(1, Number(parts.INTERVAL) || 1));
  const weekdays = freq === 'weekly' && parts.BYDAY ? parts.BYDAY.split(',').map((d) => BYDAY[d.slice(-2)]).filter((d): d is Weekday => d !== undefined) : [];
  const until = parts.UNTIL ? parseIcsDate(parts.UNTIL.slice(0, 8)).date : null;
  return { recurrence: { freq, interval, weekdays, until }, supported: !parts.COUNT && !(parts.BYDAY && freq !== 'weekly') };
}

function fromIcs(text: string, defaultTime: LocalTime): ImportResult {
  const lines = unfoldIcs(text);
  if (!lines.some((l) => l.startsWith('BEGIN:VCALENDAR'))) throw new Error('No parece un archivo de calendario (.ics).');
  const rows: ImportRow[] = [];
  let cur: Record<string, string> | null = null;
  let skipped = 0;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT' || line === 'BEGIN:VTODO') cur = {};
    else if ((line === 'END:VEVENT' || line === 'END:VTODO') && cur) {
      if (rows.length >= IMPORT_MAX_ROWS) {
        skipped++;
      } else if (cur.STATUS === 'CANCELLED' || cur.STATUS === 'COMPLETED') {
        skipped++;
      } else {
        const when = parseIcsDate(cur.DTSTART ?? cur.DUE ?? '');
        const row = buildRow({ title: unescapeIcs(cur.SUMMARY ?? ''), notes: unescapeIcs(cur.DESCRIPTION ?? cur.LOCATION ?? '') }, rows.length, defaultTime);
        row.date = when.date ?? '';
        if (when.time) {
          row.time = when.time;
          row.warnings = row.warnings.filter((w) => !w.startsWith('Sin hora'));
        } else if (when.date) row.warnings = ['Evento de día completo: se usará ' + defaultTime];
        if (cur.RRULE) {
          const rr = parseRrule(cur.RRULE);
          row.recurrence = rr.recurrence;
          if (!rr.supported) row.warnings.push('La repetición original es más compleja; se ha simplificado');
        }
        rows.push(row);
      }
      cur = null;
    } else if (cur) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const name = line.slice(0, idx).split(';')[0].toUpperCase();
        if (!(name in cur)) cur[name] = line.slice(idx + 1);
      }
    }
  }
  return { format: 'ics', rows, skipped };
}

// ------------------------------------------------------------------ API

export function detectFormat(fileName: string, text: string): ImportFormat {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'ics' || ext === 'ical' || text.trimStart().startsWith('BEGIN:VCALENDAR')) return 'ics';
  if (ext === 'json' || /^\s*[[{]/.test(text)) return 'json';
  return 'csv';
}

export function parseImport(fileName: string, text: string, defaultTime: LocalTime): ImportResult {
  if (text.length > IMPORT_MAX_BYTES) throw new Error('El archivo es demasiado grande (máximo 5 MB).');
  const format = detectFormat(fileName, text);
  return format === 'ics' ? fromIcs(text, defaultTime) : format === 'json' ? fromJson(text, defaultTime) : fromCsv(text, defaultTime);
}

/** Errores que impiden importar una fila (el usuario puede corregirlos). */
export function rowErrors(r: Pick<ImportRow, 'title' | 'date' | 'time'>): string[] {
  const e: string[] = [];
  if (!r.title.trim()) e.push('Falta el título');
  if (!isValidLocalDate(r.date)) e.push('Falta la fecha o no es válida');
  if (!isValidLocalTime(r.time)) e.push('Hora no válida');
  return e;
}

/** Marca duplicados frente a lo que ya tienes y dentro del propio archivo. */
export function markDuplicates(rows: ImportRow[], existing: Pick<Reminder, 'title' | 'date' | 'startDate' | 'time'>[]): ImportRow[] {
  const keyOf = (title: string, date: string) => `${strip(title)}|${date}`;
  const have = new Set<string>();
  for (const r of existing) {
    have.add(keyOf(r.title, r.date));
    have.add(keyOf(r.title, r.startDate));
  }
  const seen = new Set<string>();
  return rows.map((r) => {
    const k = keyOf(r.title, r.date);
    const duplicate = have.has(k) || seen.has(k);
    seen.add(k);
    return { ...r, duplicate, selected: r.selected && !duplicate };
  });
}
