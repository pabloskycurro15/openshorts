import type { DataNature } from './provenance.ts';
import { SECTOR_LABEL, type Sector } from './taxonomy.ts';

/**
 * City Comparator v1 (Fase 6). Funciones PURAS y deterministas: a partir de los valores
 * almacenados (con su identificador de observación o de ejecución) calcula las métricas
 * comparables. Ningún valor se rellena: si falta una entrada, el resultado es `missing`
 * con la lista de lo que falta. Método documentado en docs/08-comparador.md.
 *
 * Naturaleza de los derivados:
 *  - Operación aritmética entre HECHOS de la misma fuente y la misma fecha (o una serie de la
 *    misma fuente) → hecho derivado (`fact`), con su fórmula.
 *  - Combinación de fuentes o fechas distintas, o uso de una estimación (p. ej. la cobertura
 *    de OSM o una superficie calculada sobre un límite de OSM) → `estimate`.
 */
export const COMPARATOR_VERSION = 'comparator-v1';

export interface ComparatorObservation {
  id: string;
  code: string;
  value: number;
  nature: DataNature;
  method: string | null;
  periodStart: string;
  periodEnd: string;
  sourceId: string;
}
export interface ComparatorSeriesPoint {
  id: string;
  periodStart: string;
  periodEnd: string;
  value: number;
  nature: DataNature;
  sourceId: string;
}
export interface ComparatorCity {
  id: string;
  name: string;
  area: { km2: number; runId: string } | null;
  latest: ComparatorObservation[];
  population: ComparatorSeriesPoint[];
  establishments: { sourceId: string; runId: string; total: number; sectors: Partial<Record<string, number>> }[];
  coverage: { official: number; matched: number; rtaRunId: string | null; osmRunId: string | null } | null;
}

export type MetricResult =
  | { status: 'ok'; value: number; nature: DataNature; refs: string[]; formula: string | null; date: string | null }
  | { status: 'missing'; missing: string[] };

export type MetricGroup = 'population' | 'economy' | 'tourism' | 'business';
export interface MetricDef {
  id: string;
  label: string;
  unit: string;
  group: MetricGroup;
  /** Decimales al mostrar. */
  decimals: number;
  description: string;
  compute: (c: ComparatorCity) => MetricResult;
}

export const GROUP_LABEL: Record<MetricGroup, string> = {
  population: 'Población y territorio',
  economy: 'Renta y empleo',
  tourism: 'Alojamiento turístico',
  business: 'Actividad económica',
};

export const obsRef = (id: string) => `indicator_observations:${id}`;
export const runRef = (id: string) => `ingestion_runs:${id}`;
const missing = (...m: string[]): MetricResult => ({ status: 'missing', missing: m });
const latestOf = (c: ComparatorCity, code: string) => c.latest.find((o) => o.code === code) ?? null;
const ok = (value: number, nature: DataNature, refs: string[], formula: string | null, date: string | null): MetricResult =>
  Number.isFinite(value) ? { status: 'ok', value, nature, refs, formula, date } : missing('valor no calculable');
/** Un derivado sólo es hecho si todas sus entradas lo son y comparten fuente. */
const derivedNature = (obs: { nature: DataNature; sourceId: string }[], sameDate: boolean): DataNature =>
  sameDate && obs.every((o) => o.nature === 'fact') && new Set(obs.map((o) => o.sourceId)).size === 1 ? 'fact' : 'estimate';

function observed(code: string): (c: ComparatorCity) => MetricResult {
  return (c) => {
    const o = latestOf(c, code);
    return o ? ok(o.value, o.nature, [obsRef(o.id)], null, o.periodEnd) : missing(code);
  };
}

