/**
 * Opportunity Radar v1: métodos de puntuación y generación de candidatos por reglas.
 *
 * Todo es DETERMINISTA y puro: mismas entradas → mismas oportunidades y puntuaciones.
 * La IA no interviene. Métodos documentados en docs/07-metodos-puntuacion.md.
 *
 * Límite deliberado: la única referencia de «carencia» son los OTROS municipios de la
 * plataforma, no promedios nacionales inventados. Con pocos municipios la comparación es
 * débil, y la calidad de la evidencia lo refleja.
 */
import type { Claim, Opportunity } from './opportunity.ts';
import { categorize, runScoreMethod, type Score, type ScoreInput, type ScoreMethod } from './scoring.ts';
import { SECTOR_LABEL, type Sector } from './taxonomy.ts';

export const RADAR_RULESET_VERSION = 'radar-rules-v1';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Demanda v1: tamaño del público potencial en escala logarítmica.
 * Base = residentes (+ plazas turísticas registradas en sectores orientados al visitante).
 * 1.000 personas → 0; 10.000 → 50; 100.000 → 100. Las plazas son CAPACIDAD, no ocupación.
 */
export const DEMAND_V1: ScoreMethod = {
  kind: 'demand',
  version: 'demand-v1',
  required: ['population'],
  optional: ['tourist_places'],
  compute: (i) => {
    const base = (i.population ?? 0) + (i.tourist_places ?? 0);
    return base <= 1000 ? 0 : 50 * Math.log10(base / 1000);
  },
};

/** Densidad ajustada por cobertura: elementos OSM / cobertura estimada / (base / 1.000). */
export function adjustedDensity(count: number, coverageRatio: number, base: number): number {
  return count / coverageRatio / (base / 1000);
}

/**
 * Competencia v1: densidad ajustada del sector frente a la mediana de los municipios de
 * referencia. Igual a la mediana → 50; el doble o más → 100; sin oferta → 0.
 * Sin cobertura conocida o sin referencia NO se calcula (insufficient_data).
 */
export const COMPETITION_V1: ScoreMethod = {
  kind: 'competition',
  version: 'competition-v1',
  required: ['osm_count', 'demand_base', 'coverage_ratio', 'peer_median_density'],
  optional: [],
  compute: (i) => {
    const d = adjustedDensity(i.osm_count!, i.coverage_ratio!, i.demand_base!);
    const m = i.peer_median_density!;
    if (m <= 0) return d > 0 ? 100 : 50;
    return (50 * d) / m;
  },
};

/** Potencial v1: media de la demanda y del hueco de competencia (100 − competencia). */
export const POTENTIAL_V1: ScoreMethod = {
  kind: 'potential',
  version: 'potential-v1',
  required: ['demand', 'competition'],
  optional: [],
  compute: (i) => 0.5 * i.demand! + 0.5 * (100 - i.competition!),
};

/**
 * Calidad de la evidencia v1 (0–100):
 *   base = fuentes independientes 30 × min(n, 3) / 3
 *        + frescura del dato más antiguo 30 (≤ 90 días; lineal hasta 0 a los 3 años)
 *        + cobertura OSM (la peor de los municipios comparados) 40 × min(r / 0,9, 1) × min(muestra / 50, 1)
 *   valor = base × min(municipios de referencia, 3) / 3   (sólo en reglas comparativas)
 * Una comparación con menos de 3 municipios de referencia no basta para categorizar:
 * con 1 referencia el valor queda, como mucho, en 33 (< 40 ⇒ «evidencia insuficiente»).
 */
export const EVIDENCE_QUALITY_V1: ScoreMethod = {
  kind: 'evidence_quality',
  version: 'evidence-v1',
  required: ['independent_sources', 'oldest_input_age_days'],
  optional: ['coverage_ratio', 'coverage_sample', 'peer_count'],
  compute: (i) => {
    const sources = (30 * Math.min(i.independent_sources!, 3)) / 3;
    const fresh = 30 * clamp01(1 - (i.oldest_input_age_days! - 90) / (1095 - 90));
    const cov = i.coverage_ratio === undefined ? 0
      : 40 * Math.min(i.coverage_ratio / 0.9, 1) * Math.min((i.coverage_sample ?? 0) / 50, 1);
    const peers = i.peer_count === undefined ? 1 : Math.min(i.peer_count, 3) / 3;
    return (sources + fresh + cov) * peers;
  },
};

export const RADAR_METHODS = [DEMAND_V1, COMPETITION_V1, POTENTIAL_V1, EVIDENCE_QUALITY_V1] as const;

