/**
 * ReminderService: API interna única de la aplicación.
 *
 * La usan la interfaz, el asistente de IA y la capa de integración JARVIS.
 * Garantiza que toda modificación: (1) se valida, (2) se persiste en SQLite y
 * (3) deja las notificaciones del sistema sincronizadas.
 */
import { addDays, localDateOf, localTimeOf, maxDate } from '../domain/dates';
import { normalizeExtras } from '../domain/extras';
import { firstOccurrenceOnOrAfter, occurrencesBetween } from '../domain/recurrence';
import type { LocalDate, Occurrence, Reminder, ReminderInput, ReminderPatch } from '../domain/types';
import { validateReminderInput } from '../domain/validation';
import type { ReminderRepository } from '../data/ReminderRepository';
import { AppError, reportError } from '../utils/errors';
import type { NotificationScheduler, SyncReport } from './notifications/NotificationSync';

export type ReminderEvent =
  | { type: 'created'; reminder: Reminder }
  | { type: 'updated'; reminder: Reminder }
  | { type: 'completed'; reminder: Reminder; occurrenceDate: LocalDate }
  | { type: 'uncompleted'; reminder: Reminder }
  | { type: 'deleted'; id: string }
  | { type: 'imported'; count: number }
  | { type: 'synced'; count: number };

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

export interface DaySummary {
  today: LocalDate;
  todayPending: Reminder[];
  overdue: Reminder[];
  upcoming: Reminder[];
  completedToday: Occurrence[];
  pendingCount: number;
  /** Apariciones completadas hoy. */
  completedCount: number;
  next: Reminder | null;
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set(['de', 'la', 'el', 'los', 'las', 'a', 'que', 'tarea', 'recordatorio', 'mi', 'del', 'en', 'para', 'y', 'un', 'una']);

export class ReminderService {
  private listeners = new Set<(e: ReminderEvent) => void>();
  private lastSync: SyncReport | null = null;
  private lastSyncError: AppError | null = null;

  constructor(
    private readonly repo: ReminderRepository,
    private readonly scheduler: NotificationScheduler,
    private readonly clock: Clock = systemClock,
    private readonly newId: () => string,
  ) {}

  // ---------- Suscripción a cambios ----------
  subscribe(listener: (e: ReminderEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: ReminderEvent) {
    this.listeners.forEach((l) => {
      try {
        l(e);
      } catch (err) {
        reportError(err, 'listener');
      }
    });
  }

  today(): LocalDate {
    return localDateOf(this.clock.now());
  }

  // ---------- Consultas ----------
  getReminders(): Promise<Reminder[]> {
    return this.repo.list();
  }

  async getReminder(id: string): Promise<Reminder> {
    const r = await this.repo.get(id);
    if (!r) throw new AppError('not_found', `No existe el recordatorio ${id}`);
    return r;
  }

  /** Pendientes cuya aparición actual es hoy, ordenados por hora. */
  async getTodayTasks(): Promise<Reminder[]> {
    const today = this.today();
    return (await this.repo.list()).filter((r) => r.status === 'pending' && r.date === today);
  }

  async getPending(): Promise<Reminder[]> {
    return (await this.repo.list()).filter((r) => r.status === 'pending');
  }

  async getOverdue(): Promise<Reminder[]> {
    const now = this.clock.now();
    const today = localDateOf(now);
    const time = localTimeOf(now);
    return (await this.getPending()).filter((r) => r.date < today || (r.date === today && r.time < time));
  }

  /** Historial de apariciones completadas (para copias de seguridad). */
  getCompletions(from?: LocalDate, to?: LocalDate) {
    return this.repo.listCompletions(from, to);
  }

  async getCompleted(limit = 50): Promise<Reminder[]> {
    return (await this.repo.list())
      .filter((r) => r.status === 'completed')
      .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
      .slice(0, limit);
  }

  /** Próximo recordatorio pendiente a partir de ahora. */
  async getNextReminder(): Promise<Reminder | null> {
    const now = this.clock.now();
    const today = localDateOf(now);
    const time = localTimeOf(now);
    const future = (await this.getPending()).filter((r) => r.date > today || (r.date === today && r.time >= time));
    future.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return future[0] ?? null;
  }

  async getUpcoming(days = 7, limit = 20): Promise<Reminder[]> {
    const today = this.today();
    const end = addDays(today, days);
    return (await this.getPending()).filter((r) => r.date > today && r.date <= end).slice(0, limit);
  }

  /** Apariciones (incluidas las de recordatorios repetitivos) en un rango de fechas. */
  async getOccurrences(from: LocalDate, to: LocalDate): Promise<Occurrence[]> {
    const [reminders, completions] = await Promise.all([this.repo.list(), this.repo.listCompletions(from, to)]);
    const done = new Set(completions.map((c) => `${c.reminderId}|${c.occurrenceDate}`));
    const out: Occurrence[] = [];
    for (const r of reminders) {
      if (r.recurrence.freq === 'none') {
        if (r.date >= from && r.date <= to) {
          out.push({ reminder: r, date: r.date, time: r.time, completed: r.status === 'completed' });
        }
        continue;
      }
      // Para los repetitivos completados (serie terminada) se muestran las apariciones hasta la última.
      for (const d of occurrencesBetween(r, from, to, 400)) {
        const completed = done.has(`${r.id}|${d}`) || (r.status === 'completed' && d <= r.date);
        out.push({ reminder: r, date: d, time: r.time, completed });
      }
    }
    out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return out;
  }

  async getDaySummary(): Promise<DaySummary> {
    const now = this.clock.now();
    const today = localDateOf(now);
    const time = localTimeOf(now);
    const [all, completions] = await Promise.all([this.repo.list(), this.repo.listCompletions(today, today)]);
    const pending = all.filter((r) => r.status === 'pending');
    const byId = new Map(all.map((r) => [r.id, r]));
    const completedToday: Occurrence[] = completions
      .filter((c) => byId.has(c.reminderId))
      .map((c) => {
        const reminder = byId.get(c.reminderId)!;
        return { reminder, date: c.occurrenceDate, time: reminder.time, completed: true };
      });
    const next =
      pending
        .filter((r) => r.date > today || (r.date === today && r.time >= time))
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] ?? null;
    return {
      today,
      todayPending: pending.filter((r) => r.date === today),
      overdue: pending.filter((r) => r.date < today),
      upcoming: pending.filter((r) => r.date > today && r.date <= addDays(today, 7)),
      completedToday,
      pendingCount: pending.length,
      completedCount: completedToday.length,
      next,
    };
  }

