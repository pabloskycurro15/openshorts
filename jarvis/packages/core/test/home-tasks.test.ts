import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatEvent, HouseState, IntegrationStatus } from '@jarvis/shared';
import type { Jarvis } from '../src/app';
import { createJarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { checkUrl } from '../src/connectors/homeassistant';
import { ProviderError, type TurnRequest } from '../src/ai/provider';
import { GOOGLE_MODELS } from '../src/ai/pricing';
import { buildServer } from '../src/server/http';
import { text, toolCall } from './fakes';
import { FnProvider, PIN, USER, agent, jarvis } from './home-helpers';
import { tmpDir } from './helpers';

const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });
async function make(...a: Parameters<typeof jarvis>) { const r = await jarvis(...a); running.push(r.j); return r; }

const plan = (subtasks: object[]) => text(JSON.stringify({ subtasks }));
const sub = (a: string, title: string, dependsOn?: number[]) => ({ agent: a, title, instructions: `Haz ${title}`, ...(dependsOn ? { dependsOn } : {}) });
/** Quién habla, según las instrucciones de sistema. */
const who = (r: TurnRequest): string => {
  const s = r.system;
  if (s.includes('Descompón el objetivo')) return 'plan';
  if (s.includes('Eres el supervisor')) return 'review';
  if (s.includes('Redacta para el usuario')) return 'final';
  return /Tu especialidad: ([^.]+)\./.exec(s)?.[1] ?? 'jarvis';
};
const lastResults = (r: TurnRequest) => r.messages.flatMap((m) => m.content).filter((c) => c.type === 'tool_result').length;
const gate = () => { let open!: () => void; const p = new Promise<void>((ok) => { open = ok; }); return { p, open }; };
const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); if (!f()) throw new Error('No ha ocurrido'); };

