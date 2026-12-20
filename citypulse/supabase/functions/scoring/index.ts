// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.
// deno-lint-ignore-file
// @ts-nocheck
import { z } from "npm:zod@4.6.7";

// packages/domain/src/provenance.ts
/**
* Naturaleza epistemológica de cualquier dato o afirmación en CITYPULSE.
* - fact:       dato publicado por una fuente identificable (p. ej. padrón INE).
* - estimate:   cálculo derivado de hechos con un método documentado y versionado.
* - hypothesis: conjetura (humana o de IA) que requiere verificación.
* Ninguna pieza de la UI ni de la IA puede mostrar un dato sin esta etiqueta.
*/
const DataNature = z.enum([
	"fact",
	"estimate",
	"hypothesis"
]);
const isoDateTime = z.iso.datetime({ offset: true });
/** Metadatos obligatorios de procedencia (requisito §10 del prompt maestro). */
const Provenance = z.object({
	/** Identificador del catálogo de fuentes (tabla `sources`). */
	sourceId: z.string().min(1),
	/** Cuándo CITYPULSE obtuvo el dato. */
	retrievedAt: isoDateTime,
	/** Fecha de actualización declarada por la fuente; null si la fuente no la publica. */
	sourceUpdatedAt: isoDateTime.nullable(),
	/** Identificador original en la fuente (p. ej. `node/123` en OSM), si existe. */
	originalId: z.string().min(1).nullable(),
	/** Ejecución de ingesta que lo produjo (trazabilidad). */
	ingestionRunId: z.uuid().nullable()
}).strict();

// packages/domain/src/taxonomy.ts
/**
* Taxonomía sectorial interna (v1). Se mapea desde etiquetas OSM y, más adelante,
* desde CNAE para cruzar con estadísticas oficiales. Ampliable sin romper datos:
* los establecimientos guardan también sus etiquetas originales.
*/
const Sector = /* @__PURE__ */ z.enum([
	"food_drink",
	"accommodation",
	"retail_food",
	"retail_other",
	"health",
	"education",
	"personal_services",
	"professional",
	"leisure_culture",
	"sport",
	"transport",
	"public_services",
	"finance",
	"automotive",
	"other",
	"unclassified"
]);
/** Nombre de cada sector en español (UI, informes y textos generados del radar). */
const SECTOR_LABEL = {
	food_drink: "Restauración",
	accommodation: "Alojamiento",
	retail_food: "Comercio alimentación",
	retail_other: "Otro comercio",
	health: "Salud",
	education: "Educación",
	personal_services: "Servicios personales",
	professional: "Servicios profesionales",
	leisure_culture: "Ocio y cultura",
	sport: "Deporte",
	transport: "Transporte",
	public_services: "Servicios públicos",
	finance: "Banca y seguros",
	automotive: "Automoción",
	other: "Otros",
	unclassified: "Sin clasificar"
};
const RULES = [
	{
		key: "amenity",
		values: [
			"restaurant",
			"cafe",
			"bar",
			"pub",
			"fast_food",
			"ice_cream",
			"biergarten"
		],
		sector: "food_drink"
	},
	{
		key: "tourism",
		values: [
			"hotel",
			"hostel",
			"guest_house",
			"apartment",
			"motel",
			"camp_site",
			"chalet"
		],
		sector: "accommodation"
	},
	{
		key: "shop",
		values: [
			"supermarket",
			"convenience",
			"bakery",
			"butcher",
			"greengrocer",
			"seafood",
			"deli",
			"alcohol",
			"beverages"
		],
		sector: "retail_food"
	},
	{
		key: "amenity",
		values: [
			"pharmacy",
			"clinic",
			"doctors",
			"dentist",
			"hospital",
			"veterinary"
		],
		sector: "health"
	},
	{
		key: "healthcare",
		values: "*",
		sector: "health"
	},
	{
		key: "amenity",
		values: [
			"school",
			"kindergarten",
			"college",
			"university",
			"language_school",
			"driving_school"
		],
		sector: "education"
	},
	{
		key: "shop",
		values: [
			"hairdresser",
			"beauty",
			"massage",
			"tattoo",
			"laundry",
			"dry_cleaning"
		],
		sector: "personal_services"
	},
	{
		key: "office",
		values: "*",
		sector: "professional"
	},
	{
		key: "amenity",
		values: [
			"bank",
			"bureau_de_change",
			"money_transfer"
		],
		sector: "finance"
	},
	{
		key: "amenity",
		values: [
			"cinema",
			"theatre",
			"arts_centre",
			"nightclub",
			"library"
		],
		sector: "leisure_culture"
	},
	{
		key: "tourism",
		values: [
			"museum",
			"gallery",
			"theme_park",
			"zoo",
			"aquarium"
		],
		sector: "leisure_culture"
	},
	{
		key: "leisure",
		values: [
			"fitness_centre",
			"sports_centre",
			"golf_course",
			"dance",
			"water_park"
		],
		sector: "sport"
	},
	{
		key: "amenity",
		values: [
			"bus_station",
			"taxi",
			"car_rental",
			"bicycle_rental",
			"fuel",
			"charging_station"
		],
		sector: "transport"
	},
	{
		key: "amenity",
		values: [
			"townhall",
			"police",
			"post_office",
			"fire_station",
			"courthouse",
			"social_facility"
		],
		sector: "public_services"
	},
	{
		key: "shop",
		values: [
			"car",
			"car_repair",
			"car_parts",
			"tyres",
			"motorcycle"
		],
		sector: "automotive"
	},
	{
		key: "shop",
		values: "*",
		sector: "retail_other"
	}
];
/**
* Filtros de etiquetas para la consulta a OSM, derivados de las mismas reglas que
* clasifican (una sola fuente de verdad). Excluye a propósito lo que no es un
* establecimiento (cajeros, miradores, bancos de calle, pistas públicas…).
*/
const OSM_TAG_FILTERS = (() => {
	const byKey = /* @__PURE__ */ new Map();
	for (const r of RULES) {
		const cur = byKey.get(r.key);
		if (r.values === "*" || cur === "*") byKey.set(r.key, "*");
		else byKey.set(r.key, /* @__PURE__ */ new Set([...cur ?? [], ...r.values]));
	}
	return [...byKey].map(([key, v]) => ({
		key,
		values: v === "*" ? "*" : [...v].sort()
	}));
})();

