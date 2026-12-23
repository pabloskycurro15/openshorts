import type { EventBus } from '../kernel/events';
import type { Logger } from '../kernel/logger';
import type { HomeAccess } from './access';
import type { HomeStore } from './store';

/** Avisos del hogar: revisa cada minuto y usa las notificaciones de siempre (app y móvil). Sin IA ni coste. */
export class HomeReminders {
  private timer: NodeJS.Timeout | null = null;
  constructor(private access: HomeAccess, private store: HomeStore, private bus: EventBus, private logger: Logger) {}

  start() {
    this.timer = setInterval(() => this.tick(), 60_000);
    this.timer.unref();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  tick(): number {
    if (!this.access.active()) return 0;
    try {
      const due = this.store.dueNotices();
      for (const n of due) this.bus.emit('notification', { title: n.title, body: n.body, source: 'hogar' });
      return due.length;
    } catch (err) {
      this.logger.warn({ err }, 'Fallo al revisar los avisos del hogar');
      return 0;
    }
  }
}
