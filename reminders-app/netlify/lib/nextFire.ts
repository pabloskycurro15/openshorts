/**
 * "Próximo aviso": una pista barata (Netlify Blobs) para que la función que
 * corre cada minuto NO despierte la base de datos si todavía no toca nada.
 *
 * La base de datos sigue siendo la única fuente de verdad. La pista solo
 * evita consultas; ante cualquier duda (pista ausente, sucia, ilegible, error
 * de Blobs o más de una hora sin comprobar) se consulta la base de datos.
 *
 * Concurrencia, sin contadores ni lecturas-modificación-escritura:
 *  - Cuando un usuario cambia sus avisos se escribe a ciegas { dirty: true }
 *    DESPUÉS de guardar en la base de datos.
 *  - Solo la función programada escribe { at }, y solo si la pista no cambió
 *    desde que la leyó (onlyIfMatch / onlyIfNew). Si entre medias alguien la
 *    marcó como sucia, esa escritura falla y al minuto siguiente se vuelve a
 *    consultar. Así nunca se pierde un aviso.
 */

export interface MarkerValue {
  /** Hora (ISO) del próximo aviso pendiente, o null si no hay ninguno. */
  at?: string | null;
  /** true: alguien cambió avisos; hay que mirar la base de datos. */
  dirty?: boolean;
  /** Cuándo se consultó la base de datos por última vez (ISO). */
  checkedAt?: string;
}

/** Lo mínimo que necesitamos de un store de Blobs (permite tests con un falso). */
export interface MarkerStore {
  getWithMetadata(key: string, opts: { type: 'json' }): Promise<{ data: unknown; etag?: string } | null>;
  setJSON(key: string, value: unknown, opts?: { onlyIfMatch?: string; onlyIfNew?: boolean }): Promise<{ modified: boolean; etag?: string }>;
}

export const MARKER_KEY = 'next';
/** Red de seguridad: aunque la pista diga "nada pendiente", se mira cada hora. */
export const SAFETY_CHECK_MS = 60 * 60 * 1000;

export interface MarkerRead {
  value: MarkerValue | null;
  /** etag leído; null si la pista no existe; undefined si no se pudo leer. */
  etag: string | null | undefined;
}

export async function readMarker(store: MarkerStore): Promise<MarkerRead> {
  try {
    const entry = await store.getWithMetadata(MARKER_KEY, { type: 'json' });
    if (!entry) return { value: null, etag: null };
    const data = entry.data && typeof entry.data === 'object' ? (entry.data as MarkerValue) : null;
    return { value: data, etag: entry.etag ?? undefined };
  } catch (e) {
    console.error('next-fire read failed', e instanceof Error ? e.message : e);
    return { value: null, etag: undefined };
  }
}

/** ¿Hay que consultar la base de datos ahora? Ante la duda, sí. */
export function shouldCheckDatabase(read: MarkerRead, now: number): boolean {
  const v = read.value;
  if (!v || read.etag === undefined || v.dirty) return true;
  const checked = v.checkedAt ? Date.parse(v.checkedAt) : NaN;
  if (!Number.isFinite(checked) || now - checked >= SAFETY_CHECK_MS) return true;
  if (v.at === null) return false;
  if (typeof v.at !== 'string') return true;
  const at = Date.parse(v.at);
  return !Number.isFinite(at) || at <= now;
}

/**
 * Guarda la hora del próximo aviso, solo si nadie tocó la pista desde que la
 * leímos. Devuelve si se guardó (si no, la pista sigue sucia: es lo seguro).
 */
export async function saveNextFire(store: MarkerStore, read: MarkerRead, at: Date | null, now: Date): Promise<boolean> {
  if (read.etag === undefined) return false; // no sabemos qué hay: no tocar
  const value: MarkerValue = { at: at ? at.toISOString() : null, checkedAt: now.toISOString() };
  try {
    const opts = read.etag === null ? { onlyIfNew: true } : { onlyIfMatch: read.etag };
    const res = await store.setJSON(MARKER_KEY, value, opts);
    return res.modified;
  } catch (e) {
    console.error('next-fire save failed', e instanceof Error ? e.message : e);
    return false;
  }
}

/** Marca la pista como sucia (tras cambiar avisos). Reintenta un poco. */
export async function markDirty(store: MarkerStore, attempts = 3): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      await store.setJSON(MARKER_KEY, { dirty: true } satisfies MarkerValue);
      return true;
    } catch (e) {
      console.error('next-fire mark failed', e instanceof Error ? e.message : e);
    }
  }
  return false;
}
