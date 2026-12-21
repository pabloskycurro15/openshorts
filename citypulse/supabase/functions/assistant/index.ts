// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.
// deno-lint-ignore-file
// @ts-nocheck
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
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
/** Cualquier cosa con aspecto de cita aunque esté mal formada (para no dejar pasar inventos). */
const CITATION_LIKE = /\[(?:obs|est|opp|run|src):[^\]]*\]/g;
const Ref = z.string().regex(REF_PATTERN, "Referencia no válida");
/** Referencias que aparecen en cualquier valor (resultado de herramienta), recorriendo el JSON. */
function collectRefs(value, into = /* @__PURE__ */ new Set()) {
	if (typeof value === "string") {
		if (REF_PATTERN.test(value)) into.add(value);
	} else if (Array.isArray(value)) for (const v of value) collectRefs(v, into);
	else if (value && typeof value === "object") for (const v of Object.values(value)) collectRefs(v, into);
	return into;
}
const NOT_VERIFIED = "[cita no verificada]";
/**
* Deja en el texto sólo las citas permitidas (existentes en la BD y vistas en herramientas).
* Las demás —y cualquier cita mal formada— se sustituyen por `[cita no verificada]`.
*/
function sanitizeAnswer(text, allowed) {
	const refs = [];
	const removed = [];
	return {
		text: text.replace(CITATION_LIKE, (m) => {
			const parts = m.slice(1, -1).split(",").map((s) => s.trim());
			const ok = parts.filter((r) => REF_PATTERN.test(r) && allowed.has(r));
			for (const r of parts) if (ok.includes(r)) {
				if (!refs.includes(r)) refs.push(r);
			} else {
				const shown = REF_PATTERN.test(r) ? r : m;
				if (!removed.includes(shown)) removed.push(shown);
			}
			return ok.length ? `[${ok.join(", ")}]` : NOT_VERIFIED;
		}),
		refs,
		removed
	};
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
/** Esquema JSON para `output_config.format` (salida estructurada del modelo). */
const AGENT_FINDINGS_JSON_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: ["findings", "dataGaps"],
	properties: {
		findings: {
			type: "array",
			items: {
				type: "object",
				additionalProperties: false,
				required: [
					"text",
					"nature",
					"refs"
				],
				properties: {
					text: {
						type: "string",
						description: "Afirmación en español, concreta y breve."
					},
					nature: {
						type: "string",
						enum: [
							"fact",
							"estimate",
							"hypothesis"
						]
					},
					refs: {
						type: "array",
						items: { type: "string" },
						description: "Referencias exactas devueltas por las herramientas (obs:…, est:…, opp:…, run:…, src:…)."
					}
				}
			}
		},
		dataGaps: {
			type: "array",
			items: { type: "string" },
			description: "Datos que harían falta y no están disponibles."
		}
	}
};
/**
* Quita de los hallazgos las referencias que no están permitidas. Un `fact` que se queda sin
* referencias deja de ser válido: se descarta y se anota como laguna (no se rebaja a
* estimación para no maquillarlo).
*/
function sanitizeFindings(f, allowed) {
	const removedRefs = [];
	const findings = [];
	const dataGaps = [...f.dataGaps];
	let droppedFacts = 0;
	for (const x of f.findings) {
		const refs = x.refs.filter((r) => {
			const ok = allowed.has(r);
			if (!ok && !removedRefs.includes(r)) removedRefs.push(r);
			return ok;
		});
		if (x.nature === "fact" && refs.length === 0) {
			droppedFacts++;
			dataGaps.push(`Afirmación descartada por no citar registros verificables: «${x.text.slice(0, 160)}»`);
			continue;
		}
		findings.push({
			...x,
			refs: [...new Set(refs)]
		});
	}
	return {
		result: {
			findings,
			dataGaps
		},
		removedRefs,
		droppedFacts
	};
}
const CityId = z.string().regex(/^[a-z0-9-]{2,40}$/);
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
		city: CityId,
		topic: Topic.nullable()
	}).strict(),
	indicator_series: z.object({
		city: CityId,
		code: IndicatorCode,
		limit: z.number().int().min(1).max(120)
	}).strict(),
	sector_counts: z.object({ city: CityId }).strict(),
	search_establishments: z.object({
		city: CityId,
		sector: Sector.nullable(),
		query: z.string().max(60).nullable(),
		limit: z.number().int().min(1).max(50)
	}).strict(),
	list_opportunities: z.object({
		city: CityId.nullable(),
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
/** Herramientas de cada agente: el alcance acotado evita trabajo duplicado entre agentes. */
const AGENT_TOOLS = {
	business_intelligence: [
		"list_cities",
		"latest_indicators",
		"sector_counts",
		"list_opportunities",
		"data_status"
	],
	need_detector: [
		"list_cities",
		"list_opportunities",
		"sector_counts",
		"latest_indicators"
	],
	tourism_intelligence: [
		"list_cities",
		"latest_indicators",
		"indicator_series",
		"data_status"
	],
	competitor_analyst: [
		"list_cities",
		"search_establishments",
		"sector_counts"
	],
	geo_intelligence: [
		"list_cities",
		"sector_counts",
		"search_establishments",
		"latest_indicators"
	],
	trend_analyst: [
		"list_cities",
		"indicator_series",
		"latest_indicators",
		"data_status"
	]
};
const AGENT_LABEL = {
	business_intelligence: "Inteligencia de negocio",
	need_detector: "Detector de necesidades",
	tourism_intelligence: "Inteligencia turística",
	competitor_analyst: "Analista de competencia",
	geo_intelligence: "Inteligencia geográfica",
	trend_analyst: "Analista de tendencias"
};
const AGENT_FOCUS = {
	business_intelligence: "visión económica general del municipio: población, renta, paro, tejido empresarial y oportunidades del radar.",
	need_detector: "necesidades de servicio no cubiertas: relaciona oportunidades del radar con la oferta registrada por sector y la población.",
	tourism_intelligence: "turismo: pernoctaciones hoteleras, alojamiento y estacionalidad (sólo con series publicadas).",
	competitor_analyst: "competencia: establecimientos registrados de un sector, su número y su fuente.",
	geo_intelligence: "distribución territorial: oferta registrada por sector en relación con la población del municipio.",
	trend_analyst: "evolución temporal: variaciones en las series históricas (población, paro, pernoctaciones, renta, establecimientos)."
};
const COMMON_RULES = `Reglas obligatorias:
- Usa SÓLO datos devueltos por tus herramientas. No inventes cifras, establecimientos, estadísticas ni referencias.
- Cada hallazgo lleva "nature": "fact" (dato publicado tal cual, con al menos una referencia), "estimate" (cálculo tuyo a partir de datos citados; di cómo) o "hypothesis" (interpretación a comprobar).
- En "refs" copia exactamente las referencias que devolvieron las herramientas (obs:…, est:…, opp:…, run:…, src:…).
- Indica siempre periodo y fuente de los datos que cites.
- Ausencia de datos NO es ausencia de negocios: un recuento bajo de establecimientos registrados puede deberse a cobertura incompleta de la fuente.
- No recalcules ni modifiques puntuaciones del radar: son deterministas y versionadas.
- Si falta un dato, añádelo a "dataGaps" en lugar de suponerlo.
- Responde en español. Termina con el JSON pedido.`;
function agentSystemPrompt(agent) {
	return `Eres el agente «${AGENT_LABEL[agent]}» de CITYPULSE, plataforma privada de inteligencia territorial (municipios de la Costa del Sol oriental, Málaga).
Tu ámbito: ${AGENT_FOCUS[agent]}
${COMMON_RULES}`;
}
const MAX_AGENTS_PER_RUN = 4;
const MAX_AGENT_STEPS = 6;
const MAX_QUESTION_LENGTH = 2e3;
const OrchestratorPlan = z.object({
	tasks: z.array(z.object({
		agent: AgentId,
		question: z.string().min(1).max(600)
	}).strict()).min(1).max(4),
	cities: z.array(CityId).max(10)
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
function orchestratorSystemPrompt(cities) {
	const list = cities.map((c) => `${c.id} (${c.name})`).join(", ");
	const agents = AgentId.options.map((a) => `- ${a}: ${AGENT_FOCUS[a]}`).join("\n");
	return `Eres el orquestador de CITYPULSE. Reparte la pregunta del administrador entre los agentes especializados, eligiendo SÓLO los necesarios (máximo ${4}, sin repetir) y dando a cada uno una subpregunta concreta que no se solape con las demás.
Agentes:
${agents}
Municipios disponibles: ${list}.
Si la pregunta no trata de estos municipios o de sus datos, asigna igualmente un único agente (business_intelligence) para que explique qué datos hay. Devuelve sólo el JSON pedido.`;
}
/** Normaliza el plan: sin agentes repetidos y sólo municipios conocidos. */
function normalizePlan(plan, knownCities) {
	const seen = /* @__PURE__ */ new Set();
	return {
		tasks: plan.tasks.filter((t) => seen.has(t.agent) ? false : (seen.add(t.agent), true)),
		cities: [...new Set(plan.cities)].filter((c) => knownCities.has(c))
	};
}
const SYNTHESIS_SYSTEM_PROMPT = `Eres el asistente de CITYPULSE. Redacta la respuesta final al administrador a partir de los hallazgos VERIFICADOS de los agentes que recibes en JSON.
Reglas obligatorias:
- Usa sólo esos hallazgos. No añadas cifras, establecimientos ni fuentes que no estén en ellos.
- Cita cada dato con sus referencias entre corchetes tal cual aparecen, p. ej. [obs:…] o [est:…, src:…]. No inventes referencias: las no verificadas se eliminan automáticamente.
- Distingue claramente hechos, estimaciones e hipótesis (escribe «Estimación:» o «Hipótesis:» delante cuando corresponda).
- Ausencia de datos no es ausencia de negocios. Menciona las lagunas de datos relevantes.
- Las oportunidades son hipótesis de estudio, no negocios garantizados.
- Español, claro y conciso, en Markdown sencillo (títulos cortos y listas).`;
function summarizeUsage(model, calls) {
	const totals = {
		inputTokens: 0,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0
	};
	for (const c of calls) {
		totals.inputTokens += c.inputTokens;
		totals.outputTokens += c.outputTokens;
		totals.cacheReadTokens += c.cacheReadTokens;
		totals.cacheWriteTokens += c.cacheWriteTokens;
	}
	return {
		model,
		calls,
		totals
	};
}
/** Hash corto y estable (FNV-1a) de los argumentos de una herramienta, para auditoría. */
function argsHash(input) {
	const s = JSON.stringify(input) ?? "";
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h.toString(16).padStart(8, "0");
}
function parseJson(text) {
	const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
	return JSON.parse(t);
}
const usageOf = (r, purpose, agent) => ({
	...r.usage,
	purpose,
	agent,
	model: r.model,
	stopReason: r.stopReason
});
const MAX_TOOL_RESULT_CHARS = 3e4;
async function runAgent(deps, task, cities, usage, seenRefs) {
	const { agent } = task;
	const allowedTools = AGENT_TOOLS[agent];
	const tools = allowedTools.map((n) => TOOL_DEFINITIONS[n]);
	const toolCalls = [];
	const localRefs = /* @__PURE__ */ new Set();
	const messages = [{
		role: "user",
		content: `Municipios implicados: ${cities.join(", ") || "(no indicados)"}.\nTarea: ${task.question}`
	}];
	const base = {
		taskId: task.taskId,
		agent,
		question: task.question,
		toolCalls
	};
	const empty = {
		findings: [],
		dataGaps: []
	};
	for (let step = 0; step < 6; step++) {
		const last = step === 5;
		const res = await deps.ai.complete({
			purpose: "agent",
			system: agentSystemPrompt(agent),
			messages,
			tools: last ? void 0 : tools,
			jsonSchema: AGENT_FINDINGS_JSON_SCHEMA,
			effort: "low",
			maxTokens: 16e3
		});
		usage.push(usageOf(res, "agent", agent));
		if (res.stopReason === "refusal") return {
			...base,
			status: "failed",
			result: empty,
			removedRefs: [],
			error: "El modelo rechazó la tarea"
		};
		if (res.stopReason === "max_tokens") return {
			...base,
			status: "failed",
			result: empty,
			removedRefs: [],
			error: "Respuesta truncada (max_tokens)"
		};
		if (res.stopReason === "pause_turn") {
			messages.push({
				role: "assistant",
				raw: res.raw
			});
			continue;
		}
		if (res.stopReason === "tool_use" && res.toolCalls.length) {
			messages.push({
				role: "assistant",
				raw: res.raw
			});
			const results = await Promise.all(res.toolCalls.map(async (call) => {
				const name = call.name;
				if (!allowedTools.includes(name)) return {
					toolUseId: call.id,
					content: `Herramienta no disponible para este agente: ${call.name}`,
					isError: true
				};
				const parsed = TOOL_INPUTS[name].safeParse(call.input);
				if (!parsed.success) return {
					toolUseId: call.id,
					content: `Argumentos no válidos: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
					isError: true
				};
				toolCalls.push({
					tool: name,
					argsHash: argsHash(parsed.data)
				});
				deps.emit?.({
					type: "tool",
					agent,
					tool: name
				});
				try {
					const out = await deps.tools(name, parsed.data);
					collectRefs(out, localRefs);
					let content = JSON.stringify(out);
					if (content.length > MAX_TOOL_RESULT_CHARS) content = content.slice(0, MAX_TOOL_RESULT_CHARS) + "…(recortado: pide menos filas)";
					return {
						toolUseId: call.id,
						content,
						isError: false
					};
				} catch (e) {
					return {
						toolUseId: call.id,
						content: `Error de la herramienta: ${e instanceof Error ? e.message : String(e)}`,
						isError: true
					};
				}
			}));
			messages.push({
				role: "user",
				toolResults: results
			});
			continue;
		}
		let findings;
		try {
			findings = AgentFindings.parse(parseJson(res.text));
		} catch {
			return {
				...base,
				status: "failed",
				result: empty,
				removedRefs: [],
				error: "Salida estructurada no válida"
			};
		}
		for (const r of localRefs) seenRefs.add(r);
		const { result, removedRefs } = sanitizeFindings(findings, localRefs);
		const status = removedRefs.length || result.findings.length < findings.findings.length ? "partial" : "ok";
		return {
			...base,
			status,
			result,
			removedRefs
		};
	}
	return {
		...base,
		status: "failed",
		result: empty,
		removedRefs: [],
		error: `Sin respuesta tras ${6} pasos`
	};
}
/**
* Orquestación completa: plan → agentes en paralelo → comprobación de referencias en la BD
* → síntesis en streaming → saneado final de citas. No lanza por fallos de un agente.
*/
async function runAssistant(input, deps) {
	const usage = [];
	const done = (o) => ({
		...o,
		usage: summarizeUsage(deps.ai.model, usage)
	});
	const known = new Set(input.cities.map((c) => c.id));
	const planRes = await deps.ai.complete({
		purpose: "orchestrator",
		system: orchestratorSystemPrompt(input.cities),
		messages: [{
			role: "user",
			content: input.question
		}],
		jsonSchema: ORCHESTRATOR_JSON_SCHEMA,
		effort: "low",
		maxTokens: 4e3
	});
	usage.push(usageOf(planRes, "orchestrator"));
	if (planRes.stopReason === "refusal") return done({
		status: "failed",
		plan: null,
		agents: [],
		answer: null,
		error: "El modelo rechazó la pregunta"
	});
	let plan;
	try {
		plan = normalizePlan(OrchestratorPlan.parse(parseJson(planRes.text)), known);
	} catch {
		return done({
			status: "failed",
			plan: null,
			agents: [],
			answer: null,
			error: "Plan del orquestador no válido"
		});
	}
	const tasks = plan.tasks.map((t) => ({
		taskId: deps.newId(),
		agent: t.agent,
		question: t.question
	}));
	deps.emit?.({
		type: "plan",
		tasks
	});
	const seenRefs = /* @__PURE__ */ new Set();
	const agents = await Promise.all(tasks.map(async (t) => {
		deps.emit?.({
			type: "agent",
			taskId: t.taskId,
			agent: t.agent,
			status: "running"
		});
		let o;
		try {
			o = await runAgent(deps, t, plan.cities, usage, seenRefs);
		} catch (e) {
			o = {
				...t,
				status: "failed",
				result: {
					findings: [],
					dataGaps: []
				},
				toolCalls: [],
				removedRefs: [],
				error: e instanceof Error ? e.message : String(e)
			};
		}
		deps.emit?.({
			type: "agent",
			taskId: t.taskId,
			agent: t.agent,
			status: o.status,
			findings: o.result.findings.length,
			detail: o.error
		});
		return o;
	}));
	const used = [...new Set(agents.flatMap((a) => a.result.findings.flatMap((f) => f.refs)))];
	const existing = used.length ? await deps.resolveRefs(used) : /* @__PURE__ */ new Map();
	const verified = new Set(used.filter((r) => existing.has(r)));
	for (const a of agents) {
		const { result, removedRefs } = sanitizeFindings(a.result, verified);
		if (removedRefs.length) {
			a.removedRefs.push(...removedRefs);
			if (a.status === "ok") a.status = "partial";
		}
		a.result = result;
	}
	await Promise.all(agents.map((a) => deps.recordAgent?.(a).catch(() => void 0)));
	if (agents.every((a) => a.status === "failed")) return done({
		status: "failed",
		plan,
		agents,
		answer: null,
		error: agents.map((a) => `${a.agent}: ${a.error ?? "fallo"}`).join("; ")
	});
	const payload = {
		pregunta: input.question,
		hallazgos: agents.map((a) => ({
			agente: AGENT_LABEL[a.agent],
			estado: a.status,
			hallazgos: a.result.findings,
			lagunas: a.result.dataGaps
		})),
		etiquetas: Object.fromEntries([...verified].map((r) => [r, existing.get(r).label]))
	};
	const history = [];
	for (const h of input.history.slice(-6)) if (h.role === "user") history.push({
		role: "user",
		content: h.text
	});
	else history.push({
		role: "user",
		content: `(Respuesta anterior del asistente, como contexto)\n${h.text}`
	});
	const synthRes = await deps.ai.complete({
		purpose: "synthesis",
		system: SYNTHESIS_SYSTEM_PROMPT,
		messages: [...history, {
			role: "user",
			content: JSON.stringify(payload)
		}],
		effort: "medium",
		maxTokens: 16e3,
		onText: (d) => deps.emit?.({
			type: "text",
			delta: d
		})
	});
	usage.push(usageOf(synthRes, "synthesis"));
	if (synthRes.stopReason === "refusal") return done({
		status: "failed",
		plan,
		agents,
		answer: null,
		error: "El modelo rechazó redactar la respuesta"
	});
	const clean = sanitizeAnswer(synthRes.text, verified);
	const answer = {
		text: clean.text,
		refs: clean.refs.map((r) => ({
			ref: r,
			label: existing.get(r).label
		})),
		removedRefs: clean.removed,
		stopReason: synthRes.stopReason
	};
	return done({
		status: agents.some((a) => a.status !== "ok") || synthRes.stopReason !== "end_turn" || clean.removed.length > 0 ? "partial" : "succeeded",
		plan,
		agents,
		answer
	});
}

// supabase/functions/assistant/anthropic.ts
/**
* Proveedor de IA de CITYPULSE sobre el SDK oficial de Anthropic (Messages API, beta para
* `fallbacks`). Implementa la interfaz `AIProvider` del dominio; sin dependencias de Deno
* para poder probarlo en Node con un `fetch` simulado.
*/
function toParam(m) {
	if (m.role === "assistant") return {
		role: "assistant",
		content: m.raw
	};
	if ("toolResults" in m) return {
		role: "user",
		content: m.toolResults.map((r) => ({
			type: "tool_result",
			tool_use_id: r.toolUseId,
			content: r.content,
			is_error: r.isError
		}))
	};
	return {
		role: "user",
		content: m.content
	};
}
function stopReason(r) {
	return r === "end_turn" || r === "tool_use" || r === "max_tokens" || r === "refusal" || r === "pause_turn" ? r : "other";
}
var AnthropicProvider = class {
	model;
	client;
	constructor(apiKey, modelId, options = {}) {
		this.model = modelId;
		this.client = new Anthropic({
			apiKey,
			maxRetries: options.maxRetries ?? 2,
			timeout: 12e4,
			...options.fetch ? { fetch: options.fetch } : {}
		});
	}
	async complete(req) {
		const tools = req.tools?.map((t) => ({
			...t,
			strict: true
		}));
		const params = {
			model: this.model,
			max_tokens: req.maxTokens,
			system: [{
				type: "text",
				text: req.system,
				cache_control: { type: "ephemeral" }
			}],
			messages: req.messages.map(toParam),
			...tools ? { tools } : {},
			thinking: { type: "adaptive" },
			output_config: {
				effort: req.effort,
				...req.jsonSchema ? { format: {
					type: "json_schema",
					schema: req.jsonSchema
				} } : {}
			},
			betas: ["server-side-fallback-2026-07-01"],
			fallbacks: "default"
		};
		let msg;
		if (req.onText) {
			const stream = this.client.beta.messages.stream(params);
			stream.on("text", (d) => req.onText(d));
			msg = await stream.finalMessage();
		} else msg = await this.client.beta.messages.create(params);
		const u = msg.usage;
		return {
			raw: msg.content,
			text: msg.content.flatMap((b) => b.type === "text" ? [b.text] : []).join(""),
			toolCalls: msg.content.flatMap((b) => b.type === "tool_use" ? [{
				id: b.id,
				name: b.name,
				input: b.input
			}] : []),
			stopReason: stopReason(msg.stop_reason),
			usage: {
				inputTokens: u.input_tokens,
				outputTokens: u.output_tokens,
				cacheReadTokens: u.cache_read_input_tokens ?? 0,
				cacheWriteTokens: u.cache_creation_input_tokens ?? 0
			},
			model: msg.model
		};
	}
};

// supabase/functions/assistant/main.ts
/**
* Edge Function `assistant` (Deno): IA central de CITYPULSE. Fuente: este archivo; `index.ts`
* es el BUNDLE generado con `npm run build:functions`.
*
* POST, sólo con `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
*   { "action": "status" }                         → { configured, model }
*   { "question": "…", "conversationId": "<uuid>"? } → text/event-stream con eventos
*        run · plan · agent · tool · text · final · error
*
* El orquestador y los 6 agentes viven en `packages/domain/src/assistant.ts` (puro y probado).
* Aquí sólo se conectan: SDK oficial de Anthropic (clave en el secreto ANTHROPIC_API_KEY,
* nunca en el cliente), herramientas = RPC `ai_*` de sólo lectura con service_role, y el
* registro de la ejecución (plan, resultados, uso) en `agent_runs` / `agent_results`.
*/
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
	"Access-Control-Allow-Methods": "POST, OPTIONS"
};
const DEFAULT_MODEL = "claude-opus-5-5";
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
const model = () => Deno.env.get("CITYPULSE_AI_MODEL") || DEFAULT_MODEL;
async function rpc(fn, args) {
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
	return text ? JSON.parse(text) : null;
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
async function executeTool(name, input) {
	const a = input;
	switch (name) {
		case "list_cities": return rpc("ai_cities", {});
		case "latest_indicators": return rpc("ai_latest_indicators", {
			p_city: a.city,
			p_topic: a.topic
		});
		case "indicator_series": return rpc("ai_indicator_series", {
			p_city: a.city,
			p_code: a.code,
			p_limit: a.limit
		});
		case "sector_counts": return rpc("ai_sector_counts", { p_city: a.city });
		case "search_establishments": return rpc("ai_search_establishments", {
			p_city: a.city,
			p_sector: a.sector,
			p_query: a.query,
			p_limit: a.limit
		});
		case "list_opportunities": return rpc("ai_opportunities", {
			p_city: a.city,
			p_sector: a.sector
		});
		case "data_status": return rpc("ai_data_status", {});
	}
}
async function resolveRefs(refs) {
	const out = await rpc("ai_resolve_refs", { p_refs: refs });
	return new Map(Object.entries(out ?? {}).map(([k, label]) => [k, { label }]));
}
function describeAIError(e) {
	if (e instanceof Anthropic.AuthenticationError) return "La clave ANTHROPIC_API_KEY no es válida";
	if (e instanceof Anthropic.PermissionDeniedError) return "La clave de Anthropic no tiene permiso para este modelo";
	if (e instanceof Anthropic.RateLimitError) return "Límite de uso de la API de Anthropic alcanzado; inténtalo más tarde";
	if (e instanceof Anthropic.BadRequestError) return `Petición rechazada por la API de Anthropic: ${e.message}`;
	if (e instanceof Anthropic.APIError) return `Error de la API de Anthropic (${e.status ?? "sin estado"}): ${e.message}`;
	return errorMessage(e);
}
async function handle(req) {
	if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
	if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
	await authorizeAdmin(req);
	const body = await req.json().catch(() => ({}));
	const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
	if (body.action === "status") return json(200, {
		configured: Boolean(apiKey),
		model: model()
	});
	const question = typeof body.question === "string" ? body.question.trim() : "";
	if (!question || question.length > 2e3) throw new HttpError(400, `La pregunta debe tener entre 1 y ${MAX_QUESTION_LENGTH} caracteres`);
	const conversationId = body.conversationId == null ? null : String(body.conversationId);
	if (conversationId !== null && !UUID_RE.test(conversationId)) throw new HttpError(400, "conversationId no válido");
	if (!apiKey) throw new HttpError(503, "El asistente no está configurado: falta el secreto ANTHROPIC_API_KEY en Supabase");
	const begin = await rpc("ai_begin", {
		p_conversation_id: conversationId,
		p_question: question,
		p_model: model()
	});
	const cities = await rpc("ai_cities", {});
	const enc = new TextEncoder();
	const stream = new ReadableStream({ async start(controller) {
		let open = true;
		const send = (event) => {
			if (!open) return;
			try {
				controller.enqueue(enc.encode(`data: ${JSON.stringify(event)}\n\n`));
			} catch {
				open = false;
			}
		};
		const keepAlive = setInterval(() => {
			if (open) try {
				controller.enqueue(enc.encode(": ping\n\n"));
			} catch {
				open = false;
			}
		}, 15e3);
		send({
			type: "run",
			runId: begin.runId,
			conversationId: begin.conversationId,
			model: model()
		});
		try {
			const outcome = await runAssistant({
				question,
				cities,
				history: begin.history
			}, {
				ai: new AnthropicProvider(apiKey, model()),
				tools: executeTool,
				resolveRefs,
				newId: () => crypto.randomUUID(),
				emit: (e) => send(e),
				recordAgent: (o) => rpc("ai_record_result", {
					p_run_id: begin.runId,
					p_task_id: o.taskId,
					p_agent: o.agent,
					p_input: { question: o.question },
					p_output: {
						...o.result,
						removedRefs: o.removedRefs
					},
					p_status: o.status,
					p_tool_calls: o.toolCalls,
					p_error: o.error ?? null
				})
			});
			const answer = outcome.answer ? {
				text: outcome.answer.text,
				refs: outcome.answer.refs,
				removedRefs: outcome.answer.removedRefs,
				stopReason: outcome.answer.stopReason
			} : null;
			await rpc("ai_finish", {
				p_run_id: begin.runId,
				p_status: outcome.status,
				p_plan: outcome.plan,
				p_usage: outcome.usage,
				p_error: outcome.error ?? null,
				p_answer: answer
			});
			send({
				type: "final",
				status: outcome.status,
				answer,
				error: outcome.error ?? null,
				usage: outcome.usage.totals,
				agents: outcome.agents.map((a) => ({
					agent: a.agent,
					status: a.status,
					findings: a.result.findings.length,
					dataGaps: a.result.dataGaps,
					error: a.error ?? null
				}))
			});
		} catch (e) {
			const message = describeAIError(e);
			await rpc("ai_finish", {
				p_run_id: begin.runId,
				p_status: "failed",
				p_plan: null,
				p_usage: null,
				p_error: message,
				p_answer: null
			}).catch(() => void 0);
			send({
				type: "error",
				message
			});
		} finally {
			clearInterval(keepAlive);
			open = false;
			try {
				controller.close();
			} catch {}
		}
	} });
	return new Response(stream, { headers: {
		...CORS,
		"Content-Type": "text/event-stream; charset=utf-8",
		"Cache-Control": "no-cache",
		"X-Accel-Buffering": "no"
	} });
}
Deno.serve(async (req) => {
	try {
		return await handle(req);
	} catch (e) {
		return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
	}
});
