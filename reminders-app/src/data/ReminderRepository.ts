import { normalizeExtras, pickExtras } from '../domain/extras';
import type { Completion, LocalDate, Recurrence, Reminder } from '../domain/types';
import { NO_RECURRENCE } from '../domain/types';
import { validateRecurrence } from '../domain/validation';
import { AppError } from '../utils/errors';
import type { SqlDatabase } from './SqlDatabase';

export interface ReminderRepository {
  list(): Promise<Reminder[]>;
  get(id: string): Promise<Reminder | null>;
  insert(r: Reminder): Promise<void>;
  update(r: Reminder): Promise<void>;
  /** Borra y deja una lápida (para propagar el borrado al sincronizar). */
  delete(id: string, deletedAt?: string): Promise<void>;
  addCompletion(c: Completion): Promise<void>;
  removeCompletion(reminderId: string, occurrenceDate: LocalDate): Promise<void>;
  listCompletions(from?: LocalDate, to?: LocalDate): Promise<Completion[]>;
  listTombstones(): Promise<{ id: string; deletedAt: string }[]>;
  /** Escribe un recordatorio llegado de la sincronización con sus compleciones. Atómico. */
  applyRemote(r: Reminder, completions: Completion[]): Promise<void>;
  /** Reemplaza todo (importación). Atómico. */
  replaceAll(reminders: Reminder[], completions: Completion[], opts?: { tombstoneAt?: string }): Promise<void>;
}

interface ReminderRow {
  id: string;
  title: string;
  notes: string;
  category: string;
  priority: string;
  start_date: string;
  date: string;
  time: string;
  recurrence: string;
  status: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  extra?: string;
}

function parseRecurrence(json: string): Recurrence {
  try {
    const res = validateRecurrence(JSON.parse(json));
    return res.ok ? res.value : { ...NO_RECURRENCE };
  } catch {
    return { ...NO_RECURRENCE };
  }
}

function parseExtra(json: string | undefined) {
  try {
    return normalizeExtras(json ? JSON.parse(json) : {});
  } catch {
    return normalizeExtras({});
  }
}

