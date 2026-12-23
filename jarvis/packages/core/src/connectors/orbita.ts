import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../storage/db';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';

/**
 * Órbita (app de recordatorios) — lado servidor de su API v1 (reminders-app/docs/JARVIS_API.md).
 *
 * Modelo «pull»: el móvil inicia todas las conexiones. JARVIS guarda una cola de órdenes por
 * dispositivo (entrega al menos una vez), deduplica eventos por id y mantiene un espejo de los
 * recordatorios a partir de los eventos, para poder responder aunque la app esté cerrada.
 */
export const ORBITA_API_VERSION = '1.0';
const MAX_COMMANDS_PER_POLL = 20;
const COMMAND_TTL_MS = 7 * 24 * 3600_000;
const WRITE_OPS = new Set(['createReminder', 'updateReminder', 'completeReminder', 'deleteReminder']);
export const ORBITA_CAPABILITIES = ['getReminders', 'getTodayTasks', 'getNextReminder', 'createReminder', 'updateReminder', 'completeReminder', 'deleteReminder'] as const;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora HH:MM');
const Category = z.union([z.enum(['study', 'exam', 'homework', 'appointment', 'event', 'habit', 'daily', 'other']), z.string().regex(/^custom:.{1,40}$/)]);
const Recurrence = z.object({
  freq: z.enum(['none', 'daily', 'weekly', 'monthly']),
  interval: z.number().int().min(1).max(365),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  until: DATE.nullable(),
});
/** ReminderFields: solo las claves que acepta la app. */
export const ReminderFields = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(2000).optional(),
  category: Category.optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  date: DATE,
  time: TIME,
  recurrence: Recurrence.optional(),
}).strict();

export interface ReminderDTO {
  id: string; title: string; notes: string; category: string; priority: string; startDate: string; date: string; time: string;
  timeZone: string; recurrence: unknown; status: 'pending' | 'completed'; completedAt: string | null; updatedAt: string;
}

const RegisterBody = z.object({
  deviceId: z.string().min(8).max(80).regex(/^[A-Za-z0-9-]+$/),
  app: z.string().max(60),
  appVersion: z.string().max(30),
  apiVersion: z.string().regex(/^1\.\d+$/, 'Versión de API no compatible'),
  capabilities: z.array(z.string().max(40)).max(40),
});
const EventsBody = z.object({
  deviceId: z.string().min(8).max(80),
  events: z.array(z.object({
    id: z.string().min(1).max(80),
    type: z.enum(['reminder.created', 'reminder.updated', 'reminder.completed', 'reminder.deleted', 'reminders.imported']),
    occurredAt: z.string().max(40),
    reminder: z.record(z.string(), z.unknown()).optional(),
    reminderId: z.string().max(80).optional(),
    occurrenceDate: z.string().max(10).optional(),
  }).passthrough()).max(200),
});
const ResultBody = z.object({
  deviceId: z.string().min(8).max(80),
  id: z.string().min(1).max(80),
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.object({ code: z.string().max(40), message: z.string().max(500) }).optional(),
});

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const nowIso = () => new Date().toISOString();

