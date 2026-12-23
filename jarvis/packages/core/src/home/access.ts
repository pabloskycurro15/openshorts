import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { HomeSettings, type Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import { getSetting, setSetting } from '../storage/db';
import type { AuditLog } from '../security/audit';
import type { PermissionEngine } from '../security/permissions';

const SETTINGS = 'home.settings';
const PIN = 'home.adult_pin';
const FAILS = 'home.adult_pin_fails';
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;

/** Falta el PIN, es erróneo o está bloqueado. La interfaz lo pide al ver este código. */
export class AdultAuthError extends Error {
  readonly code = 'adult_pin';
}

/** Permisos que se conceden a cada agente al activar Jarvis Home (los ve el usuario antes de aceptar). */
export const HOME_GRANTS: Record<string, string[]> = {
  jarvis: ['home.read.*', 'home.write.shopping', 'home.write.events', 'home.write.expenses', 'home.write.pantry', 'tasks.read.home', 'tasks.write.home'],
  hogar: ['home.read.household', 'home.read.incidents', 'home.write.incidents', 'home.read.maintenance', 'home.read.pantry', 'home.read.shopping', 'home.read.menu', 'home.read.events', 'home.read.members', 'tasks.read.home', 'tasks.write.home'],
  compras: ['home.read.shopping', 'home.write.shopping', 'home.read.pantry', 'home.write.pantry', 'home.read.menu', 'tasks.read.home', 'tasks.write.home'],
  cocina: ['home.read.household', 'home.read.menu', 'home.write.menu', 'home.read.pantry', 'home.read.members', 'tasks.read.home', 'tasks.write.home'],
  mantenimiento: ['home.read.maintenance', 'home.write.maintenance', 'home.read.incidents', 'home.write.incidents', 'tasks.read.home', 'tasks.write.home'],
  familia: ['home.read.events', 'home.write.events', 'home.read.members', 'tasks.read.home', 'tasks.write.home'],
  casa_inteligente: ['connector.homeassistant.read', 'tasks.read.home', 'tasks.write.home'],
  finanzas_hogar: ['home.read.expenses', 'home.write.expenses', 'home.read.shopping', 'tasks.read.home', 'tasks.write.home'],
  asistente_personal: ['home.read.household', 'home.read.events', 'home.write.events', 'home.read.menu', 'weather.read', 'tasks.read.home', 'tasks.write.home'],
};

export const NO_PRIVATE_MODEL = 'Los datos del hogar no se envían al Gemini gratuito. Añade una clave de Anthropic u OpenAI, usa la IA local, o permítelo en Hogar → Ajustes';

/** Ajustes de Jarvis Home, PIN del adulto responsable y permisos iniciales de los agentes. */
export class HomeAccess {
  constructor(private db: Database, private audit: AuditLog, private permissions: PermissionEngine, private now: () => number = Date.now) {}

  settings(): HomeSettings {
    const base: HomeSettings = { active: false, place: '', servings: 2, allowFreeModels: false };
    const raw = getSetting(this.db, SETTINGS);
    const p = HomeSettings.safeParse({ ...base, ...(raw ? (JSON.parse(raw) as object) : {}) });
    return p.success ? p.data : base;
  }

  active(): boolean {
    return this.settings().active;
  }

  pinSet(): boolean {
    return !!getSetting(this.db, PIN);
  }

  configure(by: Principal, patch: Partial<HomeSettings>): HomeSettings {
    if (by.kind !== 'user') throw new Error('Solo el usuario configura Jarvis Home');
    const cur = this.settings();
    const next = HomeSettings.parse({ ...cur, ...patch });
    if (next.active && !this.pinSet()) throw new Error('Antes de activar Jarvis Home crea el PIN del adulto responsable');
    this.db.transaction(() => {
      setSetting(this.db, SETTINGS, JSON.stringify(next));
      if (next.active !== cur.active) {
        for (const [id, scopes] of Object.entries(HOME_GRANTS)) {
          for (const s of scopes) {
            if (next.active) this.permissions.grant(by, { kind: 'agent', id }, s);
            else this.permissions.revoke(by, { kind: 'agent', id }, s);
          }
        }
      }
    })();
    this.audit.append({ principal: by, action: 'home.settings', outcome: 'success', details: { active: next.active, fields: Object.keys(patch) } });
    return next;
  }

  /** Crea o cambia el PIN (para cambiarlo hace falta el actual). Se guarda solo su huella scrypt. */
  setPin(by: Principal, pin: string, current?: string): void {
    if (by.kind !== 'user') throw new Error('Solo el usuario cambia el PIN');
    if (!/^\d{4,8}$/.test(pin)) throw new Error('El PIN debe tener entre 4 y 8 cifras');
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) throw new Error('Ese PIN es demasiado fácil de adivinar');
    if (this.pinSet()) this.verify(current);
    const salt = randomBytes(16);
    setSetting(this.db, PIN, `${salt.toString('hex')}:${scryptSync(pin, salt, 32).toString('hex')}`);
    this.audit.append({ principal: by, action: 'home.pin.set', outcome: 'success' });
  }

  /** Comprueba el PIN. Tras cinco fallos seguidos se bloquea 15 minutos. */
  verify(pin: string | undefined): void {
    const stored = getSetting(this.db, PIN);
    if (!stored) throw new AdultAuthError('Falta crear el PIN del adulto responsable en Hogar → Ajustes');
    const fails = JSON.parse(getSetting(this.db, FAILS) ?? '{"n":0,"at":0}') as { n: number; at: number };
    const locked = fails.n >= MAX_FAILS && this.now() - fails.at < LOCK_MS;
    if (locked) throw new AdultAuthError('Demasiados intentos con el PIN: vuelve a probar en 15 minutos');
    if (!pin) throw new AdultAuthError('Esta acción necesita el PIN de un adulto responsable');
    const [salt, hash] = stored.split(':') as [string, string];
    if (timingSafeEqual(scryptSync(pin, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))) {
      setSetting(this.db, FAILS, '{"n":0,"at":0}');
      return;
    }
    const n = fails.n >= MAX_FAILS ? 1 : fails.n + 1;
    setSetting(this.db, FAILS, JSON.stringify({ n, at: this.now() }));
    this.audit.append({ principal: { kind: 'user', id: 'owner' }, action: 'home.pin.fail', outcome: 'denied', details: { attempt: n } });
    throw new AdultAuthError('PIN incorrecto');
  }
}