/** Sectores evaluados (alojamiento queda fuera: es la propia referencia de cobertura). */
export const RADAR_SECTORS: readonly Sector[] = [
  'food_drink', 'retail_food', 'retail_other', 'health', 'education', 'personal_services',
  'professional', 'leisure_culture', 'sport', 'transport', 'finance', 'automotive',
];
/** Sectores cuya demanda incluye a los visitantes (se suman las plazas turísticas). */
export const TOURIST_FACING: ReadonlySet<Sector> = new Set<Sector>(['food_drink', 'retail_food', 'retail_other', 'leisure_culture', 'transport']);

/** Umbral de la regla R1: competencia ≤ 35 ⇔ densidad ajustada ≤ 70 % de la mediana de referencia. */
export const R1_MAX_COMPETITION = 35;
/** Elementos mínimos (municipio + referencias) para comparar: por debajo es ruido. */
export const R1_MIN_TOTAL_COUNT = 10;
/** Tope de competidores enlazados en la ficha. */
export const MAX_COMPETITORS = 500;

export interface RadarValue {
  value: number;
  /** Registro de origen, p. ej. `indicator_observations:<uuid>`. */
  ref: string;
  sourceId: string;
  /** Fecha a la que se refiere el dato (YYYY-MM-DD). */
  date: string;
}

export interface RadarCityContext {
  id: string;
  name: string;
  population: RadarValue | null;
  /** Población unos cinco años antes (tendencia). */
  populationPast: RadarValue | null;
  touristPlaces: RadarValue | null;
  osm: {
    ref: string;
    sourceId: string;
    date: string;
    sectors: Partial<Record<Sector, { count: number; ids: string[] }>>;
  } | null;
  coverage: { ratio: number; official: number; matched: number; ref: string; sourceId: string; date: string } | null;
}

export interface RadarContext {
  cities: RadarCityContext[];
}

export type RadarCandidate = Omit<Opportunity, 'id'> & { ruleKey: string };

export interface RadarResult {
  rulesetVersion: string;
  candidates: RadarCandidate[];
  /** Pares evaluados de verdad: sólo éstos pueden marcar como «ya no detectada» una oportunidad previa. */
  evaluated: { cityId: string; sector: Sector }[];
  skipped: { cityId: string; sector: Sector; reason: string }[];
}

function fmt(n: number, decimals = 0): string {
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, dec] = fixed.split('.');
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '−' : ''}${grouped}${dec ? `,${dec}` : ''}`;
}
const pct = (r: number) => `${fmt(r * 100)} %`;
const year = (d: string) => d.slice(0, 4);
const daysBetween = (from: string, to: Date) => Math.max(0, Math.floor((to.getTime() - Date.parse(from)) / 86_400_000));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const listNames = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`);

type Usable = RadarCityContext & { population: RadarValue; osm: NonNullable<RadarCityContext['osm']>; coverage: NonNullable<RadarCityContext['coverage']> };
const usable = (c: RadarCityContext, tourist: boolean): c is Usable =>
  c.population !== null && c.osm !== null && c.coverage !== null && c.coverage.ratio > 0 && (!tourist || c.touristPlaces !== null);
const baseOf = (c: Usable, tourist: boolean) => c.population.value + (tourist ? c.touristPlaces!.value : 0);
const countOf = (c: Usable, s: Sector) => c.osm.sectors[s]?.count ?? 0;

function input(name: string, value: number, ref: string): ScoreInput {
  return { name, value, ref };
}

