import type { SqlDatabase, SqlParam } from '../../src/data/SqlDatabase';
import { migrate } from '../../src/data/SqlDatabase';

/** Base de datos SQLite real en memoria (node:sqlite) con la misma interfaz que la app. */
export async function createTestDatabase(path = ':memory:'): Promise<SqlDatabase> {
  const { DatabaseSync } = (process as unknown as { getBuiltinModule(n: string): any }).getBuiltinModule('node:sqlite');
  const raw = new DatabaseSync(path);
  const db: SqlDatabase = {
    exec: async (sql) => raw.exec(sql),
    run: async (sql, params: SqlParam[] = []) => {
      raw.prepare(sql).run(...params);
    },
    all: async (sql, params: SqlParam[] = []) => raw.prepare(sql).all(...params),
    first: async (sql, params: SqlParam[] = []) => raw.prepare(sql).get(...params) ?? null,
    transaction: async (fn) => {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  await migrate(db);
  return db;
}
