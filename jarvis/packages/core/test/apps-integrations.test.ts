import http from 'node:http';
import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { buildServer } from '../src/server/http';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const running: Jarvis[] = [];
const servers: http.Server[] = [];
afterEach(async () => {
  for (const j of running.splice(0)) await j.stop().catch(() => undefined);
  for (const s of servers.splice(0)) s.close();
});

/** Servidor local que imita una API externa; `handler` decide la respuesta. */
async function fakeApi(handler: (req: http.IncomingMessage, body: string) => { status: number; body?: unknown; headers?: Record<string, string> }) {
  const seen: { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }[] = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const r = handler(req, body);
      res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(r.body === undefined ? '' : JSON.stringify(r.body));
    });
  });
  servers.push(srv);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, seen };
}

/** Las direcciones de prueba son http://127.0.0.1; los conectores exigen https, así que se reescribe en fetch. */
function setup(target: () => string) {
  const fetchImpl: typeof fetch = (input, init) => fetch(String(input).replace(/^https:\/\/api\.test/, target()), init);
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, fetch: fetchImpl });
  running.push(j);
  return j;
}

describe('Bóveda (solo lectura, con su API real de sesión)', () => {
  it('abre sesión con el código, lista y busca fichas; código erróneo no se reintenta', async () => {
    let logins = 0;
    const api = await fakeApi((req, body) => {
      if (req.url === '/api/login') {
        logins++;
        return JSON.parse(body).code === '1234'
          ? { status: 200, body: { ok: true }, headers: { 'set-cookie': 'bv=SESION_DE_PRUEBA_0123456789abc; HttpOnly; SameSite=Strict; Path=/' } }
          : { status: 401, body: { error: 'wrong_code' } };
      }
      if (req.url === '/api/items') {
        if (req.headers.cookie !== 'bv=SESION_DE_PRUEBA_0123456789abc') return { status: 401, body: { error: 'unauthorized' } };
        return { status: 200, body: { items: [{ id: 'a1', kind: 'app', title: 'Órbita', url: 'https://orbita-recordatorios.ample.run' }, { id: 'n1', kind: 'note', title: 'Ideas', text: 'Calma, CityPulse' }] } };
      }
      return { status: 404 };
    });
    const j = setup(() => api.url);
    await j.start();
    j.connectors.configure(USER, 'boveda', { baseUrl: 'https://api.test', accessCode: '1234' });
    expect(await j.connectors.enable(USER, 'boveda')).toMatchObject({ ok: true, detail: expect.stringContaining('2 fichas') });
    expect(await j.tools.invoke(USER, 'boveda.items', { query: 'orbita' })).toMatchObject({ status: 'ok', output: { count: 1, items: [{ id: 'a1', kind: 'app' }] } });
    expect(await j.tools.invoke(USER, 'boveda.item', { id: 'n1' })).toMatchObject({ status: 'ok', output: { title: 'Ideas' } });
    // El código nunca va en la URL ni en las peticiones de lectura.
    expect(api.seen.filter((s) => s.url === '/api/items').every((s) => !s.body.includes('1234'))).toBe(true);
    // No hay herramientas de escritura.
    expect(j.tools.describe().some((t) => t.name.startsWith('boveda.') && t.sideEffects)).toBe(false);
    // Código erróneo: un solo intento.
    j.connectors.configure(USER, 'boveda', { accessCode: '9999' });
    const before = logins;
    expect((await j.connectors.test('boveda')).ok).toBe(false);
    expect(logins).toBe(before + 1);
  });
});