/** Regla R1 («service_gap»): densidad del sector claramente inferior a la de los municipios de referencia. */
export function generateRadar(ctx: RadarContext, now: Date): RadarResult {
  const candidates: RadarCandidate[] = [];
  const evaluated: RadarResult['evaluated'] = [];
  const skipped: RadarResult['skipped'] = [];

  for (const city of ctx.cities) {
    for (const sector of RADAR_SECTORS) {
      const tourist = TOURIST_FACING.has(sector);
      const skip = (reason: string) => skipped.push({ cityId: city.id, sector, reason });
      if (!city.population) { skip('Falta la población (INE)'); continue; }
      if (!city.osm) { skip('No hay datos de OpenStreetMap'); continue; }
      if (!city.coverage || city.coverage.ratio <= 0) { skip('Cobertura OSM desconocida: no se puede distinguir carencia de falta de datos'); continue; }
      if (tourist && !city.touristPlaces) { skip('Faltan las plazas turísticas registradas'); continue; }
      const target = city as Usable;
      const peers = ctx.cities.filter((p): p is Usable => p.id !== city.id && usable(p, tourist));
      if (peers.length === 0) { skip('Sin municipios de referencia con datos comparables'); continue; }
      const count = countOf(target, sector);
      const total = count + peers.reduce((s, p) => s + countOf(p, sector), 0);
      if (total < R1_MIN_TOTAL_COUNT) { skip(`Muestra demasiado pequeña (${total} elementos entre todos los municipios)`); continue; }

      evaluated.push({ cityId: city.id, sector });
      const base = baseOf(target, tourist);
      const peerDensities = peers.map((p) => adjustedDensity(countOf(p, sector), p.coverage.ratio, baseOf(p, tourist)));
      const peerMedian = median(peerDensities);
      const density = adjustedDensity(count, target.coverage.ratio, base);
      const peerRef = `derived:peer_median:${sector}:${peers.map((p) => p.id).join(',')}`;
      const baseRef = tourist ? `derived:population+tourist_places:${city.id}` : target.population.ref;

      const demandInputs = [input('population', target.population.value, target.population.ref)];
      if (tourist) demandInputs.push(input('tourist_places', target.touristPlaces!.value, target.touristPlaces!.ref));
      const demand = runScoreMethod(DEMAND_V1, demandInputs);
      const competition = runScoreMethod(COMPETITION_V1, [
        input('osm_count', count, target.osm.ref),
        input('demand_base', base, baseRef),
        input('coverage_ratio', target.coverage.ratio, target.coverage.ref),
        input('peer_median_density', peerMedian, peerRef),
      ]);
      if (competition.status !== 'computed' || competition.value > R1_MAX_COMPETITION) continue;

      const potential = runScoreMethod(POTENTIAL_V1, [
        ...(demand.status === 'computed' ? [input('demand', demand.value, `score:demand:${DEMAND_V1.version}`)] : []),
        input('competition', competition.value, `score:competition:${COMPETITION_V1.version}`),
      ]);
      const compared = [target, ...peers];
      const dates = [target.population.date, target.osm.date, target.coverage.date, ...(tourist ? [target.touristPlaces!.date] : [])];
      const sourceIds = new Set([target.population.sourceId, target.osm.sourceId, target.coverage.sourceId, ...(tourist ? [target.touristPlaces!.sourceId] : [])]);
      const worst = compared.reduce((w, c) => (c.coverage.ratio < w.coverage.ratio ? c : w));
      const minSample = Math.min(...compared.map((c) => c.coverage.official));
      const evidenceQuality = runScoreMethod(EVIDENCE_QUALITY_V1, [
        input('independent_sources', sourceIds.size, `derived:sources:${[...sourceIds].sort().join(',')}`),
        input('oldest_input_age_days', Math.max(...dates.map((d) => daysBetween(d, now))), `derived:oldest:${dates.sort()[0]}`),
        input('coverage_ratio', worst.coverage.ratio, worst.coverage.ref),
        input('coverage_sample', minSample, `derived:coverage_sample:${compared.map((c) => c.id).join(',')}`),
        input('peer_count', peers.length, peerRef),
      ]);

      candidates.push(buildCandidate({ target, peers, sector, tourist, count, base, density, peerMedian, minSample, now,
        scores: { demand, competition, potential, evidenceQuality } }));
    }
  }
  return { rulesetVersion: RADAR_RULESET_VERSION, candidates, evaluated, skipped };
}

interface BuildArgs {
  target: Usable; peers: Usable[]; sector: Sector; tourist: boolean; count: number; base: number;
  density: number; peerMedian: number; minSample: number; now: Date;
  scores: { demand: Score; competition: Score; potential: Score; evidenceQuality: Score };
}