// packages/domain/src/scoring.ts
/**
* Puntuaciones de oportunidad (requisito §8).
* IMPORTANTE: son índices ordinales 0–100 calculados de forma DETERMINISTA por código
* versionado a partir de datos almacenados. NO son probabilidades y NO los genera la IA.
* La IA puede explicarlos, nunca inventarlos.
*/
const ScoreKind = z.enum([
	"demand",
	"competition",
	"potential",
	"evidence_quality"
]);
const ScoreInput = z.object({
	name: z.string().min(1),
	value: z.number().finite(),
	/** Referencia a la observación/registro usado (p. ej. `indicator_observations:<uuid>`). */
	ref: z.string().min(1)
}).strict();
const Score = z.discriminatedUnion("status", [z.object({
	status: z.literal("computed"),
	kind: ScoreKind,
	value: z.number().int().min(0).max(100),
	methodVersion: z.string().min(1),
	inputs: z.array(ScoreInput).min(1),
	/** Entradas opcionales que faltaban: el valor es calculable pero menos robusto. */
	missingInputs: z.array(z.string())
}).strict(), z.object({
	status: z.literal("insufficient_data"),
	kind: ScoreKind,
	value: z.null(),
	methodVersion: z.string().min(1),
	inputs: z.array(ScoreInput),
	/** Entradas obligatorias ausentes: motivo por el que NO se calcula. */
	missingInputs: z.array(z.string()).min(1)
}).strict()]);
/**
* Ejecuta un método de puntuación. Si falta cualquier entrada obligatoria,
* devuelve `insufficient_data` en lugar de rellenar con supuestos.
*/
function runScoreMethod(method, available) {
	const byName = new Map(available.map((i) => [i.name, i]));
	const missingRequired = method.required.filter((n) => !byName.has(n));
	const used = [...method.required, ...method.optional].flatMap((n) => {
		const i = byName.get(n);
		return i ? [i] : [];
	});
	if (missingRequired.length > 0) return {
		status: "insufficient_data",
		kind: method.kind,
		value: null,
		methodVersion: method.version,
		inputs: used,
		missingInputs: missingRequired
	};
	const raw = method.compute(Object.fromEntries(used.map((i) => [i.name, i.value])));
	if (!Number.isFinite(raw)) throw new Error(`El método ${method.kind}@${method.version} devolvió un valor no finito`);
	return {
		status: "computed",
		kind: method.kind,
		value: Math.round(Math.min(100, Math.max(0, raw))),
		methodVersion: method.version,
		inputs: used,
		missingInputs: method.optional.filter((n) => !byName.has(n))
	};
}
const OpportunityCategory = z.enum([
	"high",
	"medium",
	"low",
	"insufficient_evidence"
]);
/** Umbral mínimo de calidad de evidencia para asignar categoría de potencial. */
const MIN_EVIDENCE_QUALITY = 40;
/**
* Categoría general. Sin evidencia suficiente no se categoriza el potencial,
* aunque el potencial se haya podido calcular.
*/
function categorize(potential, evidenceQuality) {
	if (evidenceQuality.status !== "computed" || evidenceQuality.value < 40) return "insufficient_evidence";
	if (potential.status !== "computed") return "insufficient_evidence";
	if (potential.value >= 70) return "high";
	if (potential.value >= 40) return "medium";
	return "low";
}

