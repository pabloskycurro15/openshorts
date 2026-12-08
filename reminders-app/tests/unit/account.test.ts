import { KeyValueStore } from '../../src/data/KeyValueStore';
import type { SecretKey, SecretStore } from '../../src/data/secrets';
import { DEFAULT_SETTINGS, mergeSettings } from '../../src/data/settings';
import { AccountService, validateName, validateNumber } from '../../src/services/AccountService';
import { createTestService } from '../helpers/fakes';

function memorySecrets(): SecretStore {
  const m = new Map<SecretKey, string>();
  return { get: async (k) => m.get(k) ?? null, set: async (k, v) => void m.set(k, v), remove: async (k) => void m.delete(k) };
}

function fakeServer() {
  const calls: { method: string; url: string; body: any; auth?: string }[] = [];
  const accounts = new Map<string, { id: string; name: string; number: string }>();
  const fetchImpl = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, url, body, auth: init.headers.Authorization });
    const reply = (status: number, data: unknown) => ({ ok: status < 300, status, text: async () => JSON.stringify(data) });
    const path = new URL(url).pathname;
    if (path.endsWith('/register')) {
      const key = body.name.toLowerCase();
      if (accounts.has(key)) return reply(409, { error: 'name_taken', message: 'Ese nombre ya está registrado.' });
      const acc = { id: `id-${accounts.size + 1}`, name: body.name, number: body.number };
      accounts.set(key, acc);
      return reply(201, { token: `tok-${acc.id}-xxxxxxxxxxxxxxxxxxxx`, account: { id: acc.id, name: acc.name } });
    }
    if (path.endsWith('/login')) {
      const acc = accounts.get(body.name.toLowerCase());
      if (!acc || acc.number !== body.number) return reply(401, { error: 'invalid_credentials' });
      return reply(200, { token: `tok-${acc.id}-yyyyyyyyyyyyyyyyyyyy`, account: { id: acc.id, name: acc.name } });
    }
    if (path.endsWith('/me')) return reply(init.headers.Authorization ? 200 : 401, {});
    return reply(200, { ok: true });
  };
  return { calls, fetchImpl };
}

async function setup() {
  const { db } = await createTestService();
  const server = fakeServer();
  const secrets = memorySecrets();
  const svc = new AccountService(new KeyValueStore(db), secrets, () => 'https://api.test', server.fetchImpl);
  return { svc, server, secrets, db };
}

describe('cuentas', () => {
  test('validaciones de nombre y número', () => {
    expect(validateName('A')).toMatch(/2 letras/);
    expect(validateName('Pablo')).toBeNull();
    expect(validateName('<script>')).toMatch(/letras/);
    expect(validateNumber('12345')).toMatch(/6 cifras/);
    expect(validateNumber('612 345 678')).toBeNull();
    expect(validateNumber('12ab56')).toMatch(/cifras/);
  });

  test('crear cuenta guarda la sesión y el nombre; se recupera al reiniciar', async () => {
    const { svc, secrets, db, server } = await setup();
    const acc = await svc.register('Pablo', '123 456');
    expect(acc.name).toBe('Pablo');
    expect(server.calls[0].body).toEqual({ name: 'Pablo', number: '123456' });
    expect(await secrets.get('session_token')).toMatch(/^tok-/);
    const again = new AccountService(new KeyValueStore(db), secrets, () => 'https://api.test', server.fetchImpl);
    expect(await again.load()).toEqual(acc);
  });

  test('nombre repetido y credenciales incorrectas dan mensajes claros', async () => {
    const { svc } = await setup();
    await svc.register('Pablo', '123456');
    await expect(svc.register('pablo', '999999')).rejects.toMatchObject({ code: 'validation', message: 'Ese nombre ya está registrado.' });
    await expect(svc.login('Pablo', '000000')).rejects.toMatchObject({ code: 'account_auth' });
    expect((await svc.login('PABLO', '123456')).name).toBe('Pablo');
  });

  test('cerrar sesión borra el token local', async () => {
    const { svc, secrets } = await setup();
    await svc.register('Ana', '654321');
    await svc.logout();
    expect(await secrets.get('session_token')).toBeNull();
    expect(svc.current()).toBeNull();
    expect(await svc.load()).toBeNull();
  });

  test('sin conexión: error de red, no se inventa nada', async () => {
    const { db } = await createTestService();
    const svc = new AccountService(new KeyValueStore(db), memorySecrets(), () => 'https://api.test', async () => {
      throw new Error('offline');
    });
    await expect(svc.register('Ana', '654321')).rejects.toMatchObject({ code: 'account_network' });
    expect(svc.current()).toBeNull();
  });
});

describe('ajustes v1 → v2', () => {
  test('la IA desactivada pasa a ir por la cuenta y se activa la copia', () => {
    const old = { ...DEFAULT_SETTINGS, settingsVersion: undefined as unknown as number, ai: { ...DEFAULT_SETTINGS.ai, mode: 'disabled' as const }, sync: { ...DEFAULT_SETTINGS.sync, enabled: false } };
    const m = mergeSettings(old);
    expect(m.ai.mode).toBe('account');
    expect(m.sync.enabled).toBe(true);
    expect(m.settingsVersion).toBe(2);
  });
  test('en v2 se respeta la elección del usuario', () => {
    const m = mergeSettings({ ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, mode: 'disabled' }, sync: { ...DEFAULT_SETTINGS.sync, enabled: false } });
    expect(m.ai.mode).toBe('disabled');
    expect(m.sync.enabled).toBe(false);
  });
});
