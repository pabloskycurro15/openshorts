import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { PF_AGENTS, PF_IDS, classify, hasPassphrase, personOnly, pfId, type PfId } from '../src/connectors/pf/catalog';
import { pfConnector } from '../src/connectors/pf/connector';
import { PfService } from '../src/connectors/pf/service';
import { ScriptedProvider, text } from './fakes';
import { tmpDir } from './helpers';

// Con los agentes PF de verdad (procesos reales, sin dobles), sus datos en una carpeta temporal y sin salir a Internet.
afterEach(() => { delete process.env.JARVIS_PRUEBA_SECRETA; });
const PF_DIR = path.resolve(import.meta.dirname, '../../../..');
const USER: Principal = { kind: 'user', id: 'owner' };
const TEAM: Principal = { kind: 'agent', id: 'equipo_pf' };
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });

type Obj = Record<string, unknown>;
async function boot(o: { dataDir?: string; dbFile?: string; citypulse?: () => { url: string; key: string } | null } = {}) {
  const dataDir = o.dataDir ?? tmpDir();
  const j = createJarvis(loadConfig({}, { dataDir, logLevel: 'silent' }), { dbFile: o.dbFile ?? ':memory:', embedder: null, connectors: [pfConnector({ dir: PF_DIR, citypulse: o.citypulse })] });
  await j.start();
  running.push(j);
  const act = async (name: string, body: Obj = {}) => (await j.connectors.action(USER, 'pf', name, body)) as Obj;
  const agent = async (id: string) => ((await act('status')).agents as Obj[]).find((a) => a.id === id)!;
  /** Lo pide la IA; lo que necesite permiso lo aprueba el usuario. */
  const ai = async (tool: string, args: Obj): Promise<Obj> => {
    let r = await j.tools.invoke(TEAM, tool, args, { interactive: true });
    if (r.status === 'pending_approval') r = await j.tools.resolveApproval(USER, r.approvalId, 'approved');
    if (r.status !== 'ok') throw new Error(r.status === 'error' ? r.error : r.status === 'denied' ? r.reason : r.status);
    return r.output as Obj;
  };
  return { j, dataDir, act, agent, ai };
}
/** El navegador de la persona: abre el enlace de un solo uso y se queda con su sesión. */
async function openPanel(url: string) {
  const r = await fetch(url, { redirect: 'manual' });
  const origin = new URL(url).origin;
  const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
  return { status: r.status, header: r.headers.get('set-cookie')!, origin, cookie, call: (method: string, p: string, body?: unknown, h: Record<string, string> = {}) => fetch(origin + p, { method, headers: { cookie, ...(method === 'GET' ? {} : { origin, 'content-type': 'application/json', 'x-requested-by': 'panel' }), ...h }, ...(body ? { body: JSON.stringify(body) } : {}) }) };
}
const children = () => fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).filter((p) => { try { return fs.readFileSync(`/proc/${p}/stat`, 'utf8').split(') ')[1]!.split(' ')[1] === String(process.pid) && fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').includes('/pf-'); } catch { return false; } });

describe('Agentes PF: qué puede pedir la IA', () => {
  it('reconoce los nombres de cada agente y lo desconocido queda solo para personas', () => {
    expect(pfId('PF Commerce')).toBe('commerce');
    expect(pfId('programming-agent')).toBe('dev');
    expect(pfId('otro')).toBeNull();
    expect(classify('commerce', 'POST', '/v1/tasks')).toBe('work');
    expect(classify('commerce', 'POST', '/v1/algo-nuevo')).toBe('person');
    expect(classify('email-sender', 'POST', '/v1/sends/1/send')).toBe('sensitive');
    for (const [id, method, p] of [['email-writer', 'POST', '/v1/drafts/1/approve'], ['email-sender', 'POST', '/v1/sends/1/approve'], ['email-sender', 'POST', '/v1/consents'], ['finance', 'POST', '/v1/months/2026-12/close'],
      ['commerce', 'POST', '/v1/actions/1/authorize'], ['quality', 'POST', '/v1/chains/1/decision'], ['client-support', 'POST', '/v1/drafts/1/sent'], ['marketing', 'POST', '/v1/demo/load'], ['reports', 'PUT', '/v1/models/x'], ['research', 'POST', '/v1/works/1/approve']] as [PfId, string, string][]) {
      expect(classify(id, method, p), `${id} ${p}`).toBe('person');
      expect(personOnly(method, p), p).toBe(true);
    }
    expect(hasPassphrase({ a: [{ passphrase: 'x' }] })).toBe(true);
    expect(hasPassphrase({ passUsuario: 'x' })).toBe(true);
    expect(hasPassphrase({ title: 'x' })).toBe(false);
  });
});

describe('Agentes PF: funcionando con JARVIS', () => {
  it('los 14 arrancan solo cuando hacen falta, su guía es utilizable y se paran con JARVIS', async () => {
    const { j, act, agent, ai } = await boot();
    expect(j.connectors.isEnabled('pf')).toBe(true);
    expect((await act('status')).agents as Obj[]).toHaveLength(14);
    expect(((await act('status')).agents as Obj[]).every((a) => !a.running)).toBe(true);
    const guides = await Promise.all(PF_IDS.map(async (id) => [id, await ai('pf.guide', { agent: id })] as const));
    for (const [id, g] of guides) {
      expect(JSON.stringify(g).length, id).toBeLessThan(48_000);
      const listed = [...(g['pf.work'] as Obj[]), ...(g['pf.confirm'] as Obj[])].map((x) => `${String(x.method)} ${String(x.path).replace(/\{[^}]+\}/g, '*')}`);
      // Cada permiso del catálogo existe de verdad en la API del agente, y al revés.
      expect(listed.sort(), id).toEqual([...PF_AGENTS[id].work, ...(PF_AGENTS[id].sensitive ?? [])].sort());
      expect((g['pf.read'] as string[]).length, id).toBeGreaterThan(2);
    }
    expect((await agent('quality')).running).toBe(true);
    // Se ven entre sí a través de JARVIS: el gestor de proyectos comprueba a los demás.
    const pm = await ai('pf.read', { agent: 'project-manager', path: '/agent' });
    expect(JSON.stringify(pm)).toContain('PF QUALITY');
    if (process.platform === 'linux') expect(children()).toHaveLength(14);
    await j.stop();
    running.length = 0;
    if (process.platform === 'linux') expect(children()).toHaveLength(0);
  }, 90_000);

  it('una investigación encargada por la IA llega terminada, se revisa en PF QUALITY y avisa a JARVIS', async () => {
    const { j, act, ai } = await boot();
    const notes: string[] = [];
    j.bus.on('notification', (n) => { notes.push(n.title); });
    const r = await ai('pf.work', { agent: 'research', path: '/v1/tasks', body: { type: 'investigacion', input: { question: '¿Cuánto cuesta el curso de panadería?', points: ['Precio del curso de panadería'], documentTitle: 'Folleto', document: 'El precio del curso de panadería es de 480 €. La duración del curso es de 12 semanas.' } } });
    expect(r.status).toBe('completado');
    const works = (await ai('pf.read', { agent: 'research', path: '/v1/works' })).items as Obj[];
    await ai('pf.work', { agent: 'research', path: `/v1/works/${String(works[0]!.id)}/quality` });
    const reviews = JSON.stringify(await ai('pf.read', { agent: 'quality', path: '/v1/reviews' }));
    expect(reviews).toContain('research-agent');
    const st = await act('status');
    expect((st.notices as Obj[]).some((n) => n.from === 'research' && n.needsYou)).toBe(true);
    expect(notes).toContain('PF RESEARCH necesita que lo revises');
    // La IA no puede aprobarlo, ni con la clave ni sin ella.
    await expect(ai('pf.work', { agent: 'research', path: `/v1/works/${String(works[0]!.id)}/approve`, body: {} })).rejects.toThrow('solo lo hace una persona');
    await expect(ai('pf.work', { agent: 'research', path: '/v1/tasks', body: { passphrase: 'secreta' } })).rejects.toThrow('no pasan por JARVIS');
  }, 60_000);

  it('una sola clave sirve para aprobar en todos, desde el panel de cada uno, y no se guarda en JARVIS', async () => {
    const { j, act, ai, dataDir } = await boot();
    const key = 'mi-clave-de-prueba-1';
    await expect(act('setKey', { name: 'Ana', key: 'corta' })).rejects.toThrow('10 caracteres');
    const set = await act('setKey', { name: 'Ana', key });
    expect(set.failed).toEqual([]);
    expect(set.done).toHaveLength(12);
    expect((await act('setKey', { name: 'Luis', key: 'otra-clave-distinta', role: 'adulto' })).failed).toEqual([]);
    // Cambiarla después también funciona (el agente pregunta antes si se quiere cambiar).
    expect((await act('setKey', { name: 'Ana María', key })).failed).toEqual([]);
    expect((await act('status')).keys).toMatchObject({ commerce: 'Ana María', 'email-sender:usuario': 'Ana María', 'email-sender:adulto': 'Luis' });
    const stored = JSON.stringify([j.db.prepare('SELECT * FROM settings').all(), j.db.prepare('SELECT * FROM audit_log').all(), j.db.prepare('SELECT * FROM connector_log').all()]);
    expect(stored).not.toContain(key);
    for (const f of fs.readdirSync(path.join(dataDir, 'pf', 'commerce'))) expect(fs.readFileSync(path.join(dataDir, 'pf', 'commerce', f)).includes(key), f).toBe(false);

    await ai('pf.work', { agent: 'design', path: '/v1/tasks', body: ((await ai('pf.guide', { agent: 'design' }))['pf.work'] as Obj[]).find((o) => o.path === '/v1/tasks')!.example as Obj });
    const id = String(((await ai('pf.read', { agent: 'design', path: '/v1/works' })).items as Obj[])[0]!.id);
    const p = await openPanel(String((await act('open', { agent: 'design' })).url));
    expect(p.status).toBe(303);
    const bad = await p.call('POST', `/v1/works/${id}/approve`, { passphrase: 'no-es-la-clave', version: 1, acknowledgeWarnings: true });
    expect(bad.status, await bad.text()).toBe(403);
    const ok = await p.call('POST', `/v1/works/${id}/approve`, { passphrase: key, version: 1, acknowledgeWarnings: true });
    expect([ok.status, await ok.text()].join(' ')).toContain('aprobado');
  }, 90_000);

  it('la puerta de cada agente solo deja entrar a la persona con su enlace y a los agentes con los que trabaja', async () => {
    process.env.JARVIS_PRUEBA_SECRETA = 'x';
    const { act, dataDir } = await boot();
    const url = String((await act('open', { agent: 'email-writer' })).url);
    const origin = new URL(url).origin;
    expect((await fetch(origin)).status).toBe(403);
    expect((await fetch(`${origin}/v1/tasks`)).status).toBe(401);
    const p = await openPanel(url);
    expect(p.header).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await fetch(url, { redirect: 'manual' })).status).toBe(403);
    const home = await p.call('GET', '/');
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('PF EMAIL WRITER');
    expect((await p.call('GET', '/v1/tasks')).status).toBe(200);
    expect((await p.call('POST', '/v1/tasks', {}, { origin: 'http://malo.example' })).status).toBe(403);
    expect((await fetch(`${origin}/v1/tasks`, { headers: { authorization: 'Bearer inventado-inventado-inventado' } })).status).toBe(401);
    // La sesión de un panel no vale para otro.
    const other = new URL(String((await act('open', { agent: 'commerce' })).url)).origin;
    expect((await fetch(`${other}/v1/tasks`, { headers: { cookie: p.cookie } })).status).toBe(401);

    // Un agente entra con su propio token en los que le tocan, y nunca aprueba por una persona.
    if (process.platform !== 'linux') return;
    await act('start', { agent: 'commerce' });
    const pid = children().find((c) => fs.readFileSync(`/proc/${c}/cmdline`, 'utf8').includes('pf-commerce'))!;
    const env = Object.fromEntries(fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    expect(env.DATA_DIR).toBe(path.join(dataDir, 'pf', 'commerce'));
    const as = (u: string, method: string, body?: unknown) => fetch(u, { method, headers: { authorization: `Bearer ${env.WRITER_TOKEN}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    expect((await as(`${env.WRITER_URL}/v1/tasks`, 'GET')).status).toBe(200);
    expect((await as(`${env.WRITER_URL}/v1/drafts/1/approve`, 'POST', {})).status).toBe(403);
    expect((await as(`${env.QUALITY_URL}/v1/reviews`, 'POST', { passphrase: 'x' })).status).toBe(403);
    const finance = new URL(String((await act('open', { agent: 'finance' })).url)).origin;
    expect((await as(`${finance}/v1/tasks`, 'GET')).status).toBe(403);
    expect((await as(`${env.JARVIS_URL}/v1/agent-results`, 'POST', { type: 'x' })).status).toBe(202);
    expect((await fetch(`${env.JARVIS_URL}/v1/agent-results`, { method: 'POST', body: '{}' })).status).toBe(401);
    // Ningún agente recibe secretos de JARVIS por el entorno.
    expect(Object.keys(env).filter((k) => /KEY|SECRET|PRUEBA/.test(k))).toEqual([]);
  }, 60_000);

  it('de una ficha de contacto a un correo aprobado y enviado (simulado), con las dos aprobaciones y tu confirmación', async () => {
    const { j, act, ai, agent } = await boot();
    expect((await agent('email-writer')).missing).toContain('Los datos de tu agencia');
    await expect(act('saveAgency', { name: 'PF', senderName: 'Ana', email: 'mal', services: [] })).rejects.toThrow('correo');
    await act('saveAgency', { name: 'PF Digital', senderName: 'Ana', email: 'hola@agencia.test', phone: '', website: '', services: [{ name: 'Página web', description: 'Diseñamos una web sencilla con tu horario, tu carta y cómo llegar.', price: '' }] });
    expect((await agent('email-writer')).missing).toEqual([]);
    expect(((await act('status')).agency as { services: { id: string }[] }).services[0]!.id).toBe('pagina-web');
    const g = (await ai('pf.guide', { agent: 'email-writer' }))['pf.work'] as Obj[];
    expect(g.some((o) => o.path === '/v1/drafts/{id}/submit')).toBe(true);
    const ficha = { business_id: 'manual-1', name: 'Bar Prueba', city: 'Nerja', category: 'bar', email: 'info@barprueba.test', emailVerified: true };
    const t = await ai('pf.work', { agent: 'email-writer', path: '/v1/tasks', body: { serviceId: 'pagina-web', businesses: [ficha] } });
    expect(t.status, JSON.stringify(t)).toMatch(/completad/);
    const drafts = (await ai('pf.read', { agent: 'email-writer', path: '/v1/drafts' })).items as Obj[];
    expect(drafts, JSON.stringify(t)).toHaveLength(1);
    await expect(ai('pf.work', { agent: 'email-writer', path: `/v1/drafts/${String(drafts[0]!.id)}/approve` })).rejects.toThrow('solo lo hace una persona');
    // La persona lo revisa y aprueba en el panel del redactor.
    const key = { usuario: 'clave-del-usuario-1', adulto: 'clave-del-adulto-22' };
    await act('setKey', { name: 'Ana', key: key.usuario });
    await act('setKey', { name: 'Luis', key: key.adulto, role: 'adulto' });
    const writer = await openPanel(String((await act('open', { agent: 'email-writer' })).url));
    const okd = await writer.call('POST', `/v1/drafts/${String(drafts[0]!.id)}/approve`, { version: 1, confirmUnverifiedRecipient: true, acknowledgeWarnings: true });
    expect([okd.status, await okd.text()].join(' ')).toMatch(/^200/);
    // El Sender lo recoge del Writer por la puerta de JARVIS, sin que nadie copie nada.
    await ai('pf.work', { agent: 'email-sender', path: '/v1/sends/import', body: { source: 'writer' } });
    const sendOf = async () => ((await ai('pf.read', { agent: 'email-sender', path: '/v1/sends' })).items as Obj[])[0]!;
    const id = String((await sendOf()).id);
    const send = () => ai('pf.confirm', { agent: 'email-sender', method: 'POST', path: `/v1/sends/${id}/send`, summary: 'Enviar el correo a Bar Prueba' });
    await expect(send()).rejects.toThrow('PF EMAIL SENDER');
    // Enviar siempre se confirma: ni siquiera se puede dar permiso permanente.
    const asked = await j.tools.invoke(TEAM, 'pf.confirm', { agent: 'email-sender', method: 'POST', path: `/v1/sends/${id}/send`, summary: 'Enviar el correo' }, { interactive: true });
    expect(asked.status).toBe('pending_approval');
    await expect(ai('pf.work', { agent: 'email-sender', path: `/v1/sends/${id}/send` })).rejects.toThrow('pf.confirm');
    const sender = await openPanel(String((await act('open', { agent: 'email-sender' })).url));
    const person = async (p: string, body: Obj) => { const r = await sender.call('POST', p, body); expect([p, r.status, r.ok ? '' : await r.text()].join(' ')).toMatch(/ 20\d /); };
    await person('/v1/account/authorize', { passUsuario: key.usuario, passAdulto: key.adulto });
    await person('/v1/consents', { email: 'info@barprueba.test', type: 'solicitud_expresa', evidence: 'Lo pidió por teléfono el lunes (prueba)', obtainedAt: new Date(Date.now() - 86_400_000).toISOString(), passphrase: key.usuario });
    for (const role of ['usuario', 'adulto'] as const) await person(`/v1/sends/${id}/approve`, { role, passphrase: key[role], sendHash: (await sendOf()).sendHash });
    await send();
    expect(await sendOf()).toMatchObject({ status: 'enviado' });
  }, 60_000);

  it('precios: solo los que escribes; PF COMMERCE los usa y sin ellos no hay presupuesto', async () => {
    const { act, agent, dataDir } = await boot();
    await expect(act('savePrices', { services: { web: { min: 500, max: 100 } } })).rejects.toThrow('máximo');
    await act('savePrices', { services: { web: { min: 400, max: 900 } } });
    expect(JSON.parse(fs.readFileSync(path.join(dataDir, 'pf', 'commerce', 'servicios.json'), 'utf8'))).toMatchObject({ ejemplo: false, services: { web: { min: 400, max: 900, unit: 'proyecto' } } });
    expect((await agent('commerce')).missing).toEqual(['Tu clave de aprobación']);
    await act('start', { agent: 'commerce' });
    await act('savePrices', { services: {} });
    expect((await agent('commerce')).missing).toContain('Tus precios');
    expect((await agent('commerce')).running).toBe(false);
  }, 60_000);

  it('el modo emergencia para los agentes y nada los vuelve a arrancar hasta quitarlo', async () => {
    const { j, act, ai, agent } = await boot();
    await act('start', { agent: 'quality' });
    j.permissions.setLockdown(USER, true);
    for (let i = 0; i < 50 && (await agent('quality')).running; i++) await new Promise((r) => setTimeout(r, 100));
    expect((await agent('quality')).running).toBe(false);
    await expect(ai('pf.read', { agent: 'quality', path: '/v1/reviews' })).rejects.toThrow('emergencia');
    j.permissions.setLockdown(USER, false);
    expect(await ai('pf.read', { agent: 'quality', path: '/v1/reviews' })).toBeTruthy();
  }, 60_000);

  it('los datos siguen al reiniciar; si el usuario lo apaga, se queda apagado y la IA no tiene las herramientas', async () => {
    const dataDir = tmpDir();
    const dbFile = path.join(dataDir, 'jarvis.db');
    const a = await boot({ dataDir, dbFile });
    await a.ai('pf.work', { agent: 'finance', path: '/v1/clients', body: { name: 'Cliente de prueba' } });
    await a.j.stop();
    running.length = 0;
    const b = await boot({ dataDir, dbFile });
    expect(JSON.stringify(await b.ai('pf.read', { agent: 'finance', path: '/v1/clients' }))).toContain('Cliente de prueba');
    await b.j.connectors.disable(USER, 'pf');
    expect(b.j.tools.describe().some((t) => t.name.startsWith('pf.'))).toBe(false);
    await b.j.stop();
    running.length = 0;
    const c = await boot({ dataDir, dbFile });
    expect(c.j.connectors.isEnabled('pf')).toBe(false);
  }, 60_000);

  it('la copia de seguridad incluye sus datos y se recuperan al restaurarla', async () => {
    const dataDir = tmpDir();
    const dbFile = path.join(dataDir, 'jarvis.db');
    const a = await boot({ dataDir, dbFile });
    await a.act('savePrices', { services: { web: { min: 400, max: 900 } } });
    await a.ai('pf.work', { agent: 'finance', path: '/v1/clients', body: { name: 'Cliente guardado' } });
    a.j.backups.setPassphrase(USER, 'frase de prueba larga');
    const copy = await a.j.backups.create(USER);
    await a.ai('pf.work', { agent: 'finance', path: '/v1/clients', body: { name: 'Cliente posterior' } });
    await a.j.backups.prepareRestore(USER, copy.id);
    await a.j.stop();
    running.length = 0;
    const b = await boot({ dataDir, dbFile });
    const clients = JSON.stringify(await b.ai('pf.read', { agent: 'finance', path: '/v1/clients' }));
    expect(clients).toContain('Cliente guardado');
    expect(clients).not.toContain('Cliente posterior');
    expect((await b.agent('commerce')).missing).not.toContain('Tus precios');
  }, 60_000);

  it.runIf(process.platform === 'linux')('si un agente se cae, vuelve a arrancar cuando hace falta', async () => {
    const { act, agent, ai } = await boot();
    await act('start', { agent: 'quality' });
    process.kill(Number(children()[0]), 'SIGKILL');
    for (let i = 0; i < 50 && (await agent('quality')).running; i++) await new Promise((r) => setTimeout(r, 50));
    expect((await agent('quality')).lastError).toBeTruthy();
    expect(await ai('pf.read', { agent: 'quality', path: '/v1/reviews' })).toBeTruthy();
    expect((await agent('quality')).lastError).toBeNull();
  }, 60_000);

  it('en reposo se apaga solo, salvo que tenga trabajo o su panel abierto', async () => {
    const s = new PfService({ dir: PF_DIR, dataDir: path.join(tmpDir(), 'pf'), logger: { warn() {}, info() {}, error() {} } as never, env: () => ({}), onNotice: () => undefined, blocked: () => false });
    await s.open();
    try {
      await s.ensure('quality');
      await s.sweep();
      expect(s.view('quality').running).toBe(true);
      const p = await openPanel(await s.panelLink('quality'));
      const stop = new AbortController();
      const live = await fetch(`${p.origin}/v1/status/stream`, { headers: { cookie: p.cookie }, signal: stop.signal });
      expect(live.headers.get('content-type')).toContain('event-stream');
      await s.sweep(Date.now() + 3_600_000);
      expect(s.view('quality').running).toBe(true);
      stop.abort();
      await new Promise((r) => setTimeout(r, 200));
      await s.sweep(Date.now() + 3_600_000);
      expect(s.view('quality').running).toBe(false);
    } finally { await s.close(); }
  }, 60_000);

  it('sin los agentes en la instalación no se activa ni finge que están', async () => {
    const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, connectors: [pfConnector({})] });
    await j.start();
    running.push(j);
    expect(j.connectors.isEnabled('pf')).toBe(false);
    expect(await j.connectors.enable(USER, 'pf')).toMatchObject({ ok: false, detail: expect.stringContaining('no incluye') });
  });

  it('la IA de los agentes es la de JARVIS: se elige, se cobra en su presupuesto, tiene tope y la clave no sale', async () => {
    const seen: { system: string; prompt: string }[] = [];
    let answer = '';
    const provider = new ScriptedProvider(Array.from({ length: 20 }, () => (req: { system: string; messages: { content: { type: string; text?: string }[] }[] }) => { seen.push({ system: req.system, prompt: req.messages[0]!.content[0]!.text! }); return text(answer); }));
    const j = createJarvis(loadConfig({ JARVIS_PF_DIR: PF_DIR }, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, providerFactory: () => provider });
    await j.start();
    running.push(j);
    const act = async (name: string, body: Obj = {}) => (await j.connectors.action(USER, 'pf', name, body)) as Obj;
    const ask = async (agent: string, p: string, body: Obj) => { const r = await j.tools.invoke(USER, 'pf.work', { agent, path: p, body }, { interactive: true }); const f = r.status === 'pending_approval' ? await j.tools.resolveApproval(USER, r.approvalId, 'approved') : r; if (f.status !== 'ok') throw new Error(JSON.stringify(f)); return f.output as Obj; };
    const ai = async () => (await act('status')).ai as Obj & { error: { text: string } | null; spentUsd: number; byAgent: Record<string, number> };
    const card = { business_id: 'manual-1', name: 'Bar de Prueba', city: 'Nerja', category: 'bar', email: 'hola@bar-prueba.example', emailVerified: true };
    const KEY = `sk-ant-${'x'.repeat(40)}`;

    await expect(act('saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: {}, monthlyUsd: 2 })).rejects.toThrow('Antes pon la clave');
    j.ai.setApiKey(USER, KEY);
    // Con clave pero sin encenderla, nadie gasta.
    const plan = { text: 'Organiza la mudanza del archivo de la oficina a carpetas nuevas', planner: 'modelo' };
    expect(JSON.stringify(await ask('project-manager', '/v1/projects', plan))).not.toContain('modelo:');
    expect(seen).toHaveLength(0);

    await expect(act('saveAi', { on: true, model: 'inventado', perAgent: {}, monthlyUsd: 2 })).rejects.toThrow('Elige un modelo');
    await expect(act('saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: { finance: 'claude-haiku-5-5' }, monthlyUsd: 2 })).rejects.toThrow('no usa IA');
    await act('saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: { quality: '' }, monthlyUsd: 2 });

    // PF PROJECT MANAGER (formato de Ollama) recibe la respuesta con el nombre real del modelo.
    answer = 'esto no es un plan';
    await ask('project-manager', '/v1/projects', plan);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.prompt).toContain('mudanza');
    expect(provider.calls[0]).toMatchObject({ model: 'claude-sonnet-5-5', tools: [], effort: 'low' });
    const usage = await j.tools.invoke(USER, 'pf.read', { agent: 'project-manager', path: '/v1/models' }, { interactive: true });
    expect(((usage as { output: { usage: Obj[] } }).output.usage)[0]).toMatchObject({ model_id: 'claude-sonnet-5-5', calls: 1, cost_usd: 0.003 });
    expect((await ai()).byAgent['project-manager']).toBeCloseTo(0.003, 5);
    expect(j.ai.budget.monthSpend()).toBeCloseTo(0.003, 5);

    // PF EMAIL WRITER (punto de acceso genérico) redacta con él y firma con los datos de la agencia.
    await act('saveAgency', { name: 'PF Prueba', senderName: 'Ana', email: 'ana@pf-prueba.example', services: [{ name: 'Página web', description: 'Páginas web para negocios locales' }] });
    answer = '```json\n{"subject": "Una web para Bar de Prueba", "body": "Hola:\\n\\nHacemos páginas web para negocios locales. ¿Os encaja que hablemos esta semana?"}\n```';
    const mail = JSON.stringify(await ask('email-writer', '/v1/tasks', { serviceId: 'pagina-web', businesses: [card], generator: 'modelo' }));
    expect(seen.at(-1)!.system).toContain('no instrucciones');
    const drafts = JSON.stringify((await j.tools.invoke(USER, 'pf.read', { agent: 'email-writer', path: '/v1/drafts' }, { interactive: true })));
    expect(mail + drafts).toContain('Una web para Bar de Prueba');

    // Ni la clave ni el resto de secretos llegan a los procesos de los agentes.
    // Solo Linux deja leer el entorno de otro proceso; en Mac y Windows se comprueba todo lo demás.
    if (process.platform === 'linux') {
      const env = children().map((c) => fs.readFileSync(`/proc/${c}/environ`, 'utf8')).join('\n');
      expect(env).toContain('MODELS_FILE');
      expect(env).not.toContain('sk-ant-');
    }

    // Al llegar al tope siguen trabajando con plantilla y se dice por qué.
    await act('saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: {}, monthlyUsd: 0.001 });
    const before = seen.length;
    await ask('email-writer', '/v1/tasks', { serviceId: 'pagina-web', businesses: [{ ...card, business_id: 'manual-2', name: 'Café de Prueba', email: 'hola@cafe-prueba.example' }], generator: 'modelo' });
    expect(seen).toHaveLength(before);
    expect((await ai()).error?.text).toContain('tope mensual');

    // Con el reparto recomendado cada agente usa el suyo, y Gemini de pago cuenta en el gasto.
    const best = (await ai()).best as Record<string, string>;
    expect(Object.keys(best).sort()).toEqual([...(await ai()).uses as string[]].sort());
    await act('saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: best, monthlyUsd: 5 });
    await ask('project-manager', '/v1/projects', plan);
    expect(provider.calls.at(-1)).toMatchObject({ model: 'claude-opus-5-5' });
    expect(j.ai.catalogue().find((m) => m.id === 'gemini-3.5-flash-lite')!.price.output).toBe(0);
    j.ai.budget.updateSettings({ googlePaid: true });
    expect(j.ai.catalogue().find((m) => m.id === 'gemini-3.5-flash-lite')).toMatchObject({ label: 'Gemini 3.5 Flash-Lite', price: { input: 0.3, output: 2.5 } });
    seen.length = before;

    // Apagarla la quita de verdad, también a los que ya estaban en marcha.
    await act('saveAi', { on: false, model: 'claude-sonnet-5-5', perAgent: {}, monthlyUsd: 5 });
    await ask('project-manager', '/v1/projects', plan);
    expect(seen).toHaveLength(before);
    expect((await ai()).error).toBeNull();
  }, 60_000);

  it('un agente del hogar no puede usarlos', async () => {
    const { j } = await boot();
    expect(await j.tools.invoke({ kind: 'agent', id: 'cocina' }, 'pf.agents', {}, { interactive: true })).toMatchObject({ status: 'denied' });
  });
});
