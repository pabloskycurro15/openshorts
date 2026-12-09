/**
 * Interfaz mínima de base de datos SQL. La app usa expo-sqlite; las pruebas
 * usan `node:sqlite`. Así la lógica de persistencia se prueba con SQLite real.
 */
export type SqlParam = string | number | null;

export interface SqlDatabase {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  transaction(fn: () => Promise<void>): Promise<void>;
}

interface Migration {
  version: number;
  sql: string;
}

/** Migraciones incrementales; nunca modificar una ya publicada, solo añadir nuevas. */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        priority TEXT NOT NULL,
        start_date TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT NOT NULL,
        recurrence TEXT NOT NULL,
        status TEXT NOT NULL,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reminders_date ON reminders(date);
      CREATE INDEX IF NOT EXISTS idx_reminders_status ON reminders(status);
      CREATE TABLE IF NOT EXISTS completions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reminder_id TEXT NOT NULL,
        occurrence_date TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        UNIQUE(reminder_id, occurrence_date)
      );
      CREATE INDEX IF NOT EXISTS idx_completions_reminder ON completions(reminder_id);
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `,
  },
  {
    // Lápidas: recuerdan qué se borró para propagarlo al sincronizar.
    version: 2,
    sql: `
      CREATE TABLE IF NOT EXISTS tombstones (
        id TEXT PRIMARY KEY NOT NULL,
        deleted_at TEXT NOT NULL
      );
    `,
  },
  {
    // Datos ampliados del recordatorio (perfil, duración, subtareas…) y un
    // almacén de documentos (viajes, memoria, automatizaciones, objetivos…).
    version: 3,
    sql: `
      ALTER TABLE reminders ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';
      CREATE TABLE IF NOT EXISTS docs (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT,
        deleted INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (kind, id)
      );
      CREATE INDEX IF NOT EXISTS idx_docs_updated ON docs(updated_at);
    `,
  },
];

export async function migrate(db: SqlDatabase): Promise<void> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (const m of MIGRATIONS) {
    if (m.version > current) {
      await db.transaction(async () => {
        await db.exec(m.sql);
        await db.exec(`PRAGMA user_version = ${m.version}`);
      });
    }
  }
}
