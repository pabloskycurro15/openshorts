/**
 * Cuenta del usuario: nombre + número (mínimo 6 cifras). El registro vive en
 * la base de datos de Netlify; el dispositivo guarda un token de sesión en el
 * almacenamiento seguro y el nombre en local para mostrarlo sin conexión.
 */
import type { KeyValueStore } from '../data/KeyValueStore';
import type { SecretStore } from '../data/secrets';
import { AppError } from '../utils/errors';

export interface Account {
  id: string;
  name: string;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const ACCOUNT_KEY = 'account';

export function validateName(name: string): string | null {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length < 2) return 'El nombre debe tener al menos 2 letras.';
  if (n.length > 30) return 'El nombre puede tener como máximo 30 caracteres.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(n)) return 'Usa solo letras, números y espacios.';
  return null;
}

export function validateNumber(number: string): string | null {
  const d = number.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(d)) return 'Solo cifras, por favor.';
  if (d.length < 6) return 'Mínimo 6 cifras.';
  if (d.length > 15) return 'Máximo 15 cifras.';
  return null;
}

export class AccountService {
  private cached: Account | null = null;

  constructor(
    private readonly kv: KeyValueStore,
    private readonly secrets: SecretStore,
    private readonly serverUrl: () => string,
    private readonly fetchImpl: FetchLike = ((url, init) => fetch(url, init)) as FetchLike,
  ) {}

  async load(): Promise<Account | null> {
    const token = await this.secrets.get('session_token');
    this.cached = token ? await this.kv.get<Account>(ACCOUNT_KEY) : null;
    return this.cached;
  }

  current(): Account | null {
    return this.cached;
  }

  token(): Promise<string | null> {
    return this.secrets.get('session_token');
  }

  private async call(method: string, path: string, body?: unknown, auth = false): Promise<{ status: number; data: any }> {
    const base = this.serverUrl().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(base)) throw new AppError('account_network', 'Sin URL de servidor');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth) {
      const t = await this.token();
      if (t) headers.Authorization = `Bearer ${t}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await this.fetchImpl(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
      const text = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      return { status: res.status, data };
    } catch (e) {
      throw new AppError('account_network', e instanceof Error ? e.message : 'Fallo de red', e);
    } finally {
      clearTimeout(timer);
    }
  }

  private async enter(path: '/api/v1/auth/register' | '/api/v1/auth/login', name: string, number: string): Promise<Account> {
    const { status, data } = await this.call('POST', path, { name: name.trim(), number: number.replace(/[\s-]/g, '') });
    if ((status === 200 || status === 201) && typeof data?.token === 'string' && data.account?.id) {
      const account: Account = { id: String(data.account.id), name: String(data.account.name) };
      await this.secrets.set('session_token', data.token);
      await this.kv.set(ACCOUNT_KEY, account);
      this.cached = account;
      return account;
    }
    if (status === 401) throw new AppError('account_auth', 'Credenciales incorrectas');
    if (typeof data?.message === 'string') throw new AppError('validation', data.message);
    if (status === 0 || status >= 500 || status === 404) throw new AppError('account_network', `HTTP ${status}`);
    throw new AppError('unknown', `HTTP ${status}`);
  }

  register(name: string, number: string) {
    return this.enter('/api/v1/auth/register', name, number);
  }

  login(name: string, number: string) {
    return this.enter('/api/v1/auth/login', name, number);
  }

  /** Comprueba la sesión con el servidor. true = válida o sin conexión; false = caducada. */
  async verify(): Promise<boolean> {
    try {
      const { status } = await this.call('GET', '/api/v1/auth/me', undefined, true);
      return status !== 401;
    } catch {
      return true;
    }
  }

  private async clearLocal() {
    await this.secrets.remove('session_token');
    await this.kv.set(ACCOUNT_KEY, null);
    this.cached = null;
  }

  async logout(): Promise<void> {
    await this.call('POST', '/api/v1/auth/logout', {}, true).catch(() => undefined);
    await this.clearLocal();
  }

  /** Borra la cuenta y todo lo guardado en el servidor (los datos locales se quedan). */
  async deleteAccount(): Promise<void> {
    const { status } = await this.call('DELETE', '/api/v1/auth/account', undefined, true);
    if (status !== 200 && status !== 401) throw new AppError('account_network', `HTTP ${status}`);
    await this.clearLocal();
  }

  /** Sesión rechazada por el servidor: se cierra en local. */
  async expire(): Promise<void> {
    await this.clearLocal();
  }
}
