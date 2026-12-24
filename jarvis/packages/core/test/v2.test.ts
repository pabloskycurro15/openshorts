import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { ProviderError } from '../src/ai/provider';
import { nodePlatform } from '../src/control/platform';
import { ScriptedProvider, text, toolCall } from './fakes';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });
async function setup(script: ConstructorParameters<typeof ScriptedProvider>[0] = [], opts: Parameters<typeof createJarvis>[1] = {}) {
  const provider = new ScriptedProvider(script);
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', providerFactory: () => provider, embedder: null, ...opts });
  running.push(j);
  await j.start();
  j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
  const notices: { title: string; body: string; source: string }[] = [];
  j.bus.on('notification', (n) => notices.push(n));
  return { j, provider, notices };
}
const plan = (subtasks: object[]) => text(JSON.stringify({ subtasks }));

describe('Niveles de permiso por agente', () => {
  it('cada agente muestra su nivel y el usuario puede bajarlo; el tope manda sobre lo concedido', async () => {
    const { j } = await setup();
    const lvl = (id: string) => j.tasks.agents().find((a) => a.id === id)!;
    expect(lvl('analista').level).toBe(2);
    expect(lvl('documental').level).toBeLessThanOrEqual(4);
    const ag: Principal = { kind: 'agent', id: 'finanzas' };
    j.permissions.grant(USER, ag, 'finance.write'); j.permissions.grant(USER, ag, 'finance.read');
    expect(lvl('finanzas').level).toBe(5);
    const add = () => j.tools.invoke(ag, 'finance.record', { kind: 'expense', amount: 5, concept: 'Prueba' }, { interactive: true });
    expect((await add()).status).toBe('ok');
    j.tasks.configure(USER, 'finanzas', { level: 4 });
    expect((await add()).status).toBe('pending_approval');
    j.tasks.configure(USER, 'finanzas', { level: 2 });
    expect(lvl('finanzas')).toMatchObject({ level: 2, levelCapped: true });
    expect((await add()).status).toBe('denied');
    expect((await j.tools.invoke(ag, 'finance.summary', {})).status).toBe('ok');
    j.tasks.configure(USER, 'finanzas', { level: null });
    expect((await add()).status).toBe('ok');
    expect(() => j.tasks.configure(ag, 'finanzas', { level: 5 })).toThrow(/usuario/);
  });
});

describe('Presupuesto', () => {
  it('avisa una vez al 80 % y al 100 %; agotado, solo sigue con modelos sin coste', async () => {
    const { j, notices, provider } = await setup([text('no debería')]);
    j.ai.budget.updateSettings({ monthlyLimitUsd: 1, model: 'claude-opus-5-5' });
    const rec = (usd: number) => j.ai.budget.record({ conversationId: null, provider: 'x', model: 'y', usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, costUsd: usd });
    rec(0.85); rec(0.01);
    expect(notices.map((n) => n.title)).toEqual(['Presupuesto de IA al 80 %']);
    rec(0.2); rec(0.2);
    expect(notices.map((n) => n.title)).toEqual(['Presupuesto de IA al 80 %', 'Presupuesto de IA agotado']);
    let err = '';
    await j.ai.engine.run({ message: 'Hola' }, (e) => { if (e.type === 'error') err = e.message; });
    expect(err).toMatch(/Límite de gasto/);
    expect(provider.calls).toHaveLength(0);
  });
  it('agotado y con un modelo gratuito en la cadena, continúa con él', async () => {
    const free = new ScriptedProvider([text('Sigo gratis.')]);
    const { j, provider } = await setup([], { providerFactories: { google: () => Object.assign(free, { id: 'google' }) } });
    j.ai.setApiKey(USER, 'AIzaPRUEBA0000000000000000000000000000', 'google');
    j.ai.budget.updateSettings({ monthlyLimitUsd: 1 });
    j.ai.budget.record({ conversationId: null, provider: 'x', model: 'y', usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, costUsd: 2 });
    let out = '';
    await j.ai.engine.run({ message: 'Hola' }, (e) => { if (e.type === 'text') out += e.delta; });
    expect(out).toBe('Sigo gratis.');
    expect(provider.calls).toHaveLength(0);
  });
});

