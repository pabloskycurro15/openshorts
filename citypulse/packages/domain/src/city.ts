import { z } from 'zod';

export const CityId = z.enum(['nerja', 'torrox']);
export type CityId = z.infer<typeof CityId>;

export const City = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    /** Código INE de municipio (5 dígitos). */
    ineCode: z.string().regex(/^\d{5}$/),
    province: z.string().min(1),
    /** Relación OSM del límite administrativo. */
    osmRelationId: z.number().int().positive(),
    /** [minLon, minLat, maxLon, maxLat] — solo para encuadre; el límite real es la geometría en BD. */
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  })
  .strict();
export type City = z.infer<typeof City>;

/**
 * Identificadores verificados el 2026-12-19 contra Nominatim (tags `ine:municipio`,
 * relación de límite administrativo). No se incluyen cifras de población:
 * esas proceden siempre del conector INE/IECA.
 */
export const SEED_CITIES: readonly City[] = [
  {
    id: 'nerja',
    name: 'Nerja',
    ineCode: '29075',
    province: 'Málaga',
    osmRelationId: 345092,
    bbox: [-3.9135136, 36.73756, -3.7659671, 36.8418374],
  },
  {
    id: 'torrox',
    name: 'Torrox',
    ineCode: '29091',
    province: 'Málaga',
    osmRelationId: 347400,
    bbox: [-4.0032205, 36.7260295, -3.9104841, 36.8149398],
  },
] as const;
