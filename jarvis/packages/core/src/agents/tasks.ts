import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { TASK_STATE_OF, type AgentHistoryEntry, type AgentInfo, type ChatEvent, type PermissionLevel, type Principal, type SubtaskLogEntry, type SubtaskStatus, type SubtaskView, type TaskDivision, type TaskEvaluation, type TaskPriority, type TaskState, type TaskStatus, type TaskView } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import type { Logger } from '../kernel/logger';
import type { PermissionEngine } from '../security/permissions';
import type { AIService } from '../ai/service';
import { runAgentLoop, type LoopDeps } from '../ai/loop';
import { ProviderError, type ChatMessage } from '../ai/provider';
import { AGENTS, COORDINATOR_ID, agentDef, allowsTool, isMain, type AgentDef } from './definitions';
import { classifyDivision } from './division';
import { recordState } from './board';
import { evaluateTask } from './evaluation';
import { levelGate, naturalLevel } from './levels';
import { NO_PRIVATE_MODEL } from '../home/access';
import { PresenceTracker } from './presence';

const MAX_SUBTASKS = 6;
const SUBTASK_STEPS = 10;
/** Subtareas a la vez en todo JARVIS; al liberarse un hueco entra antes la de más prioridad. */
const MAX_PARALLEL = 4;
/** A partir de cuántas subtareas revisa el supervisor antes de entregar (cada revisión es una llamada a la IA). */
const REVIEW_FROM = 3;
const RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

const PlanSchema = z.object({
  subtasks: z.array(z.object({
    agent: z.string(),
    title: z.string().min(1).max(120),
    instructions: z.string().min(1).max(3000),
    /** Números (desde 1) de las subtareas cuyo resultado necesita; [] = puede ir en paralelo. */
    dependsOn: z.array(z.number().int()).max(MAX_SUBTASKS).optional(),
  })).min(1).max(MAX_SUBTASKS),
});
const ReviewSchema = z.object({
  verdict: z.enum(['approved', 'needs_changes']),
  issues: z.array(z.string().max(500)).max(10).default([]),
  fixes: z.array(z.object({ subtask: z.number().int(), instructions: z.string().min(1).max(2000) })).max(MAX_SUBTASKS).default([]),
});

/** Guía del coordinador para el hogar: cómo encadenar a los agentes domésticos. */
const HOME_GUIDE = `
Para el hogar: Home Manager (hogar) organiza necesidades y tareas; Kitchen (cocina) hace el menú; Shopping (compras) calcula la lista a partir del menú guardado y la despensa; Home Finance (finanzas_hogar) estima el presupuesto con los precios registrados. Para «compras y comidas de la semana», ese es el orden y cada uno depende del anterior. Nadie compra ni paga.`;

/** Extrae el primer objeto JSON de un texto (el modelo a veces añade explicación o bloques ```). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const src = fenced ? fenced[1]! : text;
  const start = src.indexOf('{');
  const end = src.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('El plan no contiene JSON');
  return JSON.parse(src.slice(start, end + 1));
}

type TaskRow = { kind: 'goal' | 'item'; division: TaskDivision; priority: TaskPriority; review: string | null; evaluation: string | null; id: string; title: string; goal: string; status: TaskStatus; result: string | null; error: string | null; cost_usd: number; created_at: string; updated_at: string; finished_at: string | null };
type SubRow = { id: string; task_id: string; idx: number; agent_id: string; title: string; instructions: string; status: SubtaskStatus; result: string | null; error: string | null; model: string | null; cost_usd: number; log: string; started_at: string | null; finished_at: string | null; depends: string; revisions: number };

const toSub = (r: SubRow): SubtaskView => ({
  id: r.id, index: r.idx, agentId: r.agent_id, title: r.title, instructions: r.instructions, status: r.status, result: r.result, error: r.error,
  model: r.model, costUsd: r.cost_usd, log: JSON.parse(r.log) as SubtaskLogEntry[], startedAt: r.started_at, finishedAt: r.finished_at,
  dependsOn: JSON.parse(r.depends) as number[], revisions: r.revisions,
});

/**
 * Sistema multiagente: un coordinador descompone el objetivo en subtareas, cada
 * agente especializado las ejecuta con SUS herramientas y SU identidad de permisos
 * (agent:<id>; nunca puede ampliarlos), y el coordinador sintetiza el resultado.
 *
 * Antes de repartir decide si el objetivo es de la empresa (JARVIS PF) o de la casa (JARVIS HOME).
 * Las subtareas independientes van en paralelo; las demás esperan a las que necesitan. Con tres o
 * más, el supervisor revisa y puede pedir una ronda de correcciones.
 */
export class TaskManager {
  private running = new Map<string, AbortController>();
  private slots = 0;
  private queue: { rank: number; go: () => void }[] = [];
  readonly presence: PresenceTracker;

