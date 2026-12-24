import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { FastifyInstance } from 'fastify';
import { SYSTEM_STATES, type Principal, type SystemEvent } from '@jarvis/shared';
import { TRANSITIONS } from '../src/state/machine';
import { LockError, weakSecret } from '../src/security/lock';
import { buildServer } from '../src/server/http';
import { makeJarvis } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const TOKEN = 'a'.repeat(43);
const PIN = '482913';
let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

async function setup(locked = true) {
  const j = await makeJarvis();
  app = await buildServer(j, TOKEN);
  const auth = { authorization: `Bearer ${TOKEN}`, host: 'localhost:7777', origin: 'http://localhost:7777' };
  if (locked) { j.lock.setSecret(USER, PIN); j.state.dispatch('lock'); }
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, session?: string) => app!.inject({ method, url, payload, headers: { ...auth, ...(session ? { 'x-jarvis-session': session } : {}) } });
  return { j, call, app };
}

describe('Máquina de estados', () => {
  it('los diez estados existen y a READY solo se entra identificado (o sin bloqueo)', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...SYSTEM_STATES].sort());
    for (const s of ['SLEEPING', 'LOCKED', 'AUTHENTICATING'] as const) {
      const toReady = (Object.entries(TRANSITIONS[s]) as [SystemEvent, string][]).filter(([, to]) => to === 'READY').map(([e]) => e);
      expect(toReady.every((e) => e === 'auth_ok' || e === 'unprotected')).toBe(true);
    }
    expect(TRANSITIONS.SLEEPING.sound).toBe('LOCKED');
    expect(TRANSITIONS.SLEEPING.auth_ok).toBeUndefined();
    expect(TRANSITIONS.LOCKED.auth_ok).toBeUndefined();
  });

  it('una palmada despierta la pantalla de desbloqueo y nunca abre; el registro no guarda sonido', async () => {
    const { j, call } = await setup();
    j.state.dispatch('sleep');
    expect(j.state.state).toBe('SLEEPING');
    expect((await call('POST', '/api/lock/wake', { how: 'sound' })).json()).toEqual({ awake: true, state: 'LOCKED' });
    expect((await call('GET', '/api/brain')).statusCode).toBe(423);
    for (let i = 0; i < 5; i++) await call('POST', '/api/lock/wake', { how: 'sound' });
    expect(j.state.isOpen()).toBe(false);
    expect(j.lock.accessLog()[0]).toMatchObject({ kind: 'palmada', outcome: 'info' });
    expect((await call('POST', '/api/lock/wake', { how: 'auth_ok' })).statusCode).toBe(400);
  });

  it('sigue la actividad real: pensar, confirmar, error y vuelta', async () => {
    const { j } = await setup(false);
    expect(j.state.state).toBe('READY');
    j.bus.emit('assistant.state', { state: 'thinking' });
    expect(j.state.state).toBe('THINKING');
    j.bus.emit('assistant.state', { state: 'error' });
    expect(j.state.state).toBe('ERROR');
    j.bus.emit('assistant.state', { state: 'idle' });
    expect(j.state.state).toBe('READY');
    const r = await j.tools.invoke({ kind: 'agent', id: 'jarvis' }, 'memory.save', { category: 'long_term', title: 'a', content: 'b' }, { interactive: true });
    expect(j.state.state).toBe('WAITING');
    if (r.status === 'pending_approval') await j.tools.resolveApproval(USER, r.approvalId, 'denied');
    expect(j.state.state).toBe('READY');
    expect(j.state.log().map((l) => l.to)).toContain('WAITING');
  });
});

