import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { buildServer } from '../src/server/http';
import { todayIn } from '../src/connectors/orbita';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });

const DEVICE = '8f0c1d2e-0000-4000-8000-000000000001';
const reminder = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Rec ${id}`, notes: '', category: 'other', priority: 'medium', startDate: '2026-12-21', date: '2026-12-21', time: '18:30',
  timeZone: 'Europe/Madrid', recurrence: { freq: 'none', interval: 1, weekdays: [], until: null }, status: 'pending', completedAt: null, updatedAt: '2026-12-20T10:00:00Z', ...over,
});

async function setup() {
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null });
  running.push(j);
  await j.start();
  const app = await buildServer(j, 'z'.repeat(43));
  await app.listen({ host: '127.0.0.1', port: 0 });
  const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  const admin = { authorization: `Bearer ${'z'.repeat(43)}`, 'content-type': 'application/json' };
  j.orbita.waitMs = 3000;
  return { j, app, base, admin };
}

/** Cliente que imita la app Órbita (reminders-app/src/integrations/jarvis). */
function phone(base: string, token: string) {
  const h = { authorization: `Bearer ${token}`, 'x-api-version': '1.0', 'content-type': 'application/json' };
  return {
    health: () => fetch(`${base}/api/v1/health`, { headers: h }),
    register: () => fetch(`${base}/api/v1/devices/register`, { method: 'POST', headers: h, body: JSON.stringify({ deviceId: DEVICE, app: 'recordatorios-ia', appVersion: '1.0.0', apiVersion: '1.0', capabilities: ['getReminders', 'createReminder'] }) }),
    events: (events: object[]) => fetch(`${base}/api/v1/events`, { method: 'POST', headers: h, body: JSON.stringify({ deviceId: DEVICE, events }) }),
    commands: async () => (await (await fetch(`${base}/api/v1/commands?deviceId=${DEVICE}`, { headers: h })).json()) as { commands: { id: string; op: string; params?: unknown }[] },
    result: (id: string, body: object) => fetch(`${base}/api/v1/commands/${id}/result`, { method: 'POST', headers: h, body: JSON.stringify({ deviceId: DEVICE, id, ...body }) }),
  };
}

describe('Órbita: API v1 (lado JARVIS) por HTTP real', () => {
  it('token por dispositivo, registro, eventos deduplicados, espejo y órdenes con resultado', async () => {
    const { j, app, base, admin } = await setup();
    // Sin conector activado, la API no existe.
    expect((await fetch(`${base}/api/v1/health`, { headers: { authorization: 'Bearer orb_x' } })).status).toBe(404);
    const en = await app.inject({ method: 'POST', url: '/api/connectors/orbita/enable', headers: admin, payload: {} });
    expect(en.json()).toMatchObject({ ok: true });
    expect(j.connectors.isEnabled('orbita')).toBe(true);
    const { token } = (await app.inject({ method: 'POST', url: '/api/connectors/orbita/actions/newToken', headers: admin, payload: { label: 'Móvil' } })).json() as { token: string };
    expect(token).toMatch(/^orb_/);
    // Token incorrecto → 401; el token principal de JARVIS no sirve para la API de Órbita.
    expect((await phone(base, 'orb_falso').health()).status).toBe(401);
    expect((await phone(base, 'z'.repeat(43)).health()).status).toBe(401);
    const p = phone(base, token);
    expect(await (await p.health()).json()).toEqual({ status: 'ok', apiVersion: '1.0', name: 'JARVIS' });
    // Sin registrar, no puede enviar eventos.
    expect((await p.events([])).status).toBe(403);
    expect((await p.register()).status).toBe(200);
    // Tras registrarse, JARVIS pide la lista completa.
    const first = await p.commands();
    expect(first.commands).toEqual([{ id: expect.any(String), op: 'getReminders' }]);
    await p.result(first.commands[0]!.id, { ok: true, data: [reminder('r1'), reminder('r2', { date: '2026-12-25' })] });
    expect(j.orbita.mirror().map((r) => r.id)).toEqual(['r1', 'r2']);
    // Eventos: el mismo id dos veces cuenta una sola vez.
    const ev = { id: 'e1', type: 'reminder.created', occurredAt: '2026-12-20T11:00:00Z', reminder: reminder('r3', { title: 'Llamar a Ana' }) };
    expect(await (await p.events([ev])).json()).toMatchObject({ accepted: 1 });
    expect(await (await p.events([ev])).json()).toMatchObject({ accepted: 0 });
    await p.events([{ id: 'e2', type: 'reminder.deleted', occurredAt: '2026-12-20T11:05:00Z', reminderId: 'r1' }]);
    expect(j.orbita.mirror().map((r) => r.id)).toEqual(['r3', 'r2']);
    // Lectura desde JARVIS sin que la app esté abierta (espejo).
    const read = await j.tools.invoke(USER, 'orbita.reminders', {});
    expect(read).toMatchObject({ status: 'ok', output: { count: 2 } });
    // Orden de escritura: JARVIS encola, el móvil la recoge y responde.
    const pending = j.tools.invoke(USER, 'orbita.create', { data: { title: 'Dentista', date: '2026-12-22', time: '10:00' } });
    let cmd: { id: string; op: string; params?: unknown } | undefined;
    for (let i = 0; i < 40 && !cmd; i++) { cmd = (await p.commands()).commands.find((c) => c.op === 'createReminder'); if (!cmd) await new Promise((r) => setTimeout(r, 50)); }
    expect(cmd!.params).toEqual({ data: { title: 'Dentista', date: '2026-12-22', time: '10:00' } });
    // Entrega «al menos una vez»: sigue saliendo hasta que llega el resultado.
    expect((await p.commands()).commands.some((c) => c.id === cmd!.id)).toBe(true);
    await p.result(cmd!.id, { ok: true, data: reminder('r4', { title: 'Dentista', date: '2026-12-22', time: '10:00' }) });
    expect(await pending).toMatchObject({ status: 'ok', output: { done: true, result: { id: 'r4' } } });
    expect((await p.commands()).commands).toEqual([]);
    expect(j.orbita.mirror().some((r) => r.id === 'r4')).toBe(true);
    // Resultado repetido: idempotente.
    expect((await p.result(cmd!.id, { ok: true, data: null })).status).toBe(200);
    await app.close();
  });

  it('la app sin «Permitir cambios» responde forbidden y JARVIS lo explica; revocar token corta el acceso', async () => {
    const { j, app, base, admin } = await setup();
    await app.inject({ method: 'POST', url: '/api/connectors/orbita/enable', headers: admin, payload: {} });
    const { id: tokenId, token } = j.orbita.newToken('Móvil');
    const p = phone(base, token);
    await p.register();
    await p.commands(); // consume el getReminders inicial
    const pending = j.tools.invoke(USER, 'orbita.complete', { id: 'r1' });
    let cmd: { id: string } | undefined;
    for (let i = 0; i < 40 && !cmd; i++) { cmd = (await p.commands()).commands.find((c) => c.op === 'completeReminder'); if (!cmd) await new Promise((r) => setTimeout(r, 50)); }
    await p.result(cmd!.id, { ok: false, error: { code: 'forbidden', message: 'El usuario no ha autorizado a JARVIS a modificar recordatorios' } });
    const r = await pending;
    expect(r.status).toBe('error');
    expect((r as { error: string }).error).toMatch(/Permitir cambios/);
    j.orbita.revokeToken(tokenId);
    expect((await p.health()).status).toBe(401);
    await app.close();
  });

  it('app cerrada: la orden queda en cola; borrar pide confirmación (riesgo alto); hoy en hora de Madrid', async () => {
    const { j, app, admin } = await setup();
    await app.inject({ method: 'POST', url: '/api/connectors/orbita/enable', headers: admin, payload: {} });
    // Sin dispositivo conectado: error claro.
    expect(await j.tools.invoke(USER, 'orbita.today', {})).toMatchObject({ status: 'error' });
    const { token } = j.orbita.newToken('Móvil');
    const r = j.orbita.handle('POST', '/devices/register', `Bearer ${token}`, {}, { deviceId: DEVICE, app: 'recordatorios-ia', appVersion: '1.0.0', apiVersion: '1.0', capabilities: [] });
    expect(r.status).toBe(200);
    expect(j.orbita.handle('POST', '/devices/register', `Bearer ${token}`, {}, { deviceId: DEVICE, app: 'x', appVersion: '1', apiVersion: '2.0', capabilities: [] }).status).toBe(400);
    j.orbita.waitMs = 50;
    const queued = await j.tools.invoke(USER, 'orbita.create', { data: { title: 'X', date: '2026-12-22', time: '10:00' } });
    expect(queued).toMatchObject({ status: 'ok', output: { done: false } });
    expect(await j.tools.invoke(USER, 'orbita.delete', { id: 'r1' })).toMatchObject({ status: 'pending_approval' });
    expect(await j.tools.invoke(USER, 'orbita.create', { data: { title: 'X', date: '22/12/2026', time: '10:00' } })).toMatchObject({ status: 'error' });
    expect(todayIn('Europe/Madrid', new Date('2026-12-20T23:30:00Z'))).toBe('2026-12-21');
    await app.close();
  });
});
