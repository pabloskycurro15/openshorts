import { PRESENCE_LABEL, type AgentPresence, type HouseAgent } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { AGENTS, agentDef } from './definitions';

const ERROR_WINDOW_MS = 60 * 60_000;
type Active = { id: string; task_id: string; agent_id: string; title: string; status: string; depends: string; idx: number; revisions: number; started_at: string | null; task_status: string };
export type Presence = Pick<HouseAgent, 'presence' | 'label' | 'activity' | 'taskId' | 'with' | 'since'>;

/**
 * Estado real de cada agente, calculado siempre desde las tareas guardadas: si no hay una
 * subtarea en curso, el agente está «Disponible». No hay ningún estado decorativo.
 */
export class PresenceTracker {
  private last = new Map<string, string>();
  constructor(private db: Database, private bus: EventBus, private now: () => number = Date.now) {}

  all(): Map<string, Presence> {
    const rows = this.db.prepare(`SELECT s.id, s.task_id, s.agent_id, s.title, s.status, s.depends, s.idx, s.revisions, s.started_at, t.status AS task_status
      FROM subtasks s JOIN tasks t ON t.id = s.task_id WHERE t.kind = 'goal' AND t.status IN ('running','reviewing')`).all() as Active[];
    const reviewing = (this.db.prepare("SELECT id, title, updated_at FROM tasks WHERE status = 'reviewing'").all() as { id: string; title: string; updated_at: string }[])
      .find((t) => !rows.some((r) => r.task_id === t.id && r.status !== 'done' && r.status !== 'failed'));
    const failed = new Map((this.db.prepare(`SELECT agent_id, status, error, finished_at, task_id FROM subtasks s WHERE finished_at IS NOT NULL AND status IN ('done','failed')
      AND finished_at = (SELECT MAX(finished_at) FROM subtasks x WHERE x.agent_id = s.agent_id AND x.status IN ('done','failed'))`).all() as { agent_id: string; status: string; error: string | null; finished_at: string; task_id: string }[])
      .filter((f) => f.status === 'failed' && this.now() - Date.parse(f.finished_at) < ERROR_WINDOW_MS).map((f) => [f.agent_id, f]));
    const name = (id: string) => agentDef(id)?.name ?? id;
    const out = new Map<string, Presence>();
    const set = (id: string, presence: AgentPresence, activity: string | null = null, taskId: string | null = null, team: string[] = [], since: string | null = null) =>
      out.set(id, { presence, label: PRESENCE_LABEL[presence], activity, taskId, with: team, since });

    for (const a of AGENTS) {
      const mine = rows.filter((r) => r.agent_id === a.id);
      const run = mine.find((r) => r.status === 'running');
      const ask = mine.find((r) => r.status === 'waiting_approval');
      const wait = mine.find((r) => r.status === 'pending');
      if (run) {
        const deps = JSON.parse(run.depends) as number[];
        const team = [...new Set(rows.filter((r) => r.task_id === run.task_id && r.agent_id !== a.id && (r.status === 'running' || deps.includes(r.idx))).map((r) => r.agent_id))];
        set(a.id, run.revisions > 0 ? 'reviewing' : team.length ? 'collaborating' : 'working', run.title, run.task_id, team, run.started_at);
      } else if (ask) set(a.id, 'waiting', `Espera tu permiso: ${ask.title}`, ask.task_id, [], ask.started_at);
      else if (a.id === 'supervisor' && reviewing) set(a.id, 'reviewing', reviewing.title, reviewing.id, [], reviewing.updated_at);
      else if (wait) {
        const deps = JSON.parse(wait.depends) as number[];
        const from = [...new Set(rows.filter((r) => r.task_id === wait.task_id && deps.includes(r.idx) && r.status !== 'done' && r.agent_id !== a.id).map((r) => r.agent_id))];
        set(a.id, 'waiting', from.length ? `Espera a ${from.map(name).join(' y ')}: ${wait.title}` : `En cola: ${wait.title}`, wait.task_id, from);
      } else if (failed.has(a.id)) set(a.id, 'error', failed.get(a.id)!.error ?? 'Su última tarea falló', failed.get(a.id)!.task_id, [], failed.get(a.id)!.finished_at);
      else set(a.id, 'available');
    }
    return out;
  }

  /** Avisa (WebSocket) solo de los agentes cuyo estado ha cambiado de verdad. */
  sync(): void {
    for (const [agentId, p] of this.all()) {
      const key = `${p.presence}|${p.taskId ?? ''}`;
      const before = this.last.get(agentId) ?? 'available|';
      if (before === key) continue;
      this.last.set(agentId, key);
      this.bus.emit('agent.state', { agentId, state: p.presence, taskId: p.taskId });
    }
  }
}
