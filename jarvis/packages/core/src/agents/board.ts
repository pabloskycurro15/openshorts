import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { HomeDate, TASK_STATE_OF, TaskPriority, TaskState, type BoardTask, type Principal, type TaskDivision, type TaskEvent, type TaskStatus } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { defineTool, type ToolDefinition } from '../tools/registry';
import { COORDINATOR_ID, agentDef, divisionOf } from './definitions';
import { classifyDivision } from './division';

type Row = { id: string; kind: 'goal' | 'item'; title: string; goal: string; agent_id: string; division: TaskDivision; created_at: string; updated_at: string; status: TaskStatus; priority: TaskPriority; result: string | null; due_date: string | null; room: string | null; member_id: string | null; repeat_days: number | null };
const STATUS_OF = Object.fromEntries(Object.entries(TASK_STATE_OF).map(([k, v]) => [v, k])) as Record<TaskState, TaskStatus>;
const CLOSED: TaskState[] = ['COMPLETED', 'FAILED', 'CANCELLED'];

export interface ItemInput { name: string; description?: string; agentId: string; division: TaskDivision; priority?: TaskPriority; dueDate?: string | null; room?: string | null; memberId?: string | null; repeatDays?: number | null }
export interface ItemPatch { name?: string; description?: string; agentId?: string; priority?: TaskPriority; state?: TaskState; result?: string | null; dueDate?: string | null; room?: string | null; memberId?: string | null; repeatDays?: number | null }

/** Apunta un cambio de estado en el historial de una tarea (si de verdad ha cambiado). */
export function recordState(db: Database, taskId: string, state: TaskState, by: string, note = '', force = false) {
  const last = db.prepare('SELECT state FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT 1').get(taskId) as { state: string } | undefined;
  if (!force && last?.state === state) return;
  db.prepare('INSERT INTO task_events (task_id, ts, by, state, note) VALUES (?, ?, ?, ?, ?)').run(taskId, new Date().toISOString(), by, state, note.slice(0, 300));
}

/**
 * Tablero común: los objetivos que ejecuta el equipo (TaskManager) y los pendientes sueltos
 * que crean los agentes o el usuario comparten tabla, estados e historial.
 */
export class TaskBoard {
  constructor(private db: Database, private bus: EventBus, private today: () => string) {}
  /** Estado efectivo de los objetivos en marcha (lo aporta TaskManager). */
  goalState: (id: string) => TaskState | undefined = () => undefined;

  private view(r: Row): BoardTask {
    return {
      id: r.id, kind: r.kind, name: r.title, description: r.goal, agentId: r.agent_id, division: r.division, createdAt: r.created_at, updatedAt: r.updated_at,
      state: (r.kind === 'goal' ? this.goalState(r.id) : undefined) ?? TASK_STATE_OF[r.status], priority: r.priority, result: r.result, dueDate: r.due_date, room: r.room, memberId: r.member_id, repeatDays: r.repeat_days,
      history: this.db.prepare('SELECT ts, by, state, note FROM task_events WHERE task_id = ? ORDER BY id').all(r.id) as TaskEvent[],
    };
  }

  list(o: { division?: 'pf' | 'home'; kind?: 'goal' | 'item'; open?: boolean; agentId?: string; limit?: number } = {}): BoardTask[] {
    const w: string[] = []; const p: (string | number)[] = [];
    if (o.division) { w.push("division IN (?, 'both')"); p.push(o.division); }
    if (o.kind) { w.push('kind = ?'); p.push(o.kind); }
    if (o.agentId) { w.push('agent_id = ?'); p.push(o.agentId); }
    if (o.open) w.push("status NOT IN ('done','failed','cancelled')");
    return (this.db.prepare(`SELECT * FROM tasks ${w.length ? `WHERE ${w.join(' AND ')}` : ''}
      ORDER BY status IN ('done','failed','cancelled'), due_date IS NULL, due_date, CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at DESC LIMIT ?`).all(...p, o.limit ?? 200) as Row[]).map((r) => this.view(r));
  }

  get(id: string): BoardTask | undefined {
    const r = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Row | undefined;
    return r && this.view(r);
  }