describe('Autoevaluación y recuperación', () => {
  it('cada tarea terminada se evalúa con lo que pasó, sin otra llamada', async () => {
    const { j, provider } = await setup([plan([{ agent: 'analista', title: 'Mirar', instructions: 'Mira' }]), text('Me falta el dato del precio.'), text('Final.')]);
    const t = await j.tasks.waitFor(j.tasks.start('Analiza algo').id);
    expect(provider.calls).toHaveLength(3);
    const by = Object.fromEntries(t.evaluation!.checks.map((c) => [c.id, c.ok]));
    expect(by).toEqual({ understood: true, agents: true, missing: false, contradictions: null, goals: true, verifiable: null, budget: true, permissions: true });
    expect(t.evaluation!.score).toBe(83);
  });

  it('un corte pasajero se reintenta si se ha activado; por defecto solo avisa', async () => {
    const down = () => { throw new ProviderError('Sin conexión con el proveedor', 'network'); };
    const { j, notices } = await setup([down, down, plan([{ agent: 'analista', title: 'Mirar', instructions: 'Mira' }]), text('Visto.'), text('Final.')]);
    j.ai.budget.updateSettings({ model: 'claude-opus-5-5' });
    j.recovery.delayMs = 5;
    j.tasks.retryMs = 1; // la llamada se repite una vez antes de dar la tarea por fallida
    const t = await j.tasks.waitFor(j.tasks.start('Analiza algo').id);
    expect(t.status).toBe('failed');
    await vi.waitFor(() => expect(notices.at(-1)).toMatchObject({ source: 'recovery' }));
    expect(j.recovery.list()).toMatchObject([{ id: t.id, attempts: 0, transient: true }]);
    j.recovery.setAuto(USER, true);
    j.bus.emit('task.updated', { taskId: t.id, status: 'failed' });
    await vi.waitFor(() => expect(j.tasks.get(t.id)!.status).toBe('done'), 3000);
    expect(j.recovery.attempts(t.id)).toBe(1);
  });
});

describe('Planes y cuentas', () => {
  it('en emergencia tampoco se crean planes ni recuerdos', async () => {
    const { j } = await setup();
    await j.emergency(USER, true);
    for (const [t, a] of [['plans.create', { title: 'No', steps: [{ title: 'a' }] }], ['brain.propose', { module: 'goal', title: 'No', content: 'x' }], ['finance.record', { kind: 'expense', amount: 1, concept: 'No' }]] as const) {
      expect(await j.tools.invoke(USER, t, a)).toMatchObject({ status: 'denied' });
    }
    expect(await j.tools.invoke(USER, 'plans.list', {})).toMatchObject({ status: 'ok' });
  });
  it('las dependencias se respetan y el progreso sale de lo hecho', async () => {
    const { j } = await setup();
    const p = j.plans.create(USER, { title: 'Lanzar', steps: [{ title: 'A' }, { title: 'B', dependsOn: [1] }] });
    expect(p.steps[1]!.blocked).toBe(true);
    expect(() => j.plans.setStep(USER, p.id, 2, 'done')).toThrow(/Antes hay que terminar: A/);
    expect(j.plans.setStep(USER, p.id, 1, 'done').progress).toBe(0.5);
    expect(j.plans.setStep(USER, p.id, 2, 'done').status).toBe('done');
    expect(() => j.plans.create(USER, { title: 'x', steps: [{ title: 'A', dependsOn: [2] }] })).toThrow(/anteriores/);
  });
  it('suma ingresos, gastos, fijos y presupuestos; no hay ninguna herramienta que pague', async () => {
    const { j } = await setup();
    j.ledger.add(USER, { kind: 'income', amount: 100.1, concept: 'A' });
    j.ledger.add(USER, { kind: 'expense', amount: 12, concept: 'Dominio', category: 'web', recurring: 'yearly' });
    j.ledger.setBudget(USER, 'web', 20);
    expect(j.ledger.summary()).toMatchObject({ income: 100.1, expense: 12, balance: 88.1, recurringMonthly: 1, byCategory: [{ category: 'web', amount: 12, budget: 20 }] });
    expect(j.tools.all().filter((t) => /pay|pagar|transfer/.test(t.name))).toEqual([]);
  });
});

