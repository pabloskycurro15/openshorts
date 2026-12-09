import { normalizeExtras } from '../domain/extras';
/**
 * Copia de seguridad local en JSON (exportar/importar). No incluye secretos.
 * La lógica de (de)serialización es pura y se prueba en Node.
 */
import type { Completion, Reminder } from '../domain/types';
import { isValidLocalDate } from '../domain/dates';
import { validateReminderInput } from '../domain/validation';
import type { AppSettings } from './settings';
import { AppError } from '../utils/errors';

export const BACKUP_FORMAT = 'recordatorios-ia-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  reminders: Reminder[];
  completions: Completion[];
  settings?: Partial<AppSettings>;
}

export function createBackup(reminders: Reminder[], completions: Completion[], settings: AppSettings, now: Date): BackupFile {
  // Las preferencias se exportan sin datos de conexión (URLs) por privacidad.
  const { ai, jarvis, ...visual } = settings;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    reminders,
    completions,
    settings: { ...visual, ai: { ...ai, proxyUrl: '' }, jarvis: { ...jarvis, baseUrl: '', enabled: false } },
  };
}

export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError('import_invalid', 'El archivo no es JSON válido');
  }
  const b = data as Partial<BackupFile>;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.version !== 'number') {
    throw new AppError('import_invalid', 'No es una copia de seguridad de esta aplicación');
  }
  if (b.version > BACKUP_VERSION) throw new AppError('import_invalid', 'La copia es de una versión más nueva de la app');
  if (!Array.isArray(b.reminders)) throw new AppError('import_invalid', 'Faltan los recordatorios');

  const ids = new Set<string>();
  const reminders: Reminder[] = b.reminders.map((r, i) => {
    const v = validateReminderInput({ ...r, date: r?.startDate });
    if (!v.ok || typeof r.id !== 'string' || !r.id || ids.has(r.id) || !isValidLocalDate(r.date)) {
      throw new AppError('import_invalid', `Recordatorio ${i + 1} no válido`);
    }
    ids.add(r.id);
    return {
      ...normalizeExtras(r),
      id: r.id,
      ...v.value,
      startDate: v.value.date,
      date: r.date,
      status: r.status === 'completed' ? 'completed' : 'pending',
      completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
      createdAt: String(r.createdAt ?? new Date().toISOString()),
      updatedAt: String(r.updatedAt ?? new Date().toISOString()),
    };
  });
  const completions: Completion[] = (Array.isArray(b.completions) ? b.completions : []).filter(
    (c): c is Completion => !!c && ids.has(c.reminderId) && isValidLocalDate(c.occurrenceDate) && typeof c.completedAt === 'string',
  );
  return { format: BACKUP_FORMAT, version: b.version, exportedAt: String(b.exportedAt), reminders, completions, settings: b.settings };
}
