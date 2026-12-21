// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.
// deno-lint-ignore-file
// @ts-nocheck
import { z } from "npm:zod@4.6.7";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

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
const OpportunityCategory = z.enum([
	"high",
	"medium",
	"low",
	"insufficient_evidence"
]);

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

// packages/domain/src/agents.ts
/** Los seis agentes especializados (requisito §7). */
const AgentId = z.enum([
	"business_intelligence",
	"need_detector",
	"tourism_intelligence",
	"competitor_analyst",
	"geo_intelligence",
	"trend_analyst"
]);
/** Petición del orquestador a un agente: alcance acotado para evitar trabajo duplicado. */
const AgentTask = z.object({
	taskId: z.uuid(),
	runId: z.uuid(),
	agent: AgentId,
	question: z.string().min(1),
	cityIds: z.array(z.string().min(1)).min(1),
	sectors: z.array(z.string()).default([]),
	/** Resultados previos de otros agentes que este puede reutilizar (por taskId). */
	dependsOn: z.array(z.uuid()).default([])
}).strict();
/** Resultado estructurado y verificable de un agente. */
const AgentResult = z.object({
	taskId: z.uuid(),
	agent: AgentId,
	findings: z.array(Claim),
	/** Datos que el agente necesitaba y no encontró. */
	dataGaps: z.array(z.string()),
	/** Herramientas invocadas (para auditoría y reproducibilidad). */
	toolCalls: z.array(z.object({
		tool: z.string(),
		argsHash: z.string()
	}).strict()),
	status: z.enum([
		"ok",
		"partial",
		"failed"
	])
}).strict();

// packages/domain/src/assistant.ts
/**
* IA central (Fase 7): orquestador + 6 agentes con herramientas de SÓLO LECTURA.
*
* Este módulo es puro (sin SDK ni E/S): define las referencias citables, las herramientas,
* los esquemas de salida y el bucle de orquestación con dependencias inyectadas
* (`AIProvider`, `ToolExecutor`, `RefResolver`). La Edge Function `assistant` aporta las
* implementaciones reales (SDK oficial de Anthropic + RPC de Supabase); las pruebas usan
* dobles deterministas. Reglas:
*  - la IA no calcula puntuaciones ni inventa cifras: sólo puede citar registros que las
*    herramientas devolvieron y que existen en la BD (se comprueba antes de responder);
*  - toda afirmación lleva naturaleza (hecho / estimación / hipótesis);
*  - ausencia de datos ≠ ausencia de negocios (se indica en las instrucciones y en las
*    respuestas de las herramientas).
*/
const REF_BODY = `(?:(?:obs|est|opp|run):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|src:[a-z0-9_.-]{2,40})`;
/** Una referencia aislada (p. ej. en `refs` de un hallazgo). */
const REF_PATTERN = new RegExp(`^${REF_BODY}$`);
/** Citas en el texto de la respuesta: `[obs:…]`, admite varias separadas por comas: `[obs:…, src:ine.padron]`. */
const CITATION_GROUP = new RegExp(`\\[((?:${REF_BODY})(?:\\s*,\\s*${REF_BODY})*)\\]`, "g");
const Ref = z.string().regex(REF_PATTERN, "Referencia no válida");
/** Referencias que aparecen en cualquier valor (resultado de herramienta), recorriendo el JSON. */
function collectRefs(value, into = /* @__PURE__ */ new Set()) {
	if (typeof value === "string") {
		if (REF_PATTERN.test(value)) into.add(value);
	} else if (Array.isArray(value)) for (const v of value) collectRefs(v, into);
	else if (value && typeof value === "object") for (const v of Object.values(value)) collectRefs(v, into);
	return into;
}
const Finding = z.object({
	text: z.string().min(1).max(1200),
	nature: DataNature,
	refs: z.array(z.string()).max(20)
}).strict();
const AgentFindings = z.object({
	findings: z.array(Finding).max(15),
	dataGaps: z.array(z.string().max(400)).max(15)
}).strict();
const CityId$1 = z.string().regex(/^[a-z0-9-]{2,40}$/);
const Topic = z.enum([
	"population",
	"economy",
	"employment",
	"tourism",
	"accommodation",
	"business",
	"transport",
	"services"
]);
const IndicatorCode = z.string().regex(/^[a-z0-9_.]{3,80}$/);
const TOOL_INPUTS = {
	list_cities: z.object({}).strict(),
	latest_indicators: z.object({
		city: CityId$1,
		topic: Topic.nullable()
	}).strict(),
	indicator_series: z.object({
		city: CityId$1,
		code: IndicatorCode,
		limit: z.number().int().min(1).max(120)
	}).strict(),
	sector_counts: z.object({ city: CityId$1 }).strict(),
	search_establishments: z.object({
		city: CityId$1,
		sector: Sector.nullable(),
		query: z.string().max(60).nullable(),
		limit: z.number().int().min(1).max(50)
	}).strict(),
	list_opportunities: z.object({
		city: CityId$1.nullable(),
		sector: Sector.nullable()
	}).strict(),
	data_status: z.object({}).strict()
};
const TOOL_NAMES = Object.keys(TOOL_INPUTS);
const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
const sectorEnum = {
	type: "string",
	enum: [...Sector.options]
};
/** Definiciones enviadas al modelo (`strict: true` lo añade el proveedor). Orden fijo: favorece la caché. */
const TOOL_DEFINITIONS = {
	list_cities: {
		name: "list_cities",
		description: "Municipios disponibles (id, nombre, código INE). Úsala si no sabes el id de un municipio.",
		input_schema: {
			type: "object",
			properties: {},
			required: [],
			additionalProperties: false
		}
	},
	latest_indicators: {
		name: "latest_indicators",
		description: "Último valor de cada indicador de un municipio (población, renta, paro, pernoctaciones, establecimientos…), con periodo, naturaleza, fuente y referencia obs:… para citar. topic filtra por tema; null = todos.",
		input_schema: {
			type: "object",
			properties: {
				city: { type: "string" },
				topic: nullable({
					type: "string",
					enum: [...Topic.options]
				})
			},
			required: ["city", "topic"],
			additionalProperties: false
		}
	},
	indicator_series: {
		name: "indicator_series",
		description: "Serie histórica (más reciente primero) de un indicador en un municipio. Cada punto trae su referencia obs:…",
		input_schema: {
			type: "object",
			properties: {
				city: { type: "string" },
				code: { type: "string" },
				limit: {
					type: "integer",
					minimum: 1,
					maximum: 120
				}
			},
			required: [
				"city",
				"code",
				"limit"
			],
			additionalProperties: false
		}
	},
	sector_counts: {
		name: "sector_counts",
		description: "Establecimientos registrados por sector en un municipio según las fuentes cargadas (OSM, registros de turismo). Cuenta lo REGISTRADO, no el total real: un recuento bajo puede ser falta de datos.",
		input_schema: {
			type: "object",
			properties: { city: { type: "string" } },
			required: ["city"],
			additionalProperties: false
		}
	},
	search_establishments: {
		name: "search_establishments",
		description: "Busca establecimientos registrados de un municipio por sector y/o texto en el nombre. Devuelve referencias est:… y la fuente de cada uno.",
		input_schema: {
			type: "object",
			properties: {
				city: { type: "string" },
				sector: nullable(sectorEnum),
				query: nullable({ type: "string" }),
				limit: {
					type: "integer",
					minimum: 1,
					maximum: 50
				}
			},
			required: [
				"city",
				"sector",
				"query",
				"limit"
			],
			additionalProperties: false
		}
	},
	list_opportunities: {
		name: "list_opportunities",
		description: "Oportunidades del Opportunity Radar (generadas por reglas deterministas) con sus puntuaciones versionadas y referencia opp:… Las puntuaciones NO se recalculan ni se modifican.",
		input_schema: {
			type: "object",
			properties: {
				city: nullable({ type: "string" }),
				sector: nullable(sectorEnum)
			},
			required: ["city", "sector"],
			additionalProperties: false
		}
	},
	data_status: {
		name: "data_status",
		description: "Estado de las fuentes: activas, frecuencia de publicación, última ejecución (referencia run:…) y referencia src:… de cada fuente.",
		input_schema: {
			type: "object",
			properties: {},
			required: [],
			additionalProperties: false
		}
	}
};
const MAX_AGENTS_PER_RUN = 4;
const OrchestratorPlan = z.object({
	tasks: z.array(z.object({
		agent: AgentId,
		question: z.string().min(1).max(600)
	}).strict()).min(1).max(4),
	cities: z.array(CityId$1).max(10)
}).strict();
const ORCHESTRATOR_JSON_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: ["tasks", "cities"],
	properties: {
		tasks: {
			type: "array",
			description: `Entre 1 y ${4} tareas, una por agente, sin repetir agente.`,
			items: {
				type: "object",
				additionalProperties: false,
				required: ["agent", "question"],
				properties: {
					agent: {
						type: "string",
						enum: [...AgentId.options]
					},
					question: {
						type: "string",
						description: "Subpregunta concreta para ese agente."
					}
				}
			}
		},
		cities: {
			type: "array",
			items: { type: "string" },
			description: "Ids de municipio implicados (de la lista dada)."
		}
	}
};

