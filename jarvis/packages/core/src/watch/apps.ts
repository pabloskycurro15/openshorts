import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { WatchInput, type Principal, type WatchTarget } from '@jarvis/shared';
import type { Database } from '../storage/db';
import { getSetting, setSetting } from '../storage/db';
import type { EventBus } from '../kernel/events';
import type { ConnectorManager } from '../connectors/framework';
import { defineTool, type ToolDefinition } from '../tools/registry';

type Row = { id: string; name: string; url: string; own: number; enabled: number; fails: number; down_since: string | null };
const EVERY_MIN = 'watch.everyMin';
const WEEK = 7 * 86_400_000;

/**
 * Vigila las aplicaciones del usuario: las del registro de capacidades y las direcciones que él añada.
 * Una petición GET normal, sin credenciales. Avisa al segundo fallo seguido y al recuperarse.
 */
export class AppWatch {
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private last = 0;
  constructor(private db: Database, private bus: EventBus, private connectors: () => ConnectorManager, private fetchImpl: typeof fetch, private paused: () => boolean) {}

  start() { this.timer = setInterval(() => void this.tick(), 60_000); this.timer.unref(); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  everyMin(): number { return Number(getSetting(this.db, EVERY_MIN) ?? '15'); }
  /** 0 = no comprobar solo. */
  setEvery(by: Principal, min: number) { if (by.kind !== 'user') throw new Error('Solo el usuario configura la vigilancia'); setSetting(this.db, EVERY_MIN, String(min)); }

  private async tick() {
    const every = this.everyMin();
    if (!every || this.paused() || Date.now() - this.last < every * 60_000) return;
    await this.checkAll().catch(() => undefined);
  }

  /** Las apps registradas con dirección pública entran solas (y salen si se quitan). */
  private sync() {
    const apps = this.db.prepare("SELECT id, name, base_url FROM apps WHERE enabled = 1 AND base_url LIKE 'http%'").all() as { id: string; name: string; base_url: string }[];
    const ins = this.db.prepare('INSERT INTO watch_targets (id, name, url, own, created_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = excluded.url');
    for (const a of apps) ins.run(`app:${a.id}`, a.name, a.base_url, new Date().toISOString());
    for (const t of this.db.prepare('SELECT id FROM watch_targets WHERE own = 0').all() as { id: string }[]) if (!apps.some((a) => `app:${a.id}` === t.id)) this.db.prepare('DELETE FROM watch_targets WHERE id = ?').run(t.id);
  }

  list(): WatchTarget[] {
    this.sync();
    const since = new Date(Date.now() - WEEK).toISOString();
    return (this.db.prepare('SELECT * FROM watch_targets ORDER BY own DESC, name').all() as Row[]).map((r) => {
      const c = this.db.prepare('SELECT ts, ok, status, ms, detail FROM watch_checks WHERE target_id = ? ORDER BY id DESC LIMIT 1').get(r.id) as { ts: string; ok: number; status: number | null; ms: number | null; detail: string } | undefined;
      const u = this.db.prepare('SELECT COUNT(*) AS n, SUM(ok) AS ok FROM watch_checks WHERE target_id = ? AND ts >= ?').get(r.id, since) as { n: number; ok: number | null };
      return { id: r.id, name: r.name, url: r.url, own: !!r.own, enabled: !!r.enabled, up: c ? !!c.ok : null, status: c?.status ?? null, ms: c?.ms ?? null, detail: c?.detail ?? '', checkedAt: c?.ts ?? null, downSince: r.down_since, uptime: u.n ? (u.ok ?? 0) / u.n : null, checks: u.n };
    });
  }
  add(by: Principal, input: unknown): WatchTarget {
    if (by.kind !== 'user') throw new Error('Solo el usuario añade direcciones');
    const i = WatchInput.parse(input);
    const id = randomUUID();
    this.db.prepare('INSERT INTO watch_targets (id, name, url, own, created_at) VALUES (?, ?, ?, 1, ?)').run(id, i.name, i.url, new Date().toISOString());
    return this.list().find((t) => t.id === id)!;
  }
  setEnabled(by: Principal, id: string, on: boolean) { if (by.kind !== 'user') throw new Error('Solo el usuario configura la vigilancia'); return this.db.prepare('UPDATE watch_targets SET enabled = ? WHERE id = ?').run(on ? 1 : 0, id).changes > 0; }
  remove(by: Principal, id: string): boolean { if (by.kind !== 'user') throw new Error('Solo el usuario quita direcciones'); return this.db.prepare('DELETE FROM watch_targets WHERE id = ? AND own = 1').run(id).changes > 0; }

  async checkAll(): Promise<WatchTarget[]> {
    if (this.busy) return this.list();
    this.busy = true;
    this.last = Date.now();
    try {
      await Promise.all(this.list().filter((t) => t.enabled).map((t) => this.check(t)));
      this.db.prepare('DELETE FROM watch_checks WHERE ts < ?').run(new Date(Date.now() - 4 * WEEK).toISOString());
      return this.list();
    } finally { this.busy = false; }
  }

  private async check(t: WatchTarget) {
    const t0 = Date.now();
    let ok = false; let status: number | null = null; let detail: string;
    try {
      const r = await this.fetchImpl(t.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15_000) });
      status = r.status;
      void r.body?.cancel().catch(() => undefined);
      // Una página que pide acceso (401/403) está funcionando.
      ok = r.status < 400 || r.status === 401 || r.status === 403;
      detail = ok ? '' : r.status === 404 ? 'La dirección no existe (404)' : `Responde con error ${r.status}`;
    } catch (err) { detail = (err as Error).name === 'TimeoutError' ? 'No responde en 15 segundos' : 'No se puede conectar'; }
    const row = this.db.prepare('SELECT * FROM watch_targets WHERE id = ?').get(t.id) as Row | undefined;
    if (!row) return;
    const now = new Date().toISOString();
    this.db.prepare('INSERT INTO watch_checks (target_id, ts, ok, status, ms, detail) VALUES (?, ?, ?, ?, ?, ?)').run(t.id, now, ok ? 1 : 0, status, Date.now() - t0, detail);
    const fails = ok ? 0 : row.fails + 1;
    this.db.prepare('UPDATE watch_targets SET fails = ?, down_since = ? WHERE id = ?').run(fails, ok ? null : row.down_since ?? now, t.id);
    if (fails === 2) { this.bus.emit('notification', { title: `${t.name} no funciona`, body: `${detail}. ${this.advice(detail)}`, source: 'watch' }); this.bus.emit('watch.changed', { id: t.id, up: false }); }
    else if (ok && row.fails >= 2) { this.bus.emit('notification', { title: `${t.name} vuelve a funcionar`, body: `Estuvo caída desde las ${new Date(row.down_since!).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.`, source: 'watch' }); this.bus.emit('watch.changed', { id: t.id, up: true }); }
  }
  private advice(detail: string) { return /404/.test(detail) ? 'Comprueba si ha cambiado la dirección o el despliegue.' : /error 5/.test(detail) ? 'Es un fallo del servidor: mira los registros del último despliegue.' : 'Comprueba si el alojamiento está activo y tu conexión a Internet.'; }

  /** Errores recientes de los conectores (sin contenido de mensajes). */
  errors(hours = 24) {
    return this.db.prepare("SELECT ts, connector, operation, detail FROM connector_log WHERE outcome = 'error' AND ts >= ? ORDER BY id DESC LIMIT 50").all(new Date(Date.now() - hours * 3600_000).toISOString()) as { ts: string; connector: string; operation: string; detail: string }[];
  }

  tools(): ToolDefinition[] {
    return [
      defineTool({ name: 'monitor.apps', description: 'Estado de las aplicaciones del usuario: si responden, tiempo de respuesta, desde cuándo fallan y disponibilidad de 7 días. Con check=true las comprueba ahora.', parameters: z.object({ check: z.boolean().default(false) }).strict(), permissions: ['monitor.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Lista de aplicaciones con su estado.', execute: ({ check }) => (check ? this.checkAll() : this.list()) }),
      defineTool({ name: 'monitor.connections', external: true, description: 'Conectores activados y sus errores de las últimas horas.', parameters: z.object({ hours: z.number().int().min(1).max(168).default(24) }).strict(), permissions: ['monitor.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Conectores y errores.', execute: ({ hours }) => ({ connectors: this.connectors().list().filter((c) => c.enabled).map((c) => ({ id: c.id, name: c.name })), errors: this.errors(hours) }) }),
    ] as ToolDefinition[];
  }
}