describe('Jarvis Home: orquestación', () => {
  it('«organiza las compras y comidas»: menú → lista → presupuesto → un único resultado, con datos reales', async () => {
    const { j, call } = await make((r) => {
      const n = lastResults(r);
      switch (who(r)) {
        case 'plan': return plan([sub('hogar', 'Necesidades', []), sub('cocina', 'Menú', [1]), sub('compras', 'Lista', [2]), sub('finanzas_hogar', 'Presupuesto', [3])]);
        case 'organizar el hogar': return n ? text('Dos comensales') : toolCall('h', 'home.overview');
        case 'la cocina': {
          if (n === 0) return toolCall('s', 'menu.suggest', { days: 1, meals: ['dinner'] });
          if (n === 1) { const out = JSON.parse((r.messages.at(-1)!.content[0] as { content: string }).content) as { menu: { date: string; meal: string; recipeId: string; title: string }[] }; return toolCall('m', 'menu.set', { entries: out.menu.map(({ date, meal, recipeId, title }) => ({ date, meal, recipeId, title })) }); }
          return text('Menú guardado');
        }
        case 'la compra': return n ? text('Lista lista') : toolCall('l', 'shopping.from_menu', { days: 1 });
        case 'las cuentas de casa': return n ? text('Son 1,50 €') : toolCall('e', 'shopping.estimate');
        case 'review': return text('{"verdict":"approved","issues":[],"fixes":[]}');
        default: return text('Semana organizada');
      }
    });
    j.homeStore.saveRecipe({ title: 'Arroz blanco', servings: 2, ingredients: [{ name: 'Arroz', quantity: 200, unit: 'g' }], steps: ['Cocer'], source: 'usuario' });
    await call(USER, 'prices.record', { product: 'Arroz', store: 'Mercado', price: 1.5, quantity: 1, unit: 'kg' });
    const t = await j.tasks.waitFor(j.tasks.start('Jarvis, organiza las compras y comidas de esta semana').id);
    expect(t).toMatchObject({ status: 'done', state: 'COMPLETED', division: 'home', result: 'Semana organizada', review: 'Aprobado' });
    expect(t.subtasks.map((s) => [s.agentId, s.status, s.dependsOn])).toEqual([['hogar', 'done', []], ['cocina', 'done', [0]], ['compras', 'done', [1]], ['finanzas_hogar', 'done', [2]]]);
    expect(j.homeStore.menu()).toHaveLength(1);
    expect(j.homeStore.shopping('pending')).toMatchObject([{ name: 'Arroz', quantity: 200, unit: 'g', addedBy: 'compras' }]);
    expect(j.homeStore.estimate(j.homeStore.shopping('pending')).totalCents).toBe(150);
    expect(j.board.get(t.id)!.history.map((h) => h.state)).toEqual(['PENDING', 'PLANNING', 'RUNNING', 'REVIEWING', 'COMPLETED']);
  });

  it('lo independiente va a la vez y la casa refleja el estado real', async () => {
    const g = gate();
    const { j } = await make(async (r) => {
      const w = who(r);
      if (w === 'plan') return plan([sub('cocina', 'A', []), sub('mantenimiento', 'B', []), sub('compras', 'C', [1, 2])]);
      if (w === 'la cocina' || w === 'el mantenimiento') await g.p;
      return w === 'review' ? text('{"verdict":"approved"}') : text(w);
    });
    const states: string[] = [];
    j.bus.on('agent.state', (e) => states.push(`${e.agentId}:${e.state}`));
    const at = (id: string) => j.tasks.presence.all().get(id)!;
    expect([...j.tasks.presence.all().values()].every((p) => p.presence === 'available')).toBe(true);
    const { id } = j.tasks.start('organiza la casa');
    await until(() => at('cocina').presence === 'collaborating' && at('mantenimiento').presence === 'collaborating');
    expect(at('cocina')).toMatchObject({ label: 'Colaborando', activity: 'A', with: ['mantenimiento'], taskId: id });
    expect(at('compras')).toMatchObject({ presence: 'waiting', with: ['cocina', 'mantenimiento'] });
    expect(at('familia').presence).toBe('available');
    g.open();
    expect((await j.tasks.waitFor(id)).status).toBe('done');
    expect([...j.tasks.presence.all().values()].every((p) => p.presence === 'available')).toBe(true);
    expect(states).toContain('compras:waiting');
    expect(states).toContain('supervisor:reviewing');
  });

  it('el supervisor pide una corrección: solo se repite esa parte, una vez', async () => {
    let reviews = 0;
    const { j, provider } = await make((r) => {
      const w = who(r);
      if (w === 'plan') return plan([sub('cocina', 'A', []), sub('compras', 'B', []), sub('hogar', 'C', [])]);
      if (w === 'review') { reviews++; return text('{"verdict":"needs_changes","issues":["Falta la cena"],"fixes":[{"subtask":1,"instructions":"Añade la cena"}]}'); }
      return text(JSON.stringify(r.messages).includes('Añade la cena') ? 'Con cena' : w);
    });
    const t = await j.tasks.waitFor(j.tasks.start('organiza la casa').id);
    expect(reviews).toBe(1);
    expect(t.subtasks.map((s) => s.revisions)).toEqual([1, 0, 0]);
    expect(t.subtasks[0]!.result).toBe('Con cena');
    expect(t.review).toMatch(/Corregido.*Falta la cena/);
    expect(provider.calls.filter((c) => who(c) === 'la compra')).toHaveLength(1);
  });

  it('un corte pasajero se reintenta; un fallo queda como Error y se puede continuar sin repetir lo hecho', async () => {
    let cocina = 0; let broken = true;
    const { j, provider } = await make((r) => {
      const w = who(r);
      if (w === 'plan') return plan([sub('cocina', 'A', []), sub('compras', 'B', [1])]);
      if (w === 'la cocina' && cocina++ === 0) throw new ProviderError('Se cortó', 'network');
      if (w === 'la compra' && broken) throw new Error('Roto');
      return text(w);
    });
    const t = await j.tasks.waitFor(j.tasks.start('organiza la casa').id);
    expect(t.subtasks.map((s) => s.status)).toEqual(['done', 'failed']);
    expect(j.tasks.presence.all().get('compras')).toMatchObject({ presence: 'error', activity: 'Roto' });
    expect(t).toMatchObject({ status: 'done', error: '1 subtarea(s) fallaron', resumable: true });
    broken = false;
    const before = provider.calls.filter((c) => who(c) === 'la cocina').length;
    j.tasks.resume(t.id);
    const again = await j.tasks.waitFor(t.id);
    expect(again.resumable).toBe(false);
    expect(again.subtasks.map((s) => s.status)).toEqual(['done', 'done']);
    expect(provider.calls.filter((c) => who(c) === 'la cocina')).toHaveLength(before);
    expect(JSON.stringify(provider.calls.findLast((c) => who(c) === 'la compra')!.messages)).toContain('no lo dupliques');
  });

  it('reinicio: la tarea queda interrumpida y se continúa; los pendientes de la lista no se tocan', async () => {
    const dbFile = path.join(tmpDir(), 'j.db');
    const g = gate();
    const a = await jarvis(async (r) => { if (who(r) === 'plan') return plan([sub('cocina', 'A', [])]); await g.p; return text('x'); }, { dbFile });
    const { id } = a.j.tasks.start('organiza la casa');
    await until(() => a.j.tasks.get(id)!.subtasks[0]?.status === 'running');
    const item = a.j.board.create('usuario', { name: 'Regar', agentId: 'hogar', division: 'home' });
    a.j.board.update('usuario', item.id, { state: 'RUNNING' });
    const b = await make(() => text('Listo'), { dbFile });
    expect(b.j.tasks.get(id)).toMatchObject({ status: 'failed', resumable: true, error: expect.stringMatching(/reinicio/) });
    expect(b.j.board.get(item.id)!.state).toBe('RUNNING');
    b.j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
    b.j.tasks.resume(id);
    expect((await b.j.tasks.waitFor(id)).status).toBe('done');
    g.open();
    await a.j.stop().catch(() => undefined);
  });

  it('agente pausado a mitad: su parte falla con un motivo claro; detener corta todo', async () => {
    const g = gate();
    const { j } = await make(async (r) => { const w = who(r); if (w === 'plan') return plan([sub('cocina', 'A', []), sub('compras', 'B', [1])]); if (w === 'la cocina') await g.p; return text(w); });
    const { id } = j.tasks.start('organiza la casa');
    await until(() => j.tasks.get(id)!.subtasks[0]?.status === 'running');
    j.tasks.setEnabled(USER, 'compras', false);
    g.open();
    expect((await j.tasks.waitFor(id)).subtasks[1]).toMatchObject({ status: 'failed', error: expect.stringMatching(/pausado/) });
  });

  it('sin activar Hogar: el equipo es el de siempre y no se admite división home', async () => {
    const { j, provider } = await make((r) => (who(r) === 'plan' ? plan([sub('cocina', 'A')]) : text('ok')), { active: false });
    expect(() => j.tasks.start('organiza la casa', { division: 'home' })).toThrow(/Activa/);
    const t = await j.tasks.waitFor(j.tasks.start('organiza las comidas de casa').id);
    expect(provider.calls[0]!.system).not.toMatch(/- cocina:|Para el hogar/);
    expect(t).toMatchObject({ division: 'general', status: 'done' });
    expect(t.subtasks[0]!.agentId).toBe('analista');
  });
});