// packages/domain/src/report.ts
/**
* Informes (Fase 8): construcción PURA del documento a partir de datos almacenados.
* El documento es un modelo neutro (títulos, párrafos, tablas, gráficos, afirmaciones y
* fuentes) que la Edge Function `reports` pinta en PDF. Aquí no se inventa nada:
* cada cifra procede de una entrada con referencia, y las fuentes del informe son
* exactamente las referencias usadas (resueltas en la BD antes de pintar).
*/
const ReportKind = z.enum([
	"opportunity",
	"comparison",
	"sector",
	"territorial",
	"research"
]);
const CityId = z.string().regex(/^[a-z0-9-]{2,40}$/);
const Uuid = z.uuid();
/** Parámetros de cada tipo de informe (validados en la función y en la web). */
const ReportRequest = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("territorial"),
		city: CityId
	}).strict(),
	z.object({
		kind: z.literal("comparison"),
		cities: z.array(CityId).min(2).max(6)
	}).strict(),
	z.object({
		kind: z.literal("sector"),
		sector: Sector,
		cities: z.array(CityId).min(1).max(6)
	}).strict(),
	z.object({
		kind: z.literal("opportunity"),
		opportunityId: Uuid
	}).strict(),
	z.object({
		kind: z.literal("research"),
		runId: Uuid
	}).strict()
]);
const DISCLAIMER = "Informe generado por CITYPULSE con datos almacenados de fuentes públicas. Cada cifra cita su registro; las estimaciones y las hipótesis se señalan como tales. La ausencia de registros no implica ausencia de negocios. Las oportunidades son hipótesis de estudio, no negocios garantizados.";
const Src = z.object({
	ref: z.string(),
	name: z.string(),
	publisher: z.string()
});
const IndicatorRow = z.object({
	ref: z.string(),
	code: z.string(),
	name: z.string(),
	topic: z.string(),
	unit: z.string(),
	value: z.number(),
	periodStart: z.string(),
	periodEnd: z.string(),
	nature: DataNature,
	method: z.string().nullable(),
	source: Src,
	retrievedAt: z.string()
});
const LatestIndicators = z.object({
	city: z.string(),
	indicators: z.array(IndicatorRow)
});
const Series = z.object({
	city: z.string(),
	code: z.string(),
	definition: z.object({
		name: z.string(),
		unit: z.string()
	}).nullable(),
	points: z.array(z.object({
		ref: z.string(),
		periodStart: z.string(),
		periodEnd: z.string(),
		value: z.number(),
		nature: DataNature
	}))
});
const SectorCounts = z.object({
	city: z.string(),
	population: z.object({
		ref: z.string(),
		value: z.number(),
		periodEnd: z.string()
	}).nullable(),
	sectors: z.array(z.object({
		sector: z.string(),
		registered: z.number(),
		sources: z.array(z.string())
	}))
});
const ClaimIn = z.object({
	text: z.string(),
	nature: DataNature,
	refs: z.array(z.string())
});
const ScoreIn = z.object({
	status: z.string(),
	value: z.number().nullable(),
	methodVersion: z.string()
}).passthrough();
const OpportunityItem = z.object({
	ref: z.string(),
	name: z.string(),
	city: z.string(),
	sector: z.string(),
	category: z.string(),
	description: z.string(),
	scores: z.record(z.string(), ScoreIn)
});
const Opportunities = z.object({ items: z.array(OpportunityItem) });
const CityRow = z.object({
	id: z.string(),
	name: z.string()
});
const OpportunityDetailIn = z.object({
	id: z.string(),
	name: z.string(),
	description: z.string(),
	cityId: z.string(),
	cityName: z.string(),
	sector: z.string(),
	type: z.string(),
	detectedNeed: ClaimIn,
	evidence: z.array(ClaimIn),
	advantages: z.array(ClaimIn),
	risks: z.array(ClaimIn),
	barriers: z.array(ClaimIn),
	recommendations: z.array(ClaimIn),
	analyzedAt: z.string(),
	category: z.string(),
	status: z.string(),
	competitorCount: z.number(),
	scores: z.record(z.string(), ScoreIn.extend({ missingInputs: z.array(z.string()).optional() })),
	sources: z.array(z.object({
		ref: z.string(),
		retrievedAt: z.string().nullable().optional()
	}).passthrough())
});
const ResearchIn = z.object({
	runId: z.string(),
	question: z.string(),
	model: z.string(),
	status: z.string(),
	startedAt: z.string(),
	finishedAt: z.string().nullable(),
	answer: z.object({
		text: z.string(),
		refs: z.array(z.object({
			ref: z.string(),
			label: z.string()
		}))
	}).nullable(),
	findings: z.array(z.object({
		agent: z.string(),
		status: z.string(),
		findings: z.array(ClaimIn),
		dataGaps: z.array(z.string())
	}))
});
function formatNumber(v, unit = "") {
	const digits = Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2;
	const s = v.toLocaleString("es-ES", {
		minimumFractionDigits: 0,
		maximumFractionDigits: digits,
		useGrouping: "always"
	});
	return unit ? `${s} ${unit}` : s;
}
function formatPeriodLabel(start, end) {
	const s = start.slice(0, 10);
	const e = end.slice(0, 10);
	if (s.slice(5) === "01-01" && e.slice(5) === "12-31" && s.slice(0, 4) === e.slice(0, 4)) return s.slice(0, 4);
	if (s === e) return s;
	if (s.slice(0, 7) === e.slice(0, 7)) return s.slice(0, 7);
	return `${s} – ${e}`;
}
const NATURE_ES = {
	fact: "Hecho",
	estimate: "Estimación",
	hypothesis: "Hipótesis"
};
const natureLabel = (n) => NATURE_ES[n];
const sectorName = (s) => s in SECTOR_LABEL ? SECTOR_LABEL[s] : s;
const maxDate = (dates, fallback) => dates.filter((d) => Boolean(d)).sort().at(-1) ?? fallback;
function finish(doc, extraRefs = []) {
	const refs = new Set(extraRefs);
	for (const b of doc.blocks) if (b.type === "claims") for (const c of b.items) for (const r of c.refs) refs.add(r);
	return {
		...doc,
		refs: [...refs],
		disclaimer: DISCLAIMER
	};
}
function indicatorTable(rows) {
	return {
		type: "table",
		columns: [
			"Indicador",
			"Valor",
			"Periodo",
			"Naturaleza",
			"Fuente"
		],
		align: [
			"left",
			"right",
			"left",
			"left",
			"left"
		],
		rows: rows.map((i) => [
			i.name,
			formatNumber(i.value, i.unit),
			formatPeriodLabel(i.periodStart, i.periodEnd),
			natureLabel(i.nature),
			i.source.name
		])
	};
}
function buildTerritorialReport(input, now) {
	const { city, latest, population, sectors, opportunities } = input;
	const blocks = [{
		type: "heading",
		text: "Indicadores"
	}];
	blocks.push(latest.indicators.length ? indicatorTable(latest.indicators) : {
		type: "paragraph",
		text: "No hay indicadores almacenados para este municipio.",
		muted: true
	});
	const pts = [...population.points].reverse();
	if (pts.length >= 2) blocks.push({
		type: "line",
		title: `${population.definition?.name ?? "Población"} (${city.name})`,
		unit: population.definition?.unit ?? "",
		points: pts.map((p) => ({
			label: p.periodStart.slice(0, 4),
			value: p.value
		}))
	});
	blocks.push({
		type: "heading",
		text: "Oferta registrada por sector"
	});
	blocks.push({
		type: "paragraph",
		text: "Recuento de establecimientos REGISTRADOS en las fuentes cargadas; no es el total real de negocios.",
		muted: true
	});
	const top = sectors.sectors.slice(0, 12);
	if (top.length) {
		blocks.push({
			type: "bars",
			title: "Establecimientos registrados",
			unit: "establecimientos",
			items: top.map((s) => ({
				label: sectorName(s.sector),
				value: s.registered
			}))
		});
		if (sectors.population) blocks.push({
			type: "table",
			columns: [
				"Sector",
				"Registrados",
				"Por 1.000 hab. (estimación)"
			],
			align: [
				"left",
				"right",
				"right"
			],
			rows: top.map((s) => [
				sectorName(s.sector),
				formatNumber(s.registered),
				formatNumber(s.registered / sectors.population.value * 1e3)
			])
		});
	} else blocks.push({
		type: "paragraph",
		text: "No hay establecimientos registrados.",
		muted: true
	});
	blocks.push({
		type: "heading",
		text: "Oportunidades abiertas del radar"
	});
	if (opportunities.items.length) blocks.push({
		type: "table",
		columns: [
			"Oportunidad",
			"Sector",
			"Categoría",
			"Potencial"
		],
		align: [
			"left",
			"left",
			"left",
			"right"
		],
		rows: opportunities.items.map((o) => [
			o.name,
			sectorName(o.sector),
			o.category,
			o.scores.potential?.value == null ? "sin datos" : String(o.scores.potential.value)
		])
	});
	else blocks.push({
		type: "paragraph",
		text: "No hay oportunidades abiertas para este municipio.",
		muted: true
	});
	const extra = collectRefs([
		latest,
		population.points,
		sectors,
		opportunities
	]);
	return finish({
		kind: "territorial",
		title: `Informe territorial: ${city.name}`,
		subtitle: "Indicadores, oferta registrada y oportunidades",
		generatedAt: now,
		dataAsOf: maxDate(latest.indicators.map((i) => i.retrievedAt), now),
		blocks
	}, extra);
}
function buildComparisonReport(input, now) {
	const names = input.cities.map((c) => c.city.name);
	const codes = /* @__PURE__ */ new Map();
	for (const c of input.cities) for (const i of c.latest.indicators) if (!codes.has(i.code)) codes.set(i.code, {
		name: i.name,
		unit: i.unit
	});
	const rows = [...codes.entries()].map(([code, def]) => [def.name, ...input.cities.map((c) => {
		const i = c.latest.indicators.find((x) => x.code === code);
		return i ? `${formatNumber(i.value, def.unit)} (${formatPeriodLabel(i.periodStart, i.periodEnd)})` : "sin datos";
	})]);
	const blocks = [
		{
			type: "heading",
			text: "Indicadores (último periodo disponible de cada municipio)"
		},
		{
			type: "paragraph",
			text: "Los periodos pueden diferir entre municipios: compárense con cautela.",
			muted: true
		},
		rows.length ? {
			type: "table",
			columns: ["Indicador", ...names],
			rows,
			align: ["left", ...names.map(() => "right")]
		} : {
			type: "paragraph",
			text: "Sin indicadores almacenados.",
			muted: true
		}
	];
	const pop = input.cities.map((c) => ({
		c,
		p: c.latest.indicators.find((i) => i.code === "population.total")
	}));
	if (pop.every((x) => x.p)) blocks.push({
		type: "bars",
		title: "Población (padrón)",
		unit: "habitantes",
		items: pop.map((x) => ({
			label: x.c.city.name,
			value: x.p.value
		}))
	});
	const sectorsAll = [...new Set(input.cities.flatMap((c) => c.sectors.sectors.map((s) => s.sector)))];
	if (sectorsAll.length && input.cities.every((c) => c.sectors.population)) {
		blocks.push({
			type: "heading",
			text: "Oferta registrada por 1.000 habitantes (estimación)"
		});
		blocks.push({
			type: "table",
			columns: ["Sector", ...names],
			align: ["left", ...names.map(() => "right")],
			rows: sectorsAll.map((s) => [sectorName(s), ...input.cities.map((c) => {
				return formatNumber((c.sectors.sectors.find((x) => x.sector === s)?.registered ?? 0) / c.sectors.population.value * 1e3);
			})])
		});
	}
	const extra = collectRefs(input.cities.map((c) => [c.latest, c.sectors]));
	return finish({
		kind: "comparison",
		title: `Comparación: ${names.join(" · ")}`,
		subtitle: "Indicadores y oferta registrada",
		generatedAt: now,
		dataAsOf: maxDate(input.cities.flatMap((c) => c.latest.indicators.map((i) => i.retrievedAt)), now),
		blocks
	}, extra);
}
function buildSectorReport(input, now) {
	const label = sectorName(input.sector);
	const blocks = [
		{
			type: "heading",
			text: "Oferta registrada"
		},
		{
			type: "paragraph",
			text: "Establecimientos REGISTRADOS en las fuentes cargadas; la cobertura de OpenStreetMap es incompleta.",
			muted: true
		},
		{
			type: "table",
			columns: [
				"Municipio",
				"Registrados",
				"Población",
				"Por 1.000 hab. (estimación)"
			],
			align: [
				"left",
				"right",
				"right",
				"right"
			],
			rows: input.cities.map((c) => {
				const n = c.sectors.sectors.find((s) => s.sector === input.sector)?.registered ?? 0;
				const p = c.sectors.population?.value;
				return [
					c.city.name,
					formatNumber(n),
					p ? formatNumber(p) : "sin datos",
					p ? formatNumber(n / p * 1e3) : "sin datos"
				];
			})
		}
	];
	if (input.cities.length > 1) blocks.push({
		type: "bars",
		title: `${label}: registrados`,
		unit: "establecimientos",
		items: input.cities.map((c) => ({
			label: c.city.name,
			value: c.sectors.sectors.find((s) => s.sector === input.sector)?.registered ?? 0
		}))
	});
	blocks.push({
		type: "heading",
		text: "Oportunidades abiertas del sector"
	});
	blocks.push(input.opportunities.items.length ? {
		type: "table",
		columns: [
			"Oportunidad",
			"Municipio",
			"Categoría"
		],
		rows: input.opportunities.items.map((o) => [
			o.name,
			o.city,
			o.category
		])
	} : {
		type: "paragraph",
		text: "No hay oportunidades abiertas en este sector.",
		muted: true
	});
	const extra = collectRefs([input.cities.map((c) => [c.sectors.population, c.sectors.sectors.find((s) => s.sector === input.sector)]), input.opportunities]);
	return finish({
		kind: "sector",
		title: `Análisis sectorial: ${label}`,
		subtitle: input.cities.map((c) => c.city.name).join(" · "),
		generatedAt: now,
		dataAsOf: now,
		blocks
	}, extra);
}
/** Las referencias del radar usan `indicator_observations:<id>` / `ingestion_runs:<id>`. */
function normalizeRadarRef(ref) {
	if (ref.startsWith("indicator_observations:")) return `obs:${ref.slice(23)}`;
	if (ref.startsWith("ingestion_runs:")) return `run:${ref.slice(15)}`;
	return ref;
}
function buildOpportunityReport(o, now) {
	const fix = (c) => ({
		...c,
		refs: c.refs.map(normalizeRadarRef)
	});
	const section = (title, items) => [{
		type: "heading",
		text: title
	}, items.length ? {
		type: "claims",
		items: items.map(fix)
	} : {
		type: "paragraph",
		text: "Sin elementos.",
		muted: true
	}];
	const scoreRows = Object.entries(o.scores).map(([k, s]) => [
		k,
		s.value == null ? "datos insuficientes" : String(s.value),
		s.methodVersion,
		(s.missingInputs ?? []).join(", ") || "—"
	]);
	const blocks = [
		{
			type: "paragraph",
			text: o.description
		},
		{
			type: "table",
			columns: [
				"Municipio",
				"Sector",
				"Tipo",
				"Categoría",
				"Estado",
				"Competidores registrados"
			],
			rows: [[
				o.cityName,
				sectorName(o.sector),
				o.type,
				o.category,
				o.status,
				String(o.competitorCount)
			]]
		},
		...section("Necesidad detectada", [o.detectedNeed]),
		...section("Evidencia", o.evidence),
		{
			type: "heading",
			text: "Puntuaciones (deterministas, versionadas)"
		},
		{
			type: "table",
			columns: [
				"Puntuación",
				"Valor",
				"Método",
				"Entradas que faltan"
			],
			rows: scoreRows,
			align: [
				"left",
				"right",
				"left",
				"left"
			]
		},
		{
			type: "bars",
			title: "Puntuaciones (0–100)",
			unit: "puntos",
			items: Object.entries(o.scores).filter(([, s]) => s.value != null).map(([k, s]) => ({
				label: k,
				value: s.value
			}))
		},
		...section("Ventajas", o.advantages),
		...section("Riesgos", o.risks),
		...section("Barreras", o.barriers),
		...section("Recomendaciones", o.recommendations)
	];
	return finish({
		kind: "opportunity",
		title: o.name,
		subtitle: `Informe de oportunidad · ${o.cityName} · análisis ${o.analyzedAt.slice(0, 10)}`,
		generatedAt: now,
		dataAsOf: maxDate(o.sources.map((s) => s.retrievedAt ?? null), o.analyzedAt),
		blocks
	}, o.sources.map((s) => normalizeRadarRef(s.ref)));
}
function buildResearchReport(r, now) {
	const blocks = [
		{
			type: "heading",
			text: "Pregunta"
		},
		{
			type: "paragraph",
			text: r.question
		},
		{
			type: "heading",
			text: "Respuesta del asistente"
		}
	];
	if (r.answer) for (const para of r.answer.text.split(/\n+/).map((s) => s.trim()).filter(Boolean)) blocks.push({
		type: "paragraph",
		text: para.replace(/^#+\s*/, "")
	});
	else blocks.push({
		type: "paragraph",
		text: "La ejecución no produjo respuesta.",
		muted: true
	});
	for (const f of r.findings) {
		blocks.push({
			type: "heading",
			text: `Agente ${f.agent} (${f.status})`
		});
		blocks.push(f.findings.length ? {
			type: "claims",
			items: f.findings
		} : {
			type: "paragraph",
			text: "Sin hallazgos verificados.",
			muted: true
		});
		if (f.dataGaps.length) blocks.push({
			type: "paragraph",
			text: `Lagunas de datos: ${f.dataGaps.join(" · ")}`,
			muted: true
		});
	}
	blocks.push({
		type: "paragraph",
		text: `Modelo ${r.model}; ejecución ${r.runId} (${r.status}).`,
		muted: true
	});
	return finish({
		kind: "research",
		title: "Informe de investigación",
		subtitle: r.question.slice(0, 120),
		generatedAt: now,
		dataAsOf: r.finishedAt ?? r.startedAt,
		blocks
	}, r.answer?.refs.map((x) => x.ref) ?? []);
}

// supabase/functions/reports/pdf.ts
/**
* Pinta un `ReportDoc` del dominio como PDF A4 con pdf-lib (JS puro: funciona en Deno y en
* Node para las pruebas). Gráficos vectoriales dibujados aquí; fuentes estándar Helvetica
* (WinAnsi): los caracteres no representables se sustituyen, nunca rompen el informe.
*/
const A4 = [595.28, 841.89];
const M = 48;
const W = A4[0] - 96;
const ORANGE = rgb(.96, .45, .09);
const INK = rgb(.1, .1, .12);
const MUTED = rgb(.42, .42, .46);
const RULE = rgb(.85, .85, .87);
const ZEBRA = rgb(.965, .965, .97);
const CITE = /\[((?:obs|est|opp|run|src):[^\]]+)\]/g;
/** Sustituye las citas `[obs:…, src:…]` por su número en la lista de fuentes. */
function numberCitations(text, index) {
	return text.replace(CITE, (_m, g) => {
		const nums = g.split(",").map((s) => index.get(s.trim())).filter((n) => n !== void 0);
		return nums.length ? `[${[...new Set(nums)].sort((a, b) => a - b).join(", ")}]` : "";
	});
}
var Writer = class {
	pdf;
	font;
	bold;
	header;
	page;
	y = 0;
	pageNo = 0;
	safe = /* @__PURE__ */ new Map();
	constructor(pdf, font, bold, header) {
		this.pdf = pdf;
		this.font = font;
		this.bold = bold;
		this.header = header;
		this.newPage();
	}
	newPage() {
		this.page = this.pdf.addPage(A4);
		this.pageNo++;
		this.y = A4[1] - M;
		if (this.pageNo > 1) {
			this.page.drawText(this.clean(this.header, this.font), {
				x: M,
				y: A4[1] - 28,
				size: 8,
				font: this.font,
				color: MUTED
			});
			this.y -= 6;
		}
	}
	/** Deja sólo caracteres que la fuente puede codificar. */
	clean(text, font) {
		let out = "";
		for (const ch of text.replace(/\s+/g, " ")) {
			const key = ch;
			let ok = this.safe.get(key);
			if (ok === void 0) {
				try {
					font.widthOfTextAtSize(ch, 10);
					ok = true;
				} catch {
					ok = false;
				}
				this.safe.set(key, ok);
			}
			out += ok ? ch : ch === "≈" ? "~" : ch === "→" ? "->" : ch === "≥" ? ">=" : ch === "≤" ? "<=" : "?";
		}
		return out;
	}
	wrap(text, font, size, width) {
		const words = this.clean(text, font).split(" ");
		const lines = [];
		let line = "";
		for (const w of words) {
			const t = line ? `${line} ${w}` : w;
			if (font.widthOfTextAtSize(t, size) <= width) {
				line = t;
				continue;
			}
			if (line) lines.push(line);
			let rest = w;
			while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
				let n = rest.length;
				while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
				lines.push(rest.slice(0, n));
				rest = rest.slice(n);
			}
			line = rest;
		}
		if (line) lines.push(line);
		return lines.length ? lines : [""];
	}
	ensure(h) {
		if (this.y - h < 68) this.newPage();
	}
	text(text, opts = {}) {
		const size = opts.size ?? 10;
		const font = opts.font ?? this.font;
		const indent = opts.indent ?? 0;
		for (const line of this.wrap(text, font, size, W - indent)) {
			this.ensure(size * 1.4);
			this.page.drawText(line, {
				x: M + indent,
				y: this.y - size,
				size,
				font,
				color: opts.color ?? INK
			});
			this.y -= size * 1.4;
		}
		this.y -= opts.gap ?? 4;
	}
};
function drawTable(w, b) {
	const size = 8.5;
	const n = b.columns.length;
	const natural = b.columns.map((c, i) => Math.max(40, ...[c, ...b.rows.map((r) => r[i] ?? "")].map((t) => Math.min(220, w.font.widthOfTextAtSize(w.clean(t, w.font), size) + 10))));
	const total = natural.reduce((a, x) => a + x, 0);
	const widths = natural.map((x) => x / total * W);
	const drawRow = (cells, header, zebra) => {
		const font = header ? w.bold : w.font;
		const wrapped = cells.map((c, i) => w.wrap(c, font, size, widths[i] - 8));
		const h = Math.max(...wrapped.map((l) => l.length)) * size * 1.3 + 6;
		w.ensure(h);
		if (zebra) w.page.drawRectangle({
			x: M,
			y: w.y - h,
			width: W,
			height: h,
			color: ZEBRA
		});
		let x = M;
		wrapped.forEach((lines, i) => {
			lines.forEach((line, j) => {
				const right = !header && b.align?.[i] === "right";
				const tw = font.widthOfTextAtSize(line, size);
				w.page.drawText(line, {
					x: right ? x + widths[i] - 4 - tw : x + 4,
					y: w.y - 4 - size - j * size * 1.3,
					size,
					font,
					color: header ? INK : INK
				});
			});
			x += widths[i];
		});
		w.y -= h;
		if (header) w.page.drawLine({
			start: {
				x: M,
				y: w.y
			},
			end: {
				x: M + W,
				y: w.y
			},
			thickness: .8,
			color: ORANGE
		});
	};
	drawRow(b.columns, true, false);
	b.rows.forEach((r, i) => drawRow(Array.from({ length: n }, (_, k) => r[k] ?? ""), false, i % 2 === 1));
	w.y -= 8;
}
function niceMax(v) {
	if (v <= 0) return 1;
	const p = 10 ** Math.floor(Math.log10(v));
	return [
		1,
		2,
		2.5,
		5,
		10
	].map((k) => k * p).find((x) => x >= v) ?? v;
}
const fmt = (v) => v.toLocaleString("es-ES", {
	maximumFractionDigits: Math.abs(v) < 10 && !Number.isInteger(v) ? 1 : 0,
	useGrouping: "always"
});
function drawBars(w, b) {
	const size = 8;
	const rowH = 14;
	const labelW = Math.min(170, Math.max(...b.items.map((i) => w.font.widthOfTextAtSize(w.clean(i.label, w.font), size))) + 8);
	const h = 18 + b.items.length * rowH + 6;
	w.ensure(h);
	w.page.drawText(w.clean(`${b.title} (${b.unit})`, w.bold), {
		x: M,
		y: w.y - 10,
		size: 9,
		font: w.bold,
		color: INK
	});
	w.y -= 18;
	const max = niceMax(Math.max(...b.items.map((i) => i.value), 0));
	const barW = W - labelW - 50;
	for (const it of b.items) {
		w.page.drawText(w.clean(it.label, w.font), {
			x: M,
			y: w.y - 10,
			size,
			font: w.font,
			color: INK
		});
		const bw = Math.max(.5, it.value / max * barW);
		w.page.drawRectangle({
			x: M + labelW,
			y: w.y - 11,
			width: bw,
			height: 9,
			color: ORANGE
		});
		w.page.drawText(fmt(it.value), {
			x: M + labelW + bw + 4,
			y: w.y - 10,
			size,
			font: w.font,
			color: MUTED
		});
		w.y -= rowH;
	}
	w.y -= 8;
}
function drawLine(w, b) {
	const ch = 150;
	const size = 7.5;
	w.ensure(190);
	w.page.drawText(w.clean(`${b.title} (${b.unit})`, w.bold), {
		x: M,
		y: w.y - 10,
		size: 9,
		font: w.bold,
		color: INK
	});
	w.y -= 20;
	const vals = b.points.map((p) => p.value);
	const lo = Math.min(...vals);
	const hi = Math.max(...vals);
	const pad = (hi - lo) * .1 || Math.abs(hi) * .05 || 1;
	const y0 = lo - pad;
	const y1 = hi + pad;
	const left = 98;
	const width = W - 60;
	const top = w.y;
	const bottom = w.y - ch;
	for (let k = 0; k <= 4; k++) {
		const v = y0 + (y1 - y0) * k / 4;
		const y = bottom + ch * k / 4;
		w.page.drawLine({
			start: {
				x: left,
				y
			},
			end: {
				x: left + width,
				y
			},
			thickness: .4,
			color: RULE
		});
		const t = fmt(v);
		w.page.drawText(t, {
			x: 92 - w.font.widthOfTextAtSize(t, size),
			y: y - 3,
			size,
			font: w.font,
			color: MUTED
		});
	}
	const xs = (i) => left + (b.points.length === 1 ? width / 2 : width * i / (b.points.length - 1));
	const ys = (v) => bottom + (v - y0) / (y1 - y0) * ch;
	for (let i = 1; i < b.points.length; i++) w.page.drawLine({
		start: {
			x: xs(i - 1),
			y: ys(b.points[i - 1].value)
		},
		end: {
			x: xs(i),
			y: ys(b.points[i].value)
		},
		thickness: 1.6,
		color: ORANGE
	});
	const step = Math.ceil(b.points.length / 10);
	b.points.forEach((p, i) => {
		w.page.drawCircle({
			x: xs(i),
			y: ys(p.value),
			size: 1.8,
			color: ORANGE
		});
		if (i % step === 0 || i === b.points.length - 1) {
			const t = w.clean(p.label, w.font);
			w.page.drawText(t, {
				x: xs(i) - w.font.widthOfTextAtSize(t, size) / 2,
				y: bottom - 12,
				size,
				font: w.font,
				color: MUTED
			});
		}
	});
	w.y = top - ch - 26;
}
const NATURE = {
	fact: "Hecho",
	estimate: "Estimación",
	hypothesis: "Hipótesis"
};
/** Genera el PDF. `sources` son las referencias del documento que EXISTEN en la BD, con etiqueta. */
async function renderReportPdf(doc, sources) {
	const pdf = await PDFDocument.create();
	pdf.setTitle(doc.title);
	pdf.setAuthor("CITYPULSE");
	pdf.setCreator("CITYPULSE");
	pdf.setProducer("CITYPULSE (pdf-lib)");
	pdf.setCreationDate(new Date(doc.generatedAt));
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	const w = new Writer(pdf, font, bold, `CITYPULSE · ${doc.title}`);
	const index = new Map(sources.map((s, i) => [s.ref, i + 1]));
	const cite = (refs) => {
		const nums = [...new Set(refs.map((r) => index.get(r)).filter((n) => n !== void 0))].sort((a, b) => a - b);
		return nums.length ? ` [${nums.join(", ")}]` : "";
	};
	w.page.drawRectangle({
		x: 0,
		y: A4[1] - 8,
		width: A4[0],
		height: 8,
		color: ORANGE
	});
	w.text("CITYPULSE", {
		size: 9,
		font: bold,
		color: ORANGE,
		gap: 2
	});
	w.text(doc.title, {
		size: 18,
		font: bold,
		gap: 2
	});
	w.text(doc.subtitle, {
		size: 10,
		color: MUTED,
		gap: 2
	});
	w.text(`Generado: ${doc.generatedAt.slice(0, 16).replace("T", " ")} UTC · Datos hasta: ${doc.dataAsOf.slice(0, 10)}`, {
		size: 8.5,
		color: MUTED,
		gap: 10
	});
	for (const b of doc.blocks) switch (b.type) {
		case "heading":
			w.ensure(40);
			w.y -= 6;
			w.text(b.text, {
				size: 12,
				font: bold,
				gap: 2
			});
			w.page.drawLine({
				start: {
					x: M,
					y: w.y + 1
				},
				end: {
					x: 88,
					y: w.y + 1
				},
				thickness: 1.5,
				color: ORANGE
			});
			w.y -= 6;
			break;
		case "paragraph":
			w.text(numberCitations(b.text, index), {
				size: b.muted ? 8.5 : 10,
				color: b.muted ? MUTED : INK
			});
			break;
		case "table":
			drawTable(w, b);
			break;
		case "bars":
			if (b.items.length) drawBars(w, b);
			break;
		case "line":
			if (b.points.length) drawLine(w, b);
			break;
		case "claims":
			for (const c of b.items) w.text(`• ${NATURE[c.nature] ?? c.nature}: ${numberCitations(c.text, index)}${cite(c.refs)}`, {
				size: 9.5,
				indent: 6,
				gap: 2
			});
			w.y -= 4;
	}
	w.ensure(60);
	w.y -= 8;
	w.text("Fuentes y registros citados", {
		size: 12,
		font: bold,
		gap: 4
	});
	if (!sources.length) w.text("Este informe no cita registros.", {
		size: 8.5,
		color: MUTED
	});
	sources.forEach((s, i) => w.text(`[${i + 1}] ${s.label} — ${s.ref}`, {
		size: 7.5,
		color: MUTED,
		gap: 1
	}));
	w.y -= 8;
	w.text(doc.disclaimer, {
		size: 7.5,
		color: MUTED
	});
	const pages = pdf.getPages();
	pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, {
		x: A4[0] - M - 30,
		y: 24,
		size: 8,
		font,
		color: MUTED
	}));
	return pdf.save();
}

