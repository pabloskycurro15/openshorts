import { z } from 'zod';
import { DataNature, Provenance } from './provenance.ts';

export const IndicatorTopic = z.enum(['population', 'economy', 'employment', 'tourism', 'accommodation', 'business', 'transport', 'services']);

export const IndicatorDefinition = z
  .object({
    code: z.string().regex(/^[a-z0-9_.]+$/),
    name: z.string().min(1),
    topic: IndicatorTopic,
    unit: z.string().min(1),
    description: z.string().min(1),
  })
  .strict();
export type IndicatorDefinition = z.infer<typeof IndicatorDefinition>;

/**
 * Observación de un indicador. Tabla de sólo inserción: una revisión de la fuente
 * crea una nueva fila que referencia a la anterior (`supersedesId`).
 */
export const IndicatorObservation = z
  .object({
    id: z.uuid(),
    indicatorCode: z.string().min(1),
    cityId: z.string().min(1),
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    value: z.number().finite(),
    nature: DataNature,
    method: z.string().min(1).nullable(),
    provenance: Provenance,
    supersedesId: z.uuid().nullable(),
  })
  .strict()
  .refine((o) => o.periodStart <= o.periodEnd, { message: 'periodStart debe ser ≤ periodEnd', path: ['periodEnd'] })
  .refine((o) => o.nature === 'fact' || o.method !== null, { message: 'Las estimaciones requieren método', path: ['method'] });
export type IndicatorObservation = z.infer<typeof IndicatorObservation>;