/** Variación porcentual de la población frente a exactamente `years` años antes. */
export function populationChange(c: ComparatorCity, years: number): MetricResult {
  if (c.population.length === 0) return missing('population.total');
  const last = c.population.reduce((a, b) => (b.periodStart > a.periodStart ? b : a));
  const target = `${Number(last.periodStart.slice(0, 4)) - years}${last.periodStart.slice(4)}`;
  const past = c.population.find((p) => p.periodStart === target && p.sourceId === last.sourceId);
  if (!past || past.value <= 0) return missing(`population.total ${target.slice(0, 4)}`);
  return ok(((last.value - past.value) / past.value) * 100, derivedNature([last, past], true),
    [obsRef(last.id), obsRef(past.id)], `(P${last.periodStart.slice(0, 4)} − P${target.slice(0, 4)}) / P${target.slice(0, 4)} × 100`, last.periodEnd);
}

/** Cobertura estimada de OSM: alojamientos reglados del Registro de Turismo con equivalente en OSM. */
export function osmCoverage(c: ComparatorCity): MetricResult {
  const cv = c.coverage;
  if (!cv || cv.official <= 0 || !cv.rtaRunId || !cv.osmRunId) return missing('cobertura OSM');
  return ok((cv.matched / cv.official) * 100, 'estimate', [runRef(cv.rtaRunId), runRef(cv.osmRunId)],
    `${cv.matched} de ${cv.official} alojamientos reglados con elemento OSM a ≤ 60 m`, null);
}

function perThousand(code: string, label: string): (c: ComparatorCity) => MetricResult {
  return (c) => {
    const x = latestOf(c, code);
    const p = latestOf(c, 'population.total');
    if (!x || !p) return missing(...(!x ? [code] : []), ...(!p ? ['population.total'] : []));
    if (p.value <= 0) return missing('population.total');
    return ok((x.value / p.value) * 1000, derivedNature([x, p], x.periodEnd === p.periodEnd), [obsRef(x.id), obsRef(p.id)],
      `${label} / población × 1.000`, x.periodEnd);
  };
}