  constructor(
    private db: Database,
    private ai: AIService,
    private loopDeps: LoopDeps,
    private permissions: PermissionEngine,
    private bus: EventBus,
    private logger: Logger,
    recover = true,
  ) {
    this.presence = new PresenceTracker(db, bus);
    // Otro JARVIS abierto con los mismos datos: sus tareas en curso no están interrumpidas.
    if (!recover) return;
    // Tareas que quedaron a medias por un reinicio: se marcan como fallidas y se pueden continuar (resume).
    const now = new Date().toISOString();
    const cut = this.db.prepare("SELECT id FROM tasks WHERE kind = 'goal' AND status IN ('planning','running','reviewing')").all() as { id: string }[];
    for (const { id } of cut) {
      this.db.prepare("UPDATE tasks SET status = 'failed', error = 'Interrumpida por un reinicio de JARVIS', finished_at = ? WHERE id = ?").run(now, id);
      recordState(this.db, id, 'FAILED', 'jarvis', 'Interrumpida por un reinicio; se puede continuar');
    }
    this.db.prepare("UPDATE subtasks SET status = 'cancelled' WHERE status IN ('pending','running','waiting_approval')").run();
  }

  // ── Agentes ──
  /** Conectores activados (lo inyecta la app; sin él, se asume que no hay ninguno). */
  connectorEnabled: (id: string) => boolean = () => false;

  /** Estado de Jarvis Home (lo inyecta la app). Desactivado, el equipo es exactamente el de antes. */
  home: { active: () => boolean; allowFreeModels: () => boolean } = { active: () => false, allowFreeModels: () => false };

  private settingsOf(id: string): { enabled: boolean; instructions: string; model: string; level: PermissionLevel | null } {
    const r = this.db.prepare('SELECT enabled, instructions, model, level FROM agent_settings WHERE agent_id = ?').get(id) as { enabled: number; instructions: string; model: string; level: PermissionLevel | null } | undefined;
    return { enabled: r ? !!r.enabled : true, instructions: r?.instructions ?? '', model: r?.model ?? '', level: r?.level ?? null };
  }

  /** Tope de nivel puesto por el usuario (lo consulta ToolRegistry en cada llamada). */
  cap = (p: Principal, tool: Parameters<typeof levelGate>[1]) => (p.kind === 'agent' ? levelGate(this.settingsOf(p.id).level, tool) : {});

  isEnabled(id: string): boolean {
    return this.settingsOf(id).enabled;
  }

  /** Activado por el usuario y con su conector (si lo necesita) disponible. */
  isAvailable(def: AgentDef): boolean {
    return this.isEnabled(def.id) && !this.needs(def);
  }

  /** Qué le falta para poder trabajar (null = nada). */
  needs(def: AgentDef): string | null {
    if (def.division === 'home' && !this.home.active()) return 'Activa Jarvis Home en la sección Hogar';
    if (def.requires && !this.connectorEnabled(def.requires)) return `Necesita activar el conector «${def.requires}» en Conectores`;
    return null;
  }

  setEnabled(by: Principal, id: string, enabled: boolean): void {
    this.configure(by, id, { enabled });
  }

  /** Configura un agente (solo el usuario): activar, instrucciones extra y modelo preferido. Sus herramientas y permisos no cambian. */
  configure(by: Principal, id: string, patch: { enabled?: boolean; instructions?: string; model?: string; level?: PermissionLevel | null }): void {
    if (by.kind !== 'user') throw new Error('Solo el usuario configura los agentes');
    if (!AGENTS.some((a) => a.id === id)) throw new Error('Agente desconocido');
    if (patch.model && !this.ai.status().models.some((m) => m.id === patch.model)) throw new Error('Modelo desconocido');
    const cur = this.settingsOf(id);
    const next = { enabled: patch.enabled ?? cur.enabled, instructions: (patch.instructions ?? cur.instructions).trim(), model: patch.model ?? cur.model, level: patch.level === undefined ? cur.level : patch.level };
    this.db.prepare(`INSERT INTO agent_settings (agent_id, enabled, instructions, model, level) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(agent_id) DO UPDATE SET enabled = excluded.enabled, instructions = excluded.instructions, model = excluded.model, level = excluded.level`)
      .run(id, next.enabled ? 1 : 0, next.instructions, next.model, next.level);
  }

  /** Definición efectiva: la base + las instrucciones extra del usuario. */
  effective(def: AgentDef): AgentDef {
    const { instructions } = this.settingsOf(def.id);
    return instructions ? { ...def, prompt: `${def.prompt}\n\nInstrucciones del usuario para ti (no amplían tus herramientas ni permisos):\n${instructions}` } : def;
  }

  /** Modelo para un agente: el elegido por el usuario → el de su papel → el de su nivel (siempre con respaldo). */
  private planFor(def: AgentDef) {
    const { model } = this.settingsOf(def.id);
    const o = { web: def.web, action: def.action, noFree: def.division === 'home' && !this.home.allowFreeModels() };
    if (model) return this.ai.planModel(model, def.tier, o);
    if (def.role) return this.ai.planRole(def.role, o);
    return this.ai.planTier(def.tier, o);
  }