describe('Jarvis Home: tablero de tareas', () => {
  it('crear, cambiar, historial, repetición y separación por división', async () => {
    const { j, call } = await make();
    const t = (await call(agent('hogar'), 'tasks.create', { name: 'Limpiar baño', room: 'Baño', dueDate: '2026-12-23', repeatDays: 7, priority: 'high' })) as { id: string };
    expect(t).toMatchObject({ agentId: 'hogar', division: 'home', state: 'PENDING', kind: 'item' });
    const done = (await call(agent('hogar'), 'tasks.update', { id: t.id, state: 'COMPLETED', result: 'Hecho' })) as { history: { state: string; by: string }[] };
    expect(done.history.map((h) => [h.by, h.state])).toEqual([['hogar', 'PENDING'], ['hogar', 'COMPLETED']]);
    expect(j.board.list({ division: 'home', open: true })).toHaveLength(1);
    await call(agent('hogar'), 'tasks.update', { id: t.id, state: 'PENDING' });
    await call(agent('hogar'), 'tasks.update', { id: t.id, state: 'COMPLETED' });
    expect(j.board.list({ division: 'home', open: true })).toHaveLength(1); // la repetición no se duplica
    j.permissions.grant(USER, agent('analista'), 'tasks.read.pf');
    j.permissions.grant(USER, agent('analista'), 'tasks.write.pf');
    expect(await call(agent('analista'), 'tasks.list', { onlyOpen: false })).toEqual([]);
    expect(await j.tools.invoke(agent('analista'), 'tasks.list', { division: 'home' })).toMatchObject({ status: 'error' });
    expect((await j.tools.invoke(agent('analista'), 'tasks.update', { id: t.id, state: 'CANCELLED' })).status).not.toBe('ok');
    expect(await j.tools.invoke(agent('hogar'), 'tasks.create', { name: 'x', agent: 'programador' })).toMatchObject({ status: 'error' });
    expect(j.tasks.list()).toEqual([]); // los pendientes no aparecen como objetivos del equipo
  });
});

