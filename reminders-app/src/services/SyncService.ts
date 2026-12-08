/**
 * Sincronización opcional con la base de datos de Netlify (Postgres).
 *
 * - Desactivada por defecto. Solo se envía algo si el usuario la activa.
 * - Unidad de sincronización: un recordatorio con sus compleciones.
 * - Conflictos: gana la marca `updatedAt` más reciente (last-write-wins).
 * - Borrados: se propagan mediante lápidas.
 * - Autenticación: un código aleatorio largo compartido entre tus dispositivos.
 */
import type { KeyValueStore } from '../data/KeyValueStore';
import type { ReminderRepository } from '../data/ReminderRepository';
import { isValidLocalDate } from '../domain/dates';
import type { Completion, Reminder } from '../domain/types';
import { validateReminderInput } from '../domain/validation';
import { AppError } from '../utils/errors';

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
export interface SyncTransport {
  exchange(req: SyncRequest): Promise<SyncResponse>;
  wipe(): Promise<void>;
}

export interface SyncState {
  cursor: number;
  /** Momento (reloj local) desde el que hay cambios sin subir. null = subir todo. */
  pushedUntil: string | null;
  lastSyncAt: string | null;
}
const STATE_KEY = 'sync.state';
const EMPTY: SyncState = { cursor: 0, pushedUntil: null, lastSyncAt: null };
const BATCH = 400;

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export class HttpSyncTransport implements SyncTransport {
  constructor(
    private readonly baseUrl: string,
    private readonly code: string,
    private readonly fetchImpl: FetchLike = ((url, init) => fetch(url, init)) as FetchLike,
  ) {}

  private async call(method: 'POST' | 'DELETE', body?: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    let res: Awaited<ReturnType<FetchLike>>;
    try {
      res = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}/api/v1/sync`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.code}` },
        body,
        signal: controller.signal,
      });
    } catch (e) {
      throw new AppError('sync_network', e instanceof Error ? e.message : 'Fallo de red', e);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (res.status === 401 || res.status === 403) throw new AppError('sync_auth', `HTTP ${res.status}`);
    if (!res.ok) throw new AppError('sync_server', `HTTP ${res.status}`);
    return text;
  }

  async exchange(req: SyncRequest): Promise<SyncResponse> {
    const text = await this.call('POST', JSON.stringify(req));
    try {
      const data = JSON.parse(text) as SyncResponse;
      if (!Array.isArray(data.items) || typeof data.cursor !== 'number') throw new Error('formato');
      return data;
    } catch {
      throw new AppError('sync_server', 'Respuesta no válida del servidor');
    }
  }

  async wipe(): Promise<void> {
    await this.call('DELETE');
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

    await this.kv.set(STATE_KEY, { cursor, pushedUntil: startedAt, lastSyncAt: this.now().toISOString() } satisfies SyncState);
    await this.afterApply(applied);
    return { pushed: out.length, pulled, applied };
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
