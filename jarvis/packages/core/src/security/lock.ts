import { createHash, createPublicKey, randomBytes, randomUUID, scryptSync, timingSafeEqual, verify as verifySignature } from 'node:crypto';
import { LockSettings, type AccessEntry, type LockPublic, type LockSession, type LockStatus, type PasskeyInfo, type PasskeyLoginRequest, type PasskeyRegisterRequest, type Principal, type UnlockMethod } from '@jarvis/shared';
import type { z } from 'zod';
import type { Database } from '../storage/db';
import { getSetting, setSetting } from '../storage/db';
import type { EventBus } from '../kernel/events';
import type { SystemStateMachine } from '../state/machine';
import type { AuditLog } from './audit';

const SECRET = 'lock.secret';
const SETTINGS = 'lock.settings';
const FAILS = 'lock.fails';
const FREE_TRIES = 5;
const CHALLENGE_MS = 2 * 60_000;
const ALGORITHMS = [-7, -257];

export class LockError extends Error {
  constructor(message: string, readonly code: 'locked' | 'wrong' | 'wait' | 'setup' = 'wrong') { super(message); }
}
const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest();
const hash = (v: string, salt: string) => scryptSync(v, salt, 32).toString('hex');
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && timingSafeEqual(a, b);

/** PIN de 6 a 12 cifras o contraseña de 8 o más caracteres; sin secuencias ni repeticiones evidentes. */
export function weakSecret(v: string): string | null {
  if (/^\d+$/.test(v)) {
    if (v.length < 6) return 'El PIN necesita al menos 6 cifras';
    const steps = new Set([...v].slice(1).map((c, i) => Number(c) - Number(v[i])));
    if (steps.size === 1 && [0, 1, -1].includes([...steps][0]!)) return 'Ese PIN es demasiado fácil de adivinar';
    return null;
  }
  if (v.length < 8) return 'La contraseña necesita al menos 8 caracteres (o usa un PIN de 6 cifras)';
  return new Set(v).size < 4 ? 'Esa contraseña es demasiado fácil de adivinar' : null;
}

/**
 * Bloqueo de JARVIS. Cada ventana o dispositivo abre su propia sesión con PIN o contraseña, con la
 * huella o la cara del dispositivo (WebAuthn: aquí solo llega una firma y una clave pública) o con
 * Touch ID en la app de Mac. Apagado hasta que el usuario crea su PIN. Lo que JARVIS hace solo
 * (automatizaciones, avisos, Telegram) sigue funcionando con la pantalla bloqueada.
 */
export class LockService {
  private challenges = new Map<string, { until: number; use: 'register' | 'login' }>();
  private timer: NodeJS.Timeout | null = null;
  private standby: NodeJS.Timeout | null = null;

  constructor(private db: Database, private audit: AuditLog, private bus: EventBus, private machine: SystemStateMachine, private now: () => number = Date.now) {
    // Las sesiones no sobreviven a un reinicio: al volver a abrir JARVIS hay que identificarse.
    this.db.prepare('DELETE FROM lock_sessions').run();
    machine.boot(this.enabled());
  }

  start() { this.timer = setInterval(() => this.expire(), 15_000); this.timer.unref(); }
  stop() { if (this.timer) clearInterval(this.timer); if (this.standby) clearTimeout(this.standby); this.timer = this.standby = null; }

  enabled(): boolean { return !!getSetting(this.db, SECRET); }
  settings(): LockSettings {
    const p = LockSettings.safeParse(JSON.parse(getSetting(this.db, SETTINGS) || '{}'));
    return p.success ? p.data : LockSettings.parse({});
  }
  updateSettings(by: Principal, patch: unknown): LockSettings {
    this.user(by);
    const next = LockSettings.parse({ ...this.settings(), ...(patch as object) });
    setSetting(this.db, SETTINGS, JSON.stringify(next));
    this.audit.append({ principal: by, action: 'lock.settings', outcome: 'success' });
    return next;
  }