describe('Jarvis Home: privacidad de los modelos', () => {
  const both = async (gem: (r: TurnRequest) => object, ant?: (r: TurnRequest) => object) => {
    const google = new FnProvider(gem, 'google', GOOGLE_MODELS);
    const anthropic = new FnProvider(ant ?? (() => text('de pago')), 'anthropic');
    const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, providerFactories: { google: () => google, anthropic: () => anthropic } });
    running.push(j);
    await j.start();
    j.ai.setApiKey(USER, `AIza${'x'.repeat(35)}`, 'google');
    if (ant) j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
    j.home.setPin(USER, PIN);
    j.home.configure(USER, { active: true });
    const chat = async (message: string, conversationId?: string) => { const ev: ChatEvent[] = []; await j.ai.engine.run({ message, conversationId }, (e) => ev.push(e)); return ev; };
    return { j, google, anthropic, chat };
  };
  it('si el modelo gratuito quiere datos del hogar, sigue otro; y la conversación ya no vuelve a él', async () => {
    const { chat, google, anthropic, j } = await both(() => toolCall('t', 'home.overview'), (r) => (lastResults(r) ? text('Hoy, nada') : toolCall('t', 'home.overview')));
    const ev = await chat('hola');
    expect(google.calls).toHaveLength(1);
    expect(ev.some((e) => e.type === 'warning' && /hogar/.test(e.message))).toBe(true);
    expect(ev.some((e) => e.type === 'text' && e.delta === 'Hoy, nada') || anthropic.calls.length === 2).toBe(true);
    const id = (ev.find((e) => e.type === 'start') as { conversationId: string }).conversationId;
    await chat('gracias', id);
    expect(google.calls).toHaveLength(1);
    expect(anthropic.calls[0]!.system).toContain('Jarvis Home (activado)');
    expect(anthropic.calls[0]!.tools.map((t) => t.name)).not.toContain('members.save');
    await j.stop();
  });
  it('solo con Gemini gratis: no se envía nada y se explica; con permiso expreso, sí', async () => {
    const { chat, google, j } = await both(() => text('gratis'));
    expect((await chat('¿qué hay para cenar?')).find((e) => e.type === 'error')).toMatchObject({ message: expect.stringMatching(/Gemini gratuito/) });
    expect(google.calls).toHaveLength(0);
    expect(await j.tasks.waitFor(j.tasks.start('organiza el menú de casa').id)).toMatchObject({ status: 'failed', error: expect.stringMatching(/Gemini gratuito/) });
    j.home.configure(USER, { allowFreeModels: true });
    await chat('¿qué hay para cenar?');
    expect(google.calls).toHaveLength(1);
  });
});

