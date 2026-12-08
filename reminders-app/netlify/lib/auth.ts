/**
 * Cuentas: nombre + número secreto. El número se guarda como hash scrypt con
 * sal; las sesiones, como SHA-256 de un token aleatorio de 256 bits.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { bearer, sha256 } from './http';

export interface Account {
  id: string;
  name: string;
}

/** Interfaz mínima de consulta (pg.Pool / PoolClient la cumplen). */
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>;
}

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 30) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(name)) return null;
  return name;
}

/** Clave única: sin mayúsculas ni tildes, para que «Ana» y «ana» sean la misma cuenta. */
export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function cleanNumber(raw: unknown): string | null {
  const s = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.replace(/[\s-]/g, '') : '';
  return /^\d{6,15}$/.test(s) ? s : null;
}

function scrypt(secret: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(secret, salt, 32, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashNumber(number: string, salt = randomBytes(16).toString('hex')): Promise<{ hash: string; salt: string }> {
  return { hash: (await scrypt(number, salt)).toString('hex'), salt };
}

export async function verifyNumber(number: string, salt: string, hash: string): Promise<boolean> {
  const got = await scrypt(number, salt);
  const want = Buffer.from(hash, 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function createSession(db: Queryable, accountId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (token_hash, account_id) VALUES ($1, $2)', [sha256(token), accountId]);
  return token;
}

/** Devuelve la cuenta de la sesión del encabezado Authorization, o null. */
export async function accountFromRequest(db: Queryable, req: Request): Promise<Account | null> {
  const token = bearer(req);
  if (!token || token.length < 20 || token.length > 100) return null;
  const res = await db.query(
    `UPDATE sessions s SET last_used_at = NOW()
     FROM accounts a WHERE s.token_hash = $1 AND a.id = s.account_id
     RETURNING a.id, a.name`,
    [sha256(token)],
  );
  const row = res.rows[0];
  return row ? { id: String(row.id), name: String(row.name) } : null;
}

export const syncSpace = (accountId: string) => `acct:${accountId}`;