describe('CityPulse (API v1 real: citypulse/supabase/functions/api-v1)', () => {
  it('pide posibles clientes y locales con los parámetros de la API, y cuenta el motivo real de cada error', async () => {
    const key = `cp_0a1b2c3d_${'e'.repeat(64)}`;
    const err = (status: number, code: string, message: string) => ({ status, body: { error: { code, message } } });
    const api = await fakeApi((req) => {
      if (req.headers.authorization !== `Bearer ${key}`) return err(401, 'unauthorized', 'Clave de API no válida');
      if (req.url === '/v1/data-status') return { status: 200, body: { data: { sources: [] } } };
      if (req.url === '/v1/cities') return { status: 200, body: { data: [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }] } };
      if (req.url?.startsWith('/v1/prospects?')) return { status: 200, body: { data: { items: [{ ref: 'est:x', name: 'Bar Ejemplo' }], nextOffset: 20 } } };
      if (req.url?.startsWith('/v1/places?')) return err(400, 'bad_request', 'sector no válido; valores: food_drink, accommodation');
      if (req.method === 'POST') return err(403, 'forbidden', 'La clave no tiene el permiso prospects:write');
      return { status: 404 };
    });
    const j = setup(() => api.url);
    await j.start();
    j.connectors.configure(USER, 'citypulse', { baseUrl: 'https://api.test', apiKey: 'cp_mala' });
    expect((await j.connectors.enable(USER, 'citypulse')).ok).toBe(false);
    j.connectors.configure(USER, 'citypulse', { apiKey: `cp_0a1b2c3d_${'f'.repeat(64)}` });
    expect((await j.connectors.enable(USER, 'citypulse')).detail).toMatch(/Clave de API no válida/);
    j.connectors.configure(USER, 'citypulse', { apiKey: key });
    expect((await j.connectors.enable(USER, 'citypulse')).ok).toBe(true);
    expect(await j.tools.invoke(USER, 'citypulse.prospects', { cities: ['nerja', 'torrox'], needs: ['restauracion'], perNeed: 50 })).toMatchObject({ status: 'ok', output: { data: { nextOffset: 20 } } });
    expect(api.seen.at(-1)!.url).toBe('/v1/prospects?cities=nerja%2Ctorrox&limit=20&need=restauracion&per_need=50');
    expect(await j.tools.invoke(USER, 'citypulse.places', { city: 'nerja', sector: 'bares' })).toMatchObject({ status: 'error', error: expect.stringContaining('valores: food_drink') });
    // Un municipio sin cargar se dice: ni error interno ni lista vacía que parezca «no hay negocios».
    for (const [tool, input] of [['prospects', { cities: ['nerja', 'madrid'] }], ['places', { city: 'madrid' }], ['zones', { city: 'madrid' }], ['stats', { city: 'madrid' }], ['compare', { cities: ['nerja', 'madrid'] }], ['opportunities', { city: 'madrid' }]] as const) {
      expect(await j.tools.invoke(USER, `citypulse.${tool}`, input), tool).toMatchObject({ status: 'error', error: expect.stringContaining('no tiene datos de: madrid. Municipios disponibles: nerja, torrox') });
    }
    expect(await j.tools.invoke(USER, 'citypulse.stats', { city: 'Nerja!' })).toMatchObject({ status: 'error' });
    // Marcar un cliente es un cambio: un agente tiene que pedir permiso.
    const id = '11111111-2222-4333-8444-555555555555';
    expect((await j.tools.invoke({ kind: 'agent', id: 'citypulse' }, 'citypulse.mark_prospect', { id, status: 'client' }, { interactive: true })).status).toBe('pending_approval');
    expect(await j.tools.invoke(USER, 'citypulse.mark_prospect', { id: `est:${id}`, status: 'client' })).toMatchObject({ status: 'error', error: expect.stringContaining('prospects:write') });
    expect(j.tasks.agents().find((a) => a.id === 'citypulse')!.status).toBe('idle');
  });
});

describe('Apps propias: REST y webhooks firmados', () => {
  it('apps.request llama a la API registrada con su token; webhook firmado dispara una automatización', async () => {
    const api = await fakeApi((req) => (req.url === '/clientes' ? { status: 200, body: [{ id: 1, name: 'Ana' }] } : { status: 404 }));
    const j = setup(() => api.url);
    await j.start();
    j.capabilities.addApp(USER, { id: 'pf-business', name: 'PF Business', integration: 'rest', baseUrl: 'https://api.test' });
    j.capabilities.setAppToken(USER, 'pf-business', 'tok_123');
    expect(await j.tools.invoke(USER, 'apps.request', { app: 'pf-business', method: 'GET', path: '/clientes' })).toMatchObject({ status: 'ok', output: { status: 200, data: [{ name: 'Ana' }] } });
    expect(api.seen[0]!.headers.authorization).toBe('Bearer tok_123');
    expect(await j.tools.invoke(USER, 'apps.request', { app: 'pf-business', method: 'GET', path: '/../secreto' })).toMatchObject({ status: 'error' });
    // Un agente necesita permiso explícito para usarla.
    expect((await j.tools.invoke({ kind: 'agent', id: 'analista' }, 'apps.request', { app: 'pf-business', method: 'GET', path: '/clientes' })).status).toBe('denied');

    // Webhook entrante
    const auto = j.automations.create(USER, { name: 'Nuevo cliente', trigger: { type: 'webhook', app: 'pf-business', event: 'client.created' }, action: { mode: 'steps', steps: [{ tool: 'system.datetime', args: {} }] } });
    j.automations.setEnabled(USER, auto.id, true);
    const { secret } = j.capabilities.newWebhookSecret(USER, 'pf-business');
    const app = await buildServer(j, 'z'.repeat(43));
    const body = JSON.stringify({ event: 'client.created', client: { id: 2 } });
    const sig = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    expect((await app.inject({ method: 'POST', url: '/hooks/apps/pf-business', headers: { 'content-type': 'application/json', 'x-jarvis-signature': 'sha256=00' }, payload: body })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/hooks/apps/pf-business', headers: { 'content-type': 'application/json', 'x-jarvis-signature': sig }, payload: body })).statusCode).toBe(200);
    for (let i = 0; i < 50 && !j.automations.runs(auto.id).length; i++) await new Promise((r) => setTimeout(r, 20));
    expect(j.automations.runs(auto.id)[0]).toMatchObject({ trigger: 'Webhook de pf-business (client.created)', event: { payload: { client: { id: 2 } } } });
    await app.close();
  });
});
