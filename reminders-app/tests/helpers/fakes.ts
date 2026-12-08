import type { NotificationGateway } from '../../src/services/notifications/NotificationSync';
import { NotificationSync } from '../../src/services/notifications/NotificationSync';
import type { PlannedNotification } from '../../src/services/notifications/planner';
import { ReminderService, type Clock } from '../../src/services/ReminderService';
import { SqliteReminderRepository } from '../../src/data/ReminderRepository';
import { createTestDatabase } from './nodeSqlite';

/** Simula el sistema de notificaciones del SO guardando lo programado en memoria. */
export class FakeGateway implements NotificationGateway {
  scheduled = new Map<string, PlannedNotification>();
  scheduleCalls = 0;
  cancelCalls = 0;
  async getScheduledIds() {
    return [...this.scheduled.keys()];
  }
  async schedule(n: PlannedNotification) {
    this.scheduleCalls++;
    if (this.scheduled.has(n.identifier)) throw new Error('duplicado');
    this.scheduled.set(n.identifier, n);
  }
  async cancel(id: string) {
    this.cancelCalls++;
    this.scheduled.delete(id);
  }
  forReminder(id: string) {
    return [...this.scheduled.values()].filter((n) => n.reminderId === id).sort((a, b) => +a.fireAt - +b.fireAt);
  }
}

export class FakeClock implements Clock {
  constructor(public current: Date) {}
  now() {
    return new Date(this.current.getTime());
  }
  set(d: Date) {
    this.current = d;
  }
}

export async function createTestService(now = new Date(2026, 11, 8, 10, 0), idPrefix = 'id') {
  const db = await createTestDatabase();
  const repo = new SqliteReminderRepository(db);
  const gateway = new FakeGateway();
  const clock = new FakeClock(now);
  const sync = new NotificationSync(gateway, () => ({ sound: true, vibration: true }), { maxTotal: 60, horizonDays: 60, maxPerReminder: 30 }, () => clock.now());
  let n = 0;
  const service = new ReminderService(repo, sync, clock, () => `${idPrefix}-${++n}`);
  return { db, repo, gateway, clock, service };
}
