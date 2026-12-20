import { createHash } from 'node:crypto';

/**
 * Evita trabajos duplicados (JARVIS 2.0): si llega la misma orden mientras otra igual está en
 * marcha, se comparte la misma ejecución; y un resultado reciente se reutiliza durante `ttlMs`.
 * Clave = hash del texto normalizado + ámbito (no guarda el texto).
 */
export class DedupGuard<T> {
  private inflight = new Map<string, Promise<T>>();
  private recent = new Map<string, { at: number; value: T }>();

  constructor(private ttlMs = 10 * 60_000, private max = 500) {}

  static key(scope: string, text: string): string {
    const norm = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
    return createHash('sha256').update(`${scope}\n${norm}`).digest('hex');
  }

  /** ¿Hay un resultado reciente o una ejecución en curso para esta clave? */
  has(key: string): boolean {
    return this.inflight.has(key) || this.fresh(key) !== undefined;
  }

  async run(key: string, fn: () => Promise<T>): Promise<{ value: T; reused: boolean }> {
    const hit = this.fresh(key);
    if (hit !== undefined) return { value: hit, reused: true };
    const running = this.inflight.get(key);
    if (running) return { value: await running, reused: true };
    const p = fn();
    this.inflight.set(key, p);
    try {
      const value = await p;
      this.recent.set(key, { at: Date.now(), value });
      if (this.recent.size > this.max) this.recent.delete(this.recent.keys().next().value as string);
      return { value, reused: false };
    } finally {
      this.inflight.delete(key);
    }
  }

  forget(key: string) {
    this.recent.delete(key);
  }

  private fresh(key: string): T | undefined {
    const r = this.recent.get(key);
    if (!r) return undefined;
    if (Date.now() - r.at > this.ttlMs) {
      this.recent.delete(key);
      return undefined;
    }
    return r.value;
  }
}