  /** Crea o cambia el PIN o la contraseña. Para cambiarlo hay que saber el anterior. */
  setSecret(by: Principal, secret: string, current?: string): void {
    this.user(by);
    if (this.enabled()) this.check(current);
    const weak = weakSecret(secret);
    if (weak) throw new LockError(weak);
    const salt = randomBytes(16).toString('hex');
    setSetting(this.db, SECRET, `${salt}:${hash(secret, salt)}`);
    this.log('clave', 'ok', 'PIN o contraseña guardados');
    this.audit.append({ principal: by, action: 'lock.secret.set', outcome: 'success' });
    this.bus.emit('lock.changed', { reason: 'configurado' });
  }

  /** Quita el bloqueo (hace falta el PIN o la contraseña). Las passkeys se borran. */
  disable(by: Principal, current?: string): void {
    this.user(by);
    this.check(current);
    this.clear();
    this.audit.append({ principal: by, action: 'lock.disable', outcome: 'success' });
  }
  /** Olvido del PIN: solo desde el propio equipo, arrancando con JARVIS_RESET_LOCK=1. */
  resetFromHost(): void {
    if (!this.enabled()) return;
    this.clear();
    this.audit.append({ principal: { kind: 'core', id: 'kernel' }, action: 'lock.reset', outcome: 'success' });
  }
  private clear() {
    setSetting(this.db, SECRET, '');
    setSetting(this.db, FAILS, '');
    this.db.prepare('DELETE FROM passkeys').run();
    this.db.prepare('DELETE FROM lock_sessions').run();
    this.log('clave', 'info', 'Bloqueo desactivado');
    this.machine.dispatch('unprotected');
    this.bus.emit('lock.changed', { reason: 'desactivado' });
  }

  // ── Intentos ──
  private fails(): { n: number; until: number } { return JSON.parse(getSetting(this.db, FAILS) || '{"n":0,"until":0}') as { n: number; until: number }; }
  retryInSec(): number { return Math.max(0, Math.ceil((this.fails().until - this.now()) / 1000)); }
  private fail(kind: string) {
    const n = this.fails().n + 1;
    // A partir del quinto fallo, espera creciente: 1, 2, 4… hasta 60 minutos.
    const wait = n >= FREE_TRIES ? Math.min(60, 2 ** (n - FREE_TRIES)) * 60_000 : 0;
    setSetting(this.db, FAILS, JSON.stringify({ n, until: wait ? this.now() + wait : 0 }));
    this.log(kind, 'fail', wait ? `Intento fallido (${n} seguidos): espera ${wait / 60_000} min` : 'Intento fallido');
    this.audit.append({ principal: { kind: 'user', id: 'owner' }, action: 'lock.fail', outcome: 'denied', details: { method: kind, n } });
    if (n === FREE_TRIES) this.bus.emit('notification', { title: 'Varios intentos de desbloqueo fallidos', body: 'Alguien ha fallado cinco veces al desbloquear JARVIS.', source: 'security' });
  }
  private check(secret: string | undefined, kind = 'pin') {
    if (this.retryInSec()) throw new LockError(`Demasiados intentos. Espera ${Math.ceil(this.retryInSec() / 60)} min.`, 'wait');
    const [salt, stored] = (getSetting(this.db, SECRET) ?? '').split(':');
    if (!salt || !stored) throw new LockError('El bloqueo no está configurado', 'setup');
    if (!same(Buffer.from(hash(secret ?? '', salt), 'hex'), Buffer.from(stored, 'hex'))) {
      this.fail(kind);
      throw new LockError(this.retryInSec() ? `Demasiados intentos. Espera ${Math.ceil(this.retryInSec() / 60)} min.` : 'PIN o contraseña incorrectos', this.retryInSec() ? 'wait' : 'wrong');
    }
    setSetting(this.db, FAILS, '');
  }

  // ── Activación (palmada, tocar la pantalla) ──
  /** Un sonido solo despierta la pantalla de desbloqueo: nunca abre nada ni identifica a nadie. */
  wake(how: 'sound' | 'open'): boolean {
    if (!this.enabled()) return false;
    const ok = this.machine.dispatch(how);
    if (how === 'sound') this.log('palmada', 'info', ok ? 'Despierta la pantalla de desbloqueo' : 'Ignorada');
    if (ok) this.armStandby();
    return ok;
  }
  private armStandby() {
    if (this.standby) clearTimeout(this.standby);
    this.standby = setTimeout(() => { if (['LOCKED', 'AUTHENTICATING'].includes(this.machine.state)) this.machine.dispatch('timeout'); }, this.settings().standbySec * 1000);
    this.standby.unref();
  }