  history(id: string, limit = 50): AgentHistoryEntry[] {
    return (this.db.prepare(`SELECT s.id, s.task_id, t.title AS task_title, s.title, s.status, s.model, s.cost_usd, s.started_at, s.finished_at
      FROM subtasks s JOIN tasks t ON t.id = s.task_id WHERE s.agent_id = ? ORDER BY COALESCE(s.started_at, t.created_at) DESC LIMIT ?`).all(id, limit) as
      { id: string; task_id: string; task_title: string; title: string; status: string; model: string | null; cost_usd: number; started_at: string | null; finished_at: string | null }[])
      .map((r) => ({ taskId: r.task_id, taskTitle: r.task_title, subtaskId: r.id, title: r.title, status: r.status, model: r.model, costUsd: r.cost_usd, startedAt: r.started_at, finishedAt: r.finished_at }));
  }

  agents(): AgentInfo[] {
    const stats = this.db.prepare(`SELECT agent_id, COUNT(*) AS n, SUM(status = 'done') AS done, SUM(status = 'failed') AS failed, SUM(cost_usd) AS cost,
      SUM(status IN ('running','waiting_approval')) AS active FROM subtasks GROUP BY agent_id`).all() as { agent_id: string; n: number; done: number; failed: number; cost: number; active: number }[];
    const by = new Map(stats.map((s) => [s.agent_id, s]));
    const grants = this.permissions.listGrants();
    const presence = this.presence.all();
    const registered = this.loopDeps.tools.all();
    return AGENTS.map((a) => {
      const s = by.get(a.id);
      const cfg = this.settingsOf(a.id);
      const needs = this.needs(a);
      const needsSetup = needs !== null;
      const natural = naturalLevel(a, registered, grants.filter((g) => g.principal.kind === 'agent' && g.principal.id === a.id));
      return {
        division: a.division ?? 'core', main: isMain(a.id), presence: presence.get(a.id)?.presence ?? 'available',
        id: a.id, name: a.name, description: a.description, tools: a.tools, tier: a.tier, enabled: cfg.enabled,
        availableNote: needs ?? a.availableNote ?? null,
        stats: { subtasks: s?.n ?? 0, done: s?.done ?? 0, failed: s?.failed ?? 0, costUsd: s?.cost ?? 0, active: s?.active ?? 0 },
        grants: grants.filter((g) => g.principal.kind === 'agent' && g.principal.id === a.id).map((g) => g.scope),
        level: cfg.level && cfg.level < natural ? cfg.level : natural, levelCapped: cfg.level !== null, role: a.role ?? null, model: cfg.model, instructions: cfg.instructions, requires: a.requires ?? null,
        status: !cfg.enabled ? 'disabled' : needsSetup ? 'needs_setup' : (s?.active ?? 0) > 0 ? 'busy' : 'idle',
      };
    });
  }

  // ── Tareas ──
  list(): TaskView[] {
    const rows = this.db.prepare("SELECT * FROM tasks WHERE kind = 'goal' ORDER BY created_at DESC LIMIT 100").all() as TaskRow[];
    return rows.map((r) => this.view(r));
  }

  get(id: string): TaskView | undefined {
    const r = this.db.prepare("SELECT * FROM tasks WHERE id = ? AND kind = 'goal'").get(id) as TaskRow | undefined;
    return r ? this.view(r) : undefined;
  }

  activeCount(): number {
    return this.running.size;
  }

  /** Crea una tarea y la ejecuta en segundo plano. */
  start(goal: string, o: { division?: TaskDivision; priority?: TaskPriority; budgetUsd?: number; by?: string } = {}): TaskView {
    const id = randomUUID();
    const now = new Date().toISOString();
    let division = o.division ?? classifyDivision(goal);
    if (!this.home.active()) {
      if (o.division === 'home' || o.division === 'both') throw new Error('Activa antes Jarvis Home en la sección Hogar');
      if (division !== 'pf') division = 'general';
    }
    this.db.prepare("INSERT INTO tasks (id, title, goal, status, division, priority, budget_usd, created_at, updated_at) VALUES (?, ?, ?, 'planning', ?, ?, ?, ?, ?)")
      .run(id, goal.replace(/\s+/g, ' ').trim().slice(0, 80), goal, division, o.priority ?? 'normal', o.budgetUsd ?? null, now, now);
    recordState(this.db, id, 'PENDING', o.by ?? 'usuario', 'Creada');
    this.launch(id);
    return this.get(id)!;
  }

  private launch(id: string) {
    const ctrl = new AbortController();
    this.running.set(id, ctrl);
    this.changed(id);
    void this.execute(id, ctrl.signal)
      .catch((err: unknown) => {
        this.logger.error({ err, task: id }, 'Fallo en la tarea');
        this.finish(id, ctrl.signal.aborted ? 'cancelled' : 'failed', null, err instanceof Error ? err.message : String(err));
      })
      .finally(() => { this.running.delete(id); this.presence.sync(); })
      .catch((err: unknown) => this.logger.warn({ err, task: id }, 'La tarea terminó con JARVIS cerrándose'));
  }

