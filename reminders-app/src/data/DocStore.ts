/**
 * Almacén local de documentos de la app (viajes, memoria, automatizaciones,
 * objetivos, preferencias de perfil…). Cada documento se identifica por
 * (tipo, id) y guarda JSON. Los borrados dejan lápida para sincronizarlos.
 *
 * Todo vive en el dispositivo. Solo sale de él si el usuario activa la copia
 * en su cuenta (y entonces únicamente hacia su propia cuenta, con RLS).
 */
import type { SqlDatabase } from './SqlDatabase';

export const DOC_KIND_RE = /^[a-z_]{2,32}$/;
export const DOC_ID_RE = /^[A-Za-z0-9_:-]{1,80}$/;
/** Tamaño máximo de un documento (coincide con el límite del servidor). */
export const DOC_MAX_BYTES = 256 * 1024;

export interface Doc<T = unknown> {
  kind: string;
  id: string;
  data: T;
  updatedAt: string;
}

export interface DocChange {
  kind: string;
  id: string;
  data: unknown;
  deleted: boolean;
  updatedAt: string;
}

interface Row {
  kind: string;
  id: string;
  data: string | null;
  deleted: number;
  updated_at: string;
}

export class DocError extends Error {}

export class DocStore {
  private listeners = new Set<(kind: string, origin: 'local' | 'remote') => void>();

  constructor(
    private readonly db: SqlDatabase,
    private readonly now: () => Date = () => new Date(),
  ) {}