function buildCandidate(a: BuildArgs): RadarCandidate {
  const { target: t, peers, sector, tourist } = a;
  const label = SECTOR_LABEL[sector];
  const lower = label.toLowerCase();
  const peerNames = listNames(peers.map((p) => p.name));
  const baseLabel = tourist ? 'personas (residentes + plazas turísticas)' : 'habitantes';
  const below = a.peerMedian > 0 ? 1 - a.density / a.peerMedian : 0;
  const cov = t.coverage;
  const fact = (text: string, refs: string[]): Claim => ({ text, nature: 'fact', refs });
  const estimate = (text: string, refs: string[]): Claim => ({ text, nature: 'estimate', refs });
  const hypothesis = (text: string, refs: string[] = []): Claim => ({ text, nature: 'hypothesis', refs });

  const evidence: Claim[] = [
    fact(`${t.name}: ${fmt(a.count)} elementos de ${lower} en OpenStreetMap (datos a ${t.osm.date}).`, [t.osm.ref]),
    fact(`Población de ${t.name}: ${fmt(t.population.value)} habitantes (INE, 1 de enero de ${year(t.population.date)}).`, [t.population.ref]),
    ...(tourist ? [fact(`${t.name} tiene ${fmt(t.touristPlaces!.value)} plazas turísticas registradas (Registro de Turismo de Andalucía, ${t.touristPlaces!.date}).`, [t.touristPlaces!.ref])] : []),
    ...peers.map((p) => fact(`${p.name}: ${fmt(countOf(p, sector))} elementos de ${lower} en OpenStreetMap para ${fmt(baseOf(p, tourist))} ${baseLabel}.`, [p.osm.ref, p.population.ref, ...(tourist ? [p.touristPlaces!.ref] : [])])),
    estimate(`Cobertura estimada de OSM en ${t.name}: ${pct(cov.ratio)} (${fmt(cov.matched)} de ${fmt(cov.official)} alojamientos reglados localizados en OSM).`, [cov.ref]),
    estimate(`Densidad ajustada por cobertura: ${fmt(a.density, 2)} por 1.000 ${baseLabel} en ${t.name}, frente a una mediana de ${fmt(a.peerMedian, 2)} en ${peerNames}.`,
      [t.osm.ref, t.population.ref, cov.ref, ...peers.flatMap((p) => [p.osm.ref, p.coverage.ref])]),
  ];

  const advantages: Claim[] = [];
  const risks: Claim[] = [
    hypothesis(`La diferencia puede deberse a que OSM recoge peor este sector en ${t.name} que en ${peerNames}: la cobertura sólo se mide con alojamientos.`, [cov.ref]),
  ];
  if (t.populationPast) {
    const g = t.population.value / t.populationPast.value - 1;
    const text = `La población ${g >= 0 ? 'creció' : 'bajó'} un ${fmt(Math.abs(g) * 100, 1)} % entre ${year(t.populationPast.date)} y ${year(t.population.date)} (INE).`;
    (g > 0 ? advantages : risks).push(fact(text, [t.populationPast.ref, t.population.ref]));
  }
  if (tourist) {
    advantages.push(estimate(`La capacidad turística registrada (${fmt(t.touristPlaces!.value)} plazas) amplía la demanda potencial en temporada; son plazas, no ocupación.`, [t.touristPlaces!.ref]));
    risks.push(hypothesis('Parte de la demanda depende de la temporada; sin datos mensuales (paro registrado o afiliación) no se puede medir la estacionalidad.'));
  }
  if (a.minSample < 30) risks.push(hypothesis(`La cobertura se estima con una muestra pequeña (${fmt(a.minSample)} alojamientos reglados en el municipio con menos): el ajuste es poco fiable.`, [cov.ref]));
  if (peers.length < 3) risks.push(hypothesis(`Comparación con sólo ${peers.length} ${peers.length === 1 ? 'municipio' : 'municipios'} de referencia: no hay una referencia externa del sector.`));
  if (a.count === 0) risks.push(hypothesis(`OSM no recoge ningún elemento de este sector en ${t.name}: es más probable una laguna de datos que la ausencia real de negocios.`, [t.osm.ref]));

  const refs = [...new Set([...evidence.flatMap((c) => c.refs), ...advantages.flatMap((c) => c.refs), ...risks.flatMap((c) => c.refs)])];

  return {
    ruleKey: `R1:${t.id}:${sector}`,
    name: `${label} en ${t.name}: oferta estimada por debajo de la referencia`,
    description: `Regla R1 (densidad frente a municipios de referencia). ${t.name} tiene ${fmt(a.count)} elementos de ${lower} en OpenStreetMap: ${fmt(a.density, 2)} por 1.000 ${baseLabel} una vez ajustada la cobertura, frente a una mediana de ${fmt(a.peerMedian, 2)} en ${peerNames}. Es una hipótesis de estudio, no una conclusión.`,
    cityId: t.id,
    zoneId: null,
    sector,
    type: 'service_gap',
    detectedNeed: hypothesis(`Posible oferta insuficiente de ${lower} en ${t.name} respecto a ${peerNames}: la densidad estimada es un ${pct(below)} inferior.`, [t.osm.ref, t.population.ref]),
    evidence,
    dataUsed: refs,
    competitors: (t.osm.sectors[sector]?.ids ?? []).slice(0, MAX_COMPETITORS),
    advantages,
    risks,
    barriers: [hypothesis('Antes de cualquier decisión hay que comprobar la licencia municipal de actividad y la normativa sectorial aplicable.')],
    recommendations: [
      hypothesis(`Contar sobre el terreno o en el censo municipal de actividades los establecimientos de ${lower} en ${t.name} y compararlos con los ${fmt(a.count)} de OSM.`),
      hypothesis('Revisar en el City Map dónde se concentran los existentes para localizar zonas sin oferta.'),
      hypothesis('Repetir el análisis cuando haya más municipios de referencia o el directorio de establecimientos del IECA.'),
    ],
    analyzedAt: a.now.toISOString(),
    scores: a.scores,
    category: categorize(a.scores.potential, a.scores.evidenceQuality),
    disclaimer: 'hypothesis_for_study',
  };
}
