import { z } from 'zod';
import { Provenance } from './provenance.ts';
import { Sector } from './taxonomy.ts';

export const GeoPoint = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict();

/**
 * Establecimiento observado en una fuente. Un mismo negocio real puede aparecer en
 * varias fuentes: la deduplicación crea enlaces (`establishment_links`), nunca borra.
 * Ausencia en una fuente ≠ inexistencia del negocio.
 */
export const Establishment = z
  .object({
    id: z.uuid(),
    cityId: z.string().min(1),
    name: z.string().min(1).nullable(),
    sector: Sector,
    /** Etiquetas/atributos originales de la fuente, sin transformar. */
    rawAttributes: z.record(z.string(), z.string()),
    location: GeoPoint,
    /** `active` | `closed` | `unknown`: sólo `closed` si la fuente lo afirma. */
    status: z.enum(['active', 'closed', 'unknown']),
    provenance: Provenance,
  })
  .strict();
export type Establishment = z.infer<typeof Establishment>;
