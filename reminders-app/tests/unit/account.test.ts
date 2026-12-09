import type { SupabaseClient } from '@supabase/supabase-js';
import { KeyValueStore } from '../../src/data/KeyValueStore';
import { DEFAULT_SETTINGS, mergeSettings } from '../../src/data/settings';
import { AccountService, validateEmail, validateName, validatePassword } from '../../src/services/AccountService';
import { SupabaseSyncTransport } from '../../src/services/SyncService';
import { createTestService } from '../helpers/fakes';

type User = { id: string; email: string; user_metadata: Record<string, unknown> };

/** Imitación mínima de supabase.auth y supabase.rpc (sin red). */
function fakeSupabase(opts: { confirmEmail?: boolean; offline?: boolean } = {}) {
  const users = new Map<string, User & { password: string }>();
  let session: { access_token: string; user: User } | null = null;
  const calls: { fn: string; args: unknown }[] = [];
  const offline = () => {
    if (opts.offline) throw new TypeError('Failed to fetch');
  };
  const pub = (u: User & { password: string }): User => ({ id: u.id, email: u.email, user_metadata: u.user_metadata });
  const sb = {
    auth: {
      async getSession() {
        return { data: { session }, error: null };
      },
      async getUser() {
        offline();
        return session ? { data: { user: session.user }, error: null } : { data: { user: null }, error: { status: 401, message: 'no session' } };
      },
      async signUp({ email, password, options }: { email: string; password: string; options: { data: { name: string } } }) {
        offline();
        if (users.has(email)) return { data: { user: null, session: null }, error: { status: 422, code: 'user_already_exists', message: 'User already registered' } };
        const u = { id: `id-${users.size + 1}`, email, password, user_metadata: { name: options.data.name } };
        users.set(email, u);
        if (opts.confirmEmail) return { data: { user: pub(u), session: null }, error: null };
        session = { access_token: `tok-${u.id}`, user: pub(u) };
        return { data: { user: pub(u), session }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        offline();
        const u = users.get(email);
        if (!u || u.password !== password) return { data: { user: null, session: null }, error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
        session = { access_token: `tok-${u.id}`, user: pub(u) };
        return { data: { user: pub(u), session }, error: null };
      },
      async signOut() {
        session = null;
        return { error: null };
      },
    },
    async rpc(fn: string, args?: unknown) {
      offline();
      calls.push({ fn, args });
      if (!session) return { data: null, error: { code: '42501', message: 'Sin sesión' } };
      if (fn === 'delete_my_account') {
        users.forEach((u, k) => u.id === session!.user.id && users.delete(k));
        return { data: null, error: null };
      }
      if (fn === 'sync_exchange') return { data: { items: [], cursor: 7, more: false }, error: null };
      return { data: null, error: null };
    },
  };
  return { sb: sb as unknown as SupabaseClient, calls, users, killSession: () => (session = null) };
}

async function setup(opts?: Parameters<typeof fakeSupabase>[0]) {
  const { db } = await createTestService();
  const fake = fakeSupabase(opts);
  const svc = new AccountService(new KeyValueStore(db), fake.sb);
  return { svc, db, ...fake };
}

describe('cuentas (Supabase Auth)', () => {
  test('validaciones de nombre, correo y contraseña', () => {
    expect(validateName('A')).toMatch(/2 letras/);
    expect(validateName('Pablo')).toBeNull();
    expect(validateName('<script>')).toMatch(/letras/);
    expect(validateEmail('hola')).toMatch(/válido/);
    expect(validateEmail('ana@correo.es')).toBeNull();
    expect(validatePassword('1234567')).toMatch(/8/);
    expect(validatePassword('una-buena-clave')).toBeNull();
  });

  test('crear cuenta guarda el nombre y la sesión; se recupera al reiniciar', async () => {
    const { svc, db, sb } = await setup();
    const acc = await svc.register('Pablo', ' Pablo@Correo.es ', 'secreta123');
    expect(acc).toEqual({ id: 'id-1', name: 'Pablo', email: 'pablo@correo.es' });
    expect(await svc.token()).toBe('tok-id-1');
    const again = new AccountService(new KeyValueStore(db), sb);
    expect(await again.load()).toEqual(acc);
  });

  test('correo repetido y contraseña incorrecta dan mensajes claros', async () => {
    const { svc } = await setup();
    await svc.register('Pablo', 'pablo@correo.es', 'secreta123');
    await expect(svc.register('Otro', 'pablo@correo.es', 'otraclave1')).rejects.toMatchObject({ code: 'validation', message: expect.stringMatching(/Ya hay una cuenta/) });
    await expect(svc.login('pablo@correo.es', 'mal-mal-mal')).rejects.toMatchObject({ code: 'account_auth' });
    expect((await svc.login('PABLO@correo.es', 'secreta123')).name).toBe('Pablo');
  });

  test('si el proyecto pide confirmar el correo, se avisa y no se entra', async () => {
    const { svc } = await setup({ confirmEmail: true });
    await expect(svc.register('Ana', 'ana@correo.es', 'secreta123')).rejects.toMatchObject({ code: 'validation', message: expect.stringMatching(/confirmar/) });
    expect(svc.current()).toBeNull();
  });

  test('cerrar sesión y borrar cuenta', async () => {
    const { svc, users, calls } = await setup();
    await svc.register('Ana', 'ana@correo.es', 'secreta123');
    await svc.logout();
    expect(svc.current()).toBeNull();
    expect(await svc.load()).toBeNull();
    await svc.login('ana@correo.es', 'secreta123');
    await svc.deleteAccount();
    expect(calls.map((c) => c.fn)).toContain('delete_my_account');
    expect(users.size).toBe(0);
    expect(svc.current()).toBeNull();
  });

  test('sesión caducada: verify devuelve false; sin conexión no se inventa nada', async () => {
    const { svc, killSession } = await setup();
    await svc.register('Ana', 'ana@correo.es', 'secreta123');
    expect(await svc.verify()).toBe(true);
    killSession();
    expect(await svc.verify()).toBe(false);
    const off = await setup({ offline: true });
    await expect(off.svc.register('Ana', 'ana@correo.es', 'secreta123')).rejects.toMatchObject({ code: 'account_network' });
    expect(off.svc.current()).toBeNull();
  });
});

describe('transporte de sincronización con Supabase', () => {
  test('usa sync_exchange y traduce errores de sesión y de red', async () => {
    const { svc, sb, calls, killSession } = await setup();
    await svc.register('Ana', 'ana@correo.es', 'secreta123');
    const t = new SupabaseSyncTransport(sb);
    expect(await t.exchange({ since: 3, items: [] })).toEqual({ items: [], cursor: 7, more: false });
    expect(calls.at(-1)).toEqual({ fn: 'sync_exchange', args: { p_since: 3, p_items: [] } });
    killSession();
    await expect(t.exchange({ since: 0, items: [] })).rejects.toMatchObject({ code: 'sync_auth' });
    const off = await setup({ offline: true });
    await expect(new SupabaseSyncTransport(off.sb).exchange({ since: 0, items: [] })).rejects.toMatchObject({ code: 'sync_network' });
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