  // ── Sesiones ──
  unlock(secret: string, device: string): string {
    this.begin();
    try { this.check(secret); } catch (err) { this.machine.dispatch('auth_fail'); throw err; }
    return this.open('pin', device);
  }
  /** Touch ID: macOS ya ha comprobado la huella (lo llama solo el proceso principal de la app de Mac). */
  unlockByOs(device: string): string { this.begin(); return this.open('touchid', device); }
  /** Touch ID cancelado o no reconocido (los intentos los limita macOS). */
  failOs(): void { this.log('touchid', 'fail'); if (this.machine.can('auth_fail')) this.machine.dispatch('auth_fail'); }
  begin() {
    if (!this.enabled()) throw new LockError('El bloqueo no está configurado', 'setup');
    if (this.machine.can('auth_start')) this.machine.dispatch('auth_start');
    this.armStandby();
  }

  private open(method: UnlockMethod, device: string): string {
    const token = randomBytes(32).toString('base64url');
    const now = new Date(this.now()).toISOString();
    this.db.prepare('INSERT INTO lock_sessions (id, token_hash, method, device, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), sha(token).toString('hex'), method, device.slice(0, 80) || 'Dispositivo', now, now);
    if (this.standby) { clearTimeout(this.standby); this.standby = null; }
    this.log(method, 'ok', device.slice(0, 80));
    this.audit.append({ principal: { kind: 'user', id: 'owner' }, action: 'lock.unlock', outcome: 'success', details: { method } });
    this.machine.dispatch('auth_ok');
    this.bus.emit('lock.changed', { reason: 'abierto' });
    return token;
  }

  /** ¿Puede esta petición pasar? Siempre que el bloqueo esté apagado o traiga una sesión viva. */
  allows(token: string | undefined): boolean {
    if (!this.enabled()) return true;
    if (!token || token.length > 100) return false;
    const r = this.db.prepare('SELECT last_seen_at FROM lock_sessions WHERE token_hash = ?').get(sha(token).toString('hex')) as { last_seen_at: string } | undefined;
    return !!r && !this.stale(r.last_seen_at);
  }
  private stale(lastSeen: string): boolean { const m = this.settings().autoLockMin; return m > 0 && this.now() - new Date(lastSeen).getTime() > m * 60_000; }
  /** Actividad real de la persona (teclado, ratón, voz): alarga la sesión. Las consultas automáticas no cuentan. */
  touch(token: string | undefined): boolean {
    if (!token || !this.allows(token)) return false;
    this.db.prepare('UPDATE lock_sessions SET last_seen_at = ? WHERE token_hash = ?').run(new Date(this.now()).toISOString(), sha(token).toString('hex'));
    return true;
  }
  /** Bloquea esta sesión («Bloquear ahora»). */
  lock(token: string | undefined): void {
    if (token) this.db.prepare('DELETE FROM lock_sessions WHERE token_hash = ?').run(sha(token).toString('hex'));
    this.closed('Bloqueado a mano');
  }
  revoke(by: Principal, id: string): boolean {
    this.user(by);
    const ok = this.db.prepare('DELETE FROM lock_sessions WHERE id = ?').run(id).changes > 0;
    if (ok) this.closed('Sesión cerrada');
    return ok;
  }
  revokeAll(reason: string): number {
    const n = this.db.prepare('DELETE FROM lock_sessions').run().changes;
    if (n) this.closed(reason);
    return n;
  }
  expire(): number {
    let n = 0;
    for (const s of this.db.prepare('SELECT id, last_seen_at FROM lock_sessions').all() as { id: string; last_seen_at: string }[]) {
      if (this.stale(s.last_seen_at)) n += this.db.prepare('DELETE FROM lock_sessions WHERE id = ?').run(s.id).changes;
    }
    if (n) this.closed('Sin actividad', true);
    return n;
  }
  private closed(reason: string, sleep = false) {
    this.log('bloqueo', 'info', reason);
    if (this.enabled() && !(this.db.prepare('SELECT COUNT(*) AS n FROM lock_sessions').get() as { n: number }).n) {
      if (this.machine.isOpen()) this.machine.dispatch(sleep ? 'sleep' : 'lock', reason);
      if (!sleep) this.armStandby();
    }
    this.bus.emit('lock.changed', { reason });
  }

  // ── Passkeys (WebAuthn): Touch ID, Face ID o Windows Hello en el navegador ──
  challenge(use: 'register' | 'login'): string {
    for (const [c, v] of this.challenges) if (v.until < this.now()) this.challenges.delete(c);
    if (this.challenges.size > 50) this.challenges.delete(this.challenges.keys().next().value!);
    const c = randomBytes(32).toString('base64url');
    this.challenges.set(c, { until: this.now() + CHALLENGE_MS, use });
    return c;
  }
  passkeyIds(rpId: string): string[] { return (this.db.prepare('SELECT id FROM passkeys WHERE rp_id = ?').all(rpId) as { id: string }[]).map((r) => r.id); }
  passkeys(): PasskeyInfo[] {
    return (this.db.prepare('SELECT * FROM passkeys ORDER BY created_at').all() as { id: string; name: string; rp_id: string; created_at: string; last_used_at: string | null }[])
      .map((r) => ({ id: r.id, name: r.name, rpId: r.rp_id, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
  }

  /** Comprueba que la respuesta es para este reto, este origen y este sitio, y que hubo verificación del usuario. */
  private ceremony(r: { challenge: string; clientDataJSON: string; authenticatorData: string }, use: 'register' | 'login', origin: string): { client: Buffer; auth: Buffer; counter: number } {
    const ch = this.challenges.get(r.challenge);
    this.challenges.delete(r.challenge);
    if (!ch || ch.use !== use || ch.until < this.now()) throw new LockError('La petición ha caducado. Inténtalo otra vez.');
    const client = Buffer.from(r.clientDataJSON, 'base64url');
    const auth = Buffer.from(r.authenticatorData, 'base64url');
    let data: { type?: string; challenge?: string; origin?: string };
    try { data = JSON.parse(client.toString('utf8')) as typeof data; } catch { throw new LockError('Respuesta no válida del dispositivo'); }
    if (data.type !== (use === 'register' ? 'webauthn.create' : 'webauthn.get') || data.challenge !== r.challenge || data.origin !== origin) throw new LockError('Respuesta no válida del dispositivo');
    if (auth.length < 37 || !same(auth.subarray(0, 32), sha(new URL(origin).hostname))) throw new LockError('Respuesta de otro sitio');
    const flags = auth[32]!;
    // 0x01 = presencia, 0x04 = el dispositivo ha verificado a la persona (huella, cara o su código).
    if (!(flags & 0x01) || !(flags & 0x04)) throw new LockError('El dispositivo no ha verificado tu identidad');
    return { client, auth, counter: auth.readUInt32BE(33) };
  }

  registerPasskey(by: Principal, r: z.infer<typeof PasskeyRegisterRequest>, origin: string): PasskeyInfo {
    this.user(by);
    if (!this.enabled()) throw new LockError('Crea antes un PIN o contraseña: es tu alternativa si falla la huella', 'setup');
    const { auth, counter } = this.ceremony(r, 'register', origin);
    if (!ALGORITHMS.includes(r.algorithm)) throw new LockError('Tipo de clave no admitido');
    // El identificador de la credencial va dentro de los datos firmados por el dispositivo.
    if (!(auth[32]! & 0x40) || auth.length < 55) throw new LockError('El dispositivo no ha creado la credencial');
    const idLen = auth.readUInt16BE(53);
    if (!same(auth.subarray(55, 55 + idLen), Buffer.from(r.id, 'base64url'))) throw new LockError('La credencial no coincide');
    const key = Buffer.from(r.publicKey, 'base64url');
    const type = createPublicKey({ key, format: 'der', type: 'spki' }).asymmetricKeyType;
    if (type !== (r.algorithm === -7 ? 'ec' : 'rsa')) throw new LockError('Clave pública no válida');
    const now = new Date(this.now()).toISOString();
    this.db.prepare('INSERT INTO passkeys (id, name, rp_id, public_key, algorithm, counter, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(r.id, r.name, new URL(origin).hostname, key.toString('base64'), r.algorithm, counter, now);
    this.log('passkey', 'info', `Añadida «${r.name}»`);
    this.audit.append({ principal: by, action: 'lock.passkey.add', outcome: 'success', details: { name: r.name } });
    return this.passkeys().find((p) => p.id === r.id)!;
  }

  loginPasskey(r: z.infer<typeof PasskeyLoginRequest>, origin: string, device: string): string {
    this.begin();
    try {
      if (this.retryInSec()) throw new LockError(`Demasiados intentos. Espera ${Math.ceil(this.retryInSec() / 60)} min.`, 'wait');
      const { client, auth, counter } = this.ceremony(r, 'login', origin);
      const row = this.db.prepare('SELECT * FROM passkeys WHERE id = ? AND rp_id = ?').get(r.id, new URL(origin).hostname) as { public_key: string; counter: number } | undefined;
      const key = row && createPublicKey({ key: Buffer.from(row.public_key, 'base64'), format: 'der', type: 'spki' });
      if (!row || !key || !verifySignature('sha256', Buffer.concat([auth, sha(client)]), key, Buffer.from(r.signature, 'base64url'))) { this.fail('passkey'); throw new LockError('No he podido comprobar tu identidad'); }
      // Un contador que retrocede indica una credencial copiada (0 = el dispositivo no lo usa).
      if ((counter || row.counter) && counter <= row.counter) { this.fail('passkey'); throw new LockError('Credencial repetida: usa tu PIN'); }
      this.db.prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?').run(counter, new Date(this.now()).toISOString(), r.id);
      setSetting(this.db, FAILS, '');
    } catch (err) { this.machine.dispatch('auth_fail'); throw err; }
    return this.open('passkey', device);
  }
  removePasskey(by: Principal, id: string): boolean {
    this.user(by);
    const ok = this.db.prepare('DELETE FROM passkeys WHERE id = ?').run(id).changes > 0;
    if (ok) this.log('passkey', 'info', 'Eliminada');
    return ok;
  }

  // ── Lectura ──
  log(kind: string, outcome: AccessEntry['outcome'], detail = '') {
    this.db.prepare('INSERT INTO access_log (ts, kind, outcome, detail) VALUES (?, ?, ?, ?)').run(new Date(this.now()).toISOString(), kind, outcome, detail);
    this.db.prepare('DELETE FROM access_log WHERE id <= (SELECT MAX(id) FROM access_log) - 1000').run();
  }
  accessLog(limit = 100): AccessEntry[] { return this.db.prepare('SELECT id, ts, kind, outcome, detail FROM access_log ORDER BY id DESC LIMIT ?').all(limit) as unknown as AccessEntry[]; }
  sessions(token?: string): LockSession[] {
    const h = token ? sha(token).toString('hex') : '';
    return (this.db.prepare('SELECT * FROM lock_sessions ORDER BY last_seen_at DESC').all() as { id: string; token_hash: string; method: UnlockMethod; device: string; created_at: string; last_seen_at: string }[])
      .map((r) => ({ id: r.id, method: r.method, device: r.device, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.token_hash === h }));
  }
  publicStatus(token: string | undefined, rpId = ''): LockPublic {
    return { enabled: this.enabled(), unlocked: this.allows(token), passkeys: this.passkeyIds(rpId).length > 0, state: this.machine.state, standbySec: this.settings().standbySec, retryInSec: this.retryInSec() };
  }
  status(token: string | undefined, rpId = ''): LockStatus { return { ...this.publicStatus(token, rpId), settings: this.settings(), sessions: this.sessions(token), passkeyList: this.passkeys() }; }

  private user(by: Principal) { if (by.kind !== 'user') throw new Error('Solo el usuario cambia el bloqueo'); }
}
