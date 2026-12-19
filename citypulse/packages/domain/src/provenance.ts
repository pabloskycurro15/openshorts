import { z } from 'zod';

/**
 * Naturaleza epistemológica de cualquier dato o afirmación en CITYPULSE.
 * - fact:       dato publicado por una fuente identificable (p. ej. padrón INE).
 * - estimate:   cálculo derivado de hechos con un método documentado y versionado.
 * - hypothesis: conjetura (humana o de IA) que requiere verificación.
 * Ninguna pieza de la UI ni de la IA puede mostrar un dato sin esta etiqueta.
 */
export const DataNature = z.enum(['fact', 'estimate', 'hypothesis']);
export type DataNature = z.infer<typeof DataNature>;

const isoDateTime = z.iso.datetime({ offset: true });

/** Metadatos obligatorios de procedencia (requisito §10 del prompt maestro). */
export const Provenance = z
  .object({
    /** Identificador del catálogo de fuentes (tabla `sources`). */
    sourceId: z.string().min(1),
    /** Cuándo CITYPULSE obtuvo el dato. */
    retrievedAt: isoDateTime,
    /** Fecha de actualización declarada por la fuente; null si la fuente no la publica. */
    sourceUpdatedAt: isoDateTime.nullable(),
    /** Identificador original en la fuente (p. ej. `node/123` en OSM), si existe. */
    originalId: z.string().min(1).nullable(),
    /** Ejecución de ingesta que lo produjo (trazabilidad). */
    ingestionRunId: z.uuid().nullable(),
  })
  .strict();
export type Provenance = z.infer<typeof Provenance>;

/** Un valor siempre viaja con su naturaleza y su procedencia. */
export const Attributed = <T extends z.ZodType>(value: T) =>
  z
    .object({
      value,
      nature: DataNature,
      provenance: Provenance,
      /** Obligatorio para estimaciones e hipótesis: cómo se obtuvo. */
      method: z.string().min(1).nullable(),
    })
    .strict()
    .refine((a) => a.nature === 'fact' || a.method !== null, {
      message: 'Las estimaciones e hipótesis deben documentar su método',
      path: ['method'],
    });