describe('Vigilancia de aplicaciones', () => {
  it('avisa al segundo fallo, no al primero, y al recuperarse', async () => {
    let status = 200;
    const { j, notices } = await setup([], { fetch: (async () => new Response('', { status })) as typeof fetch });
    const t = j.watch.add(USER, { name: 'Web de prueba', url: 'https://prueba.example' });
    const mine = () => j.watch.list().find((x) => x.id === t.id)!;
    expect(mine().up).toBeNull();
    await j.watch.checkAll();
    expect(mine()).toMatchObject({ up: true, uptime: 1 });
    const own = () => notices.filter((n) => n.title.startsWith('Web de prueba')).map((n) => n.title);
    status = 500;
    await j.watch.checkAll();
    expect(own()).toEqual([]);
    await j.watch.checkAll();
    expect(own()).toEqual(['Web de prueba no funciona']);
    status = 200;
    await j.watch.checkAll();
    expect(own()).toEqual(['Web de prueba no funciona', 'Web de prueba vuelve a funcionar']);
    expect(mine().uptime).toBe(0.5);
    expect(() => j.watch.add({ kind: 'agent', id: 'monitor' }, { name: 'x', url: 'https://x.example' })).toThrow(/usuario/);
  });
});

describe('Informes y rutinas', () => {
  it('las cinco salen de datos reales y dicen lo que no está conectado', async () => {
    const { j, provider, notices } = await setup([], { fetch: (async () => new Response('', { status: 200 })) as typeof fetch });
    j.brain.save(USER, { module: 'project', title: 'Bar Prueba', entity: 'Bar Prueba', subcategory: 'en desarrollo', content: 'x' });
    const morning = await j.routines.build('buenos_dias', USER, { calendar: true, email: true });
    expect(morning).toMatch(/Calendario sin conectar[\s\S]*Bar Prueba/);
    for (const r of ['pf_digital', 'noche', 'mantenimiento', 'semanal'] as const) expect((await j.routines.build(r, USER)).length).toBeGreaterThan(40);
    const sent = await j.tools.invoke(USER, 'routines.run', { routine: 'semanal', send: true });
    expect(sent.status).toBe('ok');
    expect(notices.at(-1)).toMatchObject({ title: 'Informe semanal', source: 'report' });
    expect(provider.calls).toHaveLength(0);
  });
  it('una rutina programada se ejecuta y entrega el informe', async () => {
    const { j, notices } = await setup();
    const a = j.automations.create(USER, { name: 'Noche', trigger: { type: 'daily', time: '22:00' }, action: { mode: 'steps', steps: [{ tool: 'routines.run', args: { routine: 'noche', send: true } }] } } as never);
    j.automations.setEnabled(USER, a.id, true);
    j.automations.runNow(USER, a.id);
    await vi.waitFor(() => expect(notices.some((n) => n.title === 'Noche' && n.source === 'report')).toBe(true));
  });
});

