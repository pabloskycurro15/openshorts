import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Principal, QueueView } from '@jarvis/shared';
import type { Jarvis } from '../app';
import { agentDef } from '../agents/definitions';

const USER: Principal = { kind: 'user', id: 'owner' };
const id = (req: { params: unknown }) => (req.params as { id: string }).id;

/** Trabajos en marcha y lo próximo que toca, sacado del estado real. */
export function queueView(j: Jarvis): QueueView {
  const l = j.tasks.load();
  const autos = j.automations.list();
  const pilot = j.autopilot.view();
  return {
    slots: { used: l.used, max: l.max, waiting: l.waiting },
    running: [
      ...l.running.map((s) => ({ kind: 'subtask' as const, id: s.id, title: s.title, who: agentDef(s.agent_id)?.name ?? s.agent_id, status: s.status, since: s.started_at })),
      ...autos.filter((a) => a.lastRun && ['running', 'waiting_approval'].includes(a.lastRun.status)).map((a) => ({ kind: 'automation' as const, id: a.id, title: a.name, who: 'Automatización', status: a.lastRun!.status, since: a.lastRun!.startedAt })),
      ...pilot.runs.filter((r) => r.status === 'running').map((r) => ({ kind: 'autopilot' as const, id: r.id, title: 'Repaso de objetivos', who: 'Piloto automático', status: 'running', since: r.startedAt })),
    ],
    next: [
      ...autos.filter((a) => a.enabled && a.nextRunAt).map((a) => ({ kind: 'automation' as const, id: a.id, title: a.name, at: a.nextRunAt! })),
      ...(pilot.nextRunAt && !pilot.blocked ? [{ kind: 'autopilot' as const, id: 'autopilot', title: 'Repaso de objetivos', at: pilot.nextRunAt }] : []),
    ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 10),
    paused: pilot.paused,
  };
}

export function registerAutopilotRoutes(app: FastifyInstance, j: Jarvis) {
  const p = j.autopilot;
  const guard = async (reply: { code(n: number): { send(b: unknown): unknown } }, fn: () => unknown) => {
    try { return await fn(); } catch (err) {
      return reply.code((err as Error).message === 'Modo emergencia activo' ? 423 : 400).send({ error: err instanceof z.ZodError ? z.prettifyError(err) : (err as Error).message });
    }
  };
  app.get('/api/autopilot', async () => p.view());
  app.put('/api/autopilot/settings', async (req, reply) => guard(reply, () => p.configure(USER, req.body)));
  app.post('/api/autopilot/goals', async (req, reply) => guard(reply, () => p.addGoal(USER, req.body)));
  app.put('/api/autopilot/goals/:id', async (req, reply) => guard(reply, () => p.updateGoal(USER, id(req), req.body)));
  app.delete('/api/autopilot/goals/:id', async (req, reply) => (p.removeGoal(USER, id(req)) ? { deleted: true } : reply.code(404).send({ error: 'No encontrado' })));
  app.post('/api/autopilot/proposals/:id', async (req, reply) => guard(reply, () => p.resolve(USER, id(req), z.object({ accept: z.boolean() }).parse(req.body).accept)));
  app.post('/api/autopilot/run', async (_req, reply) => guard(reply, () => {
    const why = p.blocked(true);
    if (why) throw new Error(why);
    if (p.view().running) throw new Error('El piloto ya está trabajando');
    // Puede tardar: el resultado llega por eventos.
    void p.run('Pedido por ti', true).catch((err: unknown) => j.logger.warn({ err }, 'Falló el piloto automático'));
    return { started: true };
  }));
  app.get('/api/report', async () => ({ text: p.report() }));
  app.get('/api/queue', async () => queueView(j));
  app.post('/api/proactive', async (req) => { j.proactive.set(USER, z.object({ paused: z.boolean() }).parse(req.body).paused); return { paused: j.proactive.paused() }; });
  app.get('/api/notify', async () => j.notify.get());
  app.put('/api/notify', async (req, reply) => guard(reply, () => j.notify.set(USER, req.body)));
}
