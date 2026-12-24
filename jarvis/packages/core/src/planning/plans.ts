import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PlanInput, type PlanStep, type PlanStepStatus, type PlanView, type Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { defineTool, type ToolDefinition } from '../tools/registry';

type Row = { id: string; title: string; goal: string; project: string | null; status: PlanView['status']; created_at: string; updated_at: string };
type StepRow = { id: string; idx: number; title: string; phase: string; priority: PlanStep['priority']; status: PlanStepStatus; depends: string; due_date: string | null };

/** Planes con fases, prioridades y dependencias. El progreso sale de los pasos terminados, no de una estimación. */
export class PlanStore {
  constructor(private db: Database, private bus: EventBus) {}

  create(_who: Principal, input: PlanInput): PlanView {
    const p = PlanInput.parse(input);
    p.steps.forEach((s, i) => { if (s.dependsOn.some((d) => d > i)) throw new Error(`El paso ${i + 1} solo puede depender de pasos anteriores`); });
    const id = randomUUID(); const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO plans (id, title, goal, project, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, p.title, p.goal, p.project ?? null, now, now);
      const ins = this.db.prepare('INSERT INTO plan_steps (id, plan_id, idx, title, phase, priority, depends, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      p.steps.forEach((s, i) => ins.run(randomUUID(), id, i + 1, s.title, s.phase, s.priority, JSON.stringify([...new Set(s.dependsOn)]), s.dueDate ?? null));
    })();
    this.bus.emit('brain.changed', { action: 'plan', id: null });
    return this.get(id)!;
  }
  get(id: string): PlanView | undefined {
    const r = this.db.prepare('SELECT * FROM plans WHERE id = ?').get(id) as Row | undefined;
    if (!r) return undefined;
    const rows = this.db.prepare('SELECT * FROM plan_steps WHERE plan_id = ? ORDER BY idx').all(id) as StepRow[];
    const done = new Set(rows.filter((s) => s.status === 'done' || s.status === 'cancelled').map((s) => s.idx));
    const steps = rows.map((s): PlanStep => { const dependsOn = JSON.parse(s.depends) as number[]; return { id: s.id, index: s.idx, title: s.title, phase: s.phase, priority: s.priority, status: s.status, dependsOn, dueDate: s.due_date, blocked: s.status === 'pending' && dependsOn.some((d) => !done.has(d)) }; });
    const count = steps.filter((s) => s.status !== 'cancelled');
    return { id: r.id, title: r.title, goal: r.goal, project: r.project, status: r.status, progress: count.length ? count.filter((s) => s.status === 'done').length / count.length : 1, steps, createdAt: r.created_at, updatedAt: r.updated_at };
  }
  list(active = false): PlanView[] { return (this.db.prepare(`SELECT id FROM plans ${active ? "WHERE status = 'active'" : ''} ORDER BY status = 'active' DESC, updated_at DESC LIMIT 50`).all() as { id: string }[]).map((r) => this.get(r.id)!); }

  setStep(_who: Principal, planId: string, index: number, status: PlanStepStatus): PlanView {
    const p = this.get(planId);
    const s = p?.steps.find((x) => x.index === index);
    if (!p || !s) throw new Error('Ese paso no existe');
    if (s.blocked && (status === 'done' || status === 'doing')) throw new Error(`Antes hay que terminar: ${s.dependsOn.map((d) => p.steps.find((x) => x.index === d)!).filter((x) => x.status !== 'done' && x.status !== 'cancelled').map((x) => x.title).join(', ')}`);
    const now = new Date().toISOString();
    this.db.prepare('UPDATE plan_steps SET status = ? WHERE id = ?').run(status, s.id);
    const open = this.get(planId)!.steps.some((x) => x.status === 'pending' || x.status === 'doing');
    this.db.prepare('UPDATE plans SET status = ?, updated_at = ? WHERE id = ?').run(open ? 'active' : 'done', now, planId);
    this.bus.emit('brain.changed', { action: 'plan', id: null });
    return this.get(planId)!;
  }
  remove(who: Principal, id: string): boolean {
    if (who.kind !== 'user') throw new Error('Solo el usuario borra planes');
    const ok = this.db.prepare('DELETE FROM plans WHERE id = ?').run(id).changes > 0;
    if (ok) this.bus.emit('brain.changed', { action: 'plan', id: null });
    return ok;
  }

  tools(): ToolDefinition[] {
    const brief = (p: PlanView) => ({ id: p.id, title: p.title, goal: p.goal, project: p.project, status: p.status, progress: Math.round(p.progress * 100), steps: p.steps.map((s) => ({ n: s.index, title: s.title, phase: s.phase, priority: s.priority, status: s.status, dependsOn: s.dependsOn, dueDate: s.dueDate, blocked: s.blocked })) });
    return [
      defineTool({ name: 'plans.list', description: 'Planes del usuario con fases, dependencias y progreso real.', parameters: z.object({ activeOnly: z.boolean().default(true) }).strict(), permissions: ['plans.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Planes y pasos.', execute: ({ activeOnly }) => this.list(activeOnly).map(brief) }),
      defineTool({ name: 'plans.create', description: 'Crea un plan con pasos ordenados. Cada paso: title, phase, priority (high|normal|low), dependsOn (números de pasos anteriores) y dueDate opcional (AAAA-MM-DD). No inventes fechas.', parameters: PlanInput, permissions: ['plans.write'], risk: 'low', sideEffects: false, risks: [], returns: 'El plan creado.', execute: (i, ctx) => brief(this.create(ctx.principal, i)) }),
      defineTool({ name: 'plans.update_step', description: 'Cambia el estado de un paso (pending, doing, done, cancelled). Márcalo como hecho solo si consta que se ha hecho.', parameters: z.object({ planId: z.string(), step: z.number().int().min(1), status: z.enum(['pending', 'doing', 'done', 'cancelled']) }).strict(), permissions: ['plans.write'], risk: 'low', sideEffects: false, risks: [], returns: 'El plan actualizado.', execute: (a, ctx) => brief(this.setStep(ctx.principal, a.planId, a.step, a.status)) }),
    ] as ToolDefinition[];
  }
}