// packages/domain/src/opportunity.ts
/** Afirmación con su naturaleza explícita: hechos, estimaciones e hipótesis no se mezclan. */
const Claim = z.object({
	text: z.string().min(1),
	nature: DataNature,
	/** Referencias a registros que la respaldan. Un `fact` sin referencias no es válido. */
	refs: z.array(z.string().min(1))
}).strict().refine((c) => c.nature !== "fact" || c.refs.length > 0, {
	message: "Un hecho debe citar al menos un registro",
	path: ["refs"]
});
const OpportunityType = z.enum([
	"service_gap",
	"underserved_segment",
	"seasonal",
	"quality_gap",
	"location_gap",
	"trend"
]);
/** Ficha de oportunidad: los 13 campos del requisito §5 + puntuaciones §8. */
const Opportunity = z.object({
	id: z.uuid(),
	name: z.string().min(1),
	description: z.string().min(1),
	cityId: z.string().min(1),
	zoneId: z.uuid().nullable(),
	sector: Sector,
	type: OpportunityType,
	detectedNeed: Claim,
	evidence: z.array(Claim).min(1),
	dataUsed: z.array(z.string().min(1)).min(1),
	competitors: z.array(z.uuid()),
	advantages: z.array(Claim),
	risks: z.array(Claim),
	barriers: z.array(Claim),
	recommendations: z.array(Claim),
	analyzedAt: z.iso.datetime({ offset: true }),
	scores: z.object({
		demand: Score,
		competition: Score,
		potential: Score,
		evidenceQuality: Score
	}).strict().refine((s) => s.demand.kind === "demand" && s.competition.kind === "competition" && s.potential.kind === "potential" && s.evidenceQuality.kind === "evidence_quality", { message: "Cada puntuación debe corresponder a su tipo" }),
	category: OpportunityCategory,
	/** Aviso fijo: una oportunidad es una hipótesis de estudio, no un negocio garantizado. */
	disclaimer: z.literal("hypothesis_for_study")
}).strict();