export const COMPARATOR_METRICS: readonly MetricDef[] = [
  { id: 'population', label: 'Población empadronada', unit: 'personas', group: 'population', decimals: 0,
    description: 'Cifra oficial a 1 de enero (INE, Padrón).', compute: observed('population.total') },
  { id: 'population_change_5y', label: 'Variación de población en 5 años', unit: '%', group: 'population', decimals: 1,
    description: 'Comparación con el padrón de cinco años antes (misma fuente).', compute: (c) => populationChange(c, 5) },
  { id: 'population_change_10y', label: 'Variación de población en 10 años', unit: '%', group: 'population', decimals: 1,
    description: 'Comparación con el padrón de diez años antes (misma fuente).', compute: (c) => populationChange(c, 10) },
  { id: 'area', label: 'Superficie del término municipal', unit: 'km²', group: 'population', decimals: 1,
    description: 'Área geodésica del límite administrativo de OpenStreetMap. No es la cifra oficial del IGN.',
    compute: (c) => (c.area ? ok(c.area.km2, 'estimate', [runRef(c.area.runId)], 'Área geodésica del polígono del límite (OSM)', null) : missing('límite municipal')) },
  { id: 'density', label: 'Densidad de población', unit: 'hab./km²', group: 'population', decimals: 0,
    description: 'Población empadronada entre la superficie del límite de OSM.',
    compute: (c) => {
      const p = latestOf(c, 'population.total');
      if (!p || !c.area || c.area.km2 <= 0) return missing(...(!p ? ['population.total'] : []), ...(!c.area ? ['límite municipal'] : []));
      return ok(p.value / c.area.km2, 'estimate', [obsRef(p.id), runRef(c.area.runId)], 'población / superficie (límite OSM)', p.periodEnd);
    } },
  { id: 'household_income', label: 'Renta neta media por hogar', unit: '€', group: 'economy', decimals: 0,
    description: 'INE, Atlas de Distribución de Renta de los Hogares. Se publica con unos dos años de desfase: mira la fecha del dato.',
    compute: observed('economy.household_income_mean') },
  { id: 'registered_unemployed', label: 'Paro registrado', unit: 'personas', group: 'economy', decimals: 0,
    description: 'SEPE, demandantes parados al último día del mes. Es estacional: compara el mismo mes.',
    compute: observed('employment.registered_unemployed') },
  { id: 'unemployed_per_1000', label: 'Parados registrados por 1.000 residentes', unit: 'personas', group: 'economy', decimals: 1,
    description: 'NO es la tasa de paro (no hay población activa municipal publicada). Mezcla dos fuentes y fechas: estimación.',
    compute: perThousand('employment.registered_unemployed', 'parados registrados') },
  { id: 'hotel_overnight_stays', label: 'Pernoctaciones hoteleras del último mes publicado', unit: 'pernoctaciones', group: 'tourism', decimals: 0,
    description: 'INE, Encuesta de Ocupación Hotelera: sólo existe para los municipios que el INE publica como punto turístico. Sin dato = el INE no lo publica, no que no haya hoteles.',
    compute: observed('tourism.hotel_overnight_stays') },
  { id: 'registered_places', label: 'Plazas turísticas registradas', unit: 'plazas', group: 'tourism', decimals: 0,
    description: 'Registro de Turismo de Andalucía, incluidas las viviendas turísticas. Capacidad declarada, no ocupación.',
    compute: observed('accommodation.registered_places') },
  { id: 'places_per_1000', label: 'Plazas registradas por 1.000 residentes', unit: 'plazas', group: 'tourism', decimals: 0,
    description: 'Presión turística potencial. Mezcla dos fuentes y fechas distintas: estimación.',
    compute: perThousand('accommodation.registered_places', 'plazas registradas') },
  { id: 'registered_establishments', label: 'Alojamientos reglados (no viviendas)', unit: 'establecimientos', group: 'tourism', decimals: 0,
    description: 'Hoteles, hostales, apartamentos, campings y complejos rurales inscritos.', compute: observed('accommodation.registered_establishments') },
  { id: 'vut_units', label: 'Viviendas de uso turístico registradas', unit: 'viviendas', group: 'tourism', decimals: 0,
    description: 'Inscripciones de vivienda turística. Registro no equivale a actividad efectiva.', compute: observed('accommodation.vut_units') },
  { id: 'vut_share', label: 'Peso de la vivienda turística en las plazas', unit: '%', group: 'tourism', decimals: 1,
    description: 'Plazas en viviendas turísticas sobre el total de plazas registradas (misma fuente y fecha).',
    compute: (c) => {
      const v = latestOf(c, 'accommodation.vut_places');
      const t = latestOf(c, 'accommodation.registered_places');
      if (!v || !t || t.value <= 0) return missing(...(!v ? ['accommodation.vut_places'] : []), ...(!t ? ['accommodation.registered_places'] : []));
      return ok((v.value / t.value) * 100, derivedNature([v, t], v.periodEnd === t.periodEnd), [obsRef(v.id), obsRef(t.id)],
        'plazas en viviendas turísticas / plazas registradas × 100', v.periodEnd);
    } },
  { id: 'establishments_official', label: 'Establecimientos con actividad (directorio oficial)', unit: 'establecimientos', group: 'business', decimals: 0,
    description: 'IECA, Directorio de Empresas y Establecimientos, a 1 de enero. Recuento oficial de todos los sectores.',
    compute: observed('business.establishments_total') },
  { id: 'establishments_per_1000', label: 'Establecimientos por 1.000 residentes (directorio oficial)', unit: 'establecimientos', group: 'business', decimals: 1,
    description: 'Directorio del IECA / población empadronada. Mezcla dos fuentes y fechas: estimación.',
    compute: perThousand('business.establishments_total', 'establecimientos (IECA)') },
  { id: 'osm_total', label: 'Elementos de actividad en OSM', unit: 'elementos', group: 'business', decimals: 0,
    description: 'Hecho sobre OpenStreetMap, no censo de negocios: OSM depende de quién lo mapea.', compute: observed('business.osm_pois_total') },
  { id: 'osm_coverage', label: 'Cobertura estimada de OSM', unit: '%', group: 'business', decimals: 0,
    description: 'Proporción de alojamientos reglados presentes en OSM; se usa como aproximación para el resto de sectores.', compute: osmCoverage },
  { id: 'osm_per_1000_adjusted', label: 'Elementos OSM por 1.000 residentes (ajustado por cobertura)', unit: 'elementos', group: 'business', decimals: 1,
    description: 'Elementos OSM / cobertura estimada / población × 1.000. Estimación.',
    compute: (c) => {
      const o = latestOf(c, 'business.osm_pois_total');
      const p = latestOf(c, 'population.total');
      const cov = osmCoverage(c);
      const lack = [...(!o ? ['business.osm_pois_total'] : []), ...(!p ? ['population.total'] : []), ...(cov.status === 'missing' ? cov.missing : [])];
      if (lack.length > 0 || !o || !p || cov.status !== 'ok' || cov.value <= 0 || p.value <= 0) return missing(...(lack.length ? lack : ['valor no calculable']));
      return ok(o.value / (cov.value / 100) / (p.value / 1000), 'estimate', [obsRef(o.id), obsRef(p.id), ...cov.refs],
        'elementos OSM / cobertura / población × 1.000', o.periodEnd);
    } },
];

