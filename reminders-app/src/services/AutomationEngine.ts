/**
 * Motor de automatizaciones. Ejecuta las reglas del usuario:
 *  - "al crear" / "al completar": cuando ocurre en ESTE dispositivo.
 *  - "cada día a una hora": comprueba cada minuto mientras Órbita está abierta;
 *    si estaba cerrada a esa hora, se ejecuta al abrirla ese mismo día.
 * No es un servicio en la nube: con la app cerrada no se ejecuta nada.
 *
 * Los cambios que hace una regla no disparan otras reglas (evita bucles).
 */
import { dailyDue, effectFor, matchesConditions, overdueToMove, withRun, type Rule } from '../domain/automations';
import { localDateOf, localTimeOf } from '../domain/dates';
import type { Reminder } from '../domain/types';
import { reportError, toUserMessage } from '../utils/errors';
import type { ReminderEvent, ReminderService } from './ReminderService';
import type { Workspace } from './Workspace';

export class AutomationEngine {
  private busy = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsub: (() => void) | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly service: ReminderService,
    private readonly ws: Workspace,
    private readonly now: () => Date = () => new Date(),
  ) {}

  start(tickMs = 60_000) {
    if (this.unsub) return;
    this.unsub = this.service.subscribe((e) => this.onEvent(e));
    this.timer = setInterval(() => this.enqueue(() => this.tick()), tickMs);
    this.enqueue(() => this.tick());
  }

  stop() {
    this.unsub?.();
    this.unsub = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Espera a que termine lo pendiente (pruebas). */
  idle(): Promise<void> {
    return this.queue;
  }

  private enqueue(fn: () => Promise<void>) {
    this.queue = this.queue.then(fn).catch((e) => {
      reportError(e, 'automation');
    });
  }

  private onEvent(e: ReminderEvent) {
    if (this.busy > 0) return; // cambios hechos por una regla
    if (e.type === 'created' || e.type === 'completed') {
      const { type, reminder } = e;
      this.enqueue(async () => {
        await this.runFor(type, reminder);
      });
    }
  }

  private async withBusy<T>(fn: () => Promise<T>): Promise<T> {
    this.busy++;
    try {
      return await fn();
    } finally {
      this.busy--;
    }
  }

  private async record(rule: Rule, ok: boolean, summary: string, patch: Partial<Rule> = {}) {
    const fresh = (await this.ws.rules()).find((r) => r.id === rule.id) ?? rule;
    await this.ws.storeRule(withRun({ ...fresh, ...patch }, { at: this.now().toISOString(), ok, summary }));
  }

  async runFor(trigger: 'created' | 'completed', reminder: Reminder): Promise<number> {
    const rules = (await this.ws.rules()).filter((r) => r.enabled && r.trigger.type === trigger && matchesConditions(r.conditions, reminder));
    let ran = 0;
    for (const rule of rules) {
      // Se relee: otra regla anterior puede haberlo cambiado.
      const current = await this.service.getReminder(reminder.id).catch(() => reminder);
      const effect = effectFor(rule, current, localDateOf(this.now()));
      try {
        await this.withBusy(async () => {
          if (effect.kind === 'patch') await this.service.updateReminder(effect.reminderId, effect.patch);
          else if (effect.kind === 'create') await this.service.createReminder(effect.input);
        });
        if (effect.kind !== 'none') {
          ran++;
          await this.record(rule, true, effect.summary);
        }
      } catch (e) {
        await this.record(rule, false, `No se pudo aplicar: ${toUserMessage(e)}`);
      }
    }
    return ran;
  }

  async tick(): Promise<void> {
    const now = this.now();
    const today = localDateOf(now);
    const time = localTimeOf(now);
    for (const rule of await this.ws.rules()) {
      if (!dailyDue(rule, today, time)) continue;
      await this.runDaily(rule, today);
    }
  }

  /** Ejecuta una regla diaria ahora (también desde "Probar ahora"). */
  async runDaily(rule: Rule, today = localDateOf(this.now())): Promise<string> {
    if (rule.action.type !== 'move_overdue_today') return '';
    const pending = await this.service.getPending();
    const list = overdueToMove(rule, pending, today);
    let moved = 0;
    const failed: string[] = [];
    await this.withBusy(async () => {
      for (const r of list) {
        try {
          await this.service.updateReminder(r.id, { date: today });
          moved++;
        } catch {
          failed.push(r.title);
        }
      }
    });
    const summary = list.length === 0 ? 'No había tareas atrasadas' : `${moved} ${moved === 1 ? 'tarea pasada' : 'tareas pasadas'} a hoy${failed.length ? ` (fallaron ${failed.length})` : ''}`;
    await this.record(rule, failed.length === 0, summary, { lastRunDate: today });
    return summary;
  }
}