describe('Bloqueo', () => {
  it('sin PIN todo sigue como antes; con PIN, nada responde salvo la pantalla de desbloqueo', async () => {
    const { j, call } = await setup(false);
    expect((await call('GET', '/api/agents')).statusCode).toBe(200);
    const first = (await call('POST', '/api/lock/secret', { secret: PIN })).json() as { session: string };
    expect(first.session.length).toBeGreaterThan(40);
    expect((await call('GET', '/api/agents')).statusCode).toBe(423);
    expect((await call('GET', '/api/agents', undefined, 'inventada')).statusCode).toBe(423);
    expect((await call('GET', '/api/agents', undefined, first.session)).statusCode).toBe(200);
    const h = (await call('GET', '/api/health')).json();
    expect(h).toMatchObject({ lock: { enabled: true, unlocked: false }, modules: [] });
    expect(JSON.stringify((await call('GET', '/api/lock/public')).json())).not.toMatch(/session|device/);
    // El PIN no se guarda en claro.
    expect(JSON.stringify(j.db.prepare('SELECT * FROM settings').all())).not.toContain(PIN);
  });

  it('PIN malo no entra; tras cinco fallos hay que esperar aunque luego sea el bueno', async () => {
    const { j, call } = await setup();
    for (let i = 0; i < 5; i++) expect((await call('POST', '/api/lock/unlock', { secret: '000001' })).statusCode).toBeGreaterThanOrEqual(403);
    expect(j.state.state).toBe('LOCKED');
    expect((await call('POST', '/api/lock/unlock', { secret: PIN })).statusCode).toBe(429);
    expect(j.lock.retryInSec()).toBeGreaterThan(30);
    expect(j.lock.accessLog().filter((l) => l.outcome === 'fail')).toHaveLength(5);
  });

  it('bloquear, revocar y caducar por inactividad cierran de verdad', async () => {
    const { j, call } = await setup();
    const open = async () => ((await call('POST', '/api/lock/unlock', { secret: PIN })).json() as { session: string }).session;
    const a = await open();
    expect(j.state.state).toBe('READY');
    const b = await open();
    const list = (await call('GET', '/api/lock', undefined, a)).json() as { sessions: { id: string; current: boolean }[] };
    expect(list.sessions).toHaveLength(2);
    await call('DELETE', `/api/lock/sessions/${list.sessions.find((s) => !s.current)!.id}`, undefined, a);
    expect((await call('GET', '/api/agents', undefined, b)).statusCode).toBe(423);
    j.db.prepare('UPDATE lock_sessions SET last_seen_at = ?').run(new Date(Date.now() - 11 * 60_000).toISOString());
    expect((await call('GET', '/api/agents', undefined, a)).statusCode).toBe(423);
    expect(j.lock.expire()).toBe(1);
    expect(j.state.state).toBe('SLEEPING');
    const c = await open();
    await call('POST', '/api/lock/now', {}, c);
    expect((await call('GET', '/api/agents', undefined, c)).statusCode).toBe(423);
  });

  it('cambiar o quitar el PIN pide el anterior; los PIN evidentes no valen', async () => {
    const { j } = await setup();
    expect(() => j.lock.setSecret(USER, '731904')).toThrow(LockError);
    expect(() => j.lock.disable(USER, '999999')).toThrow(/incorrectos/);
    expect([weakSecret('123456'), weakSecret('111111'), weakSecret('1234'), weakSecret('corta')].every(Boolean)).toBe(true);
    expect(weakSecret('caballo-azul-7')).toBeNull();
    j.lock.disable(USER, PIN);
    expect(j.state.state).toBe('READY');
  });

  it('el canal de eventos se corta al bloquear', async () => {
    const { j, app } = await setup();
    const s = j.lock.unlock(PIN, 'Prueba');
    await app.listen({ host: '127.0.0.1', port: 0 });
    const port = (app.server.address() as { port: number }).port;
    const code = (url: string) => new Promise((ok) => { const w = new WebSocket(url); w.on('unexpected-response', (_r, res) => ok(res.statusCode)); w.on('error', () => undefined); });
    expect(await code(`ws://127.0.0.1:${port}/api/events?token=${TOKEN}`)).toBe(423);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/events?token=${TOKEN}&session=${s}`);
    await new Promise((ok) => ws.once('message', ok));
    const closed = new Promise((ok) => ws.on('close', ok));
    j.lock.lock(s);
    expect(await closed).toBe(4423);
  });

  it('la parada de emergencia se puede pulsar bloqueado: cierra sesiones y corta efectos', async () => {
    const { j, call } = await setup();
    const s = j.lock.unlock(PIN, 'Prueba');
    expect((await call('POST', '/api/lock/emergency', {})).json()).toEqual({ lockdown: true });
    expect(j.permissions.isLockdown()).toBe(true);
    expect((await call('GET', '/api/agents', undefined, s)).statusCode).toBe(423);
    // Reanudar exige haberse identificado.
    expect((await call('POST', '/api/emergency', { lockdown: false })).statusCode).toBe(423);
  });
});

describe('Huella (WebAuthn)', () => {
  const b64 = (b: Buffer) => b.toString('base64url');
  const rp = createHash('sha256').update('localhost').digest();
  const id = Buffer.from('credencial-de-prueba');
  const client = (type: string, challenge: string, origin = 'http://localhost:7777') => Buffer.from(JSON.stringify({ type, challenge, origin }));
  const authData = (flags: number, counter: number, attested = false) => {
    const c = Buffer.alloc(4); c.writeUInt32BE(counter);
    const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
    return Buffer.concat([rp, Buffer.from([flags]), c, ...(attested ? [Buffer.alloc(16), len, id] : [])]);
  };
  const keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });

  async function registered() {
    const s = await setup();
    const session = s.j.lock.unlock(PIN, 'Prueba');
    const ch = (await s.call('POST', '/api/lock/passkey/register/challenge', {}, session)).json() as { challenge: string; rpId: string };
    expect(ch.rpId).toBe('localhost');
    const r = await s.call('POST', '/api/lock/passkey/register', { name: 'Mi equipo', challenge: ch.challenge, id: b64(id), clientDataJSON: b64(client('webauthn.create', ch.challenge)), authenticatorData: b64(authData(0x45, 0, true)), publicKey: b64(keys.publicKey.export({ format: 'der', type: 'spki' })), algorithm: -7 }, session);
    expect(r.statusCode).toBe(200);
    s.j.lock.lock(session);
    const login = async (o: { flags?: number; counter?: number; origin?: string; key?: typeof keys.privateKey; reuse?: string } = {}) => {
      const c = o.reuse ?? ((await s.call('POST', '/api/lock/passkey/login/challenge', {})).json() as { challenge: string }).challenge;
      const cd = client('webauthn.get', c, o.origin); const ad = authData(o.flags ?? 0x05, o.counter ?? 1);
      const signature = sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), o.key ?? keys.privateKey);
      return { c, r: await s.call('POST', '/api/lock/passkey/login', { challenge: c, id: b64(id), clientDataJSON: b64(cd), authenticatorData: b64(ad), signature: b64(signature) }) };
    };
    return { ...s, login };
  }

  it('entra con una firma válida; ni otra clave, ni otro origen, ni sin verificar, ni repetida', async () => {
    const { j, login } = await registered();
    const good = await login();
    expect(good.r.statusCode).toBe(200);
    expect(j.lock.allows((good.r.json() as { session: string }).session)).toBe(true);
    expect((await login({ reuse: good.c, counter: 2 })).r.statusCode).toBe(403);
    expect((await login({ counter: 1 })).r.json().error).toMatch(/repetida/);
    expect((await login({ flags: 0x01, counter: 3 })).r.json().error).toMatch(/no ha verificado/);
    expect((await login({ origin: 'https://malo.example', counter: 4 })).r.statusCode).toBe(403);
    expect((await login({ key: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey, counter: 5 })).r.statusCode).toBe(403);
    expect((await login({ counter: 6 })).r.statusCode).toBe(200);
  });

  it('en una dirección IP se dice que el navegador no lo permite', async () => {
    const { app } = await setup();
    const r = await app.inject({ method: 'POST', url: '/api/lock/passkey/login/challenge', headers: { authorization: `Bearer ${TOKEN}`, host: '127.0.0.1:7777', origin: 'http://127.0.0.1:7777' }, payload: {} });
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toMatch(/no permiten la huella/);
  });
});
