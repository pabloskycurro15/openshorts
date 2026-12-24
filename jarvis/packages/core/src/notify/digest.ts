import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { notifyType, type NotifyPrefs } from './router';

const LOW = new Set(['automation', 'autopilot', 'other']);
/** Aunque su tipo sea «otros», esto no espera: algo se ha roto o hay dinero de por medio. */
const URGENT = new Set(['digest', 'watch', 'recovery', 'budget']);

/** Agrupa los avisos poco importantes que irían al móvil o a Telegram. En la app se ven todos al momento. */
export class NoticeDigest {
  private timer: NodeJS.Timeout | null = null;
  private off: (() => void) | null = null;
  constructor(private db: Database, private bus: EventBus, private prefs: NotifyPrefs) {}

  start() {
    this.off = this.bus.on('notification', (n) => { if (this.holds(n.source)) this.db.prepare('INSERT INTO notice_queue (ts, title, body, source) VALUES (?, ?, ?, ?)').run(new Date().toISOString(), n.title, n.body, n.source); });
    this.timer = setInterval(() => this.tick(), 60_000);
    this.timer.unref();
  }
  stop() { this.off?.(); this.off = null; if (this.timer) clearInterval(this.timer); this.timer = null; }

  /** ¿Este aviso espera al resumen en lugar de salir ahora? */
  holds(source: string): boolean {
    const mode = this.prefs.get().digest;
    return mode !== 'instant' && !URGENT.has(source.split(':')[0]!) && LOW.has(notifyType(source));
  }
  tick(now = Date.now()) {
    const first = this.db.prepare('SELECT ts FROM notice_queue ORDER BY id LIMIT 1').get() as { ts: string } | undefined;
    if (!first) return;
    const mode = this.prefs.get().digest;
    const wait = mode === 'hourly' ? 3600_000 : mode === 'daily' ? 86_400_000 : 0;
    if (now - new Date(first.ts).getTime() >= wait) this.flush();
  }
  flush(): number {
    const l = this.db.prepare('SELECT id, title FROM notice_queue ORDER BY id').all() as { id: number; title: string }[];
    if (!l.length) return 0;
    this.db.prepare('DELETE FROM notice_queue WHERE id <= ?').run(l.at(-1)!.id);
    const count = new Map<string, number>();
    for (const n of l) count.set(n.title, (count.get(n.title) ?? 0) + 1);
    this.bus.emit('notification', { title: l.length === 1 ? 'Un aviso' : `${l.length} avisos agrupados`, body: [...count].slice(0, 12).map(([t, n]) => `• ${t}${n > 1 ? ` (${n})` : ''}`).join('\n'), source: 'digest' });
    return l.length;
  }
}