// packages/domain/src/radar.ts
const RADAR_RULESET_VERSION = "radar-rules-v1";
const clamp01 = (x) => Math.min(1, Math.max(0, x));
/**
* Demanda v1: tamaño del público potencial en escala logarítmica.
* Base = residentes (+ plazas turísticas registradas en sectores orientados al visitante).
* 1.000 personas → 0; 10.000 → 50; 100.000 → 100. Las plazas son CAPACIDAD, no ocupación.
*/
const DEMAND_V1 = {
	kind: "demand",
	version: "demand-v1",
	required: ["population"],
	optional: ["tourist_places"],
	compute: (i) => {
		const base = (i.population ?? 0) + (i.tourist_places ?? 0);
		return base <= 1e3 ? 0 : 50 * Math.log10(base / 1e3);
	}
};
/** Densidad ajustada por cobertura: elementos OSM / cobertura estimada / (base / 1.000). */
function adjustedDensity(count, coverageRatio, base) {
	return count / coverageRatio / (base / 1e3);
}
/**
* Competencia v1: densidad ajustada del sector frente a la mediana de los municipios de
* referencia. Igual a la mediana → 50; el doble o más → 100; sin oferta → 0.
* Sin cobertura conocida o sin referencia NO se calcula (insufficient_data).
*/
const COMPETITION_V1 = {
	kind: "competition",
	version: "competition-v1",
	required: [
		"osm_count",
		"demand_base",
		"coverage_ratio",
		"peer_median_density"
	],
	optional: [],
	compute: (i) => {
		const d = adjustedDensity(i.osm_count, i.coverage_ratio, i.demand_base);
		const m = i.peer_median_density;
		if (m <= 0) return d > 0 ? 100 : 50;
		return 50 * d / m;
	}
};
/** Potencial v1: media de la demanda y del hueco de competencia (100 − competencia). */
const POTENTIAL_V1 = {
	kind: "potential",
	version: "potential-v1",
	required: ["demand", "competition"],
	optional: [],
	compute: (i) => .5 * i.demand + .5 * (100 - i.competition)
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
const EVIDENCE_QUALITY_V1 = {
	kind: "evidence_quality",
	version: "evidence-v1",
	required: ["independent_sources", "oldest_input_age_days"],
	optional: [
		"coverage_ratio",
		"coverage_sample",
		"peer_count"
	],
	compute: (i) => {
		const sources = 30 * Math.min(i.independent_sources, 3) / 3;
		const fresh = 30 * clamp01(1 - (i.oldest_input_age_days - 90) / 1005);
		const cov = i.coverage_ratio === void 0 ? 0 : 40 * Math.min(i.coverage_ratio / .9, 1) * Math.min((i.coverage_sample ?? 0) / 50, 1);
		const peers = i.peer_count === void 0 ? 1 : Math.min(i.peer_count, 3) / 3;
		return (sources + fresh + cov) * peers;
	}
};
/** Sectores evaluados (alojamiento queda fuera: es la propia referencia de cobertura). */
const RADAR_SECTORS = [
	"food_drink",
	"retail_food",
	"retail_other",
	"health",
	"education",
	"personal_services",
	"professional",
	"leisure_culture",
	"sport",
	"transport",
	"finance",
	"automotive"
];
/** Sectores cuya demanda incluye a los visitantes (se suman las plazas turísticas). */
const TOURIST_FACING = /* @__PURE__ */ new Set([
	"food_drink",
	"retail_food",
	"retail_other",
	"leisure_culture",
	"transport"
]);
/** Umbral de la regla R1: competencia ≤ 35 ⇔ densidad ajustada ≤ 70 % de la mediana de referencia. */
const R1_MAX_COMPETITION = 35;
/** Elementos mínimos (municipio + referencias) para comparar: por debajo es ruido. */
const R1_MIN_TOTAL_COUNT = 10;
/** Tope de competidores enlazados en la ficha. */
const MAX_COMPETITORS = 500;
function fmt(n, decimals = 0) {
	const [int, dec] = Math.abs(n).toFixed(decimals).split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	return `${n < 0 ? "−" : ""}${grouped}${dec ? `,${dec}` : ""}`;
}
const pct = (r) => `${fmt(r * 100)} %`;
const year = (d) => d.slice(0, 4);
const daysBetween = (from, to) => Math.max(0, Math.floor((to.getTime() - Date.parse(from)) / 864e5));
const median = (xs) => {
	const s = [...xs].sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const listNames = (names) => names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
const usable = (c, tourist) => c.population !== null && c.osm !== null && c.coverage !== null && c.coverage.ratio > 0 && (!tourist || c.touristPlaces !== null);
const baseOf = (c, tourist) => c.population.value + (tourist ? c.touristPlaces.value : 0);
const countOf = (c, s) => c.osm.sectors[s]?.count ?? 0;
function input(name, value, ref) {
	return {
		name,
		value,
		ref
	};
}
/** Regla R1 («service_gap»): densidad del sector claramente inferior a la de los municipios de referencia. */
function generateRadar(ctx, now) {
	const candidates = [];
	const evaluated = [];
	const skipped = [];
	for (const city of ctx.cities) for (const sector of RADAR_SECTORS) {
		const tourist = TOURIST_FACING.has(sector);
		const skip = (reason) => skipped.push({
			cityId: city.id,
			sector,
			reason
		});
		if (!city.population) {
			skip("Falta la población (INE)");
			continue;
		}
		if (!city.osm) {
			skip("No hay datos de OpenStreetMap");
			continue;
		}
		if (!city.coverage || city.coverage.ratio <= 0) {
			skip("Cobertura OSM desconocida: no se puede distinguir carencia de falta de datos");
			continue;
		}
		if (tourist && !city.touristPlaces) {
			skip("Faltan las plazas turísticas registradas");
			continue;
		}
		const target = city;
		const peers = ctx.cities.filter((p) => p.id !== city.id && usable(p, tourist));
		if (peers.length === 0) {
			skip("Sin municipios de referencia con datos comparables");
			continue;
		}
		const count = countOf(target, sector);
		const total = count + peers.reduce((s, p) => s + countOf(p, sector), 0);
		if (total < 10) {
			skip(`Muestra demasiado pequeña (${total} elementos entre todos los municipios)`);
			continue;
		}
		evaluated.push({
			cityId: city.id,
			sector
		});
		const base = baseOf(target, tourist);
		const peerDensities = peers.map((p) => adjustedDensity(countOf(p, sector), p.coverage.ratio, baseOf(p, tourist)));
		const peerMedian = median(peerDensities);
		const density = adjustedDensity(count, target.coverage.ratio, base);
		const peerRef = `derived:peer_median:${sector}:${peers.map((p) => p.id).join(",")}`;
		const baseRef = tourist ? `derived:population+tourist_places:${city.id}` : target.population.ref;
		const demandInputs = [input("population", target.population.value, target.population.ref)];
		if (tourist) demandInputs.push(input("tourist_places", target.touristPlaces.value, target.touristPlaces.ref));
		const demand = runScoreMethod(DEMAND_V1, demandInputs);
		const competition = runScoreMethod(COMPETITION_V1, [
			input("osm_count", count, target.osm.ref),
			input("demand_base", base, baseRef),
			input("coverage_ratio", target.coverage.ratio, target.coverage.ref),
			input("peer_median_density", peerMedian, peerRef)
		]);
		if (competition.status !== "computed" || competition.value > 35) continue;
		const potential = runScoreMethod(POTENTIAL_V1, [...demand.status === "computed" ? [input("demand", demand.value, `score:demand:${DEMAND_V1.version}`)] : [], input("competition", competition.value, `score:competition:${COMPETITION_V1.version}`)]);
		const compared = [target, ...peers];
		const dates = [
			target.population.date,
			target.osm.date,
			target.coverage.date,
			...tourist ? [target.touristPlaces.date] : []
		];
		const sourceIds = /* @__PURE__ */ new Set([
			target.population.sourceId,
			target.osm.sourceId,
			target.coverage.sourceId,
			...tourist ? [target.touristPlaces.sourceId] : []
		]);
		const worst = compared.reduce((w, c) => c.coverage.ratio < w.coverage.ratio ? c : w);
		const minSample = Math.min(...compared.map((c) => c.coverage.official));
		const evidenceQuality = runScoreMethod(EVIDENCE_QUALITY_V1, [
			input("independent_sources", sourceIds.size, `derived:sources:${[...sourceIds].sort().join(",")}`),
			input("oldest_input_age_days", Math.max(...dates.map((d) => daysBetween(d, now))), `derived:oldest:${dates.sort()[0]}`),
			input("coverage_ratio", worst.coverage.ratio, worst.coverage.ref),
			input("coverage_sample", minSample, `derived:coverage_sample:${compared.map((c) => c.id).join(",")}`),
			input("peer_count", peers.length, peerRef)
		]);
		candidates.push(buildCandidate({
			target,
			peers,
			sector,
			tourist,
			count,
			base,
			density,
			peerMedian,
			minSample,
			now,
			scores: {
				demand,
				competition,
				potential,
				evidenceQuality
			}
		}));
	}
	return {
		rulesetVersion: RADAR_RULESET_VERSION,
		candidates,
		evaluated,
		skipped
	};
}
function buildCandidate(a) {
	const { target: t, peers, sector, tourist } = a;
	const label = SECTOR_LABEL[sector];
	const lower = label.toLowerCase();
	const peerNames = listNames(peers.map((p) => p.name));
	const baseLabel = tourist ? "personas (residentes + plazas turísticas)" : "habitantes";
	const below = a.peerMedian > 0 ? 1 - a.density / a.peerMedian : 0;
	const cov = t.coverage;
	const fact = (text, refs) => ({
		text,
		nature: "fact",
		refs
	});
	const estimate = (text, refs) => ({
		text,
		nature: "estimate",
		refs
	});
	const hypothesis = (text, refs = []) => ({
		text,
		nature: "hypothesis",
		refs
	});
	const evidence = [
		fact(`${t.name}: ${fmt(a.count)} elementos de ${lower} en OpenStreetMap (datos a ${t.osm.date}).`, [t.osm.ref]),
		fact(`Población de ${t.name}: ${fmt(t.population.value)} habitantes (INE, 1 de enero de ${year(t.population.date)}).`, [t.population.ref]),
		...tourist ? [fact(`${t.name} tiene ${fmt(t.touristPlaces.value)} plazas turísticas registradas (Registro de Turismo de Andalucía, ${t.touristPlaces.date}).`, [t.touristPlaces.ref])] : [],
		...peers.map((p) => fact(`${p.name}: ${fmt(countOf(p, sector))} elementos de ${lower} en OpenStreetMap para ${fmt(baseOf(p, tourist))} ${baseLabel}.`, [
			p.osm.ref,
			p.population.ref,
			...tourist ? [p.touristPlaces.ref] : []
		])),
		estimate(`Cobertura estimada de OSM en ${t.name}: ${pct(cov.ratio)} (${fmt(cov.matched)} de ${fmt(cov.official)} alojamientos reglados localizados en OSM).`, [cov.ref]),
		estimate(`Densidad ajustada por cobertura: ${fmt(a.density, 2)} por 1.000 ${baseLabel} en ${t.name}, frente a una mediana de ${fmt(a.peerMedian, 2)} en ${peerNames}.`, [
			t.osm.ref,
			t.population.ref,
			cov.ref,
			...peers.flatMap((p) => [p.osm.ref, p.coverage.ref])
		])
	];
	const advantages = [];
	const risks = [hypothesis(`La diferencia puede deberse a que OSM recoge peor este sector en ${t.name} que en ${peerNames}: la cobertura sólo se mide con alojamientos.`, [cov.ref])];
	if (t.populationPast) {
		const g = t.population.value / t.populationPast.value - 1;
		const text = `La población ${g >= 0 ? "creció" : "bajó"} un ${fmt(Math.abs(g) * 100, 1)} % entre ${year(t.populationPast.date)} y ${year(t.population.date)} (INE).`;
		(g > 0 ? advantages : risks).push(fact(text, [t.populationPast.ref, t.population.ref]));
	}
	if (tourist) {
		advantages.push(estimate(`La capacidad turística registrada (${fmt(t.touristPlaces.value)} plazas) amplía la demanda potencial en temporada; son plazas, no ocupación.`, [t.touristPlaces.ref]));
		risks.push(hypothesis("Parte de la demanda depende de la temporada; sin datos mensuales (paro registrado o afiliación) no se puede medir la estacionalidad."));
	}
	if (a.minSample < 30) risks.push(hypothesis(`La cobertura se estima con una muestra pequeña (${fmt(a.minSample)} alojamientos reglados en el municipio con menos): el ajuste es poco fiable.`, [cov.ref]));
	if (peers.length < 3) risks.push(hypothesis(`Comparación con sólo ${peers.length} ${peers.length === 1 ? "municipio" : "municipios"} de referencia: no hay una referencia externa del sector.`));
	if (a.count === 0) risks.push(hypothesis(`OSM no recoge ningún elemento de este sector en ${t.name}: es más probable una laguna de datos que la ausencia real de negocios.`, [t.osm.ref]));
	const refs = [.../* @__PURE__ */ new Set([
		...evidence.flatMap((c) => c.refs),
		...advantages.flatMap((c) => c.refs),
		...risks.flatMap((c) => c.refs)
	])];
	return {
		ruleKey: `R1:${t.id}:${sector}`,
		name: `${label} en ${t.name}: oferta estimada por debajo de la referencia`,
		description: `Regla R1 (densidad frente a municipios de referencia). ${t.name} tiene ${fmt(a.count)} elementos de ${lower} en OpenStreetMap: ${fmt(a.density, 2)} por 1.000 ${baseLabel} una vez ajustada la cobertura, frente a una mediana de ${fmt(a.peerMedian, 2)} en ${peerNames}. Es una hipótesis de estudio, no una conclusión.`,
		cityId: t.id,
		zoneId: null,
		sector,
		type: "service_gap",
		detectedNeed: hypothesis(`Posible oferta insuficiente de ${lower} en ${t.name} respecto a ${peerNames}: la densidad estimada es un ${pct(below)} inferior.`, [t.osm.ref, t.population.ref]),
		evidence,
		dataUsed: refs,
		competitors: (t.osm.sectors[sector]?.ids ?? []).slice(0, 500),
		advantages,
		risks,
		barriers: [hypothesis("Antes de cualquier decisión hay que comprobar la licencia municipal de actividad y la normativa sectorial aplicable.")],
		recommendations: [
			hypothesis(`Contar sobre el terreno o en el censo municipal de actividades los establecimientos de ${lower} en ${t.name} y compararlos con los ${fmt(a.count)} de OSM.`),
			hypothesis("Revisar en el City Map dónde se concentran los existentes para localizar zonas sin oferta."),
			hypothesis("Repetir el análisis cuando haya más municipios de referencia o el directorio de establecimientos del IECA.")
		],
		analyzedAt: a.now.toISOString(),
		scores: a.scores,
		category: categorize(a.scores.potential, a.scores.evidenceQuality),
		disclaimer: "hypothesis_for_study"
	};
}

// supabase/functions/scoring/main.ts
/**
* Edge Function `scoring` (Deno): Opportunity Radar. Fuente: este archivo; `index.ts` es
* el BUNDLE generado con `npm run build:functions`.
*
* POST sin cuerpo, autorizado con:
*   `x-citypulse-cron: <secreto>` (Vault `citypulse_cron_secret`, desde pg_cron) o
*   `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
*
* Lee el contexto (`radar_context`), genera los candidatos con las reglas deterministas
* del dominio, los valida con el contrato `Opportunity` y los aplica (`radar_apply`).
* La IA no interviene. Escribe SÓLO mediante funciones `radar_*` (service_role).
*/
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-citypulse-cron",
	"Access-Control-Allow-Methods": "POST, OPTIONS"
};
var HttpError = class extends Error {
	status;
	constructor(status, message) {
		super(message);
		this.status = status;
	}
};
const errorMessage = (e) => e instanceof Error ? e.message : String(e);
function json(status, body) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			...CORS,
			"Content-Type": "application/json"
		}
	});
}
function env(name) {
	const v = Deno.env.get(name);
	if (!v) throw new HttpError(500, `Falta la variable de entorno ${name}`);
	return v;
}
const SUPABASE_URL = () => env("SUPABASE_URL");
const SERVICE_KEY = () => env("SUPABASE_SERVICE_ROLE_KEY");
const serviceHeaders = (extra = {}) => ({
	apikey: SERVICE_KEY(),
	Authorization: `Bearer ${SERVICE_KEY()}`,
	...extra
});
var RpcError = class extends Error {
	code;
	constructor(message, code) {
		super(message);
		this.code = code;
	}
};
async function rpc(fn, args) {
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
		method: "POST",
		headers: serviceHeaders({ "Content-Type": "application/json" }),
		body: JSON.stringify(args)
	});
	const text = await res.text();
	if (!res.ok) {
		let msg = text;
		let code;
		try {
			const e = JSON.parse(text);
			msg = e.message ?? text;
			code = e.code;
		} catch {}
		throw new RpcError(`${fn}: ${msg}`, code);
	}
	return text ? JSON.parse(text) : null;
}
async function authorize(req) {
	const cron = req.headers.get("x-citypulse-cron");
	if (cron) {
		if (await rpc("verify_cron_secret", { p_secret: cron })) return "cron";
		throw new HttpError(401, "Secreto de programación no válido");
	}
	const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
	if (!token || token === SERVICE_KEY()) throw new HttpError(401, "Se requiere sesión de administrador");
	const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? SERVICE_KEY();
	const u = await fetch(`${SUPABASE_URL()}/auth/v1/user`, { headers: {
		apikey: anon,
		Authorization: `Bearer ${token}`
	} });
	if (!u.ok) throw new HttpError(401, "Sesión no válida");
	const user = await u.json();
	if (!user.id || !/^[0-9a-f-]{36}$/.test(user.id)) throw new HttpError(401, "Sesión no válida");
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/app_admins?user_id=eq.${user.id}&select=user_id`, { headers: serviceHeaders() });
	if (!res.ok) throw new Error(`Consulta app_admins: HTTP ${res.status}`);
	if ((await res.json()).length !== 1) throw new HttpError(403, "Acceso restringido al administrador");
	return "manual";
}
const CandidateContract = Opportunity.omit({ id: true });
async function handle(req) {
	if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
	if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
	const trigger = await authorize(req);
	let runId;
	try {
		runId = await rpc("radar_begin", {
			p_trigger: trigger,
			p_ruleset_version: RADAR_RULESET_VERSION
		});
	} catch (e) {
		throw new HttpError(e instanceof RpcError && e.code === "55P03" ? 409 : 500, errorMessage(e));
	}
	try {
		const ctx = await rpc("radar_context", {});
		if (!ctx || !Array.isArray(ctx.cities)) throw new Error("radar_context devolvió una forma inesperada");
		const result = generateRadar(ctx, /* @__PURE__ */ new Date());
		for (const { ruleKey, ...c } of result.candidates) {
			const check = CandidateContract.safeParse(c);
			if (!check.success) throw new Error(`Candidato ${ruleKey} no cumple el contrato: ${check.error.issues[0]?.message ?? "desconocido"}`);
		}
		const applied = await rpc("radar_apply", {
			p_run_id: runId,
			p_result: {
				candidates: result.candidates,
				evaluated: result.evaluated
			}
		});
		const byCategory = {};
		for (const c of result.candidates) byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
		const stats = {
			rulesetVersion: result.rulesetVersion,
			cities: ctx.cities.length,
			evaluated: result.evaluated.length,
			candidates: result.candidates.length,
			byCategory,
			skipped: result.skipped,
			applied
		};
		await rpc("radar_finish", {
			p_run_id: runId,
			p_status: "succeeded",
			p_error: null,
			p_stats: stats
		});
		return json(200, {
			runId,
			status: "succeeded",
			stats
		});
	} catch (e) {
		const error = errorMessage(e);
		try {
			await rpc("radar_finish", {
				p_run_id: runId,
				p_status: "failed",
				p_error: error,
				p_stats: null
			});
		} catch {}
		return json(500, {
			runId,
			status: "failed",
			error
		});
	}
}
Deno.serve(async (req) => {
	try {
		return await handle(req);
	} catch (e) {
		return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
	}
});
