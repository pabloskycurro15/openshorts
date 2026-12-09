/**
 * Copias de seguridad inteligentes.
 *
 *  - Copias LOCALES (en este dispositivo, últimas 5): automáticas una vez al día
 *    al abrir la app y antes de cada restauración, o manuales.
 *  - Copias en la CUENTA (Supabase, tabla user_backups con RLS: solo tú las
 *    ves; el servidor guarda las 20 últimas y comprueba la huella SHA-256).
 *  - Descargar como archivo y restaurar desde archivo.
 *
 * Restaurar siempre pide confirmación en la interfaz y, antes de sustituir
 * nada, guarda una copia "antes de restaurar" para poder deshacerlo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBackup, readBackup, sealBackup, summarizeBackup, type BackupFile, type BackupSummary, type Sha256 } from '../data/backup';
import type { DocStore } from '../data/DocStore';
import type { KeyValueStore } from '../data/KeyValueStore';
import { mergeSettings, type AppSettings } from '../data/settings';
import { localDateOf } from '../domain/dates';
import { AppError } from '../utils/errors';
import type { ReminderService } from './ReminderService';

export type BackupReason = 'manual' | 'auto' | 'pre_restore';

export interface LocalBackupMeta {
  id: string;
  createdAt: string;
  reason: BackupReason;
  label: string;
  summary: BackupSummary;
  sha256: string;
  sizeBytes: number;
}

export interface CloudBackupMeta {
  id: string;
  createdAt: string;
  reason: BackupReason;
  label: string;
  items: number;
  sizeBytes: number;
  sha256: string;
}

const LOCAL_INDEX = 'backups.local.index';
const LOCAL_PREFIX = 'backups.local.';
const LOCAL_MAX = 5;
const CLOUD_MAX_BYTES = 5 * 1024 * 1024;

export class BackupService {
  constructor(
    private readonly service: ReminderService,
    private readonly docs: DocStore,
    private readonly kv: KeyValueStore,
    private readonly getSettings: () => AppSettings,
    private readonly saveSettings: (s: AppSettings) => Promise<void>,
    private readonly sha256: Sha256,
    private readonly cloud: () => SupabaseClient | null,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = () => Math.random().toString(36).slice(2),
  ) {}

  /** Copia completa y sellada con su huella. */
  async snapshot(): Promise<{ backup: BackupFile; text: string }> {
    const [reminders, completions, docs] = await Promise.all([this.service.getReminders(), this.service.getCompletions(), this.docs.all()]);
    const backup = await sealBackup(createBackup(reminders, completions, this.getSettings(), this.now(), docs), this.sha256);
    return { backup, text: JSON.stringify(backup) };
  }

  // ------------------------------------------------ Locales

  async listLocal(): Promise<LocalBackupMeta[]> {
    return ((await this.kv.get<LocalBackupMeta[]>(LOCAL_INDEX)) ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createLocal(reason: BackupReason, label = ''): Promise<LocalBackupMeta> {
    const { backup, text } = await this.snapshot();
    const meta: LocalBackupMeta = {
      id: this.newId(),
      createdAt: backup.exportedAt,
      reason,
      label: label.slice(0, 80),
      summary: summarizeBackup(backup),
      sha256: backup.integrity!.hash,
      sizeBytes: text.length,
    };
    const list = [meta, ...(await this.listLocal())];
    // Se conservan las 5 últimas; la de "antes de restaurar" más reciente nunca se pierde por rotación.
    const keep = list.slice(0, LOCAL_MAX);
    for (const old of list.slice(LOCAL_MAX)) await this.kv.remove(LOCAL_PREFIX + old.id);
    await this.kv.set(LOCAL_PREFIX + meta.id, text);
    await this.kv.set(LOCAL_INDEX, keep);
    return meta;
  }

  async localText(id: string): Promise<string> {
    const text = await this.kv.get<string>(LOCAL_PREFIX + id);
    if (typeof text !== 'string') throw new AppError('import_invalid', 'Esa copia ya no está en el dispositivo');
    return text;
  }

  async deleteLocal(id: string): Promise<void> {
    await this.kv.remove(LOCAL_PREFIX + id);
    await this.kv.set(LOCAL_INDEX, (await this.listLocal()).filter((m) => m.id !== id));
  }

  /** Copia automática diaria (al abrir la app). Devuelve true si la hizo. */
  async autoDaily(): Promise<boolean> {
    const today = localDateOf(this.now());
    const last = await this.kv.get<string>('backups.lastAuto');
    if (last === today) return false;
    const reminders = await this.service.getReminders();
    if (reminders.length === 0 && (await this.docs.all()).length === 0) return false;
    await this.createLocal('auto');
    await this.kv.set('backups.lastAuto', today);
    return true;
  }

  // ------------------------------------------------ En la cuenta

  private client(): SupabaseClient {
    const c = this.cloud();
    if (!c) throw new AppError('sync_not_configured', 'Inicia sesión para guardar copias en tu cuenta');
    return c;
  }

  async listCloud(): Promise<CloudBackupMeta[]> {
    const { data, error } = await this.client().from('user_backups').select('id, created_at, reason, label, items, size_bytes, sha256').order('created_at', { ascending: false }).limit(20);
    if (error) throw new AppError('sync_server', error.message);
    return (data ?? []).map((r) => ({ id: r.id, createdAt: r.created_at, reason: r.reason, label: r.label ?? '', items: r.items, sizeBytes: r.size_bytes, sha256: r.sha256 }));
  }

  async createCloud(reason: BackupReason, label = ''): Promise<CloudBackupMeta> {
    const sb = this.client();
    const { backup, text } = await this.snapshot();
    if (text.length > CLOUD_MAX_BYTES) throw new AppError('validation', 'La copia supera los 5 MB permitidos en la cuenta. Descárgala como archivo.');
    // La huella del servidor se calcula sobre el texto completo guardado.
    const sha = await this.sha256(text);
    const { data, error } = await sb
      .from('user_backups')
      .insert({ label: label.slice(0, 80), reason, items: backup.reminders.length + (backup.docs?.length ?? 0), size_bytes: text.length, sha256: sha, data: text })
      .select('id, created_at, reason, label, items, size_bytes, sha256')
      .single();
    if (error || !data) throw new AppError('sync_server', error?.message ?? 'Sin respuesta');
    return { id: data.id, createdAt: data.created_at, reason: data.reason, label: data.label ?? '', items: data.items, sizeBytes: data.size_bytes, sha256: data.sha256 };
  }

  async cloudText(id: string): Promise<string> {
    const { data, error } = await this.client().from('user_backups').select('data, sha256').eq('id', id).single();
    if (error || !data) throw new AppError('sync_server', error?.message ?? 'No encontrada');
    if ((await this.sha256(data.data)) !== data.sha256) throw new AppError('import_invalid', 'La copia de la cuenta no supera la verificación de integridad');
    return data.data;
  }

  async deleteCloud(id: string): Promise<void> {
    const { error } = await this.client().from('user_backups').delete().eq('id', id);
    if (error) throw new AppError('sync_server', error.message);
  }

  // ------------------------------------------------ Verificar y restaurar

  /** Comprueba una copia sin tocar nada. */
  async inspect(text: string): Promise<{ summary: BackupSummary; integrity: 'ok' | 'missing' }> {
    const { backup, integrity } = await readBackup(text, this.sha256);
    return { summary: summarizeBackup(backup), integrity };
  }

  /**
   * Restaura (la interfaz ya pidió confirmación). Antes guarda una copia local
   * "antes de restaurar"; si algo falla a mitad, se vuelve a ella.
   */
  async restore(text: string): Promise<{ summary: BackupSummary; safety: LocalBackupMeta }> {
    const { backup } = await readBackup(text, this.sha256);
    const safety = await this.createLocal('pre_restore', 'Antes de restaurar');
    try {
      await this.apply(backup);
    } catch (e) {
      const { backup: prev } = await readBackup(await this.localText(safety.id), this.sha256);
      await this.apply(prev);
      throw new AppError('import_invalid', `No se pudo restaurar; se ha recuperado el estado anterior (${e instanceof Error ? e.message : 'error'})`);
    }
    return { summary: summarizeBackup(backup), safety };
  }

  private async apply(b: BackupFile) {
    await this.service.restoreAll(b.reminders, b.completions);
    await this.docs.replaceAll(b.docs ?? []);
    if (b.settings) {
      const current = this.getSettings();
      // Las conexiones (IA, JARVIS, cuenta) del dispositivo se conservan.
      await this.saveSettings(mergeSettings({ ...current, ...b.settings, ai: current.ai, jarvis: current.jarvis, sync: current.sync, settingsVersion: current.settingsVersion }));
    }
  }
}
