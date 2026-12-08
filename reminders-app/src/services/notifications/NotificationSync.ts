import type { Reminder } from '../../domain/types';
import { AppError } from '../../utils/errors';
import {
  planNotifications,
  reconcile,
  SNOOZE_PREFIX,
  type NotificationPrefs,
  type PlannedNotification,
  type PlanOptions,
} from './planner';

/** Puerto hacia el sistema de notificaciones nativo (implementado con expo-notifications). */
export interface NotificationGateway {
  getScheduledIds(): Promise<string[]>;
  schedule(n: PlannedNotification): Promise<void>;
  cancel(identifier: string): Promise<void>;
}

export interface SyncReport {
  scheduled: number;
  cancelled: number;
  kept: number;
  failed: number;
  nextFireAt: Date | null;
}

export interface NotificationScheduler {
  sync(reminders: Reminder[]): Promise<SyncReport>;
  snooze(reminder: Reminder, minutes: number): Promise<Date>;
}

/**
 * Sincroniza el estado deseado con el sistema. Las llamadas se serializan para
 * que dos cambios rápidos no programen avisos duplicados.
 */
export class NotificationSync implements NotificationScheduler {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly gateway: NotificationGateway,
    private readonly getPrefs: () => NotificationPrefs,
    private readonly options: PlanOptions,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  sync(reminders: Reminder[]): Promise<SyncReport> {
    return this.serialize(async () => {
      const now = this.now();
      const desired = planNotifications(reminders, now, this.getPrefs(), this.options);
      const existing = await this.gateway.getScheduledIds();
      const pendingIds = new Set(reminders.filter((r) => r.status === 'pending').map((r) => r.id));
      const plan = reconcile(existing, desired, pendingIds, now);
      let failed = 0;
      for (const id of plan.toCancel) {
        try {
          await this.gateway.cancel(id);
        } catch {
          failed++;
        }
      }
      for (const n of plan.toSchedule) {
        try {
          await this.gateway.schedule(n);
        } catch {
          failed++;
        }
      }
      if (failed > 0 && plan.toSchedule.length > 0 && failed >= plan.toSchedule.length) {
        throw new AppError('notifications_failed', `No se pudieron programar ${failed} notificaciones`);
      }
      return {
        scheduled: plan.toSchedule.length,
        cancelled: plan.toCancel.length,
        kept: plan.kept,
        failed,
        nextFireAt: desired[0]?.fireAt ?? null,
      };
    });
  }

  snooze(reminder: Reminder, minutes: number): Promise<Date> {
    return this.serialize(async () => {
      const fireAt = new Date(this.now().getTime() + minutes * 60_000);
      await this.gateway.schedule({
        identifier: `${SNOOZE_PREFIX}${reminder.id}:${fireAt.getTime()}`,
        reminderId: reminder.id,
        date: '',
        time: '',
        fireAt,
        title: reminder.title,
        body: `Pospuesto ${minutes} min`,
        channelId: '',
        priority: reminder.priority,
      });
      return fireAt;
    });
  }
}