  /** Continúa una tarea interrumpida, fallida o detenida: conserva lo terminado y repite solo lo que falta. */
  resume(id: string): TaskView {
    const t = this.get(id);
    if (!t) throw new Error('Tarea inexistente');
    if (!t.resumable) throw new Error('Esta tarea no se puede continuar');
    this.db.transaction(() => {
      for (const s of t.subtasks.filter((x) => x.status !== 'done')) {
        // Un paso que ya había empezado pudo dejar algo hecho: el agente debe comprobarlo antes de repetir.
        const warn = '\n\n[Este paso quedó a medias en un intento anterior. Comprueba primero qué está ya hecho y no lo dupliques.]';
        const ins = s.startedAt && !s.instructions.includes(warn) ? s.instructions + warn : s.instructions;
        this.db.prepare("UPDATE subtasks SET status = 'pending', error = NULL, result = NULL, finished_at = NULL, started_at = NULL, instructions = ? WHERE id = ?").run(ins, s.id);
      }
      this.db.prepare('UPDATE tasks SET status = ?, error = NULL, result = NULL, review = NULL, finished_at = NULL, updated_at = ? WHERE id = ?').run(t.subtasks.length ? 'running' : 'planning', new Date().toISOString(), id);
      // Continuar una tarea que llegó a su tope es darle otro tanto.
      if (this.overLimit(id)) this.db.prepare('UPDATE tasks SET budget_usd = ? WHERE id = ?').run(this.spent(id) + this.ai.budget.getSettings().taskLimitUsd, id);
    })();
    this.launch(id);
    return this.get(id)!;
  }

  private spent(id: string): number { return this.ai.budget.spentBy(`tarea:${id}`); }

  private limitOf(id: string): number {
    return (this.db.prepare('SELECT budget_usd FROM tasks WHERE id = ?').get(id) as { budget_usd: number | null } | undefined)?.budget_usd ?? this.ai.budget.getSettings().taskLimitUsd;
  }
  /** Motivo si la tarea ya ha gastado su tope (el suyo o el general de Configuración). */
  private overLimit(id: string): string | null {
    const limit = this.limitOf(id);
    return this.spent(id) >= limit ? `La tarea ha llegado a su tope de ${limit.toFixed(2)} $` : null;
  }

  cancel(id: string): boolean {
    const c = this.running.get(id);
    c?.abort();
    return !!c;
  }

  cancelAll(): number {
    for (const c of this.running.values()) c.abort();
    return this.running.size;
  }

  /** Espera a que termine (para pruebas y para el uso desde la conversación). */
  async waitFor(id: string, timeoutMs = 600_000): Promise<TaskView> {
    const t0 = Date.now();
    while (this.running.has(id) && Date.now() - t0 < timeoutMs) await new Promise((r) => setTimeout(r, 50));
    return this.get(id)!;
  }

  delete(id: string): boolean {
    if (this.running.has(id)) throw new Error('Detén la tarea antes de borrarla');
    return this.db.prepare("DELETE FROM tasks WHERE id = ? AND kind = 'goal'").run(id).changes > 0;
  }

  /** Agentes que pueden participar según la división del objetivo. El núcleo común siempre está. */
  private team(division: TaskDivision): AgentDef[] {
    return AGENTS.filter((a) => a.id !== 'supervisor' && this.isAvailable(a) && (division === 'both' || division === 'general' || a.division === 'core' || a.division === division)).map((a) => this.effective(a));
  }

  private async execute(id: string, signal: AbortSignal) {
    const task = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow;
    const { goal, division } = task;
    if (!this.subs(id).length) await this.plan(id, goal, division, signal);

    // 2) Ejecución: en paralelo lo independiente; lo demás espera a lo que necesita
    await this.runGraph(id, goal, task.priority, signal);
    if (signal.aborted) return this.stopped(id);

    // 3) Revisión del supervisor (una sola ronda de correcciones)
    await this.review(id, goal, division, task.priority, signal);
    if (signal.aborted) return this.stopped(id);

    // 4) Síntesis del coordinador
    const subs = this.subs(id);
    const over = this.overLimit(id);
    if (over) {
      // Sin gastar más: se entrega lo que hay, tal cual.
      return this.finish(id, subs.some((s) => s.status === 'done') ? 'done' : 'failed', subs.map((s) => `**${s.title}**\n${this.outcome(s)}`).join('\n\n'), `${over}: resultado sin resumir`);
    }
    const review = (this.db.prepare('SELECT review FROM tasks WHERE id = ?').get(id) as { review: string | null }).review;
    const summary = await this.ask(id, 'Eres el coordinador de JARVIS. Redacta para el usuario, en español de España y de forma clara, el resultado final del objetivo a partir de los resultados de los agentes. Señala con honestidad lo que no se pudo hacer y por qué.',
      `Objetivo: ${goal}\n\nResultados:\n${subs.map((s, i) => `${i + 1}. ${s.title} (${agentDef(s.agentId)?.name ?? s.agentId}):\n${this.outcome(s)}`).join('\n\n')}${review ? `\n\nRevisión del supervisor: ${review}` : ''}`, 'medium', signal, division);
    const failed = subs.filter((s) => s.status === 'failed').length;
    this.finish(id, failed === subs.length ? 'failed' : 'done', summary, failed ? `${failed} subtarea(s) fallaron` : null);
  }

