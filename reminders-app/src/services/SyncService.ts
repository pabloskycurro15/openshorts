/**
 * Sincronización opcional con la base de datos de Supabase (Postgres).
 *
 * - Desactivada por defecto. Solo se envía algo si el usuario la activa.
 * - Unidad de sincronización: un recordatorio con sus compleciones.
 * - Conflictos: gana la marca `updatedAt` más reciente (last-write-wins).
 * - Borrados: se propagan mediante lápidas.
 * - Autenticación: la sesión de tu cuenta de Supabase.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DocChange, DocStore } from '../data/DocStore';
import type { KeyValueStore } from '../data/KeyValueStore';
import type { ReminderRepository } from '../data/ReminderRepository';
import { isValidLocalDate } from '../domain/dates';
import { normalizeExtras } from '../domain/extras';
import type { Completion, Reminder } from '../domain/types';
import { validateReminderInput } from '../domain/validation';
import { AppError } from '../utils/errors';
import { isAuthError } from './supabase';

export interface SyncItem {
  id: string;
  updatedAt: string;
  deleted: boolean;
  data: { reminder: Reminder; completions: { occurrenceDate: string; completedAt: string }[] } | null;
}
export interface SyncRequest {
  since: number;
  items: SyncItem[];
}
export interface SyncResponse {
  items: { id: string; updatedAt: string; deleted: boolean; data: unknown }[];
  cursor: number;
  more: boolean;
}
export interface DocsResponse {
  items: DocChange[];
  cursor: number;
  more: boolean;
}
export interface SyncTransport {
  exchange(req: SyncRequest): Promise<SyncResponse>;
  /** Documentos (viajes, memoria, automatizaciones…). Opcional. */
  exchangeDocs?(since: number, items: DocChange[]): Promise<DocsResponse>;
  wipe(): Promise<void>;
}

export interface SyncState {
  cursor: number;
  /** Momento (reloj local) desde el que hay cambios sin subir. null = subir todo. */
  pushedUntil: string | null;
  lastSyncAt: string | null;
  docsCursor: number;
  docsPushedUntil: string | null;
}
const STATE_KEY = 'sync.state';
const EMPTY: SyncState = { cursor: 0, pushedUntil: null, lastSyncAt: null, docsCursor: 0, docsPushedUntil: null };
const BATCH = 400;

/** Transporte con Supabase: funciones sync_exchange / sync_wipe (solo los datos de tu cuenta, por RLS). */
export class SupabaseSyncTransport implements SyncTransport {
  constructor(private readonly sb: SupabaseClient) {}

  private fail(error: { message: string; code?: string; status?: number } | null, fetchFailed = false): never {
    if (fetchFailed) throw new AppError('sync_network', error?.message ?? 'Fallo de red');
    if (isAuthError(error)) throw new AppError('sync_auth', error?.message ?? '');
    throw new AppError('sync_server', error?.message ?? '');
  }

  async exchange(req: SyncRequest): Promise<SyncResponse> {
    let res;
    try {
      res = await this.sb.rpc('sync_exchange', { p_since: req.since, p_items: req.items });
    } catch (e) {
      this.fail({ message: e instanceof Error ? e.message : 'Fallo de red' }, true);
    }
    if (res.error) this.fail(res.error, /fetch|network/i.test(res.error.message));
    const data = res.data as SyncResponse | null;
    if (!data || !Array.isArray(data.items) || typeof data.cursor !== 'number') throw new AppError('sync_server', 'Respuesta no válida del servidor');
    return data;
  }

  async exchangeDocs(since: number, items: DocChange[]): Promise<DocsResponse> {
    let res;
    try {
      res = await this.sb.rpc('docs_exchange', { p_since: since, p_items: items });
    } catch (e) {
      this.fail({ message: e instanceof Error ? e.message : 'Fallo de red' }, true);
    }
    if (res.error) this.fail(res.error, /fetch|network/i.test(res.error.message));
    const data = res.data as DocsResponse | null;
    if (!data || !Array.isArray(data.items) || typeof data.cursor !== 'number') throw new AppError('sync_server', 'Respuesta no válida del servidor');
    return data;
  }

  async wipe(): Promise<void> {
    let res;
    try {
      res = await this.sb.rpc('sync_wipe');
    } catch (e) {
      this.fail({ message: e instanceof Error ? e.message : 'Fallo de red' }, true);
    }
    if (res.error) this.fail(res.error, /fetch|network/i.test(res.error.message));
  }
}

/** Valida un recordatorio llegado del servidor (nunca se confía en él a ciegas). */
export function parseRemote(id: string, data: unknown): { reminder: Reminder; completions: Completion[] } | null {
  if (!data || typeof data !== 'object') return null;
  const { reminder: r, completions } = data as { reminder?: Partial<Reminder>; completions?: unknown };
  if (!r || r.id !== id || !isValidLocalDate(r.date)) return null;
  const v = validateReminderInput({ ...r, date: r.startDate });
  if (!v.ok) return null;
  const reminder: Reminder = {
    ...normalizeExtras(r),
    id,
    ...v.value,
    startDate: v.value.date,
    date: r.date,
    status: r.status === 'completed' ? 'completed' : 'pending',
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
    createdAt: String(r.createdAt ?? new Date().toISOString()),
    updatedAt: String(r.updatedAt ?? new Date().toISOString()),
  };
  const comps: Completion[] = (Array.isArray(completions) ? completions : [])
    .filter((c): c is { occurrenceDate: string; completedAt: string } => !!c && isValidLocalDate(c.occurrenceDate) && typeof c.completedAt === 'string')
    .map((c) => ({ reminderId: id, occurrenceDate: c.occurrenceDate, completedAt: c.completedAt }));
  return { reminder, completions: comps };
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  applied: number;
}