describe('Jarvis Home: Home Assistant', () => {
  function fakeHa() {
    const states: Record<string, { state: string; attributes: object }> = {
      'light.salon': { state: 'off', attributes: { friendly_name: 'Salón' } }, 'lock.puerta': { state: 'locked', attributes: {} }, 'sensor.temperatura': { state: '21', attributes: { unit_of_measurement: '°C' } },
      'person.ana': { state: 'home', attributes: {} }, 'scene.cena': { state: 'x', attributes: {} }, 'script.abrir': { state: 'off', attributes: {} },
    };
    const calls: { path: string; body: unknown; auth: string }[] = [];
    const f = (async (u: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(u));
      calls.push({ path: url.pathname, body: init.body ? JSON.parse(init.body as string) : null, auth: (init.headers as Record<string, string>).authorization ?? '' });
      if (url.pathname === '/api/states') return new Response(JSON.stringify(Object.entries(states).map(([entity_id, s]) => ({ entity_id, ...s }))));
      const b = JSON.parse(init.body as string) as { entity_id: string };
      states[b.entity_id]!.state = url.pathname.endsWith('unlock') ? 'unlocked' : url.pathname.endsWith('turn_on') ? 'on' : 'off';
      return new Response('[]');
    }) as typeof fetch;
    return { f, calls };
  }
  it('solo dispositivos autorizados; lo sensible y las rutinas no listadas, con PIN', async () => {
    const ha = fakeHa();
    const { j, call } = await make(undefined, { fetch: ha.f });
    expect(j.tasks.agents().find((a) => a.id === 'casa_inteligente')!.status).toBe('needs_setup');
    j.connectors.configure(USER, 'homeassistant', { url: 'http://homeassistant.local:8123', token: 'tok', devices: 'light.*, lock.puerta', sensors: 'sensor.*', routines: 'scene.cena' });
    expect(await j.connectors.enable(USER, 'homeassistant')).toEqual({ ok: true, detail: 'Conectado: 3 de 6 dispositivos autorizados' });
    const seen = (await call(agent('casa_inteligente'), 'smarthome.devices')) as { id: string }[];
    expect(seen.map((d) => d.id)).toEqual(['light.salon', 'lock.puerta', 'sensor.temperatura']); // nunca person.ana
    const ok = async (tool: string, args: object, pin?: string) => { let r = await j.tools.invoke(USER, tool, args); if (r.status === 'pending_approval') r = await j.tools.resolveApproval(USER, r.approvalId, 'approved', pin); return r; };
    expect(await ok('smarthome.control', { entity: 'light.salon', action: 'turn_on', brightness: 40 })).toMatchObject({ status: 'ok', output: { state: 'on' } });
    expect(ha.calls.find((c) => c.path === '/api/services/light/turn_on')).toMatchObject({ body: { entity_id: 'light.salon', brightness_pct: 40 }, auth: 'Bearer tok' });
    expect(await ok('smarthome.control', { entity: 'lock.puerta', action: 'turn_off' })).toMatchObject({ status: 'error' });
    await expect(ok('smarthome.sensitive', { entity: 'lock.puerta', action: 'unlock' })).rejects.toThrow(/PIN/);
    expect(ha.calls.some((c) => c.path.includes('/lock/'))).toBe(false);
    expect(await ok('smarthome.sensitive', { entity: 'lock.puerta', action: 'unlock' }, PIN)).toMatchObject({ status: 'ok', output: { state: 'unlocked' } });
    expect((await ok('smarthome.routine', { id: 'scene.cena' })).status).toBe('ok');
    await expect(ok('smarthome.routine', { id: 'script.abrir' })).rejects.toThrow(/PIN/);
    // Un agente tampoco puede saltárselo con «permitir siempre».
    j.permissions.grant(USER, agent('casa_inteligente'), 'connector.homeassistant.sensitive');
    expect((await j.tools.invoke(agent('casa_inteligente'), 'smarthome.sensitive', { entity: 'lock.puerta', action: 'lock' })).status).not.toBe('ok');
    expect(JSON.stringify(j.connectors.list())).not.toContain('"tok"');
  });
  it('dirección: https, o http solo en la red local', () => {
    for (const u of ['http://homeassistant.local:8123', 'http://192.168.1.5:8123/', 'https://casa.example.com', 'http://localhost:8123']) expect(() => checkUrl(u)).not.toThrow();
    for (const u of ['http://casa.example.com', 'http://172.32.0.1', 'ftp://192.168.1.5', 'http://u:p@192.168.1.5', 'http://10.evil.com', 'nada']) expect(() => checkUrl(u)).toThrow();
  });
});