export interface ComparisonRow { metric: MetricDef; values: Record<string, MetricResult> }

export function compareCities(cities: readonly ComparatorCity[], metrics: readonly MetricDef[] = COMPARATOR_METRICS): ComparisonRow[] {
  return metrics.map((metric) => ({ metric, values: Object.fromEntries(cities.map((c) => [c.id, metric.compute(c)])) }));
}

/**
 * Sectores del comparador sectorial. El alojamiento queda fuera: es la referencia con la que se
 * estima la cobertura (ajustarlo por ella sería circular) y ya se compara con el registro oficial.
 */
export const COMPARATOR_SECTORS: readonly Sector[] = [
  'food_drink', 'retail_food', 'retail_other', 'health', 'education', 'personal_services',
  'professional', 'leisure_culture', 'sport', 'transport', 'finance', 'automotive', 'public_services',
];

export interface SectorCell { count: MetricResult; adjusted: MetricResult }
export interface SectorRow { sector: Sector; label: string; values: Record<string, SectorCell> }

/**
 * Elementos de OSM por sector: recuento (hecho sobre OSM) y densidad por 1.000 residentes
 * ajustada por la cobertura estimada (estimación). Sin OSM ⇒ `missing`, nunca 0.
 */
export function sectorComparison(cities: readonly ComparatorCity[]): SectorRow[] {
  return COMPARATOR_SECTORS.map((sector) => ({
    sector,
    label: SECTOR_LABEL[sector],
    values: Object.fromEntries(cities.map((c) => {
      const osm = c.establishments.find((e) => e.sourceId === 'osm.geofabrik');
      if (!osm) return [c.id, { count: missing('osm.geofabrik'), adjusted: missing('osm.geofabrik') }];
      const n = osm.sectors[sector] ?? 0;
      const count = ok(n, 'fact', [runRef(osm.runId)], null, null);
      const p = latestOf(c, 'population.total');
      const cov = osmCoverage(c);
      const adjusted = !p || p.value <= 0 || cov.status !== 'ok' || cov.value <= 0
        ? missing(...(!p ? ['population.total'] : []), ...(cov.status === 'missing' ? cov.missing : ['cobertura OSM']))
        : ok(n / (cov.value / 100) / (p.value / 1000), 'estimate', [runRef(osm.runId), obsRef(p.id), ...cov.refs],
          'elementos OSM del sector / cobertura / población × 1.000', null);
      return [c.id, { count, adjusted }];
    })),
  }));
}