/** Fecha de hoy (AAAA-MM-DD) en una zona horaria. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

type CmdRow = { id: string; device_id: string; op: string; params: string | null; status: string; created_at: string; delivered_at: string | null; finished_at: string | null; result: string | null; error: string | null };
type ApiResult = { status: number; body: unknown };

export class OrbitaBridge {
  private ctx: ConnectorCtx | null = null;
  /** Para pruebas: cuánto esperan las herramientas a que el móvil ejecute una orden. */
  waitMs = 25_000;

  constructor(private db: Database, private timezone: () => string = () => 'Europe/Madrid', private enabled: () => boolean = () => true) {}

  // ───────────── tokens por dispositivo ─────────────
  newToken(label: string): { id: string; token: string } {
    const token = `orb_${randomBytes(32).toString('base64url')}`;
    const id = randomUUID();
    this.db.prepare('INSERT INTO orbita_tokens (id, hash, label, created_at) VALUES (?, ?, ?, ?)').run(id, sha256(token), label.slice(0, 60) || 'Órbita', nowIso());
    return { id, token };
  }

  revokeToken(id: string): boolean {
    return this.db.prepare('UPDATE orbita_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(nowIso(), id).changes > 0;
  }

  tokens() {
    return this.db.prepare('SELECT id, label, created_at AS createdAt, revoked_at AS revokedAt, last_used AS lastUsed FROM orbita_tokens ORDER BY created_at DESC').all() as
      { id: string; label: string; createdAt: string; revokedAt: string | null; lastUsed: string | null }[];
  }

  /** Comprueba el token Bearer (comparación de hash en tiempo constante). Devuelve el id del token. */
  authenticate(bearer: string | undefined): string | null {
    if (!bearer || !bearer.startsWith('orb_') || bearer.length > 120) return null;
    const h = sha256(bearer);
    const row = this.db.prepare('SELECT id, hash FROM orbita_tokens WHERE hash = ? AND revoked_at IS NULL').get(h) as { id: string; hash: string } | undefined;
    if (!row || !timingSafeEqual(Buffer.from(row.hash), Buffer.from(h))) return null;
    this.db.prepare('UPDATE orbita_tokens SET last_used = ? WHERE id = ?').run(nowIso(), row.id);
    return row.id;
  }

  // ───────────── API v1 (la llama la app) ─────────────
  /** Despacha una petición de la app. `path` sin el prefijo /api/v1. */
  handle(method: string, path: string, authorization: string | undefined, query: Record<string, string>, body: unknown): ApiResult {
    if (!this.enabled()) return { status: 404, body: { error: 'not_found' } };
    const tokenId = this.authenticate(authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined);
    if (!tokenId) return { status: 401, body: { error: 'unauthorized' } };
    try {
      if (method === 'GET' && path === '/health') return { status: 200, body: { status: 'ok', apiVersion: ORBITA_API_VERSION, name: 'JARVIS' } };
      if (method === 'POST' && path === '/devices/register') return this.register(tokenId, RegisterBody.parse(body));
      if (method === 'POST' && path === '/events') return this.events(tokenId, EventsBody.parse(body));
      if (method === 'GET' && path === '/commands') return this.poll(tokenId, String(query.deviceId ?? ''));
      const m = /^\/commands\/([A-Za-z0-9_-]{1,80})\/result$/.exec(path);
      if (method === 'POST' && m) return this.result(tokenId, m[1]!, ResultBody.parse(body));
      return { status: 404, body: { error: 'not_found' } };
    } catch (err) {
      return { status: 400, body: { error: 'bad_request', message: err instanceof z.ZodError ? err.issues.map((i) => i.message).join('; ') : (err as Error).message } };
    }
  }

  private deviceOf(tokenId: string, deviceId: string): boolean {
    const d = this.db.prepare('SELECT token_id FROM orbita_devices WHERE device_id = ?').get(deviceId) as { token_id: string } | undefined;
    if (!d || d.token_id !== tokenId) return false;
    this.db.prepare('UPDATE orbita_devices SET last_seen = ? WHERE device_id = ?').run(nowIso(), deviceId);
    return true;
  }

  private register(tokenId: string, b: z.infer<typeof RegisterBody>): ApiResult {
    const existing = this.db.prepare('SELECT token_id FROM orbita_devices WHERE device_id = ?').get(b.deviceId) as { token_id: string } | undefined;
    // Un dispositivo queda ligado al token con el que se registró (otro token no puede suplantarlo).
    if (existing && existing.token_id !== tokenId) return { status: 403, body: { error: 'forbidden' } };
    const now = nowIso();
    this.db.prepare(`INSERT INTO orbita_devices (device_id, token_id, app, app_version, api_version, capabilities, registered_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(device_id) DO UPDATE SET app = excluded.app, app_version = excluded.app_version, api_version = excluded.api_version, capabilities = excluded.capabilities, last_seen = excluded.last_seen`)
      .run(b.deviceId, tokenId, b.app, b.appVersion, b.apiVersion, JSON.stringify(b.capabilities), now, now);
    this.ctx?.log('register', 'info', `Dispositivo ${b.deviceId.slice(0, 8)}… (${b.app} ${b.appVersion})`);
    // Al conectarse por primera vez, pedir la lista completa para tener el espejo al día.
    if (!existing) this.enqueue(b.deviceId, 'getReminders', undefined);
    return { status: 200, body: { ok: true } };
  }

  private events(tokenId: string, b: z.infer<typeof EventsBody>): ApiResult {
    if (!this.deviceOf(tokenId, b.deviceId)) return { status: 403, body: { error: 'forbidden' } };
    let fresh = 0;
    this.db.transaction(() => {
      for (const e of b.events) {
        // Deduplicación por id de evento (tras un fallo de red puede llegar dos veces).
        const ins = this.db.prepare('INSERT OR IGNORE INTO orbita_events (id, device_id, type, occurred_at, received_at) VALUES (?, ?, ?, ?, ?)').run(e.id, b.deviceId, e.type, e.occurredAt, nowIso());
        if (!ins.changes) continue;
        fresh++;
        if (e.type === 'reminder.deleted' && e.reminderId) this.db.prepare('UPDATE orbita_reminders SET deleted = 1, updated_at = ? WHERE id = ?').run(nowIso(), e.reminderId);
        else if (e.reminder && typeof e.reminder.id === 'string') this.upsert(b.deviceId, e.reminder as unknown as ReminderDTO);
        else if (e.type === 'reminders.imported') this.enqueue(b.deviceId, 'getReminders', undefined);
      }
    })();
    if (fresh) this.ctx?.emit('orbita.events', { count: fresh });
    return { status: 200, body: { ok: true, accepted: fresh } };
  }

  private poll(tokenId: string, deviceId: string): ApiResult {
    if (!this.deviceOf(tokenId, deviceId)) return { status: 403, body: { error: 'forbidden' } };
    this.expire();
    const rows = this.db.prepare("SELECT * FROM orbita_commands WHERE device_id = ? AND status IN ('queued','delivered') ORDER BY created_at LIMIT ?").all(deviceId, MAX_COMMANDS_PER_POLL) as CmdRow[];
    const now = nowIso();
    for (const r of rows) this.db.prepare("UPDATE orbita_commands SET status = 'delivered', delivered_at = COALESCE(delivered_at, ?) WHERE id = ?").run(now, r.id);
    return { status: 200, body: { commands: rows.map((r) => ({ id: r.id, op: r.op, ...(r.params ? { params: JSON.parse(r.params) as unknown } : {}) })) } };
  }

  private result(tokenId: string, id: string, b: z.infer<typeof ResultBody>): ApiResult {
    if (b.id !== id || !this.deviceOf(tokenId, b.deviceId)) return { status: 403, body: { error: 'forbidden' } };
    const cmd = this.db.prepare('SELECT * FROM orbita_commands WHERE id = ? AND device_id = ?').get(id, b.deviceId) as CmdRow | undefined;
    if (!cmd) return { status: 404, body: { error: 'not_found' } };
    if (cmd.status === 'done' || cmd.status === 'failed') return { status: 200, body: { ok: true } }; // repetido: idempotente
    this.db.prepare('UPDATE orbita_commands SET status = ?, finished_at = ?, result = ?, error = ? WHERE id = ?')
      .run(b.ok ? 'done' : 'failed', nowIso(), b.ok ? JSON.stringify(b.data ?? null) : null, b.ok ? null : JSON.stringify(b.error ?? { code: 'internal', message: 'Error' }), id);
    if (b.ok) this.applyResult(b.deviceId, cmd.op, b.data);
    this.ctx?.log(cmd.op, b.ok ? 'ok' : 'error', b.ok ? 'Ejecutada en el móvil' : (b.error?.message ?? 'Error'));
    return { status: 200, body: { ok: true } };
  }

  private applyResult(deviceId: string, op: string, data: unknown) {
    if (op === 'getReminders' && Array.isArray(data)) {
      this.db.transaction(() => {
        const ids = new Set<string>();
        for (const r of data as ReminderDTO[]) if (r && typeof r.id === 'string') { ids.add(r.id); this.upsert(deviceId, r); }
        // Sincronización completa: lo que ya no existe en el móvil se marca como borrado.
        for (const row of this.db.prepare('SELECT id FROM orbita_reminders WHERE device_id = ? AND deleted = 0').all(deviceId) as { id: string }[])
          if (!ids.has(row.id)) this.db.prepare('UPDATE orbita_reminders SET deleted = 1 WHERE id = ?').run(row.id);
      })();
    } else if (op === 'deleteReminder') {
      // El id viene en los parámetros; el evento reminder.deleted también lo marcará.
    } else if (data && typeof data === 'object' && typeof (data as ReminderDTO).id === 'string') this.upsert(deviceId, data as ReminderDTO);
  }

  private upsert(deviceId: string, r: ReminderDTO) {
    this.db.prepare(`INSERT INTO orbita_reminders (id, device_id, data, deleted, updated_at) VALUES (?, ?, ?, 0, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, deleted = 0, updated_at = excluded.updated_at`).run(r.id, deviceId, JSON.stringify(r), nowIso());
  }

  private expire() {
    this.db.prepare("UPDATE orbita_commands SET status = 'expired' WHERE status IN ('queued','delivered') AND created_at < ?").run(new Date(Date.now() - COMMAND_TTL_MS).toISOString());
  }

  // ───────────── lado de JARVIS ─────────────
  devices() {
    return (this.db.prepare('SELECT device_id, app, app_version, capabilities, registered_at, last_seen FROM orbita_devices ORDER BY last_seen DESC').all() as
      { device_id: string; app: string; app_version: string; capabilities: string; registered_at: string; last_seen: string }[])
      .map((d) => ({ deviceId: d.device_id, app: d.app, appVersion: d.app_version, capabilities: JSON.parse(d.capabilities) as string[], registeredAt: d.registered_at, lastSeen: d.last_seen }));
  }

  /** Dispositivo al que van las órdenes: el último que se conectó. */
  private target(): string {
    const d = this.db.prepare('SELECT device_id FROM orbita_devices ORDER BY last_seen DESC LIMIT 1').get() as { device_id: string } | undefined;
    if (!d) throw new Error('Órbita aún no se ha conectado a JARVIS. En la app: Ajustes → JARVIS, pega la dirección y el token, y actívalo.');
    return d.device_id;
  }

  enqueue(deviceId: string, op: string, params: unknown): string {
    const id = `cmd_${randomUUID()}`;
    this.db.prepare("INSERT INTO orbita_commands (id, device_id, op, params, status, created_at) VALUES (?, ?, ?, ?, 'queued', ?)").run(id, deviceId, op, params === undefined ? null : JSON.stringify(params), nowIso());
    return id;
  }

  pendingCommands() {
    return (this.db.prepare("SELECT id, op, status, created_at FROM orbita_commands WHERE status IN ('queued','delivered') ORDER BY created_at").all() as { id: string; op: string; status: string; created_at: string }[]);
  }

  /** Encola una orden y espera (un rato) a que la app la ejecute. Si la app está cerrada, queda pendiente. */
  async command(op: string, params: unknown): Promise<unknown> {
    const id = this.enqueue(this.target(), op, params);
    const t0 = Date.now();
    while (Date.now() - t0 < this.waitMs) {
      const c = this.db.prepare('SELECT status, result, error FROM orbita_commands WHERE id = ?').get(id) as { status: string; result: string | null; error: string | null };
      if (c.status === 'done') return { done: true, result: c.result ? JSON.parse(c.result) as unknown : null };
      if (c.status === 'failed') {
        const e = JSON.parse(c.error ?? '{}') as { code?: string; message?: string };
        throw new Error(e.code === 'forbidden' ? 'Órbita no permite cambios: actívalo en la app (Ajustes → JARVIS → Permitir cambios).' : `Órbita: ${e.message ?? 'error'}`);
      }
      await new Promise((r) => setTimeout(r, Math.min(500, this.waitMs / 10)));
    }
    return { done: false, commandId: id, note: 'Orden en cola: Órbita la ejecutará la próxima vez que abras la app (consulta cada minuto con la app abierta).' };
  }

  /** Recordatorios conocidos por los eventos (no hace falta que la app esté abierta). */
  mirror(): ReminderDTO[] {
    return (this.db.prepare('SELECT data FROM orbita_reminders WHERE deleted = 0').all() as { data: string }[]).map((r) => JSON.parse(r.data) as ReminderDTO)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }

  lastSync(): string | null {
    return (this.db.prepare('SELECT MAX(last_seen) AS t FROM orbita_devices').get() as { t: string | null }).t;
  }

  def(): ConnectorDef {
    const brief = (r: ReminderDTO) => ({ id: r.id, title: r.title, date: r.date, time: r.time, priority: r.priority, status: r.status, category: r.category });
    const tools = (): ToolDefinition[] => [
      defineTool({
        name: 'orbita.reminders', description: 'Recordatorios de Órbita (copia sincronizada; funciona aunque la app esté cerrada).',
        parameters: z.object({ status: z.enum(['pending', 'completed']).optional(), from: DATE.optional(), to: DATE.optional() }).strict(),
        permissions: ['orbita.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Lista de recordatorios y la hora de la última sincronización.',
        execute: ({ status, from, to }) => {
          this.target();
          const list = this.mirror().filter((r) => (!status || r.status === status) && (!from || r.date >= from) && (!to || r.date <= to));
          return { lastSync: this.lastSync(), count: list.length, reminders: list.slice(0, 100).map(brief) };
        },
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.today', description: 'Recordatorios pendientes de hoy (hora de Madrid) y el próximo.',
        parameters: z.object({}).strict(), permissions: ['orbita.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Hoy y el próximo.',
        execute: () => {
          this.target();
          const today = todayIn(this.timezone());
          const pending = this.mirror().filter((r) => r.status === 'pending');
          return { today, lastSync: this.lastSync(), tasks: pending.filter((r) => r.date === today).map(brief), next: pending.find((r) => r.date >= today) ? brief(pending.find((r) => r.date >= today)!) : null };
        },
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.create', description: 'Crea un recordatorio en Órbita (fecha AAAA-MM-DD y hora HH:MM, hora de Madrid).',
        parameters: z.object({ data: ReminderFields }).strict(), permissions: ['orbita.write'], risk: 'medium', sideEffects: true,
        risks: ['Crea un recordatorio en tu móvil'], returns: 'El recordatorio creado, o la orden en cola si la app está cerrada.',
        execute: ({ data }) => this.command('createReminder', { data }),
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.update', description: 'Modifica un recordatorio de Órbita (solo los campos indicados).',
        parameters: z.object({ id: z.string().min(1).max(80), data: ReminderFields.partial() }).strict(), permissions: ['orbita.write'], risk: 'medium', sideEffects: true,
        risks: ['Cambia un recordatorio de tu móvil'], returns: 'El recordatorio modificado o la orden en cola.',
        execute: ({ id, data }) => this.command('updateReminder', { id, data }),
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.complete', description: 'Marca como completado un recordatorio de Órbita (en los recurrentes, la aparición actual).',
        parameters: z.object({ id: z.string().min(1).max(80) }).strict(), permissions: ['orbita.write'], risk: 'medium', sideEffects: true,
        risks: ['Marca un recordatorio como hecho'], returns: 'El recordatorio o la orden en cola.',
        execute: ({ id }) => this.command('completeReminder', { id }),
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.delete', description: 'Borra un recordatorio de Órbita.',
        parameters: z.object({ id: z.string().min(1).max(80) }).strict(), permissions: ['orbita.delete'], risk: 'high', sideEffects: true,
        risks: ['Borra un recordatorio (irreversible desde JARVIS)'], returns: 'Confirmación o la orden en cola.',
        execute: ({ id }) => this.command('deleteReminder', { id }),
      }) as ToolDefinition,
      defineTool({
        name: 'orbita.sync', description: 'Pide a Órbita la lista completa de recordatorios para actualizar la copia.',
        parameters: z.object({}).strict(), permissions: ['orbita.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Resultado de la sincronización.',
        execute: async () => {
          const r = await this.command('getReminders', {}) as { done: boolean };
          return r.done ? { synced: true, count: this.mirror().length } : r;
        },
      }) as ToolDefinition,
    ];
    return {
      id: 'orbita', name: 'Órbita (recordatorios)', official: true,
      description: 'Conecta tu app Órbita: JARVIS consulta, crea, mueve y completa recordatorios. La app se conecta a JARVIS con un token.',
      docsUrl: 'https://orbita-recordatorios.ample.run',
      fields: [],
      tools,
      start: async (ctx) => { this.ctx = ctx; },
      stop: async () => { this.ctx = null; },
      test: async () => {
        const d = this.devices();
        // Activar no necesita un móvil conectado: es lo que abre la API para que Órbita pueda conectarse.
        if (!d.length) return { ok: true, detail: 'Listo para conectar. Crea un token y pégalo en Órbita (Ajustes → JARVIS) junto con la dirección de JARVIS.' };
        return { ok: true, detail: `${d.length} dispositivo(s); última conexión ${d[0]!.lastSeen}` };
      },
      status: () => ({ devices: this.devices(), tokens: this.tokens(), pending: this.pendingCommands().length, reminders: this.mirror().length, lastSync: this.lastSync(), apiPath: '/api/v1' }),
      actions: {
        newToken: async (_ctx, body) => this.newToken(String(body.label ?? 'Órbita')),
        revokeToken: async (_ctx, body) => ({ revoked: this.revokeToken(String(body.id ?? '')) }),
      },
    };
  }
}

export const isWriteOp = (op: string) => WRITE_OPS.has(op);
