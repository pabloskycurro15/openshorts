import * as SQLite from 'expo-sqlite';
import { migrate, type SqlDatabase, type SqlParam } from './SqlDatabase';

const DB_NAME = 'recordatorios.db';

/** Adaptador de expo-sqlite a la interfaz `SqlDatabase`. */
export function wrapExpoDatabase(db: SQLite.SQLiteDatabase): SqlDatabase {
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params: SqlParam[] = []) => {
      await db.runAsync(sql, params);
    },
    all: (sql, params: SqlParam[] = []) => db.getAllAsync(sql, params),
    first: (sql, params: SqlParam[] = []) => db.getFirstAsync(sql, params),
    transaction: (fn) => db.withTransactionAsync(fn),
  };
}

let opened: Promise<SqlDatabase> | null = null;

/** Abre (una sola vez) la base de datos local y aplica migraciones. */
export function openAppDatabase(): Promise<SqlDatabase> {
  if (!opened) {
    opened = (async () => {
      const raw = await SQLite.openDatabaseAsync(DB_NAME);
      await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const db = wrapExpoDatabase(raw);
      await migrate(db);
      return db;
    })().catch((e) => {
      opened = null;
      throw e;
    });
  }
  return opened;
}
