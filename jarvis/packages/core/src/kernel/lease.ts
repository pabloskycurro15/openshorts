import { randomUUID } from 'node:crypto';
import os from 'node:os';
import type { Database } from '../storage/db';

const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (err) { return (err as NodeJS.ErrnoException).code === 'EPERM'; }
};

/**
 * Turno exclusivo guardado en la base de datos: si dos JARVIS abren los mismos datos, solo uno
 * ejecuta lo programado. Se renueva en cada uso y caduca solo; si su proceso ya no existe, se releva al momento.
 */
export class Lease {
  private me = { holder: randomUUID(), host: os.hostname(), pid: process.pid };

  constructor(private db: Database, private name: string, private ttlMs = 120_000, private isAlive: (pid: number) => boolean = (pid) => pid !== process.pid && alive(pid)) {}

  acquire(now = Date.now()): boolean {
    const r = this.db.prepare('SELECT holder, host, pid FROM leases WHERE name = ?').get(this.name) as { holder: string; host: string; pid: number } | undefined;
    const dead = r && r.holder !== this.me.holder && r.host === this.me.host && !this.isAlive(r.pid) ? r.holder : '';
    // Una sola sentencia: aunque dos procesos lleguen a la vez, solo uno se lo queda.
    return this.db.prepare(`INSERT INTO leases (name, holder, host, pid, expires_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(name) DO UPDATE SET holder = excluded.holder, host = excluded.host, pid = excluded.pid, expires_at = excluded.expires_at
      WHERE leases.holder IN (excluded.holder, ?) OR leases.expires_at < ?`)
      .run(this.name, this.me.holder, this.me.host, this.me.pid, now + this.ttlMs, dead, now).changes === 1;
  }

  release(): void {
    this.db.prepare('DELETE FROM leases WHERE name = ? AND holder = ?').run(this.name, this.me.holder);
  }
}
