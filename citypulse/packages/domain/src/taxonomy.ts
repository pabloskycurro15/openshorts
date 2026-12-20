import { z } from 'zod';

/**
 * Taxonomía sectorial interna (v1). Se mapea desde etiquetas OSM y, más adelante,
 * desde CNAE para cruzar con estadísticas oficiales. Ampliable sin romper datos:
 * los establecimientos guardan también sus etiquetas originales.
 */
export const Sector = /* @__PURE__ */ z.enum([
  'food_drink',       // restauración
  'accommodation',    // alojamiento
  'retail_food',      // comercio alimentación
  'retail_other',     // otro comercio
  'health',           // salud
  'education',        // educación
  'personal_services',// servicios personales
  'professional',     // servicios profesionales
  'leisure_culture',  // ocio y cultura
  'sport',            // deporte
  'transport',        // transporte y movilidad
  'public_services',  // servicios públicos
  'finance',          // banca y seguros
  'automotive',       // automoción
  'other',
  'unclassified',
]);
export type Sector = z.infer<typeof Sector>;

/** Nombre de cada sector en español (UI, informes y textos generados del radar). */
export const SECTOR_LABEL: Record<Sector, string> = {
  food_drink: 'Restauración', accommodation: 'Alojamiento', retail_food: 'Comercio alimentación',
  retail_other: 'Otro comercio', health: 'Salud', education: 'Educación', personal_services: 'Servicios personales',
  professional: 'Servicios profesionales', leisure_culture: 'Ocio y cultura', sport: 'Deporte',
  transport: 'Transporte', public_services: 'Servicios públicos', finance: 'Banca y seguros',
  automotive: 'Automoción', other: 'Otros', unclassified: 'Sin clasificar',
};

type TagRule = { key: string; values: readonly string[] | '*'; sector: Sector };

const RULES: readonly TagRule[] = [
  { key: 'amenity', values: ['restaurant', 'cafe', 'bar', 'pub', 'fast_food', 'ice_cream', 'biergarten'], sector: 'food_drink' },
  { key: 'tourism', values: ['hotel', 'hostel', 'guest_house', 'apartment', 'motel', 'camp_site', 'chalet'], sector: 'accommodation' },
  { key: 'shop', values: ['supermarket', 'convenience', 'bakery', 'butcher', 'greengrocer', 'seafood', 'deli', 'alcohol', 'beverages'], sector: 'retail_food' },
  { key: 'amenity', values: ['pharmacy', 'clinic', 'doctors', 'dentist', 'hospital', 'veterinary'], sector: 'health' },
  { key: 'healthcare', values: '*', sector: 'health' },
  { key: 'amenity', values: ['school', 'kindergarten', 'college', 'university', 'language_school', 'driving_school'], sector: 'education' },
  { key: 'shop', values: ['hairdresser', 'beauty', 'massage', 'tattoo', 'laundry', 'dry_cleaning'], sector: 'personal_services' },
  { key: 'office', values: '*', sector: 'professional' },
  { key: 'amenity', values: ['bank', 'bureau_de_change', 'money_transfer'], sector: 'finance' },
  { key: 'amenity', values: ['cinema', 'theatre', 'arts_centre', 'nightclub', 'library'], sector: 'leisure_culture' },
  { key: 'tourism', values: ['museum', 'gallery', 'theme_park', 'zoo', 'aquarium'], sector: 'leisure_culture' },
  { key: 'leisure', values: ['fitness_centre', 'sports_centre', 'golf_course', 'dance', 'water_park'], sector: 'sport' },
  { key: 'amenity', values: ['bus_station', 'taxi', 'car_rental', 'bicycle_rental', 'fuel', 'charging_station'], sector: 'transport' },
  { key: 'amenity', values: ['townhall', 'police', 'post_office', 'fire_station', 'courthouse', 'social_facility'], sector: 'public_services' },
  { key: 'shop', values: ['car', 'car_repair', 'car_parts', 'tyres', 'motorcycle'], sector: 'automotive' },
  { key: 'shop', values: '*', sector: 'retail_other' },
];

/**
 * Filtros de etiquetas para la consulta a OSM, derivados de las mismas reglas que
 * clasifican (una sola fuente de verdad). Excluye a propósito lo que no es un
 * establecimiento (cajeros, miradores, bancos de calle, pistas públicas…).
 */
export const OSM_TAG_FILTERS: ReadonlyArray<{ key: string; values: readonly string[] | '*' }> = (() => {
  const byKey = new Map<string, Set<string> | '*'>();
  for (const r of RULES) {
    const cur = byKey.get(r.key);
    if (r.values === '*' || cur === '*') byKey.set(r.key, '*');
    else byKey.set(r.key, new Set([...(cur ?? []), ...r.values]));
  }
  return [...byKey].map(([key, v]) => ({ key, values: v === '*' ? '*' : [...v].sort() }));
})();

/** Clasifica un elemento OSM por sus etiquetas. La primera regla que encaja gana. */
export function sectorFromOsmTags(tags: Readonly<Record<string, string>>): Sector {
  for (const rule of RULES) {
    const v = tags[rule.key];
    if (v === undefined) continue;
    if (rule.values === '*' || rule.values.includes(v)) return rule.sector;
  }
  return 'unclassified';
}