describe('Avisos agrupados', () => {
  it('lo poco importante espera al resumen; lo urgente, no', async () => {
    const { j, notices } = await setup();
    j.notify.set(USER, { digest: 'hourly' });
    expect([j.digest.holds('automation:x'), j.digest.holds('watch'), j.digest.holds('security'), j.digest.holds('budget')]).toEqual([true, false, false, false]);
    j.bus.emit('notification', { title: 'Hecho', body: '', source: 'automation:x' });
    j.bus.emit('notification', { title: 'Hecho', body: '', source: 'automation:y' });
    j.digest.tick();
    expect(notices.some((n) => n.source === 'digest')).toBe(false);
    j.digest.tick(Date.now() + 3600_000);
    expect(notices.at(-1)).toMatchObject({ source: 'digest', title: '2 avisos agrupados', body: '• Hecho (2)' });
  });
});

describe('Visión', () => {
  const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(60)]).toString('base64');
  it('manda la imagen a un modelo de pago, apunta el gasto y sugiere agente; nunca al gratuito', async () => {
    const { j, provider } = await setup([text('Un botón rojo con «Error 500».\nAgente: programador')]);
    const r = await j.vision.analyze(USER, { data: PNG, mediaType: 'image/png', question: '¿Qué falla?' });
    expect(r).toMatchObject({ text: 'Un botón rojo con «Error 500».', suggestedAgent: 'programador' });
    expect(provider.calls[0]!.messages[0]!.content[0]).toMatchObject({ type: 'image', mediaType: 'image/png' });
    expect(j.ai.budget.monthSpend()).toBeGreaterThan(0);
    await expect(j.vision.analyze(USER, { data: Buffer.from('hola, no soy una imagen').toString('base64'), mediaType: 'image/png', question: '' })).rejects.toThrow(/no es una imagen/);
    j.ai.deleteApiKey(USER);
    j.ai.setApiKey(USER, 'AIzaPRUEBA0000000000000000000000000000', 'google');
    await expect(j.vision.analyze(USER, { data: PNG, mediaType: 'image/png', question: '' })).rejects.toThrow(/Gemini gratuito/);
  });
});

describe('Constructor: ensayo aislado', () => {
  it('copia sin claves, enseña diferencias, prueba con confirmación y aplica solo si se aprueba', async () => {
    const { j } = await setup([toolCall('x', 'x.y')], { platform: nodePlatform });
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, 'a.txt'), 'uno\ndos\ntres');
    fs.writeFileSync(path.join(dir, '.env'), 'CLAVE=prueba');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "console.log(process.cwd())"' } }));
    const cfg = j.control.get();
    j.control.set(USER, { ...cfg, folders: [{ id: 'proy', label: 'Proyecto', path: dir, access: 'readwrite' }] });
    const c = await j.tools.invoke(USER, 'builder.copy', { path: dir });
    if (c.status !== 'ok') throw new Error(JSON.stringify(c));
    const ws = (c.output as { workspace: string }).workspace;
    expect(fs.readdirSync(ws).sort()).toEqual(['a.txt', 'package.json']);
    fs.writeFileSync(path.join(ws, 'a.txt'), 'uno\nDOS\ntres');
    fs.writeFileSync(path.join(ws, 'b.txt'), 'nuevo');
    const d = await j.tools.invoke(USER, 'builder.diff', { workspace: ws });
    expect(d).toMatchObject({ status: 'ok', output: { changed: ['a.txt'], added: ['b.txt'], removed: [] } });
    expect(JSON.stringify(d)).toContain('-dos');
    const t = await j.tools.invoke(USER, 'builder.test', { workspace: ws, script: 'test' });
    expect(t.status).toBe('pending_approval');
    if (t.status === 'pending_approval') expect(await j.tools.resolveApproval(USER, t.approvalId, 'approved')).toMatchObject({ status: 'ok', output: { exitCode: 0 } });
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')).toContain('dos');
    const a = await j.tools.invoke(USER, 'builder.apply', { workspace: ws });
    expect(a.status).toBe('pending_approval');
    if (a.status === 'pending_approval') await j.tools.resolveApproval(USER, a.approvalId, 'approved');
    expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')).toContain('DOS');
    expect((await j.tools.invoke(USER, 'builder.diff', { workspace: dir })).status).toBe('error');
  });
});
