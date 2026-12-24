import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { buildServer } from '../src/server/http';
import { ScriptedProvider, text } from './fakes';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const plan = (subtasks: object[]) => text(JSON.stringify({ subtasks }));
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });

async function setup(script: ConstructorParameters<typeof ScriptedProvider>[0] = []) {
  const provider = new ScriptedProvider(script);
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', providerFactory: () => provider, embedder: null });
  running.push(j);
  await j.start();
  j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
  return { j, provider };
}

describe('Agent Manager 2.0', () => {
  it('cada agente tiene id, nombre, rol, modelo, herramientas, estado e historial', async () => {
    const { j } = await setup();
    const a = j.tasks.agents();
    const sup = a.find((x) => x.id === 'supervisor')!;
    expect(sup).toMatchObject({ role: 'reviewer', status: 'idle', model: '', instructions: '', requires: null });
    expect(a.find((x) => x.id === 'analista')!.role).toBe('analyst');
    // Los agentes de apps esperan a su conector: no se les asigna trabajo.
    const orb = a.find((x) => x.id === 'orbita')!;
    expect(orb.status).toBe('needs_setup');
    expect(orb.availableNote).toMatch(/conector/);
  });

  it('configurar: instrucciones extra y modelo preferido; solo el usuario', async () => {
    const { j, provider } = await setup([
      plan([{ agent: 'documental', title: 'Redactar', instructions: 'Redacta' }]),
      text('Hecho.'),
      text('Final.'),
    ]);
    expect(() => j.tasks.configure({ kind: 'agent', id: 'documental' }, 'documental', { instructions: 'x' })).toThrow(/usuario/);
    expect(() => j.tasks.configure(USER, 'documental', { model: 'inventado' })).toThrow(/Modelo/);
    j.tasks.configure(USER, 'documental', { instructions: 'Firma siempre como PF Digital.', model: 'claude-haiku-5-5' });
    const t = await j.tasks.waitFor(j.tasks.start('Redacta una carta').id);
    expect(t.status).toBe('done');
    expect(provider.calls[1]!.system).toContain('Firma siempre como PF Digital.');
    expect(provider.calls[1]!.model).toBe('claude-haiku-5-5');
    // El coordinador planifica con el papel «planner» (Opus).
    expect(provider.calls[0]!.model).toBe('claude-opus-5-5');
    expect(j.tasks.history('documental')).toEqual([expect.objectContaining({ title: 'Redactar', status: 'done', model: 'claude-haiku-5-5' })]);
  });

  it('un agente desactivado o sin conector no recibe trabajo aunque el plan lo pida', async () => {
    const { j } = await setup([
      plan([{ agent: 'orbita', title: 'Recordar', instructions: 'Crea un recordatorio' }]),
      text('Lo hago yo.'),
      text('Final.'),
    ]);
    const t = await j.tasks.waitFor(j.tasks.start('Recuérdame llamar a Ana').id);
    expect(t.subtasks[0]!.agentId).not.toBe('orbita');
  });
});

describe('Registro central de capacidades', () => {
  it('lista apps del ecosistema, conectores y herramientas internas con su estado real', async () => {
    const { j } = await setup();
    const caps = j.capabilities.list();
    const orbita = caps.find((c) => c.id === 'orbita')!;
    expect(orbita).toMatchObject({ kind: 'app', integration: 'pull' });
    expect(orbita.actions.map((x) => x.name)).toContain('orbita.create');
    expect(orbita.status).toBe('needs_setup');
    expect(caps.find((c) => c.id === 'pf_business')!.status).toBe('needs_setup');
    expect(caps.find((c) => c.id === 'citypulse')!).toMatchObject({ status: 'needs_setup', notes: expect.stringMatching(/API v1 publicada/) });
    expect(caps.find((c) => c.id === 'telegram')).toMatchObject({ kind: 'connector' });
    expect(caps.some((c) => c.id === 'builtin.fs')).toBe(true);
    // Las herramientas de conectores no se duplican como internas.
    expect(caps.some((c) => c.id === 'builtin.telegram')).toBe(false);
  });

  it('el usuario registra, desactiva y borra apps propias; las incluidas no se borran', async () => {
    const { j } = await setup();
    const app = await buildServer(j, 'z'.repeat(43));
    const auth = { authorization: `Bearer ${'z'.repeat(43)}` };
    expect((await app.inject({ method: 'POST', url: '/api/apps', headers: auth, payload: { id: 'mi-tienda', name: 'Mi tienda', integration: 'rest', baseUrl: 'http://inseguro' } })).statusCode).toBe(400);
    const ok = await app.inject({ method: 'POST', url: '/api/apps', headers: auth, payload: { id: 'mi-tienda', name: 'Mi tienda', integration: 'rest', baseUrl: 'https://tienda.example', capabilities: [{ name: 'pedidos' }] } });
    expect(ok.json()).toMatchObject({ id: 'mi-tienda', status: 'ready', actions: [{ name: 'pedidos' }] });
    expect((await app.inject({ method: 'PUT', url: '/api/apps/mi-tienda', headers: auth, payload: { enabled: false } })).statusCode).toBe(200);
    expect(j.capabilities.list().find((c) => c.id === 'mi-tienda')!.status).toBe('disabled');
    expect((await app.inject({ method: 'DELETE', url: '/api/apps/orbita', headers: auth })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: '/api/apps/mi-tienda', headers: auth })).statusCode).toBe(200);
    // Configurar un agente por la API y leer su historial
    const put = await app.inject({ method: 'PUT', url: '/api/agents/analista', headers: auth, payload: { instructions: 'Sé breve' } });
    expect(put.json()).toMatchObject({ id: 'analista', instructions: 'Sé breve' });
    expect((await app.inject({ url: '/api/agents/analista/history', headers: auth })).json()).toEqual([]);
    await app.close();
  });

  it('los agentes consultan el registro con capabilities.list (solo lectura)', async () => {
    const { j } = await setup();
    const r = await j.tools.invoke({ kind: 'agent', id: 'analista' }, 'capabilities.list', { kind: 'app' });
    expect(r.status).toBe('ok');
    expect((r as { output: { id: string }[] }).output.map((c) => c.id)).toEqual(expect.arrayContaining(['orbita', 'boveda', 'citypulse', 'pf_business']));
  });
});
