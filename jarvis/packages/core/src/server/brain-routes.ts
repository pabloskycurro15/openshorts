import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BRAIN_MODULES, BrainInput, BrainPatch, LedgerInput, PlanInput, ROUTINES, VisionRequest, type BrainListQuery, type Principal } from '@jarvis/shared';
import type { Jarvis } from '../app';

const USER: Principal = { kind: 'user', id: 'owner' };
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Query = z.object({
  module: z.enum(BRAIN_MODULES).optional(), lifecycle: z.enum(['active', 'historic', 'pending', 'all']).optional(), q: z.string().max(300).optional(), entity: z.string().max(120).optional(),
  from: Day.optional(), to: Day.optional(), limit: z.coerce.number().int().min(1).max(1000).optional(),
});
const idOf = (req: { params: unknown }) => (req.params as { id: string }).id;

/** Mi cerebro, cuentas, planes, vigilancia de apps, recuperación, informes y visión. */
export function registerBrainRoutes(app: FastifyInstance, j: Jarvis) {
  const B = j.brain;
  const bad = async <T>(reply: { code(n: number): { send(x: unknown): unknown } }, fn: () => T | Promise<T>) => {
    try { return await fn(); } catch (err) { if ((err as Error).name === 'ZodError') throw err; return reply.code(400).send({ error: (err as Error).message }); }
  };
  app.get('/api/brain', async () => B.overview());
  app.get('/api/brain/items', async (req) => B.list(Query.parse(req.query) as BrainListQuery));
  app.get('/api/brain/search', async (req) => B.search(z.object({ q: z.string().min(1).max(300) }).parse(req.query).q, { includePrivate: true, limit: 30 }));
  app.get('/api/brain/items/:id', async (req, reply) => B.detail(idOf(req)) ?? reply.code(404).send({ error: 'Ese recuerdo ya no existe' }));
  app.post('/api/brain/items', async (req, reply) => bad(reply, () => B.save(USER, BrainInput.parse(req.body))));
  app.patch('/api/brain/items/:id', async (req, reply) => bad(reply, () => B.update(USER, idOf(req), BrainPatch.parse(req.body))));
  app.delete('/api/brain/items/:id', async (req, reply) => (B.remove(USER, idOf(req)) ? { deleted: true } : reply.code(404).send({ error: 'Ese recuerdo ya no existe' })));
  app.post('/api/brain/clear', async (req) => { z.object({ confirm: z.literal('BORRAR') }).parse(req.body); return { deleted: B.removeAll(USER) }; });
  app.get('/api/brain/map', async () => B.map());
  app.get('/api/brain/access', async () => B.accessLog());
  app.get('/api/brain/export', async () => B.export(USER));
  app.post('/api/brain/import', { bodyLimit: 10_000_000 }, async (req, reply) => {
    try { return B.import(USER, req.body); } catch (err) { return reply.code(400).send({ error: (err as Error).name === 'ZodError' ? 'Ese archivo no es una copia de Mi cerebro' : (err as Error).message }); }
  });

  app.get('/api/finance', async (req) => ({ summary: j.ledger.summary(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).parse(req.query).month), entries: j.ledger.list() }));
  app.post('/api/finance/entries', async (req, reply) => bad(reply, () => j.ledger.add(USER, LedgerInput.parse(req.body))));
  app.delete('/api/finance/entries/:id', async (req) => ({ deleted: j.ledger.remove(USER, idOf(req)) }));
  app.put('/api/finance/budgets', async (req) => { const b = z.object({ category: z.string().trim().min(1).max(60), amount: z.number().positive().max(1e7).nullable() }).parse(req.body); j.ledger.setBudget(USER, b.category, b.amount); return j.ledger.summary(); });

  app.get('/api/plans', async () => j.plans.list());
  app.post('/api/plans', async (req, reply) => bad(reply, () => j.plans.create(USER, PlanInput.parse(req.body))));
  app.post('/api/plans/:id/steps', async (req, reply) => bad(reply, () => { const b = z.object({ step: z.number().int().min(1), status: z.enum(['pending', 'doing', 'done', 'cancelled']) }).parse(req.body); return j.plans.setStep(USER, idOf(req), b.step, b.status); }));
  app.delete('/api/plans/:id', async (req) => ({ deleted: j.plans.remove(USER, idOf(req)) }));

  app.get('/api/watch', async () => ({ everyMin: j.watch.everyMin(), targets: j.watch.list(), errors: j.watch.errors() }));
  app.post('/api/watch', async (req, reply) => bad(reply, () => j.watch.add(USER, req.body)));
  app.post('/api/watch/check', async () => j.watch.checkAll());
  app.put('/api/watch/settings', async (req) => { j.watch.setEvery(USER, z.object({ everyMin: z.union([z.literal(0), z.number().int().min(5).max(1440)]) }).parse(req.body).everyMin); return { everyMin: j.watch.everyMin() }; });
  app.put('/api/watch/:id', async (req) => ({ ok: j.watch.setEnabled(USER, idOf(req), z.object({ enabled: z.boolean() }).parse(req.body).enabled) }));
  app.delete('/api/watch/:id', async (req) => ({ deleted: j.watch.remove(USER, idOf(req)) }));

  app.get('/api/recovery', async () => ({ auto: j.recovery.auto(), tasks: j.recovery.list() }));
  app.put('/api/recovery', async (req) => { j.recovery.setAuto(USER, z.object({ auto: z.boolean() }).parse(req.body).auto); return { auto: j.recovery.auto() }; });

  app.post('/api/routines/:id', async (req) => {
    const id = z.enum(ROUTINES).parse(idOf(req));
    const b = z.object({ send: z.boolean().default(false), place: z.string().max(100).optional(), calendar: z.boolean().default(false), email: z.boolean().default(false) }).parse(req.body ?? {});
    const r = await j.tools.invoke(USER, 'routines.run', { routine: id, ...b });
    if (r.status !== 'ok') throw new Error(r.status === 'error' ? r.error : 'No se ha podido preparar');
    return { text: r.output };
  });
  // La imagen llega en la petición, se analiza y se olvida: no se guarda.
  app.post('/api/vision', { bodyLimit: 9_000_000 }, async (req, reply) => bad(reply, () => {
    if (j.permissions.isLockdown()) throw new Error('Modo emergencia activo');
    return j.vision.analyze(USER, VisionRequest.parse(req.body));
  }));
}