  private subs(id: string): SubtaskView[] {
    return (this.db.prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY idx').all(id) as SubRow[]).map(toSub);
  }
  private outcome(s: SubtaskView): string {
    return s.status === 'done' ? s.result ?? '(sin resultado)' : s.result && s.error === null ? s.result : `No se pudo completar: ${s.error ?? 'sin resultado'}${s.result ? `\n${s.result}` : ''}`;
  }
  private stopped(id: string) {
    this.db.prepare("UPDATE subtasks SET status = 'cancelled' WHERE task_id = ? AND status IN ('pending','running','waiting_approval')").run(id);
    this.finish(id, 'cancelled', null, 'Cancelada por el usuario');
  }

  /** 1) Plan del coordinador: divide el objetivo, elige agentes y declara dependencias. */
  private async plan(id: string, goal: string, division: TaskDivision, signal: AbortSignal) {
    const enabled = this.team(division);
    if (!enabled.length) throw new Error('No hay agentes activados');
    const home = enabled.some((a) => a.division === 'home');
    const agentsList = enabled.map((a) => `- ${a.id}: ${a.description}${a.availableNote ? ` (${a.availableNote})` : ''}`).join('\n');
    const planText = await this.ask(id, `Eres el coordinador de un equipo de agentes de JARVIS. Descompón el objetivo del usuario en entre 1 y ${MAX_SUBTASKS} subtareas, en orden, asignando cada una al agente más adecuado. Usa las mínimas necesarias.
En dependsOn pon los números de las subtareas anteriores cuyo resultado necesita cada una; con [] puede hacerse a la vez que otras. Si lo omites, espera a todas las anteriores.${home ? HOME_GUIDE : ''}${division === 'both' ? '\nEste objetivo mezcla empresa y hogar: separa las subtareas de cada parte y solo relaciónalas en dependsOn si es imprescindible, con los datos justos.' : ''}
Agentes disponibles:
${agentsList}

Responde SOLO con JSON, sin texto adicional, con esta forma:
{"subtasks":[{"agent":"<id>","title":"<título breve>","instructions":"<instrucciones concretas y autosuficientes>","dependsOn":[1]}]}`, `Objetivo: ${goal}`, 'planner', signal, division);
    if (signal.aborted) return;
    const general = enabled.find((a) => a.id === 'analista') ?? enabled.find((a) => a.id === 'hogar') ?? enabled[0]!;
    let plan: z.infer<typeof PlanSchema>;
    try {
      plan = PlanSchema.parse(extractJson(planText));
    } catch {
      // Plan ilegible: una sola subtarea con el agente más general.
      plan = { subtasks: [{ agent: general.id, title: goal.slice(0, 80), instructions: goal }] };
    }
    const subs = plan.subtasks.map((s, i) => ({ id: randomUUID(), idx: i, def: enabled.find((a) => a.id === s.agent) ?? general, title: s.title, instructions: s.instructions, dependsOn: s.dependsOn }));
    this.db.transaction(() => {
      for (const s of subs) {
        // Solo se puede depender de una anterior: así nunca hay ciclos ni bloqueos.
        const before = subs.slice(0, s.idx);
        const deps = s.dependsOn ? [...new Set(s.dependsOn.map((n) => n - 1))].filter((n) => n >= 0 && n < s.idx)
          : before.filter((b) => division !== 'both' || b.def.division === s.def.division).map((b) => b.idx);
        this.db.prepare("INSERT INTO subtasks (id, task_id, idx, agent_id, title, instructions, status, depends) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)").run(s.id, id, s.idx, s.def.id, s.title, s.instructions, JSON.stringify(deps));
      }
      this.db.prepare("UPDATE tasks SET status = 'running', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    })();
    this.changed(id);
  }

  private async runGraph(id: string, goal: string, priority: TaskPriority, signal: AbortSignal) {
    const busy = new Map<string, Promise<void>>();
    const agents = new Set<string>();
    while (!signal.aborted) {
      const subs = this.subs(id);
      const closed = new Set(subs.filter((s) => s.status === 'done' || s.status === 'failed' || s.status === 'cancelled').map((s) => s.index));
      // Un agente hace una cosa a la vez.
      for (const s of subs) {
        if (s.status !== 'pending' || busy.has(s.id) || agents.has(s.agentId) || !s.dependsOn.every((d) => closed.has(d))) continue;
        agents.add(s.agentId);
        busy.set(s.id, this.withSlot(priority, signal, () => this.runSubtask(id, s, goal, signal)).finally(() => { busy.delete(s.id); agents.delete(s.agentId); }));
      }
      if (!busy.size) return;
      await Promise.race(busy.values());
    }
    await Promise.all(busy.values());
  }

  /** Reparte los huecos de ejecución entre todas las tareas, por prioridad. */
  private async withSlot(priority: TaskPriority, signal: AbortSignal, work: () => Promise<void>) {
    if (this.slots >= MAX_PARALLEL) {
      const got = await new Promise<boolean>((resolve) => {
        const entry = { rank: RANK[priority], go: () => resolve(true) };
        this.queue.push(entry);
        this.queue.sort((a, b) => a.rank - b.rank);
        signal.addEventListener('abort', () => { const i = this.queue.indexOf(entry); if (i >= 0) { this.queue.splice(i, 1); resolve(false); } }, { once: true });
      });
      if (!got) return;
    } else this.slots++;
    try {
      if (!signal.aborted) await work();
    } finally {
      // El hueco pasa directamente al siguiente de la cola.
      const next = this.queue.shift();
      if (next) next.go(); else this.slots--;
    }
  }

  private async review(id: string, goal: string, division: TaskDivision, priority: TaskPriority, signal: AbortSignal) {
    const subs = this.subs(id);
    const sup = agentDef('supervisor')!;
    if (subs.length < REVIEW_FROM || this.overLimit(id) || !this.isAvailable(sup) || subs.every((s) => s.status === 'failed')) return;
    const save = (text: string) => this.db.prepare('UPDATE tasks SET review = ? WHERE id = ?').run(text.slice(0, 2000), id);
    this.db.prepare("UPDATE tasks SET status = 'reviewing', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    this.changed(id);
    try {
      const text = await this.ask(id, `Eres el supervisor de JARVIS. Revisas con rigor el trabajo de un equipo antes de entregarlo.
Comprueba: 1) que se cumplió lo pedido, 2) coherencia entre los resultados, 3) que los datos importantes tienen origen o están marcados como estimación, 4) que no se afirma haber hecho algo sin prueba.
Que falte un dato y se diga con claridad no es un error. Pide cambios solo si el agente puede arreglarlo.
Responde SOLO con JSON: {"verdict":"approved"|"needs_changes","issues":["…"],"fixes":[{"subtask":<número>,"instructions":"<corrección concreta>"}]}`,
      `Objetivo: ${goal}\n\n${subs.map((s, i) => `Subtarea ${i + 1} · ${s.agentId} · ${s.title}\nHerramientas usadas: ${[...new Set(s.log.filter((l) => l.kind === 'tool').map((l) => l.text))].join('; ').slice(0, 600) || 'ninguna'}\nResultado: ${this.outcome(s).slice(0, 3000)}`).join('\n\n')}`, 'reviewer', signal, division);
      if (signal.aborted) return;
      const r = ReviewSchema.parse(extractJson(text));
      const fixes = r.verdict === 'needs_changes' ? r.fixes.filter((f) => subs[f.subtask - 1]) : [];
      if (!fixes.length) { save(r.verdict === 'approved' ? 'Aprobado' : `Con reparos: ${r.issues.join('; ')}`); return; }
      for (const f of fixes) {
        const s = subs[f.subtask - 1]!;
        this.db.prepare("UPDATE subtasks SET status = 'pending', revisions = revisions + 1, error = NULL, instructions = ? WHERE id = ?")
          .run(`${s.instructions}\n\n[Corrección del supervisor]\n${f.instructions}\nTu resultado anterior: ${this.outcome(s).slice(0, 2000)}\nNo repitas acciones que ya hiciste: corrige y entrega el resultado completo.`, s.id);
      }
      save(`Pidió corregir: ${r.issues.join('; ') || fixes.map((f) => f.instructions).join('; ')}`);
      this.changed(id);
      await this.runGraph(id, goal, priority, signal);
      if (!signal.aborted) save(`Corregido tras la revisión: ${r.issues.join('; ') || fixes.map((f) => f.instructions).join('; ')}`);
    } catch (err) {
      if (signal.aborted) return;
      save(`No se pudo revisar: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Llamada de texto del coordinador (sin herramientas). */
  private async ask(taskId: string, system: string, user: string, tier: 'simple' | 'medium' | 'complex' | 'planner' | 'reviewer', signal: AbortSignal, division: TaskDivision = 'general'): Promise<string> {
    // También si el objetivo no era claro pero ya ha participado un agente del hogar.
    const noFree = this.home.active() && !this.home.allowFreeModels() && (division === 'home' || division === 'both' || this.subs(taskId).some((s) => agentDef(s.agentId)?.division === 'home'));
    const plan = tier === 'planner' || tier === 'reviewer' ? this.ai.planRole(tier, { noFree }) : this.ai.planTier(tier, { noFree });
    if (!plan.candidates.length) throw new Error(noFree ? NO_PRIVATE_MODEL : 'No hay ningún modelo configurado (añade una clave en Configuración)');
    const history: ChatMessage[] = [{ role: 'user', content: [{ type: 'text', text: user }] }];
    const r = await runAgentLoop(this.loopDeps, {
      plan, principal: { kind: 'agent', id: COORDINATOR_ID }, system, signal, maxSteps: 1, allowTool: () => false,
      history: { get: () => history, append: (m) => { history.push(m); } }, usageTag: `tarea:${taskId}`, emit: () => {}, context: {}, overLimit: () => this.overLimit(taskId),
    });
    this.addCost(taskId, r.costUsd);
    if (r.stopReason === 'budget') throw new Error('Límite de gasto mensual alcanzado');
    if (r.stopReason === 'task_limit') throw new Error(this.overLimit(taskId) ?? 'Tope de la tarea alcanzado');
    return r.finalText;
  }

  private async runSubtask(taskId: string, sub: SubtaskView, goal: string, signal: AbortSignal): Promise<void> {
    const subId = sub.id;
    const fail = (error: string) => {
      this.db.prepare("UPDATE subtasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run(error, new Date().toISOString(), subId);
      this.changed(taskId, subId, 'failed');
    };
    // El usuario pudo pausar al agente (o desconectar lo que necesita) con la tarea ya planificada.
    const base = agentDef(sub.agentId);
    if (!base || !this.isAvailable(base)) return fail(base ? this.needs(base) ?? `«${base.name}» está pausado` : 'Agente desconocido');
    const def = this.effective(base);
    const all = this.subs(taskId);
    const prev = sub.dependsOn.map((d) => all[d]!).map((s) => ({ title: s.title, agent: agentDef(s.agentId)?.name ?? s.agentId, result: this.outcome(s) }));
    const instructions = sub.instructions;
    const log: SubtaskLogEntry[] = [...sub.log];
    const push = (kind: SubtaskLogEntry['kind'], text: string, approvalId?: string) => {
      log.push({ ts: new Date().toISOString(), kind, text, ...(approvalId ? { approvalId } : {}) });
      this.db.prepare('UPDATE subtasks SET log = ? WHERE id = ?').run(JSON.stringify(log.slice(-200)), subId);
      this.changed(taskId, subId);
    };
    const setStatus = (status: SubtaskStatus) => {
      this.db.prepare('UPDATE subtasks SET status = ? WHERE id = ?').run(status, subId);
      this.changed(taskId, subId, status);
    };
    this.db.prepare("UPDATE subtasks SET status = 'running', started_at = ? WHERE id = ?").run(new Date().toISOString(), subId);
    this.changed(taskId, subId, 'running');

    const ai = this.ai.budget.getSettings();
    const plan = this.planFor(def);
    if (!plan.candidates.length) return fail(def.division === 'home' && !this.home.allowFreeModels() ? NO_PRIVATE_MODEL : 'Sin modelo configurado');
    const context = prev.length ? `\n\nResultados previos del equipo:\n${prev.map((p) => `- ${p.title} (${p.agent}): ${p.result.slice(0, 3000)}`).join('\n')}` : '';
    const history: ChatMessage[] = [{ role: 'user', content: [{ type: 'text', text: `Objetivo general: ${goal}\n\nTu subtarea: ${instructions}${context}` }] }];
    const emit = (e: ChatEvent) => {
      if (e.type === 'route') {
        this.db.prepare('UPDATE subtasks SET model = ? WHERE id = ?').run(e.model, subId);
        push('route', `${e.label}`);
      } else if (e.type === 'tool_call') push('tool', `${e.tool}`);
      else if (e.type === 'tool_result') push('tool', `${e.tool}: ${e.summary}`);
      else if (e.type === 'approval_required') { setStatus('waiting_approval'); push('approval', `Necesita tu permiso para ${e.tool}`, e.approvalId); }
      else if (e.type === 'warning') push('warning', e.message);
      else if (e.type === 'error') push('error', e.message);
      if (e.type === 'tool_result') setStatus('running');
    };
    let usedTools = false;
    const turn = () => runAgentLoop(this.loopDeps, {
      plan, principal: { kind: 'agent', id: def.id }, system: def.prompt, signal, maxSteps: SUBTASK_STEPS,
      allowTool: (name) => allowsTool(def, name) && !this.loopDeps.tools.get(name)?.userOnly,
      webSearch: def.web && ai.webSearch ? { maxUses: ai.webSearchMaxUses } : null,
      history: { get: () => history, append: (m) => { history.push(m); } }, usageTag: `tarea:${taskId}`,
      emit: (e) => { if (e.type === 'tool_call') usedTools = true; emit(e); }, context: { lastUserText: instructions }, overLimit: () => this.overLimit(taskId),
    });
    try {
      let r;
      try {
        r = await turn();
      } catch (err) {
        // Un corte pasajero del proveedor se reintenta una vez, solo si el agente aún no había hecho nada.
        if (!(err instanceof ProviderError) || !['network', 'overloaded', 'rate_limit'].includes(err.kind) || usedTools || signal.aborted) throw err;
        push('warning', `${err.message} Reintento una vez.`);
        await new Promise((ok) => setTimeout(ok, this.retryMs));
        r = await turn();
      }
      this.addCost(taskId, r.costUsd, subId);
      const good = r.stopReason !== 'budget' && r.stopReason !== 'task_limit' && r.stopReason !== 'refusal' && r.stopReason !== 'cancelled';
      this.db.prepare('UPDATE subtasks SET status = ?, result = ?, error = ?, finished_at = ? WHERE id = ?')
        .run(signal.aborted ? 'cancelled' : good ? 'done' : 'failed', r.finalText || '(sin resultado)', good ? null : r.stopReason === 'task_limit' ? this.overLimit(taskId) ?? 'Tope de la tarea alcanzado' : r.stopReason, new Date().toISOString(), subId);
      this.changed(taskId, subId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.prepare('UPDATE subtasks SET status = ?, error = ?, finished_at = ? WHERE id = ?').run(signal.aborted ? 'cancelled' : 'failed', msg, new Date().toISOString(), subId);
      push('error', msg);
    }
  }
  /** Espera antes de reintentar (las pruebas la acortan). */
  retryMs = 1500;

  private addCost(taskId: string, usd: number, subId?: string) {
    this.db.prepare('UPDATE tasks SET cost_usd = cost_usd + ?, updated_at = ? WHERE id = ?').run(usd, new Date().toISOString(), taskId);
    if (subId) this.db.prepare('UPDATE subtasks SET cost_usd = cost_usd + ? WHERE id = ?').run(usd, subId);
  }

  private finish(id: string, status: TaskStatus, result: string | null, error: string | null) {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE tasks SET status = ?, result = ?, error = ?, updated_at = ?, finished_at = ? WHERE id = ?').run(status, result, error, now, now, id);
    const t = status === 'cancelled' ? undefined : this.get(id);
    if (t) this.db.prepare('UPDATE tasks SET evaluation = ? WHERE id = ?').run(JSON.stringify(evaluateTask(t, { limitUsd: this.limitOf(id) })), id);
    this.changed(id);
  }

  /** Estado público de un objetivo, según lo que están haciendo sus subtareas. */
  stateOf(id: string): TaskState | undefined {
    const t = this.db.prepare("SELECT status FROM tasks WHERE id = ? AND kind = 'goal'").get(id) as { status: TaskStatus } | undefined;
    if (!t) return undefined;
    if (t.status !== 'running') return TASK_STATE_OF[t.status];
    const n = Object.fromEntries((this.db.prepare('SELECT status, COUNT(*) AS n FROM subtasks WHERE task_id = ? GROUP BY status').all(id) as { status: SubtaskStatus; n: number }[]).map((r) => [r.status, r.n])) as Partial<Record<SubtaskStatus, number>>;
    if (n.waiting_approval) return 'APPROVAL_REQUIRED';
    if (!n.running && n.pending && this.slots >= MAX_PARALLEL) return 'WAITING';
    return 'RUNNING';
  }

  /** Trabajos en curso y huecos, para la cola en vivo. */
  load() {
    const running = this.db.prepare(`SELECT s.id, s.title, s.agent_id, s.status, s.started_at FROM subtasks s JOIN tasks t ON t.id = s.task_id
      WHERE t.kind = 'goal' AND s.status IN ('running','waiting_approval') ORDER BY s.started_at`).all() as { id: string; title: string; agent_id: string; status: string; started_at: string | null }[];
    return { used: this.slots, max: MAX_PARALLEL, waiting: this.queue.length, running };
  }

  private changed(taskId: string, subtaskId?: string, subtaskStatus?: string) {
    const t = this.db.prepare('SELECT status, error FROM tasks WHERE id = ?').get(taskId) as { status: string; error: string | null } | undefined;
    const state = this.stateOf(taskId);
    if (state) recordState(this.db, taskId, state, 'jarvis', t?.error ?? '');
    this.presence.sync();
    this.bus.emit('task.updated', { taskId, status: t?.status ?? 'unknown', ...(subtaskId ? { subtaskId } : {}), ...(subtaskStatus ? { subtaskStatus } : {}) });
  }

  private view(r: TaskRow): TaskView {
    const live = this.running.has(r.id);
    const subtasks = this.subs(r.id);
    return {
      id: r.id, title: r.title, goal: r.goal, status: r.status, result: r.result, error: r.error, costUsd: r.cost_usd, createdAt: r.created_at, updatedAt: r.updated_at, finishedAt: r.finished_at, subtasks,
      state: this.stateOf(r.id)!, division: r.division, priority: r.priority, review: r.review, evaluation: r.evaluation ? JSON.parse(r.evaluation) as TaskEvaluation : null, resumable: !live && (r.status === 'failed' || r.status === 'cancelled' || (r.status === 'done' && subtasks.some((x) => x.status === 'failed'))),
    };
  }
}
