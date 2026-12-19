import { z } from 'zod';

/** Frecuencia REAL de publicación de la fuente; la ingesta nunca es más frecuente que esto. */
export const UpdateFrequency = z.enum(['continuous', 'daily', 'weekly', 'monthly', 'quarterly', 'annual', 'irregular']);
export type UpdateFrequency = z.infer<typeof UpdateFrequency>;

export const SourceKind = z.enum(['official_statistics', 'open_geodata', 'public_registry', 'municipal', 'public_web', 'api']);

export const Source = z
  .object({
    id: z.string().regex(/^[a-z0-9_.-]+$/),
    name: z.string().min(1),
    publisher: z.string().min(1),
    kind: SourceKind,
    homepage: z.url(),
    license: z.string().min(1),
    /** Texto de atribución exigido por la licencia (p. ej. ODbL para OSM). */
    attribution: z.string().min(1),
    updateFrequency: UpdateFrequency,
    /** Las condiciones de uso se han revisado y permiten el uso previsto. Sin esto, el conector no se activa. */
    termsReviewed: z.boolean(),
  })
  .strict();
export type Source = z.infer<typeof Source>;

const ORDER: Record<UpdateFrequency, number> = {
  continuous: 0, daily: 1, weekly: 2, monthly: 3, quarterly: 4, annual: 5, irregular: 6,
};

/**
 * Frecuencia de sincronización efectiva: nunca más frecuente que diaria,
 * ni más frecuente que lo que la fuente publica.
 */
export function effectiveSyncFrequency(source: Pick<Source, 'updateFrequency'>): Exclude<UpdateFrequency, 'continuous'> {
  if (ORDER[source.updateFrequency] <= ORDER.daily) return 'daily';
  return source.updateFrequency as Exclude<UpdateFrequency, 'continuous'>;
}

/** Un conector solo puede ejecutarse si las condiciones de uso están revisadas. */
export function canActivateConnector(source: Pick<Source, 'termsReviewed'>): boolean {
  return source.termsReviewed;
}
