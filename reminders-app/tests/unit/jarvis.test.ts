import { JarvisCommandHandler } from '../../src/integrations/jarvis/JarvisCommandHandler';
import { JarvisConnector, validateJarvisUrl, type OutboxStore } from '../../src/integrations/jarvis/JarvisConnector';
import { toJarvisEvent } from '../../src/integrations/jarvis/events';
import type { JarvisEvent } from '../../src/integrations/jarvis/protocol';
import { createTestService } from '../helpers/fakes';

const NOW = new Date(2026, 11, 8, 10, 0);

async function setup(allowWrite = false) {
  const ctx = await createTestService(NOW);
  const policy = { allowWrite };
  const handler = new JarvisCommandHandler(ctx.service, () => policy, () => 'Europe/Madrid');
  return { ...ctx, handler, policy };
}

describe('JarvisCommandHandler (servicios internos reales)', () => {
  test('operaciones de lectura', async () => {
    const { handler, service } = await setup();
    await service.createReminder({ title: 'Hoy', date: '2026-12-08', time: '18:00' });
    await service.createReminder({ title: 'Mañana', date: '2026-12-09', time: '08:00' });
    const all = await handler.handle({ id: 'c1', op: 'getReminders' });
    expect(all).toMatchObject({ id: 'c1', ok: true });
    expect((all as any).data).toHaveLength(2);
    expect((all as any).data[0].timeZone).toBe('Europe/Madrid');
    expect(await handler.handle({ id: 'c2', op: 'getTodayTasks' })).toMatchObject({ ok: true, data: [{ title: 'Hoy' }] });
    expect(await handler.handle({ id: 'c3', op: 'getNextReminder' })).toMatchObject({ ok: true, data: { title: 'Hoy' } });
  });

  test('escrituras bloqueadas por defecto', async () => {
    const { handler, service } = await setup(false);
    const res = await handler.handle({ id: 'w', op: 'createReminder', params: { data: { title: 'X', date: '2026-12-09', time: '10:00' } } });
    expect(res).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await service.getReminders()).toHaveLength(0);
  });

  test('con permiso: crear, actualizar, completar y eliminar usan validación y notificaciones', async () => {
    const { handler, service, gateway } = await setup(true);
    const created: any = await handler.handle({ id: '1', op: 'createReminder', params: { data: { title: 'Desde JARVIS', date: '2026-12-09', time: '10:00', status: 'completed', id: 'inyectado' } } });
    expect(created.ok).toBe(true);
    const id = created.data.id;
    expect(id).not.toBe('inyectado'); // campos no permitidos se ignoran
    expect(created.data.status).toBe('pending');
    expect(gateway.forReminder(id)).toHaveLength(1);
    expect(await handler.handle({ id: '2', op: 'updateReminder', params: { id, data: { time: '11:00' } } })).toMatchObject({ ok: true, data: { time: '11:00' } });
    expect(await handler.handle({ id: '3', op: 'completeReminder', params: { id } })).toMatchObject({ ok: true, data: { status: 'completed' } });
    expect(await handler.handle({ id: '4', op: 'deleteReminder', params: { id } })).toMatchObject({ ok: true });
    expect(await service.getReminders()).toHaveLength(0);
  });

  test('errores tipados', async () => {
    const { handler } = await setup(true);
    expect(await handler.handle({ id: 'a', op: 'borrarTodo' as any })).toMatchObject({ ok: false, error: { code: 'unsupported' } });
    expect(await handler.handle({ id: 'b', op: 'completeReminder', params: { id: 'nope' } })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await handler.handle({ id: 'c', op: 'createReminder', params: { data: { title: '' } } })).toMatchObject({ ok: false, error: { code: 'validation' } });
    expect(await handler.handle({ id: 'd', op: 'updateReminder', params: {} })).toMatchObject({ ok: false, error: { code: 'validation' } });
  });
});

