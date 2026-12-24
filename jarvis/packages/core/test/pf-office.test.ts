import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { OfficeAgent, OfficeState } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { PF_IDS, type PfId } from '../src/connectors/pf/catalog';
import { pfConnector } from '../src/connectors/pf/connector';
import { PfLive, subject } from '../src/connectors/pf/live';
import { PfService } from '../src/connectors/pf/service';
import { PF_ORDERS, placeOrder } from '../src/connectors/pf/orders';
import { buildServer } from '../src/server/http';
import { tmpDir } from './helpers';

// La casa 3D con los agentes PF de verdad: lo que se enseña es lo que está pasando.
const PF_DIR = path.resolve(import.meta.dirname, '../../../..');
const TOKEN = 'z'.repeat(43);
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop().catch(() => undefined); });
async function boot() {
  const pfLive = new PfLive();
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, pfLive, connectors: [pfConnector({ dir: PF_DIR, live: pfLive })] });
  await j.start();
  running.push(j);
  const app = await buildServer(j, TOKEN);
  const headers = { authorization: `Bearer ${TOKEN}` };
  const office = async () => (await app.inject({ method: 'GET', url: '/api/office', headers })).json() as OfficeState;
  const order = async (agent: PfId, fields: Record<string, string>) => { const r = await app.inject({ method: 'POST', url: '/api/office/order', headers, payload: { agent, fields } }); return { code: r.statusCode, ...(r.json() as { ok?: boolean; error?: string; status?: string }) }; };
  const one = async (id: PfId): Promise<OfficeAgent> => (await office()).agents.find((a) => a.id === id)!;
  const quiet = async () => { for (let k = 0; k < 100; k++) { const o = await office(); if (o.agents.every((a) => !a.jobs.length && a.state !== 'starting')) return o; await new Promise((r) => setTimeout(r, 200)); } throw new Error('Sigue habiendo trabajo'); };
  return { j, app, office, order, one, quiet };
}
const CSV = 'fecha;servicio;importe\n2026-01-15;Web;1200,00\n2026-02-20;Mantenimiento;90,00\n2026-03-10;Web;1500,00';
const FIELDS: Partial<Record<PfId, Record<string, string>>> = {
  commerce: { category: 'peluquería', city: 'Villa Ejemplo', count: '5' },
  'project-manager': { title: 'Web de prueba', request: 'Crear una web con reservas para una peluquería ficticia en un mes' },
  quality: { title: 'Correo de prueba', workType: 'email', request: 'Un correo breve de saludo', result: 'Hola, te escribo para saludarte. Un saludo, Ana.' },
  research: { question: '¿Cuánto cuesta el curso?', document: 'El curso de panadería cuesta 480 € y dura 12 semanas.' },
  analysis: { question: '¿Qué servicio tiene más importe?', source: 'Ventas ficticias', csv: CSV },
  design: { name: 'Panadería Ficticia', sector: 'panadería', style: 'cercana' },
  dev: { name: 'Panadería Ficticia', city: 'Villa Ejemplo', headline: 'Pan de cada mañana', services: 'Pan\nBollería' },
  marketing: { name: 'Panadería Ficticia', sector: 'panadería', briefing: 'Queremos más visitas a la tienda desde Instagram durante el próximo mes' },
  'client-support': { name: 'Panadería Ficticia', subject: 'No entra en la web', message: 'Buenos días, la web da un error al entrar.' },
  finance: { kind: 'gasto:pagado', concept: 'Dominio de prueba', amount: '12,50' },
  reports: { type: 'semanal' },
};

