/**
 * Cuenta del usuario con Supabase Auth (como en Calma): nombre + correo +
 * contraseña. La sesión la guarda y renueva el cliente de Supabase en el
 * almacén seguro; el nombre se guarda también en local para mostrarlo sin conexión.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { KeyValueStore } from '../data/KeyValueStore';
import { AppError } from '../utils/errors';
import { isAuthError } from './supabase';

export interface Account {
  id: string;
  name: string;
  email: string;
}

const ACCOUNT_KEY = 'account';
export const PASSWORD_MIN = 8;

export function validateName(name: string): string | null {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length < 2) return 'El nombre debe tener al menos 2 letras.';
  if (n.length > 30) return 'El nombre puede tener como máximo 30 caracteres.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(n)) return 'Usa solo letras, números y espacios.';
  return null;
}

export function validateEmail(email: string): string | null {
  const e = email.trim();
  if (!e) return 'Escribe tu correo.';
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Ese correo no parece válido.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Mínimo ${PASSWORD_MIN} caracteres.`;
  if (password.length > 72) return 'Máximo 72 caracteres.';
  return null;
}

/** Traduce los errores de Supabase Auth a mensajes claros. */
function authError(e: { message?: string; status?: number; code?: string }): AppError {
  const code = e.code ?? '';
  const msg = e.message ?? '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return new AppError('account_auth', msg);
  if (code === 'email_not_confirmed') return new AppError('validation', 'Aún no has confirmado tu correo. Abre el enlace que te enviamos y vuelve a entrar.');
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) return new AppError('validation', 'Ya hay una cuenta con ese correo. Pulsa «Ya tengo cuenta» para entrar.');
  if (code === 'weak_password') return new AppError('validation', 'Esa contraseña es demasiado fácil. Prueba con otra más larga.');
  if (code === 'email_address_invalid') return new AppError('validation', 'Ese correo no es válido.');
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || e.status === 429) return new AppError('validation', 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.');
  if (code === 'signup_disabled') return new AppError('validation', 'El registro de cuentas nuevas está cerrado.');
  if (!e.status || e.status >= 500) return new AppError('account_network', msg);
  return new AppError('unknown', msg);
}

export class AccountService {
  private cached: Account | null = null;

  constructor(
    private readonly kv: KeyValueStore,
    private readonly sb: SupabaseClient,
  ) {}

  private async remember(user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> }): Promise<Account> {
    const prev = await this.kv.get<Account>(ACCOUNT_KEY);
    const metaName = typeof user.user_metadata?.name === 'string' ? user.user_metadata.name : '';
    const account: Account = { id: user.id, name: metaName || (prev?.id === user.id ? prev.name : '') || 'Tripulante', email: user.email ?? '' };
    await this.kv.set(ACCOUNT_KEY, account);
    this.cached = account;
    return account;
  }

  /** Carga la sesión guardada (sin red). */
  async load(): Promise<Account | null> {
    const { data } = await this.sb.auth.getSession();
    const user = data.session?.user;
    if (!user) {
      this.cached = null;
      return null;
    }
    const saved = await this.kv.get<Account>(ACCOUNT_KEY);
    this.cached = saved?.id === user.id ? saved : await this.remember(user);
    return this.cached;
  }

  current(): Account | null {
    return this.cached;
  }

  /** Token de acceso vigente (se renueva solo cuando caduca). */
  async token(): Promise<string | null> {
    const { data } = await this.sb.auth.getSession();
    return data.session?.access_token ?? null;
  }

  async register(name: string, email: string, password: string): Promise<Account> {
    const cleanName = name.trim().replace(/\s+/g, ' ');
    let res;
    try {
      res = await this.sb.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { name: cleanName } } });
    } catch (e) {
      throw new AppError('account_network', e instanceof Error ? e.message : 'Fallo de red', e);
    }
    if (res.error) throw authError(res.error);
    if (!res.data.session || !res.data.user) {
      // El proyecto pide confirmar el correo antes de entrar.
      throw new AppError('validation', 'Te hemos enviado un correo para confirmar la cuenta. Ábrelo, pulsa el enlace y luego entra con «Ya tengo cuenta».');
    }
    return this.remember(res.data.user);
  }

  async login(email: string, password: string): Promise<Account> {
    let res;
    try {
      res = await this.sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    } catch (e) {
      throw new AppError('account_network', e instanceof Error ? e.message : 'Fallo de red', e);
    }
    if (res.error) throw authError(res.error);
    return this.remember(res.data.user);
  }

  /** Comprueba la sesión con el servidor. true = válida o sin conexión; false = caducada. */
  async verify(): Promise<boolean> {
    try {
      const { data, error } = await this.sb.auth.getUser();
      if (error) return !isAuthError(error) && !(error.status && error.status < 500);
      if (data.user) await this.remember(data.user);
      return !!data.user;
    } catch {
      return true;
    }
  }

  private async clearLocal() {
    await this.sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
    await this.kv.set(ACCOUNT_KEY, null);
    this.cached = null;
  }

  async logout(): Promise<void> {
    await this.sb.auth.signOut().catch(() => undefined);
    await this.clearLocal();
  }

  /** Borra la cuenta y todo lo guardado en el servidor (los datos locales se quedan). */
  async deleteAccount(): Promise<void> {
    const { error } = await this.sb.rpc('delete_my_account');
    if (error && !isAuthError(error)) throw new AppError('account_network', error.message);
    await this.clearLocal();
  }

  /** Sesión rechazada por el servidor: se cierra en local. */
  async expire(): Promise<void> {
    await this.clearLocal();
  }
}