describe('JarvisConnector', () => {
  class MemOutbox implements OutboxStore {
    items: JarvisEvent[] = [];
    async load() { return [...this.items]; }
    async save(e: JarvisEvent[]) { this.items = [...e]; }
  }

  function fakeServer(routes: Record<string, (body: any) => [number, unknown]>) {
    const calls: { method: string; url: string; headers: any; body: any }[] = [];
    const fetchImpl = async (url: string, init: any) => {
      const path = url.replace('https://jarvis.example', '').split('?')[0];
      calls.push({ method: init.method, url, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
      const route = routes[`${init.method} ${path}`];
      if (!route) throw new TypeError('Network request failed');
      const [status, body] = route(init.body ? JSON.parse(init.body) : undefined);
      return { ok: status < 300, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
    };
    return { calls, fetchImpl };
  }

  async function makeConnector(cfg: { enabled: boolean; baseUrl: string }, token: string | null, routes: Record<string, (b: any) => [number, unknown]>) {
    const { handler, service } = await setup(false);
    const server = fakeServer(routes);
    const outbox = new MemOutbox();
    const c = new JarvisConnector(() => cfg, async () => token, async () => 'device-1', handler, outbox, '1.0.0', server.fetchImpl, () => NOW);
    return { c, server, outbox, service };
  }

  test('desactivado: no hace ninguna petición', async () => {
    const { c, server } = await makeConnector({ enabled: false, baseUrl: 'https://jarvis.example' }, 'tok', {});
    await c.publish({ id: 'e', type: 'reminders.imported', occurredAt: '' });
    expect(await c.poll()).toBe(0);
    expect(server.calls).toHaveLength(0);
    await expect(c.testConnection()).rejects.toMatchObject({ code: 'jarvis_disabled' });
  });

  test('sin token: estado not_configured', async () => {
    const { c } = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example' }, null, {});
    await expect(c.testConnection()).rejects.toMatchObject({ code: 'jarvis_not_configured' });
    expect(c.getStatus().state).toBe('not_configured');
  });

  test('prueba de conexión: comprueba versión y registra el dispositivo con Bearer', async () => {
    const { c, server } = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example/' }, 'tok', {
      'GET /api/v1/health': () => [200, { status: 'ok', apiVersion: '1.2', name: 'JARVIS' }],
      'POST /api/v1/devices/register': () => [204, undefined],
    });
    await c.testConnection();
    expect(c.getStatus()).toMatchObject({ state: 'connected', serverName: 'JARVIS' });
    expect(server.calls[0].headers.Authorization).toBe('Bearer tok');
    expect(server.calls[1].body).toMatchObject({ deviceId: 'device-1', apiVersion: '1.0' });
  });

  test('versión incompatible y credenciales rechazadas', async () => {
    const v2 = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example' }, 'tok', { 'GET /api/v1/health': () => [200, { status: 'ok', apiVersion: '2.0' }] });
    await expect(v2.c.testConnection()).rejects.toMatchObject({ code: 'jarvis_protocol' });
    const auth = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example' }, 'tok', { 'GET /api/v1/health': () => [401, {}] });
    await expect(auth.c.testConnection()).rejects.toMatchObject({ code: 'jarvis_auth' });
    expect(auth.c.getStatus().state).toBe('error');
  });

  test('desconexión: los eventos quedan en cola y se envían después', async () => {
    let online = false;
    const { c, outbox } = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example' }, 'tok', {
      'POST /api/v1/events': () => (online ? [202, undefined] : [503, {}]),
    });
    await c.publish({ id: 'e1', type: 'reminders.imported', occurredAt: '' });
    await c.publish({ id: 'e2', type: 'reminders.imported', occurredAt: '' });
    expect(outbox.items.map((e) => e.id)).toEqual(['e1', 'e2']);
    online = true;
    expect(await c.flush()).toBe(2);
    expect(outbox.items).toHaveLength(0);
  });

  test('poll ejecuta órdenes y devuelve resultados', async () => {
    const results: any[] = [];
    const { c, service } = await makeConnector({ enabled: true, baseUrl: 'https://jarvis.example' }, 'tok', {
      'GET /api/v1/commands': () => [200, { commands: [{ id: 'k1', op: 'getTodayTasks' }, { id: 'k2', op: 'deleteReminder', params: { id: 'x' } }] }],
      'POST /api/v1/commands/k1/result': (b) => (results.push(b), [204, undefined]),
      'POST /api/v1/commands/k2/result': (b) => (results.push(b), [204, undefined]),
    });
    await service.createReminder({ title: 'Hoy', date: '2026-12-08', time: '18:00' });
    expect(await c.poll()).toBe(2);
    expect(results[0]).toMatchObject({ id: 'k1', ok: true, deviceId: 'device-1' });
    expect(results[1]).toMatchObject({ id: 'k2', ok: false, error: { code: 'forbidden' } });
  });

  test('validación de URL', () => {
    expect(validateJarvisUrl('https://jarvis.midominio.com/')).toEqual({ ok: true, url: 'https://jarvis.midominio.com' });
    expect(validateJarvisUrl('http://192.168.1.20:8080').ok).toBe(true);
    expect(validateJarvisUrl('http://jarvis.midominio.com').ok).toBe(false);
    expect(validateJarvisUrl('nada').ok).toBe(false);
  });

  test('eventos internos → formato público', async () => {
    const { service } = await setup();
    const r = await service.createReminder({ title: 'X', date: '2026-12-09', time: '10:00' });
    expect(toJarvisEvent({ type: 'created', reminder: r }, 'ev', NOW, 'Europe/Madrid')).toMatchObject({ type: 'reminder.created', reminder: { id: r.id, timeZone: 'Europe/Madrid' } });
    expect(toJarvisEvent({ type: 'deleted', id: 'z' }, 'ev', NOW, 'UTC')).toMatchObject({ type: 'reminder.deleted', reminderId: 'z' });
  });
});
