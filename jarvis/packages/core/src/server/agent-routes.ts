import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AgentConfigRequest, CreateTaskRequest, type Principal } from '@jarvis/shared';
import type { Jarvis } from '../app';

const USER: Principal = { kind: 'user', id: 'owner' };

export function registerAgentRoutes(app: FastifyInstance, j: Jarvis) {
  app.get('/api/agents', async () => j.tasks.agents());
  app.put('/api/agents/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const patch = AgentConfigRequest.parse(req.body);
    try {
      j.tasks.configure(USER, id, patch);
      j.audit.append({ principal: USER, action: patch.enabled === false ? 'agent.disable' : patch.enabled ? 'agent.enable' : 'agent.configure', target: id, outcome: 'success',
        details: { ...(patch.model !== undefined ? { model: patch.model } : {}), ...(patch.instructions !== undefined ? { instructions: patch.instructions.length } : {}) } });
      return j.tasks.agents().find((a) => a.id === id);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.get('/api/agents/:id/history', async (req) => j.tasks.history((req.params as { id: string }).id));

  // Registro central de capacidades (JARVIS 2.0)
  app.get('/api/capabilities', async () => j.capabilities.list());
  app.post('/api/apps', async (req, reply) => {
    try { return j.capabilities.addApp(USER, req.body); } catch (err) { return reply.code(400).send({ error: (err as Error).message }); }
  });
  app.put('/api/apps/:id', async (req, reply) => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    return j.capabilities.setAppEnabled(USER, (req.params as { id: string }).id, enabled) ? { enabled } : reply.code(404).send({ error: 'No encontrada' });
  });
  app.put('/api/apps/:id/token', async (req, reply) => {
    const { token } = z.object({ token: z.string().max(500).nullable() }).parse(req.body);
    try { j.capabilities.setAppToken(USER, (req.params as { id: string }).id, token); return { ok: true }; } catch (err) { return reply.code(400).send({ error: (err as Error).message }); }
  });
  app.post('/api/apps/:id/webhook-secret', async (req, reply) => {
    try { return j.capabilities.newWebhookSecret(USER, (req.params as { id: string }).id); } catch (err) { return reply.code(400).send({ error: (err as Error).message }); }
  });
  app.delete('/api/apps/:id', async (req, reply) =>
    j.capabilities.removeApp(USER, (req.params as { id: string }).id) ? { deleted: true } : reply.code(404).send({ error: 'No encontrada o incluida de serie' }));
  app.get('/api/tasks', async () => j.tasks.list());
  app.get('/api/tasks/:id', async (req, reply) => j.tasks.get((req.params as { id: string }).id) ?? reply.code(404).send({ error: 'No encontrada' }));
  app.post('/api/tasks', async (req, reply) => {
    const { goal, division, priority } = CreateTaskRequest.parse(req.body);
    if (j.permissions.isLockdown()) return reply.code(423).send({ error: 'Modo emergencia activo' });
    j.audit.append({ principal: USER, action: 'task.create', outcome: 'success', details: { goal: goal.slice(0, 120) } });
    try { return j.tasks.start(goal, { division, priority }); } catch (err) { return reply.code(400).send({ error: (err as Error).message }); }
  });
  app.post('/api/tasks/:id/resume', async (req, reply) => {
    if (j.permissions.isLockdown()) return reply.code(423).send({ error: 'Modo emergencia activo' });
    const id = (req.params as { id: string }).id;
    try {
      const t = j.tasks.resume(id);
      j.audit.append({ principal: USER, action: 'task.resume', target: id, outcome: 'success' });
      return t;
    } catch (err) { return reply.code(409).send({ error: (err as Error).message }); }
  });
  app.post('/api/tasks/:id/cancel', async (req) => ({ cancelled: j.tasks.cancel((req.params as { id: string }).id) }));
  app.delete('/api/tasks/:id', async (req, reply) => {
    try {
      return j.tasks.delete((req.params as { id: string }).id) ? { deleted: true } : reply.code(404).send({ error: 'No encontrada' });
    } catch (err) {
      return reply.code(409).send({ error: (err as Error).message });
    }
  });
}