  create(by: string, i: ItemInput): BoardTask {
    const id = randomUUID(); const now = new Date().toISOString();
    if (i.repeatDays && !i.dueDate) i = { ...i, dueDate: this.today() };
    this.db.transaction(() => {
      this.db.prepare(`INSERT INTO tasks (id, kind, title, goal, agent_id, division, status, priority, due_date, room, member_id, repeat_days, created_at, updated_at)
        VALUES (?, 'item', ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, i.name.trim(), i.description?.trim() ?? '', i.agentId, i.division, i.priority ?? 'normal', i.dueDate ?? null, i.room ?? null, i.memberId ?? null, i.repeatDays ?? null, now, now);
      recordState(this.db, id, 'PENDING', by, 'Creada');
    })();
    this.emit(id);
    return this.get(id)!;
  }

  update(by: string, id: string, p: ItemPatch): BoardTask {
    const cur = this.get(id);
    if (!cur) throw new Error('Tarea inexistente');
    if (cur.kind === 'goal') throw new Error('Esta tarea la ejecuta el equipo: se detiene o se continúa desde Tareas');
    const n = { ...cur, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) } as BoardTask;
    const changed = (Object.keys(p) as (keyof ItemPatch)[]).filter((k) => p[k] !== undefined && p[k] !== cur[k]);
    if (!changed.length) return cur;
    const FIELD: Record<string, string> = { name: 'nombre', description: 'descripción', agentId: 'responsable', priority: 'prioridad', state: 'estado', result: 'resultado', dueDate: 'fecha', room: 'habitación', memberId: 'persona', repeatDays: 'repetición' };
    const closing = n.state === 'COMPLETED' && cur.state !== 'COMPLETED';
    this.db.transaction(() => {
      this.db.prepare(`UPDATE tasks SET title = ?, goal = ?, agent_id = ?, priority = ?, status = ?, result = ?, due_date = ?, room = ?, member_id = ?, repeat_days = ?, updated_at = ?, finished_at = ? WHERE id = ?`)
        .run(n.name, n.description, n.agentId, n.priority, STATUS_OF[n.state], n.result, n.dueDate, n.room, n.memberId, n.repeatDays, new Date().toISOString(), CLOSED.includes(n.state) ? new Date().toISOString() : null, id);
      recordState(this.db, id, n.state, by, `Cambia: ${changed.map((c) => FIELD[c]).join(', ')}`, true);
      // Una tarea que se repite deja preparada la siguiente al terminarla (y solo una vez).
      if (closing && n.repeatDays) {
        this.db.prepare('UPDATE tasks SET repeat_days = NULL WHERE id = ?').run(id);
        const base = new Date(`${this.today()}T12:00:00Z`).getTime() + n.repeatDays * 86_400_000;
        this.create('jarvis', { name: n.name, description: n.description, agentId: n.agentId, division: n.division, priority: n.priority, room: n.room, memberId: n.memberId, repeatDays: n.repeatDays, dueDate: new Date(base).toISOString().slice(0, 10) });
      }
    })();
    this.emit(id);
    return this.get(id)!;
  }

  delete(id: string): boolean {
    return this.db.prepare("DELETE FROM tasks WHERE id = ? AND kind = 'item'").run(id).changes > 0;
  }

  private emit(id: string) {
    const r = this.db.prepare('SELECT status FROM tasks WHERE id = ?').get(id) as { status: string };
    this.bus.emit('task.updated', { taskId: id, status: r.status });
  }
}

/** Divisiones que puede tocar quien llama: la suya, o las dos si es el usuario o el núcleo común. */
const allowed = (p: Principal): ('pf' | 'home')[] => {
  const d = p.kind === 'agent' ? divisionOf(p.id) : 'core';
  return d === 'core' ? ['pf', 'home'] : [d];
};
const by = (p: Principal) => (p.kind === 'user' ? 'usuario' : p.id);

export function createBoardTools(board: TaskBoard): ToolDefinition[] {
  const division = z.enum(['pf', 'home']).optional().describe('pf (empresa) u home (casa)');
  const scope = (verb: 'read' | 'write') => (a: { division?: 'pf' | 'home' }, p: Principal) => {
    const mine = allowed(p);
    if (a.division && !mine.includes(a.division)) throw new Error('Esas tareas son de la otra división');
    return (a.division ? [a.division] : mine).map((d) => `tasks.${verb}.${d}`);
  };
  const own = (id: string, p: Principal) => {
    const t = board.get(id);
    if (!t || (t.division !== 'both' && t.division !== 'general' && !allowed(p).includes(t.division))) throw new Error('Tarea inexistente');
    return t;
  };
  const responsible = (id: string | undefined, d: TaskDivision, p: Principal) => {
    const who = id ?? (p.kind === 'agent' && p.id !== 'jarvis' && agentDef(p.id) ? p.id : COORDINATOR_ID);
    if (who === COORDINATOR_ID) return who;
    const def = agentDef(who);
    if (!def) throw new Error(`Agente desconocido: ${who}`);
    if (def.division !== 'core' && def.division !== d) throw new Error(`El agente «${who}» no es de esa división`);
    return who;
  };
  const fields = {
    description: z.string().trim().max(2000).optional(), agent: z.string().max(40).optional().describe('Id del agente responsable (por defecto, tú)'), priority: TaskPriority.optional(),
    dueDate: HomeDate.nullable().optional(), room: z.string().trim().max(60).nullable().optional(), memberId: z.string().max(60).nullable().optional(), repeatDays: z.number().int().min(1).max(365).nullable().optional().describe('Se repite cada N días al completarla'),
  };
  return [
    defineTool({ name: 'tasks.list', description: 'Tareas y pendientes de tu división, con estado, prioridad, responsable y resultado.', parameters: z.object({ division, onlyOpen: z.boolean().default(true), id: z.string().max(60).optional().describe('Una tarea concreta, con su historial') }).strict(),
      permissions: scope('read'), risk: 'low', sideEffects: false, risks: [], returns: 'Lista de tareas.',
      execute: (a, c) => {
        if (a.id) return own(a.id, c.principal);
        const ds = a.division ? [a.division] : allowed(c.principal);
        const seen = new Set<string>();
        return ds.flatMap((d) => board.list({ division: d, open: a.onlyOpen, limit: 60 })).filter((t) => !seen.has(t.id) && seen.add(t.id)).map(({ history: _h, ...t }) => t);
      } }),
    defineTool({ name: 'tasks.create', description: 'Crea una tarea o pendiente (de una persona o de un agente). Solo la apunta: no la ejecuta.', parameters: z.object({ name: z.string().trim().min(1).max(160), division, ...fields }).strict(),
      permissions: scope('write'), risk: 'low', sideEffects: true, risks: ['Añade una tarea a tu lista'], returns: 'La tarea creada.',
      execute: ({ agent, division: d, ...a }, c) => {
        const mine = allowed(c.principal);
        const guess = classifyDivision(`${a.name} ${a.description ?? ''}`);
        const dv = d ?? (mine.length === 1 ? mine[0]! : guess === 'home' ? 'home' : 'pf');
        return board.create(by(c.principal), { ...a, division: dv, agentId: responsible(agent, dv, c.principal) });
      } }),
    defineTool({ name: 'tasks.update', description: 'Actualiza una tarea: estado, prioridad, fecha, responsable o resultado. Márcala COMPLETED solo si está hecha de verdad.', parameters: z.object({ id: z.string().max(60), name: z.string().trim().min(1).max(160).optional(), state: TaskState.optional(), result: z.string().max(4000).nullable().optional(), ...fields }).strict(),
      permissions: (a, p) => { const d = board.get(a.id)?.division; return (d === 'pf' || d === 'home' ? [d] : allowed(p)).map((x) => `tasks.write.${x}`); }, risk: 'low', sideEffects: true, risks: ['Cambia una tarea de tu lista'], returns: 'La tarea con su historial.',
      execute: ({ id, agent, ...a }, c) => { const t = own(id, c.principal); return board.update(by(c.principal), id, { ...a, ...(agent ? { agentId: responsible(agent, t.division, c.principal) } : {}) }); } }),
  ] as ToolDefinition[];
}
