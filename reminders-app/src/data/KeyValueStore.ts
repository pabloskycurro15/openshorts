import type { SqlDatabase } from './SqlDatabase';

/** Almacén clave-valor sobre SQLite para preferencias (datos NO secretos). */
export class KeyValueStore {
  constructor(private readonly db: SqlDatabase) {}

  async get<T>(key: string): Promise<T | null> {
    const row = await this.db.first<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
    if (!row) return null;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    await this.db.run('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);
  }

  async remove(key: string): Promise<void> {
    await this.db.run('DELETE FROM kv WHERE key = ?', [key]);
  }
}