  /** Búsqueda aproximada por título (sin acentos ni mayúsculas). Útil para el asistente y JARVIS. */
  async findReminders(query: string, opts: { includeCompleted?: boolean } = {}): Promise<Reminder[]> {
    const q = normalizeText(query);
    if (!q) return [];
    const tokens = q.split(' ').filter((t) => t.length > 1 && !STOPWORDS.has(t));
    const all = await this.repo.list();
    const scored = all
      .filter((r) => opts.includeCompleted || r.status === 'pending')
      .map((r) => {
        const title = normalizeText(r.title);
        let score = title === q ? 100 : title.includes(q) ? 50 : 0;
        for (const t of tokens) if (title.includes(t)) score += 10;
        return { r, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (a.r.date + a.r.time).localeCompare(b.r.date + b.r.time));
    if (scored.length === 0) return [];
    const best = scored[0].score;
    return scored.filter((x) => x.score >= best * 0.6).map((x) => x.r);
  }

  // ---------- Mutaciones ----------
  async createReminder(input: ReminderInput): Promise<Reminder> {
    const v = validateReminderInput(input);
    if (!v.ok) throw new AppError('validation', Object.values(v.errors)[0] ?? 'Datos no válidos', v.errors);
    const n = v.value;
    const base = { startDate: n.date, recurrence: n.recurrence };
    const first = firstOccurrenceOnOrAfter(base, n.date);
    if (!first) throw new AppError('validation', 'La repetición no genera ninguna fecha', { recurrence: 'Sin apariciones' });
    const nowIso = this.clock.now().toISOString();
    const reminder: Reminder = {
      ...normalizeExtras(input),
      id: this.newId(),
      title: n.title,
      notes: n.notes,
      category: n.category,
      priority: n.priority,
      startDate: n.date,
      date: first,
      time: n.time,
      recurrence: n.recurrence,
      status: 'pending',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await this.repo.insert(reminder);
    await this.syncNotifications();
    this.emit({ type: 'created', reminder });
    return reminder;
  }

  async updateReminder(id: string, patch: ReminderPatch): Promise<Reminder> {
    const current = await this.getReminder(id);
    const scheduleChanged =
      (patch.date !== undefined && patch.date !== current.startDate) ||
      (patch.time !== undefined && patch.time !== current.time) ||
      (patch.recurrence !== undefined && JSON.stringify(patch.recurrence) !== JSON.stringify(current.recurrence));

    const merged: ReminderInput = {
      title: patch.title ?? current.title,
      notes: patch.notes ?? current.notes,
      category: patch.category ?? current.category,
      priority: patch.priority ?? current.priority,
      date: patch.date ?? current.startDate,
      time: patch.time ?? current.time,
      recurrence: patch.recurrence ?? current.recurrence,
    };
    const v = validateReminderInput(merged);
    if (!v.ok) throw new AppError('validation', Object.values(v.errors)[0] ?? 'Datos no válidos', v.errors);
    const n = v.value;

    let next: Reminder = {
      ...current,
      ...normalizeExtras(patch, current),
      title: n.title,
      notes: n.notes,
      category: n.category,
      priority: n.priority,
      time: n.time,
      recurrence: n.recurrence,
      updatedAt: this.clock.now().toISOString(),
    };
    if (scheduleChanged) {
      const base = { startDate: n.date, recurrence: n.recurrence };
      const first = firstOccurrenceOnOrAfter(base, n.date);
      if (!first) throw new AppError('validation', 'La repetición no genera ninguna fecha');
      // Si es repetitivo y ya estaba avanzado, mantenemos el progreso (no "resucitar" apariciones pasadas completadas).
      const resumeFrom = n.recurrence.freq !== 'none' && current.status === 'pending' ? maxDate(first, current.date) : first;
      const date = firstOccurrenceOnOrAfter(base, resumeFrom) ?? first;
      next = { ...next, startDate: n.date, date, status: 'pending', completedAt: null };
    }
    await this.repo.update(next);
    await this.syncNotifications();
    this.emit({ type: 'updated', reminder: next });
    return next;
  }

  /**
   * Completa la aparición actual. Si el recordatorio se repite, avanza a la
   * siguiente aparición (nunca a una ya pasada) y re-sincroniza avisos, de
   * modo que no se duplican notificaciones.
   */
  async completeReminder(id: string): Promise<Reminder> {
    const current = await this.getReminder(id);
    if (current.status === 'completed') return current;
    const nowIso = this.clock.now().toISOString();
    const today = this.today();
    await this.repo.addCompletion({ reminderId: id, occurrenceDate: current.date, completedAt: nowIso });

    let next: Reminder;
    if (current.recurrence.freq === 'none') {
      next = { ...current, status: 'completed', completedAt: nowIso, updatedAt: nowIso };
    } else {
      // Siguiente aparición posterior a la completada y nunca anterior a hoy
      // (si estaba vencida varios días, no se reactivan las apariciones ya pasadas).
      const from = maxDate(addDays(current.date, 1), today);
      const nextDate = firstOccurrenceOnOrAfter(current, from);
      next = nextDate
        ? { ...current, date: nextDate, updatedAt: nowIso }
        : { ...current, status: 'completed', completedAt: nowIso, updatedAt: nowIso };
    }
    await this.repo.update(next);
    await this.syncNotifications();
    this.emit({ type: 'completed', reminder: next, occurrenceDate: current.date });
    return next;
  }

  /** Deshace la última compleción (útil para "deshacer" en la UI). */
  async uncompleteReminder(id: string): Promise<Reminder> {
    const current = await this.getReminder(id);
    const completions = (await this.repo.listCompletions()).filter((c) => c.reminderId === id);
    const last = completions[completions.length - 1];
    const nowIso = this.clock.now().toISOString();
    let next: Reminder;
    if (last) {
      await this.repo.removeCompletion(id, last.occurrenceDate);
      next = { ...current, date: last.occurrenceDate, status: 'pending', completedAt: null, updatedAt: nowIso };
    } else {
      next = { ...current, status: 'pending', completedAt: null, updatedAt: nowIso };
    }
    await this.repo.update(next);
    await this.syncNotifications();
    this.emit({ type: 'uncompleted', reminder: next });
    return next;
  }

  async deleteReminder(id: string): Promise<void> {
    await this.getReminder(id);
    await this.repo.delete(id, this.clock.now().toISOString());
    await this.syncNotifications();
    this.emit({ type: 'deleted', id });
  }

  async snoozeReminder(id: string, minutes: number): Promise<Date> {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60) {
      throw new AppError('validation', 'Minutos de aplazamiento no válidos');
    }
    const r = await this.getReminder(id);
    return this.scheduler.snooze(r, minutes);
  }

  /** Tras aplicar cambios llegados de otro dispositivo: re-programa avisos y avisa a la UI. */
  async afterRemoteChanges(count: number): Promise<void> {
    if (count === 0) return;
    await this.syncNotifications();
    this.emit({ type: 'synced', count });
  }

  /**
   * Restaurar una copia: lo restaurado pasa a ser lo más reciente (para que la
   * sincronización no lo deshaga) y lo que no está en la copia se borra con lápida.
   */
  async restoreAll(reminders: Reminder[], completions: Parameters<ReminderRepository['replaceAll']>[1]): Promise<void> {
    const stamp = this.clock.now().toISOString();
    await this.repo.replaceAll(
      reminders.map((r) => ({ ...r, updatedAt: stamp })),
      completions,
      { tombstoneAt: stamp },
    );
    await this.syncNotifications();
    this.emit({ type: 'imported', count: reminders.length });
  }

  async importAll(reminders: Reminder[], completions: Parameters<ReminderRepository['replaceAll']>[1]): Promise<void> {
    await this.repo.replaceAll(reminders, completions);
    await this.syncNotifications();
    this.emit({ type: 'imported', count: reminders.length });
  }

  // ---------- Notificaciones ----------
  /**
   * Re-sincroniza las notificaciones con la base de datos. Un fallo aquí no
   * revierte el cambio de datos (el recordatorio queda guardado), pero se
   * registra para que la UI lo muestre.
   */
  async syncNotifications(): Promise<SyncReport | null> {
    try {
      const report = await this.scheduler.sync(await this.repo.list());
      this.lastSync = report;
      this.lastSyncError = null;
      return report;
    } catch (e) {
      this.lastSyncError = reportError(e, 'notifications');
      return null;
    }
  }

  getSyncStatus(): { report: SyncReport | null; error: AppError | null } {
    return { report: this.lastSync, error: this.lastSyncError };
  }
}

