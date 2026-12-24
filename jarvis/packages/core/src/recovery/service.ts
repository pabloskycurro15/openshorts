import { z } from 'zod';
import type { Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import { getSetting, setSetting } from '../storage/db';
import type { EventBus } from '../kernel/events';
import type { Logger } from '../kernel/logger';
import type { TaskManager } from '../agents/tasks';
import { defineTool, type ToolDefinition } from '../tools/registry';

const AUTO = 'recovery.auto';
const MAX = 2;
/** Fallos pasajeros: solo estos se reintentan solos. */
const TRANSIENT = /reinicio|conexi[oó]n|satur|l[ií]mite de peticiones|network|overloaded|rate_limit|timeout|no responde/i;

/**
 * Recuperación de tareas: continúa desde donde quedaron (TaskManager.resume conserva lo terminado y avisa
 * al agente para que compruebe antes de repetir), con un máximo de dos reintentos; después, decide el usuario.
 */
export class Recovery {
  private timers = new Set<NodeJS.Timeout>();
  private off: (() => void) | null = null;
  delayMs = 60_000;
  constructor(private db: Database, private tasks: TaskManager, private bus: EventBus, private logger: Logger, private stopped: () => boolean) {}

  start() {
    this.off = this.bus.on('task.updated', ({ taskId, status }) => { if (status !== 'failed') return;
      // La tarea acaba de fallar: hay que esperar a que se cierre para poder continuarla.
      const t = setTimeout(() => { this.timers.delete(t); this.onFail(taskId); }, 0);
      this.timers.add(t);
    });
  }
  stop() { this.off?.(); this.off = null; for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
  auto(): boolean { return getSetting(this.db, AUTO) === 'true'; }
  setAuto(by: Principal, on: boolean) { if (by.kind !== 'user') throw new Error('Solo el usuario activa los reintentos'); setSetting(this.db, AUTO, String(on)); }

  attempts(id: string): number { return (this.db.prepare('SELECT attempts FROM task_retries WHERE task_id = ?').get(id) as { attempts: number } | undefined)?.attempts ?? 0; }
  list() {
    return this.tasks.list().filter((t) => t.resumable).map((t) => ({ id: t.id, title: t.title, status: t.status, error: t.error, done: t.subtasks.filter((s) => s.status === 'done').length, total: t.subtasks.length, attempts: this.attempts(t.id), transient: TRANSIENT.test(t.error ?? '') }));
  }
  retry(id: string, who: Principal) {
    const n = this.attempts(id);
    if (who.kind !== 'user' && n >= MAX) throw new Error(`Ya se ha reintentado ${n} veces: lo tiene que decidir el usuario`);
    const t = this.tasks.resume(id);
    this.db.prepare('INSERT INTO task_retries (task_id, attempts, last_at) VALUES (?, 1, ?) ON CONFLICT(task_id) DO UPDATE SET attempts = attempts + 1, last_at = excluded.last_at').run(id, new Date().toISOString());
    return t;
  }

  private onFail(id: string) {
    const t = this.tasks.get(id);
    if (!t?.resumable) return;
    const n = this.attempts(id);
    const home = t.division === 'home' || t.division === 'both';
    if (this.auto() && n < MAX && TRANSIENT.test(`${t.error} ${t.subtasks.map((s) => s.error ?? '').join(' ')}`)) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        if (this.stopped() || this.tasks.get(id)?.status !== 'failed') return;
        try { this.retry(id, { kind: 'agent', id: 'recuperacion' }); } catch (err) { this.logger.warn({ err, task: id }, 'No se pudo reintentar'); }
      }, this.delayMs * 2 ** n);
      timer.unref();
      this.timers.add(timer);
      return;
    }
    this.bus.emit('notification', { title: 'Una tarea ha fallado', body: `${home ? 'Una tarea de casa' : `«${t.title}»`}: ${home ? 'mira el detalle en la app' : t.error ?? 'sin detalle'}. ${n ? `Ya la he reintentado ${n} ${n === 1 ? 'vez' : 'veces'}. ` : ''}Puedes continuarla en el Centro de tareas sin repetir lo hecho.`, source: 'recovery' });
  }

  tools(): ToolDefinition[] {
    return [
      defineTool({ name: 'recovery.list', description: 'Tareas fallidas, detenidas o interrumpidas que se pueden continuar, con lo que ya está hecho y los reintentos usados.', parameters: z.object({}).strict(), permissions: ['tasks.read.pf'], risk: 'low', sideEffects: false, risks: [], returns: 'Tareas recuperables.', execute: () => this.list() }),
      defineTool({ name: 'recovery.resume', description: 'Continúa una tarea desde donde quedó, sin repetir lo terminado. Máximo dos reintentos; después lo decide el usuario.', parameters: z.object({ id: z.string() }).strict(), permissions: ['tasks.resume'], risk: 'medium', sideEffects: true, risks: ['Vuelve a gastar IA en esa tarea'], returns: 'Estado de la tarea.', execute: ({ id }, ctx) => { const t = this.retry(id, ctx.principal); return { id: t.id, status: t.status, attempts: this.attempts(id) }; } }),
    ] as ToolDefinition[];
  }
}