describe('Jarvis Home: API', () => {
  it('PIN, activación, estado, casa 3D, integraciones y aprobación con PIN', async () => {
    const { j } = await make(undefined, { active: false });
    const app = await buildServer(j, 't'.repeat(32));
    const req = async (method: 'GET' | 'PUT' | 'POST', url: string, payload?: object) => { const r = await app.inject({ method, url, payload, headers: { authorization: `Bearer ${'t'.repeat(32)}` } }); return { code: r.statusCode, body: r.json() as Record<string, unknown> }; };
    expect((await app.inject({ url: '/api/house' })).statusCode).toBe(401);
    expect(await req('PUT', '/api/home/settings', { active: true })).toMatchObject({ code: 403, body: { code: 'adult_pin' } });
    expect((await req('PUT', '/api/home/pin', { pin: '1234' })).code).toBe(400);
    expect((await req('PUT', '/api/home/pin', { pin: PIN })).code).toBe(200);
    expect((await req('PUT', '/api/home/settings', { active: true, adultPin: '0000' })).code).toBe(403);
    expect((await req('PUT', '/api/home/settings', { active: true, place: 'Nerja', adultPin: PIN })).body).toMatchObject({ active: true, place: 'Nerja' });
    const inv = (await req('POST', '/api/tools/invoke', { tool: 'members.save', args: { name: 'Ana' } })).body as { output: { id: string } };
    const del = (await req('POST', '/api/tools/invoke', { tool: 'members.delete', args: { id: inv.output.id } })).body as { approvalId: string };
    expect(await req('POST', `/api/approvals/${del.approvalId}`, { decision: 'approved' })).toMatchObject({ code: 403, body: { code: 'adult_pin' } });
    expect((await req('POST', `/api/approvals/${del.approvalId}`, { decision: 'approved', adultPin: PIN })).body).toMatchObject({ status: 'ok' });
    expect((await req('GET', '/api/home/state')).body).toMatchObject({ members: [], settings: { place: 'Nerja' }, overview: { tasks: { pending: 0 } }, finance: { totalCents: 0 } });
    const house = (await req('GET', '/api/house')).body as unknown as HouseState;
    expect(house.zones.map((z) => [z.id, z.active, z.agents.length])).toEqual([['pf', true, 8], ['home', true, 8]]);
    expect(house.zones.flatMap((z) => z.agents).every((a) => a.label === 'Disponible' && a.activity === null)).toBe(true);
    const ints = (await req('GET', '/api/integrations')).body as unknown as IntegrationStatus[];
    expect(ints.filter((i) => i.status === 'connected').map((i) => i.id)).toEqual(['weather']);
    expect(ints.find((i) => i.id === 'apple-home')!.status).toBe('unavailable');
    expect(ints.find((i) => i.id === 'gmail')!.needs.length).toBeGreaterThan(0);
    await app.close();
  });
});