describe('Casa 3D: actividad real de los agentes PF', () => {
  it('sin trabajo nadie aparece ocupado, y apagado el conector no hay casa que enseñar', async () => {
    const { j, office } = await boot();
    const o = await office();
    expect(o.on).toBe(true);
    expect(o.agents.map((a) => a.id)).toEqual([...PF_IDS, 'citypulse']);
    // CityPulse tiene sala aunque falte conectarlo, y lo dice: no aparece como disponible.
    expect(o.agents.at(-1)).toMatchObject({ state: 'unplugged', order: null, missing: ['Su dirección y su clave'] });
    expect(o.agents.slice(0, -1).every((a) => a.state === 'off' && !a.jobs.length && !a.last)).toBe(true);
    expect(o.events).toEqual([]);
    // Todos tienen un encargo sencillo menos el que envía correos: eso exige las dos aprobaciones.
    expect(o.agents.filter((a) => !a.order).map((a) => a.id)).toEqual(['email-sender', 'citypulse']);
    await j.connectors.disable({ kind: 'user', id: 'owner' }, 'pf');
    expect(await office()).toMatchObject({ on: false, agents: [] });
  }, 30_000);

  it('cada encargo dado desde una sala lo hace el agente de verdad y queda anotado', async () => {
    const { j, office, order, quiet } = await boot();
    const ids = Object.keys(FIELDS) as PfId[];
    const seen = new Set<string>();
    let watching = true;
    const watch = (async () => { while (watching) { for (const a of (await office()).agents) if (a.state !== 'off' && a.state !== 'ready') seen.add(`${a.id}:${a.state}`); await new Promise((r) => setTimeout(r, 25)); } })();
    const results = await Promise.all(ids.map(async (id) => [id, await order(id, FIELDS[id]!)] as const));
    // PF COMMERCE no se inventa clientes: sin negocios ni CityPulse, dice que no puede y qué le falta.
    expect(results.filter(([, r]) => !r.ok).map(([id]) => id)).toEqual(['commerce']);
    const o = await quiet();
    watching = false;
    await watch;
    for (const id of ids) {
      expect(seen.has(`${id}:starting`) || seen.has(`${id}:working`), id).toBe(true);
      expect(o.agents.find((a) => a.id === id)!.last, id).toMatchObject({ ok: id !== 'commerce' });
      expect(o.events.some((e) => e.kind === 'order' && e.from === 'persona' && e.to === id), id).toBe(true);
    }
    // No es solo una luz: el trabajo está hecho dentro de cada agente.
    const read = async (agent: string, p: string) => JSON.stringify(await j.tools.invoke({ kind: 'user', id: 'owner' }, 'pf.read', { agent, path: p }));
    expect(await read('finance', '/v1/movements')).toContain('Dominio de prueba');
    expect(await read('design', '/v1/works')).toContain('Panadería Ficticia');
    expect(await read('marketing', '/v1/campaigns')).toContain('Panadería Ficticia');
    expect(await read('project-manager', '/v1/projects')).toContain('Web de prueba');
    // Al preparar el informe, PF REPORTS ha ido a leer a los demás: son visitas entre salas.
    expect(o.events.some((e) => e.kind === 'visit' && e.from === 'reports')).toBe(true);
    // Un segundo encargo del mismo cliente no lo duplica.
    expect((await order('client-support', FIELDS['client-support']!)).ok).toBe(true);
    const clients = await j.tools.invoke({ kind: 'user', id: 'owner' }, 'pf.read', { agent: 'client-support', path: '/v1/clients' });
    expect((clients as unknown as { output: { items: unknown[] } }).output.items).toHaveLength(1);
  }, 90_000);

  it('quien ya terminó no se queda «trabajando» en el repaso de cada minuto', async () => {
    const live = new PfLive();
    const s = new PfService({ dir: PF_DIR, dataDir: tmpDir(), logger: { warn() {}, info() {}, error() {} } as never, env: () => ({}), onNotice: () => undefined, blocked: () => false, live });
    await s.open();
    try {
      await s.request('finance', 'POST', '/v1/movements', { kind: 'gasto', status: 'pagado', concept: 'Prueba', amount: 3 });
      await s.request('project-manager', 'POST', '/v1/projects', { title: 'Prueba', request: 'Crear una web con reservas para una peluquería ficticia' });
      await s.sweep();
      expect(s.busyIds()).toEqual([]);
      expect(s.view('finance')).toMatchObject({ running: true, busy: false });
    } finally { await s.close(); }
  }, 30_000);

  it('un encargo que falla se dice, y los datos que faltan se piden antes de molestar al agente', async () => {
    const { order, one, j } = await boot();
    expect((await order('design', {})).error).toContain('Falta «Negocio»');
    expect((await order('finance', { kind: 'gasto:pagado', concept: 'x', amount: 'mucho' })).error).toContain('importe');
    expect((await order('finance', { kind: 'otro', concept: 'xxx', amount: '3' })).error).toContain('Elige una opción');
    expect((await order('email-writer', { name: 'X', serviceId: 'web' })).error).toContain('datos de tu agencia');
    expect((await order('email-sender', {})).error).toContain('no se le encarga');
    expect((await order('research', { question: '¿Algo?' })).error).toContain('no se inventa');
    expect((await one('design')).state).toBe('off');
    const bad = await order('analysis', { question: '¿?', source: 'x', csv: 'sin datos' });
    expect(bad.code).toBe(400);
    const a = await one('analysis');
    expect(a.state).toBe('error');
    expect(a.last).toMatchObject({ ok: false });
    // En modo emergencia no se encarga nada.
    j.permissions.setLockdown({ kind: 'user', id: 'owner' }, true);
    expect((await order('design', { name: 'Bar' })).code).toBe(400);
  }, 60_000);

  it('con los datos de la agencia, PF EMAIL WRITER ofrece sus servicios y redacta', async () => {
    const { j, order, one } = await boot();
    await j.connectors.action({ kind: 'user', id: 'owner' }, 'pf', 'saveAgency', { name: 'Agencia Ficticia', senderName: 'Ana', email: 'ana@agencia.example', services: [{ name: 'Página web', description: 'Una web sencilla y rápida' }] });
    const f = (await one('email-writer')).order!.fields.find((x) => x.key === 'serviceId')!;
    expect(f.options).toEqual([['pagina-web', 'Página web']]);
    expect(await order('email-writer', { name: 'Panadería Ficticia', sector: 'panadería', email: 'hola@panaderia.example', serviceId: 'pagina-web' })).toMatchObject({ ok: true });
  }, 40_000);

  it('CityPulse: su sala enseña las consultas reales de la persona, de JARVIS y de los agentes, que no ven su clave', async () => {
    const key = `cp_0a1b2c3d_${'e'.repeat(64)}`;
    const uuid = (n: number) => `11111111-2222-4333-8444-${String(n).padStart(12, '0')}`;
    const seen: { url: string; auth: string }[] = [];
    let slow = 0;
    const srv = http.createServer((req, res) => {
      seen.push({ url: req.url!, auth: req.headers.authorization ?? '' });
      const send = (status: number, body: unknown) => setTimeout(() => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); }, slow);
      if (req.url === '/v1/cities') return send(200, { data: [{ id: 'nerja' }, { id: 'torrox' }] });
      if (req.url!.startsWith('/v1/prospects')) {
        if (/cities=madrid/.test(req.url!)) return send(404, { error: { code: 'city_not_loaded', message: 'Madrid no está cargado' } });
        return send(200, { data: { candidates: 40, nextOffset: null, items: [1, 2].map((n) => ({ ref: `est:${uuid(n)}`, city: 'nerja', name: `Peluquería Ficticia ${n}`, sector: 'personal_services', category: 'hairdresser', address: { street: 'Calle Falsa', number: String(n) }, web: { status: 'not_listed' }, need: { code: 'citas', label: 'Reservas en línea' } })) } });
      }
      return send(200, { data: {} });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const target = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    try {
      const pfLive = new PfLive();
      const dataDir = tmpDir();
      const j = createJarvis(loadConfig({}, { dataDir, logLevel: 'silent', pfDir: PF_DIR } as never), { dbFile: ':memory:', embedder: null, pfLive, fetch: (i, o) => fetch(String(i).replace('https://api.test', target), o) });
      await j.start();
      running.push(j);
      const USER = { kind: 'user', id: 'owner' } as const;
      const app = await buildServer(j, TOKEN);
      const headers = { authorization: `Bearer ${TOKEN}` };
      const office = async () => (await app.inject({ method: 'GET', url: '/api/office', headers })).json() as OfficeState;
      const room = async () => (await office()).agents.find((a) => a.id === 'citypulse')!;
      const order = async (agent: string, fields: Record<string, string>) => { const r = await app.inject({ method: 'POST', url: '/api/office/order', headers, payload: { agent, fields } }); return { code: r.statusCode, ...(r.json() as { error?: string; note?: string; found?: { name: string; detail: string }[] }) }; };
      // Sin conectar, el encargo se rechaza con su motivo.
      expect((await order('citypulse', { city: 'Nerja' })).code).toBe(400);
      j.connectors.configure(USER, 'citypulse', { baseUrl: 'https://api.test', apiKey: key });
      expect((await j.connectors.enable(USER, 'citypulse')).ok).toBe(true);
      expect(await room()).toMatchObject({ state: 'ready', missing: [], jobs: [] });

      // La persona, desde la sala. Mientras contesta, la sala trabaja.
      slow = 300;
      const pending = order('citypulse', { city: 'Nerja', need: 'citas', count: '2' });
      await new Promise((r) => setTimeout(r, 150));
      expect((await room()).jobs).toMatchObject([{ from: 'persona', doing: 'Buscando negocios', about: 'Nerja' }]);
      const r = await pending;
      slow = 0;
      expect(r.found).toEqual([1, 2].map((n) => ({ name: `Peluquería Ficticia ${n}`, detail: `Calle Falsa ${n} · no consta su web · podría necesitar: Reservas en línea` })));
      expect(r.note).toContain('2 de 40 posibles');
      expect(await room()).toMatchObject({ state: 'ready', jobs: [], last: { ok: true, doing: 'Buscando negocios' } });
      expect((await order('citypulse', { city: '  ' })).error).toBe('Falta «Municipio»');
      expect((await order('citypulse', { city: 'Madrid' })).error).toContain('Municipios disponibles: nerja, torrox');
      expect((await room()).state).toBe('error');

      // Un agente de verdad: pasa por JARVIS, que pone la clave.
      const before = seen.length;
      const imp = await j.tools.invoke(USER, 'pf.work', { agent: 'contact-researcher', method: 'POST', path: '/v1/businesses/import', body: { source: 'citypulse', query: { cities: 'Nerja', sector: 'peluquerías', limit: 2 } } });
      expect(JSON.stringify(imp)).not.toContain('"status":"error"');
      expect(seen.slice(before).some((s) => s.url.startsWith('/v1/prospects?') && s.auth === `Bearer ${key}`)).toBe(true);
      const o = await office();
      expect(o.events.some((e) => e.kind === 'visit' && e.from === 'contact-researcher' && e.to === 'citypulse' && e.text === 'Buscando negocios: Nerja')).toBe(true);
      expect(o.agents.find((a) => a.id === 'citypulse')).toMatchObject({ state: 'ready', last: { ok: true } });
      const listed = await j.tools.invoke(USER, 'pf.read', { agent: 'contact-researcher', path: '/v1/businesses' });
      expect(JSON.stringify(listed)).toContain('Peluquería Ficticia 1');
      if (fs.existsSync('/proc')) {
        const kids = fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).filter((p) => { try { return fs.readFileSync(`/proc/${p}/environ`, 'utf8').includes(dataDir); } catch { return false; } });
        const envs = kids.map((p) => fs.readFileSync(`/proc/${p}/environ`, 'utf8'));
        expect(envs.some((e) => e.includes('CITYPULSE_API_URL=http://127.0.0.1'))).toBe(true);
        expect(envs.some((e) => e.includes(key))).toBe(false);
      }
      // Lo que falla se dice, y en modo emergencia no se consulta nada.
      const bad = await j.tools.invoke(USER, 'pf.work', { agent: 'contact-researcher', method: 'POST', path: '/v1/businesses/import', body: { source: 'citypulse', query: { cities: 'Madrid', limit: 2 } } });
      expect(JSON.stringify(bad)).toContain('Municipios disponibles: nerja, torrox');
      j.permissions.setLockdown(USER, true);
      const count = seen.length;
      expect((await order('citypulse', { city: 'Nerja' })).code).toBe(400);
      expect(seen.length).toBe(count);
      j.permissions.setLockdown(USER, false);
      await j.connectors.disable(USER, 'citypulse');
      expect((await room()).state).toBe('unplugged');
    } finally { srv.closeAllConnections(); srv.close(); }
  }, 60_000);

  it('el título de un encargo sale solo de campos que son un título', () => {
    expect(subject({ title: '  Una   web ' })).toBe('Una web');
    expect(subject({ input: { business: { name: 'Bar' } } })).toBe('Bar');
    expect(subject({ passphrase: 'secreta', result: 'texto largo' })).toBeNull();
    expect(subject('nada')).toBeNull();
  });

  it('pensar con la IA solo se enciende mientras dura, y el registro tiene un límite', () => {
    const l = new PfLive();
    l.source = () => PF_IDS.map((id) => ({ id, name: id, role: '', missing: [], model: null, order: null, installed: true, running: true, starting: false, busy: false, lastError: null }));
    const state = (id: PfId) => l.state().agents.find((a) => a.id === id)!.state;
    const job = l.begin('marketing', 'jarvis', '/v1/campaigns', { title: 'Navidad' });
    expect(state('marketing')).toBe('working');
    const stop = l.thinking('marketing');
    expect(state('marketing')).toBe('thinking');
    stop();
    expect(state('marketing')).toBe('working');
    job.end(true);
    job.end(false, 'no cuenta dos veces');
    expect(state('marketing')).toBe('ready');
    expect(l.state().events.map((e) => e.kind)).toEqual(['order', 'result']);
    for (let k = 0; k < 100; k++) l.notice('finance', 'x');
    expect(l.state().events).toHaveLength(60);
  });

  it('todos los agentes con encargo existen y cada formulario tiene algo obligatorio', async () => {
    for (const id of Object.keys(PF_ORDERS) as PfId[]) {
      expect(PF_IDS).toContain(id);
      expect(PF_ORDERS[id]!.fields.some((f) => f.required), id).toBe(true);
      await expect(placeOrder(id, {}, [['web', 'Web']], async () => ({}))).rejects.toThrow('Falta');
    }
    expect(fs.existsSync(PF_DIR)).toBe(true);
  });
});