  subscribe(listener: (kind: string, origin: 'local' | 'remote') => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(kind: string, origin: 'local' | 'remote' = 'local') {
    this.listeners.forEach((l) => {
      try {
        l(kind, origin);
      } catch {
        // un oyente roto no debe romper el guardado
      }
    });
  }

  private check(kind: string, id: string) {
    if (!DOC_KIND_RE.test(kind)) throw new DocError(`Tipo de documento no válido: ${kind}`);
    if (!DOC_ID_RE.test(id)) throw new DocError(`Identificador no válido: ${id}`);
  }

  /** Marca de tiempo estrictamente posterior a la anterior (evita empates). */
  private stamp(previous: string | null): string {
    let t = this.now().toISOString();
    if (previous && t <= previous) t = new Date(Date.parse(previous) + 1).toISOString();
    return t;
  }

  async list<T>(kind: string): Promise<Doc<T>[]> {
    const rows = await this.db.all<Row>('SELECT kind, id, data, deleted, updated_at FROM docs WHERE kind = ? AND deleted = 0 ORDER BY updated_at DESC', [kind]);
    const out: Doc<T>[] = [];
    for (const r of rows) {
      try {
        out.push({ kind: r.kind, id: r.id, data: JSON.parse(r.data ?? 'null') as T, updatedAt: r.updated_at });
      } catch {
        // documento dañado: se ignora en lugar de romper la pantalla
      }
    }
    return out;
  }

  async get<T>(kind: string, id: string): Promise<Doc<T> | null> {
    const r = await this.db.first<Row>('SELECT kind, id, data, deleted, updated_at FROM docs WHERE kind = ? AND id = ?', [kind, id]);
    if (!r || r.deleted) return null;
    try {
      return { kind, id, data: JSON.parse(r.data ?? 'null') as T, updatedAt: r.updated_at };
    } catch {
      return null;
    }
  }

  async put<T>(kind: string, id: string, data: T): Promise<Doc<T>> {
    this.check(kind, id);
    const json = JSON.stringify(data);
    if (json === undefined || (data !== null && typeof data !== 'object')) throw new DocError('El documento debe ser un objeto');
    if (json.length > DOC_MAX_BYTES) throw new DocError('El documento es demasiado grande');
    const prev = await this.db.first<{ updated_at: string }>('SELECT updated_at FROM docs WHERE kind = ? AND id = ?', [kind, id]);
    const updatedAt = this.stamp(prev?.updated_at ?? null);
    await this.db.run('INSERT OR REPLACE INTO docs (kind, id, data, deleted, updated_at) VALUES (?, ?, ?, 0, ?)', [kind, id, json, updatedAt]);
    this.emit(kind);
    return { kind, id, data, updatedAt };
  }

  async remove(kind: string, id: string): Promise<void> {
    const prev = await this.db.first<{ updated_at: string; deleted: number }>('SELECT updated_at, deleted FROM docs WHERE kind = ? AND id = ?', [kind, id]);
    if (!prev || prev.deleted) return;
    await this.db.run('UPDATE docs SET data = NULL, deleted = 1, updated_at = ? WHERE kind = ? AND id = ?', [this.stamp(prev.updated_at), kind, id]);
    this.emit(kind);
  }

  /** Cambios (incluidos borrados) posteriores a `since`; null = todos. */
  async changedSince(since: string | null): Promise<DocChange[]> {
    const rows = since
      ? await this.db.all<Row>('SELECT kind, id, data, deleted, updated_at FROM docs WHERE updated_at > ? ORDER BY updated_at', [since])
      : await this.db.all<Row>('SELECT kind, id, data, deleted, updated_at FROM docs ORDER BY updated_at');
    const out: DocChange[] = [];
    for (const r of rows) {
      let data: unknown = null;
      if (!r.deleted) {
        try {
          data = JSON.parse(r.data ?? 'null');
        } catch {
          continue;
        }
      }
      out.push({ kind: r.kind, id: r.id, data, deleted: !!r.deleted, updatedAt: r.updated_at });
    }
    return out;
  }

  /** Todos los documentos vivos (para copias de seguridad). */
  async all(): Promise<Doc[]> {
    return (await this.changedSince(null)).filter((c) => !c.deleted).map(({ kind, id, data, updatedAt }) => ({ kind, id, data, updatedAt }));
  }

  /** Aplica un cambio remoto: gana la marca más reciente. Devuelve si se aplicó. */
  async applyRemote(c: DocChange): Promise<boolean> {
    if (typeof c?.kind !== 'string' || typeof c.id !== 'string' || typeof c.updatedAt !== 'string') return false;
    if (!DOC_KIND_RE.test(c.kind) || !DOC_ID_RE.test(c.id) || Number.isNaN(Date.parse(c.updatedAt))) return false;
    const prev = await this.db.first<{ updated_at: string }>('SELECT updated_at FROM docs WHERE kind = ? AND id = ?', [c.kind, c.id]);
    if (prev && prev.updated_at >= c.updatedAt) return false;
    if (c.deleted) {
      if (!prev) return false;
      await this.db.run('UPDATE docs SET data = NULL, deleted = 1, updated_at = ? WHERE kind = ? AND id = ?', [c.updatedAt, c.kind, c.id]);
    } else {
      if (!c.data || typeof c.data !== 'object') return false;
      const json = JSON.stringify(c.data);
      if (json.length > DOC_MAX_BYTES) return false;
      await this.db.run('INSERT OR REPLACE INTO docs (kind, id, data, deleted, updated_at) VALUES (?, ?, ?, 0, ?)', [c.kind, c.id, json, c.updatedAt]);
    }
    this.emit(c.kind, 'remote');
    return true;
  }

  /** Sustituye todos los documentos (restaurar copia). Los que no estén quedan borrados. */
  async replaceAll(docs: Doc[]): Promise<void> {
    const stamp = this.now().toISOString();
    const kinds = new Set<string>();
    await this.db.transaction(async () => {
      const existing = await this.db.all<{ kind: string; id: string }>('SELECT kind, id FROM docs WHERE deleted = 0');
      const keep = new Set(docs.map((d) => `${d.kind}/${d.id}`));
      for (const e of existing) {
        if (!keep.has(`${e.kind}/${e.id}`)) {
          await this.db.run('UPDATE docs SET data = NULL, deleted = 1, updated_at = ? WHERE kind = ? AND id = ?', [stamp, e.kind, e.id]);
          kinds.add(e.kind);
        }
      }
      for (const d of docs) {
        if (!DOC_KIND_RE.test(d.kind) || !DOC_ID_RE.test(d.id) || !d.data || typeof d.data !== 'object') continue;
        await this.db.run('INSERT OR REPLACE INTO docs (kind, id, data, deleted, updated_at) VALUES (?, ?, ?, 0, ?)', [d.kind, d.id, JSON.stringify(d.data), stamp]);
        kinds.add(d.kind);
      }
    });
    kinds.forEach((k) => this.emit(k));
  }
}