// supabase/functions/reports/main.ts
/**
* Edge Function `reports` (Deno): informes PDF. Fuente: este archivo; `index.ts` es el
* BUNDLE generado con `npm run build:functions`.
*
* POST, sólo con `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
*   { "action": "create", "request": ReportRequest } → { id, title, storagePath, sources, bytes }
*   { "action": "download", "id": "<uuid>" }         → { url } (URL firmada de 5 minutos)
*
* Datos: RPC de sólo lectura (las mismas `ai_*` del asistente, `opportunity_detail` y
* `report_research`). Construcción del documento: `packages/domain/src/report.ts` (puro).
* PDF: `pdf.ts`. Almacenamiento: bucket PRIVADO `reports`; registro en `public.reports`.
* La IA no interviene: todo lo que aparece en el informe está almacenado y citado.
*/
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
	"Access-Control-Allow-Methods": "POST, OPTIONS"
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var HttpError = class extends Error {
	status;
	constructor(status, message) {
		super(message);
		this.status = status;
	}
};
const errorMessage = (e) => e instanceof Error ? e.message : String(e);
const json = (status, body) => new Response(JSON.stringify(body), {
	status,
	headers: {
		...CORS,
		"Content-Type": "application/json"
	}
});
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
async function rpc(fn, args, schema) {
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
		method: "POST",
		headers: serviceHeaders({ "Content-Type": "application/json" }),
		body: JSON.stringify(args)
	});
	const text = await res.text();
	if (!res.ok) {
		let msg = text;
		try {
			msg = JSON.parse(text).message ?? text;
		} catch {}
		throw new Error(`${fn}: ${msg}`);
	}
	const data = text ? JSON.parse(text) : null;
	if (!schema) return data;
	const parsed = schema.safeParse(data);
	if (!parsed.success) throw new Error(`${fn}: respuesta con formato inesperado (${parsed.error.issues[0]?.message ?? ""})`);
	return parsed.data;
}
async function authorizeAdmin(req) {
	const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
	if (!token || token === SERVICE_KEY()) throw new HttpError(401, "Se requiere sesión de administrador");
	const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? SERVICE_KEY();
	const u = await fetch(`${SUPABASE_URL()}/auth/v1/user`, { headers: {
		apikey: anon,
		Authorization: `Bearer ${token}`
	} });
	if (!u.ok) throw new HttpError(401, "Sesión no válida");
	const user = await u.json();
	if (!user.id || !UUID_RE.test(user.id)) throw new HttpError(401, "Sesión no válida");
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/app_admins?user_id=eq.${user.id}&select=user_id`, { headers: serviceHeaders() });
	if (!res.ok) throw new Error(`Consulta app_admins: HTTP ${res.status}`);
	if ((await res.json()).length !== 1) throw new HttpError(403, "Acceso restringido al administrador");
}
async function cityById(id) {
	const c = (await rpc("ai_cities", {}, z.array(CityRow))).find((x) => x.id === id);
	if (!c) throw new HttpError(400, `Municipio desconocido: ${id}`);
	return c;
}
const SearchTotal = z.object({
	total: z.number(),
	items: z.array(z.object({
		ref: z.string(),
		name: z.string().nullable()
	}))
});
async function buildDoc(r, now) {
	switch (r.kind) {
		case "territorial": {
			const city = await cityById(r.city);
			const [latest, population, sectors, opportunities] = await Promise.all([
				rpc("ai_latest_indicators", {
					p_city: r.city,
					p_topic: null
				}, LatestIndicators),
				rpc("ai_indicator_series", {
					p_city: r.city,
					p_code: "population.total",
					p_limit: 30
				}, Series),
				rpc("ai_sector_counts", { p_city: r.city }, SectorCounts),
				rpc("ai_opportunities", {
					p_city: r.city,
					p_sector: null
				}, Opportunities)
			]);
			return buildTerritorialReport({
				city,
				latest,
				population,
				sectors,
				opportunities
			}, now);
		}
		case "comparison": {
			const cities = await Promise.all([...new Set(r.cities)].map(async (id) => ({
				city: await cityById(id),
				latest: await rpc("ai_latest_indicators", {
					p_city: id,
					p_topic: null
				}, LatestIndicators),
				sectors: await rpc("ai_sector_counts", { p_city: id }, SectorCounts)
			})));
			return buildComparisonReport({ cities }, now);
		}
		case "sector": {
			const ids = [...new Set(r.cities)];
			const cities = await Promise.all(ids.map(async (id) => ({
				city: await cityById(id),
				sectors: await rpc("ai_sector_counts", { p_city: id }, SectorCounts),
				establishments: await rpc("ai_search_establishments", {
					p_city: id,
					p_sector: r.sector,
					p_query: null,
					p_limit: 1
				}, SearchTotal)
			})));
			const opp = await rpc("ai_opportunities", {
				p_city: null,
				p_sector: r.sector
			}, Opportunities);
			return buildSectorReport({
				sector: r.sector,
				cities,
				opportunities: { items: opp.items.filter((o) => ids.includes(o.city)) }
			}, now);
		}
		case "opportunity": {
			const raw = await rpc("opportunity_detail", { p_id: r.opportunityId });
			if (raw === null) throw new HttpError(404, "Oportunidad inexistente");
			const o = OpportunityDetailIn.safeParse(raw);
			if (!o.success) throw new Error("opportunity_detail: formato inesperado");
			return buildOpportunityReport(o.data, now);
		}
		case "research": {
			const raw = await rpc("report_research", { p_run_id: r.runId });
			if (raw === null) throw new HttpError(404, "Ejecución del asistente inexistente");
			const x = ResearchIn.safeParse(raw);
			if (!x.success) throw new Error("report_research: formato inesperado");
			return buildResearchReport(x.data, now);
		}
	}
}
async function create(request) {
	const parsed = ReportRequest.safeParse(request);
	if (!parsed.success) throw new HttpError(400, `Petición de informe no válida: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const doc = await buildDoc(parsed.data, now);
	const resolved = doc.refs.length ? await rpc("ai_resolve_refs", { p_refs: doc.refs }) : {};
	const sources = doc.refs.filter((r) => resolved[r]).map((r) => ({
		ref: r,
		label: resolved[r]
	}));
	const bytes = await renderReportPdf(doc, sources);
	const id = crypto.randomUUID();
	const storagePath = `${now.slice(0, 4)}/${doc.kind}/${id}.pdf`;
	const up = await fetch(`${SUPABASE_URL()}/storage/v1/object/reports/${storagePath}`, {
		method: "POST",
		headers: serviceHeaders({
			"Content-Type": "application/pdf",
			"x-upsert": "false"
		}),
		body: new Blob([bytes], { type: "application/pdf" })
	});
	if (!up.ok) throw new Error(`Subida a Storage: HTTP ${up.status} ${(await up.text()).slice(0, 200)}`);
	await rpc("report_record", {
		p_id: id,
		p_kind: doc.kind,
		p_title: doc.title,
		p_params: parsed.data,
		p_storage_path: storagePath,
		p_sources: sources.map((s) => s.ref),
		p_data_as_of: doc.dataAsOf
	});
	return json(200, {
		id,
		title: doc.title,
		storagePath,
		sources: sources.length,
		unresolved: doc.refs.length - sources.length,
		bytes: bytes.byteLength
	});
}
async function download(id) {
	if (typeof id !== "string" || !UUID_RE.test(id)) throw new HttpError(400, "id no válido");
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/reports?id=eq.${id}&select=storage_path`, { headers: serviceHeaders() });
	if (!res.ok) throw new Error(`Consulta reports: HTTP ${res.status}`);
	const row = (await res.json())[0];
	if (!row) throw new HttpError(404, "Informe inexistente");
	const sign = await fetch(`${SUPABASE_URL()}/storage/v1/object/sign/reports/${row.storage_path}`, {
		method: "POST",
		headers: serviceHeaders({ "Content-Type": "application/json" }),
		body: JSON.stringify({ expiresIn: 300 })
	});
	if (!sign.ok) throw new Error(`Firma de URL: HTTP ${sign.status}`);
	const { signedURL } = await sign.json();
	return json(200, {
		url: `${SUPABASE_URL()}/storage/v1${signedURL}`,
		expiresIn: 300
	});
}
async function handle(req) {
	if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
	if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
	await authorizeAdmin(req);
	const body = await req.json().catch(() => ({}));
	if (body.action === "create") return create(body.request);
	if (body.action === "download") return download(body.id);
	throw new HttpError(400, "Acción desconocida");
}
Deno.serve(async (req) => {
	try {
		return await handle(req);
	} catch (e) {
		return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
	}
});