export class SyncService {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly repo: ReminderRepository,
    private readonly kv: KeyValueStore,
    private readonly getTransport: () => Promise<SyncTransport | null>,
    private readonly afterApply: (count: number) => Promise<void>,
    private readonly now: () => Date = () => new Date(),
    private readonly docs: DocStore | null = null,
  ) {}

  async getState(): Promise<SyncState> {
    return { ...EMPTY, ...((await this.kv.get<SyncState>(STATE_KEY)) ?? {}) };
  }

  /** Olvida el progreso (al cambiar de código): la próxima vez se sube todo. */
  async resetState(): Promise<void> {
    await this.kv.set(STATE_KEY, EMPTY);
  }

  /** Una sola sincronización a la vez; llamadas concurrentes comparten resultado. */
  syncNow(): Promise<SyncResult> {
    if (!this.running) {
      this.running = this.run().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  async wipeRemote(): Promise<void> {
    const t = await this.getTransport();
    if (!t) throw new AppError('sync_not_configured', '');
    await t.wipe();
    await this.resetState();
  }

  private async outgoing(since: string | null): Promise<SyncItem[]> {
    const [reminders, completions, tombstones] = await Promise.all([this.repo.list(), this.repo.listCompletions(), this.repo.listTombstones()]);
    const byReminder = new Map<string, { occurrenceDate: string; completedAt: string }[]>();
    for (const c of completions) {
      const list = byReminder.get(c.reminderId) ?? [];
      list.push({ occurrenceDate: c.occurrenceDate, completedAt: c.completedAt });
      byReminder.set(c.reminderId, list);
    }
    const items: SyncItem[] = [];
    for (const r of reminders) {
      if (since && r.updatedAt <= since) continue;
      items.push({ id: r.id, updatedAt: r.updatedAt, deleted: false, data: { reminder: r, completions: byReminder.get(r.id) ?? [] } });
    }
    for (const t of tombstones) {
      if (since && t.deletedAt <= since) continue;
      items.push({ id: t.id, updatedAt: t.deletedAt, deleted: true, data: null });
    }
    return items;
  }

  private async run(): Promise<SyncResult> {
    const transport = await this.getTransport();
    if (!transport) throw new AppError('sync_not_configured', '');
    const state = await this.getState();
    const startedAt = this.now().toISOString();
    const out = await this.outgoing(state.pushedUntil);

    let cursor = state.cursor;
    let pulled = 0;
    let applied = 0;
    let sent = 0;
    // Se sube por lotes; el servidor devuelve lo nuevo desde `cursor`.
    for (;;) {
      const batch = out.slice(sent, sent + BATCH);
      const res = await transport.exchange({ since: cursor, items: batch });
      sent += batch.length;
      pulled += res.items.length;
      applied += await this.applyIncoming(res.items);
      cursor = res.cursor;
      if (sent >= out.length && !res.more) break;
    }

    let docsCursor = state.docsCursor;
    let docsPushedUntil = state.docsPushedUntil;
    let pushed = out.length;
    if (this.docs && transport.exchangeDocs) {
      const docsOut = await this.docs.changedSince(state.docsPushedUntil);
      let dSent = 0;
      for (;;) {
        const batch = docsOut.slice(dSent, dSent + BATCH);
        const res = await transport.exchangeDocs(docsCursor, batch);
        dSent += batch.length;
        pulled += res.items.length;
        for (const it of res.items) if (await this.docs.applyRemote(it)) applied++;
        docsCursor = res.cursor;
        if (dSent >= docsOut.length && !res.more) break;
      }
      pushed += docsOut.length;
      docsPushedUntil = startedAt;
    }

    await this.kv.set(STATE_KEY, { cursor, pushedUntil: startedAt, lastSyncAt: this.now().toISOString(), docsCursor, docsPushedUntil } satisfies SyncState);
    await this.afterApply(applied);
    return { pushed, pulled, applied };
  }

  private async applyIncoming(items: SyncResponse['items']): Promise<number> {
    if (items.length === 0) return 0;
    const local = new Map((await this.repo.list()).map((r) => [r.id, r]));
    const tomb = new Map((await this.repo.listTombstones()).map((t) => [t.id, t.deletedAt]));
    let applied = 0;
    for (const it of items) {
      if (typeof it?.id !== 'string' || typeof it.updatedAt !== 'string') continue;
      const mine = local.get(it.id);
      const myStamp = mine?.updatedAt ?? tomb.get(it.id) ?? null;
      if (myStamp && myStamp >= it.updatedAt) continue; // lo local es igual o más reciente
      if (it.deleted) {
        if (mine) {
          await this.repo.delete(it.id, it.updatedAt);
          applied++;
        }
        continue;
      }
      const parsed = parseRemote(it.id, it.data);
      if (!parsed) continue;
      await this.repo.applyRemote(parsed.reminder, parsed.completions);
      applied++;
    }
    return applied;
  }
}
