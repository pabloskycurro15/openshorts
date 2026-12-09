/**
 * Copia de seguridad en JSON (archivo, copias locales y copias en la cuenta).
 * No incluye secretos. La lógica de (de)serialización es pura y se prueba en Node.
 *
 * Versión 2: añade los documentos (viajes, memoria, automatizaciones, objetivos…)
 * y una huella SHA-256 para comprobar que la copia no se ha dañado.
 */
import { normalizeExtras } from '../domain/extras';
import { DOC_ID_RE, DOC_KIND_RE, type Doc } from './DocStore';
import type { Completion, Reminder } from '../domain/types';
import { isValidLocalDate } from '../domain/dates';
import { validateReminderInput } from '../domain/validation';
import type { AppSettings } from './settings';
import { AppError } from '../utils/errors';

export const BACKUP_FORMAT = 'recordatorios-ia-backup';
export const BACKUP_VERSION = 2;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  reminders: Reminder[];
  completions: Completion[];
  docs?: Doc[];
  settings?: Partial<AppSettings>;
  integrity?: { algorithm: 'sha256'; hash: string };
}

export type Sha256 = (text: string) => Promise<string>;

/** Texto sobre el que se calcula la huella (todo menos la propia huella). */
function integrityPayload(b: BackupFile): string {
  return JSON.stringify({ exportedAt: b.exportedAt, reminders: b.reminders, completions: b.completions, docs: b.docs ?? [], settings: b.settings ?? null });
}

export async function sealBackup(b: BackupFile, sha256: Sha256): Promise<BackupFile> {
  return { ...b, integrity: { algorithm: 'sha256', hash: await sha256(integrityPayload(b)) } };
}

/** ok = la huella coincide; missing = copia antigua sin huella; mismatch = dañada o modificada. */
export async function checkIntegrity(b: BackupFile, sha256: Sha256): Promise<'ok' | 'missing' | 'mismatch'> {
  if (!b.integrity?.hash) return 'missing';
  return (await sha256(integrityPayload(b))) === b.integrity.hash ? 'ok' : 'mismatch';
}

export function createBackup(reminders: Reminder[], completions: Completion[], settings: AppSettings, now: Date, docs: Doc[] = []): BackupFile {
  // Las preferencias se exportan sin datos de conexión (URLs) por privacidad.
  const { ai, jarvis, ...visual } = settings;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    reminders,
    completions,
    docs,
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
  const docs: Doc[] = (Array.isArray(b.docs) ? b.docs : []).filter(
    (d): d is Doc => !!d && typeof d.kind === 'string' && DOC_KIND_RE.test(d.kind) && typeof d.id === 'string' && DOC_ID_RE.test(d.id) && !!d.data && typeof d.data === 'object',
  );
  return { format: BACKUP_FORMAT, version: b.version, exportedAt: String(b.exportedAt), reminders, completions, docs, settings: b.settings, integrity: b.integrity };
}

/**
 * Lee una copia comprobando primero su huella sobre el texto ORIGINAL (antes de
 * normalizar). Si no coincide, se rechaza: la copia está dañada o se modificó.
 */
export async function readBackup(text: string, sha256: Sha256): Promise<{ backup: BackupFile; integrity: 'ok' | 'missing' }> {
  let raw: BackupFile;
  try {
    raw = JSON.parse(text) as BackupFile;
  } catch {
    throw new AppError('import_invalid', 'El archivo no es JSON válido');
  }
  const integrity = raw && typeof raw === 'object' ? await checkIntegrity(raw, sha256) : 'missing';
  if (integrity === 'mismatch') throw new AppError('import_invalid', 'La copia está dañada o se ha modificado (la huella de integridad no coincide)');
  return { backup: parseBackup(text), integrity };
}

export interface BackupSummary {
  reminders: number;
  completions: number;
  docs: number;
  exportedAt: string;
}

export function summarizeBackup(b: BackupFile): BackupSummary {
  return { reminders: b.reminders.length, completions: b.completions.length, docs: b.docs?.length ?? 0, exportedAt: b.exportedAt };
}