function rowToReminder(row: ReminderRow): Reminder {
  return {
    ...parseExtra(row.extra),
    id: row.id,
    title: row.title,
    notes: row.notes,
    category: row.category as Reminder['category'],
    priority: row.priority as Reminder['priority'],
    startDate: row.start_date,
    date: row.date,
    time: row.time,
    recurrence: parseRecurrence(row.recurrence),
    status: row.status === 'completed' ? 'completed' : 'pending',
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function reminderParams(r: Reminder) {
  return [
    r.title,
    r.notes,
    r.category,
    r.priority,
    r.startDate,
    r.date,
    r.time,
    JSON.stringify(r.recurrence),
    r.status,
    r.completedAt,
    r.createdAt,
    r.updatedAt,
    JSON.stringify(pickExtras(r)),
    r.id,
  ];
}

const INSERT_SQL = `INSERT INTO reminders
  (title, notes, category, priority, start_date, date, time, recurrence, status, completed_at, created_at, updated_at, extra, id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export class SqliteReminderRepository implements ReminderRepository {
  constructor(private readonly db: SqlDatabase) {}

  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw new AppError('storage', e instanceof Error ? e.message : String(e), e);
    }
  }

  list() {
    return this.guard(async () => {
      const rows = await this.db.all<ReminderRow>('SELECT * FROM reminders ORDER BY date, time');
      return rows.map(rowToReminder);
    });
  }

  get(id: string) {
    return this.guard(async () => {
      const row = await this.db.first<ReminderRow>('SELECT * FROM reminders WHERE id = ?', [id]);
      return row ? rowToReminder(row) : null;
    });
  }

  insert(r: Reminder) {
    return this.guard(() => this.db.run(INSERT_SQL, reminderParams(r)));
  }

  listTombstones() {
    return this.guard(async () => {
      const rows = await this.db.all<{ id: string; deleted_at: string }>('SELECT id, deleted_at FROM tombstones');
      return rows.map((r) => ({ id: r.id, deletedAt: r.deleted_at }));
    });
  }

  applyRemote(r: Reminder, completions: Completion[]) {
    return this.guard(() =>
      this.db.transaction(async () => {
        await this.db.run('DELETE FROM tombstones WHERE id = ?', [r.id]);
        await this.db.run('DELETE FROM completions WHERE reminder_id = ?', [r.id]);
        await this.db.run('DELETE FROM reminders WHERE id = ?', [r.id]);
        await this.db.run(INSERT_SQL, reminderParams(r));
        for (const c of completions) {
          await this.db.run('INSERT OR REPLACE INTO completions (reminder_id, occurrence_date, completed_at) VALUES (?, ?, ?)', [r.id, c.occurrenceDate, c.completedAt]);
        }
      }),
    );
  }

  update(r: Reminder) {
    return this.guard(() =>
      this.db.run(
        `UPDATE reminders SET title = ?, notes = ?, category = ?, priority = ?, start_date = ?, date = ?, time = ?,
         recurrence = ?, status = ?, completed_at = ?, created_at = ?, updated_at = ?, extra = ? WHERE id = ?`,
        reminderParams(r),
      ),
    );
  }

  delete(id: string, deletedAt = new Date().toISOString()) {
    return this.guard(() =>
      this.db.transaction(async () => {
        await this.db.run('DELETE FROM completions WHERE reminder_id = ?', [id]);
        await this.db.run('DELETE FROM reminders WHERE id = ?', [id]);
        await this.db.run('INSERT OR REPLACE INTO tombstones (id, deleted_at) VALUES (?, ?)', [id, deletedAt]);
      }),
    );
  }

  addCompletion(c: Completion) {
    return this.guard(() =>
      this.db.run(
        'INSERT OR REPLACE INTO completions (reminder_id, occurrence_date, completed_at) VALUES (?, ?, ?)',
        [c.reminderId, c.occurrenceDate, c.completedAt],
      ),
    );
  }

  removeCompletion(reminderId: string, occurrenceDate: LocalDate) {
    return this.guard(() =>
      this.db.run('DELETE FROM completions WHERE reminder_id = ? AND occurrence_date = ?', [reminderId, occurrenceDate]),
    );
  }

  listCompletions(from?: LocalDate, to?: LocalDate) {
    return this.guard(async () => {
      const rows = await this.db.all<{ reminder_id: string; occurrence_date: string; completed_at: string }>(
        `SELECT reminder_id, occurrence_date, completed_at FROM completions
         WHERE occurrence_date >= ? AND occurrence_date <= ? ORDER BY occurrence_date`,
        [from ?? '0000-00-00', to ?? '9999-12-31'],
      );
      return rows.map((r) => ({ reminderId: r.reminder_id, occurrenceDate: r.occurrence_date, completedAt: r.completed_at }));
    });
  }

  /** `tombstoneAt`: deja lápida de lo que desaparece (para que la sincronización lo borre también). */
  replaceAll(reminders: Reminder[], completions: Completion[], opts: { tombstoneAt?: string } = {}) {
    return this.guard(() =>
      this.db.transaction(async () => {
        if (opts.tombstoneAt) {
          const keep = new Set(reminders.map((r) => r.id));
          const existing = await this.db.all<{ id: string }>('SELECT id FROM reminders');
          for (const e of existing) {
            if (!keep.has(e.id)) await this.db.run('INSERT OR REPLACE INTO tombstones (id, deleted_at) VALUES (?, ?)', [e.id, opts.tombstoneAt]);
          }
          for (const r of reminders) await this.db.run('DELETE FROM tombstones WHERE id = ?', [r.id]);
        }
        await this.db.run('DELETE FROM completions');
        await this.db.run('DELETE FROM reminders');
        for (const r of reminders) await this.db.run(INSERT_SQL, reminderParams(r));
        for (const c of completions) {
          await this.db.run(
            'INSERT OR REPLACE INTO completions (reminder_id, occurrence_date, completed_at) VALUES (?, ?, ?)',
            [c.reminderId, c.occurrenceDate, c.completedAt],
          );
        }
      }),
    );
  }
}
