import { NotifySettings, type NotifyType, type Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import { getSetting, setSetting } from '../storage/db';

const KEY = 'notify.settings';

/** De qué tipo es un aviso, según quién lo manda. */
export function notifyType(source: string): NotifyType {
  const s = source.split(':')[0]!;
  if (s === 'automation' || s === 'autopilot' || s === 'report' || s === 'security') return s;
  if (s === 'digest') return 'report';
  if (s === 'backup' || s === 'watch') return 'security';
  return s === 'hogar' ? 'home' : 'other';
}

/** Qué avisos llegan al móvil (push) y a Telegram. Dentro de la app se ven todos. */
export class NotifyPrefs {
  constructor(private db: Database) {}
  get(): NotifySettings {
    const raw = getSetting(this.db, KEY);
    const p = NotifySettings.safeParse(raw ? JSON.parse(raw) : {});
    return p.success ? p.data : NotifySettings.parse({});
  }
  set(by: Principal, patch: unknown): NotifySettings {
    if (by.kind !== 'user') throw new Error('Solo el usuario cambia sus avisos');
    const next = NotifySettings.parse({ ...this.get(), ...(patch as object) });
    setSetting(this.db, KEY, JSON.stringify(next));
    return next;
  }
  wants(type: NotifyType, channel: 'push' | 'telegram'): boolean { return this.get()[type][channel]; }
}
