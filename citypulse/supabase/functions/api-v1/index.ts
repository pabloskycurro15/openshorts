// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.
// deno-lint-ignore-file
// @ts-nocheck
import { z } from "npm:zod@4.6.7";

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

// supabase/functions/api-v1/openapi.ts
/** Documento OpenAPI 3.1 de la API v1 (servido sin autenticación en GET /v1/openapi.json). */
const err = (description) => ({
	description,
	content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
});
const ok = (description) => ({
	description,
	content: { "application/json": { schema: { $ref: "#/components/schemas/Envelope" } } }
});
const common = {
	401: err("Clave ausente, no válida o revocada"),
	403: err("La clave no tiene el permiso necesario"),
	429: err("Más de 60 llamadas por minuto (cabecera Retry-After)"),
	500: err("Error interno (sin detalles)")
};
const city = {
	name: "city",
	in: "query",
	schema: {
		type: "string",
		pattern: "^[a-z0-9-]{1,40}$"
	},
	example: "nerja"
};
const OPENAPI = {
	openapi: "3.1.0",
	info: {
		title: "CITYPULSE API",
		version: "1.0.0",
		description: [
			"API privada de lectura para integraciones (p. ej. JARVIS).",
			"Autenticación: `Authorization: Bearer cp_<prefijo>_<secreto>`; la clave la crea el administrador en CITYPULSE (Ajustes) y sólo se muestra una vez.",
			"Cada valor lleva su naturaleza (`fact`, `estimate`, `hypothesis`), periodo y referencia (`obs:<uuid>`, `src:<id>`…). Las oportunidades son hipótesis de estudio.",
			"La ausencia de datos no implica ausencia de negocios. Ninguna respuesta incluye claves de Supabase ni acceso a la base de datos."
		].join("\n\n")
	},
	servers: [{
		url: "/functions/v1/api-v1",
		description: "Edge Function en el proyecto Supabase de CITYPULSE"
	}],
	security: [{ apiKey: [] }],
	components: {
		securitySchemes: { apiKey: {
			type: "http",
			scheme: "bearer",
			bearerFormat: "cp_<8 hex>_<64 hex>"
		} },
		schemas: {
			Error: {
				type: "object",
				required: ["error"],
				properties: { error: {
					type: "object",
					required: ["code", "message"],
					properties: {
						code: { type: "string" },
						message: { type: "string" }
					}
				} }
			},
			Envelope: {
				type: "object",
				required: ["data", "meta"],
				properties: {
					data: { description: "Contenido del recurso" },
					meta: {
						type: "object",
						properties: {
							apiVersion: { const: "1" },
							generatedAt: {
								type: "string",
								format: "date-time"
							},
							notice: { type: "string" }
						}
					}
				}
			}
		}
	},
	paths: {
		"/v1/cities": { get: {
			summary: "Municipios disponibles",
			"x-scope": "stats:read",
			responses: {
				200: ok("Lista de municipios"),
				...common
			}
		} },
		"/v1/stats": { get: {
			summary: "Últimos indicadores y oferta registrada por sector de un municipio",
			"x-scope": "stats:read",
			parameters: [{
				...city,
				required: true
			}, {
				name: "topic",
				in: "query",
				schema: {
					type: "string",
					enum: [
						"population",
						"economy",
						"employment",
						"tourism",
						"accommodation",
						"business",
						"transport",
						"services"
					]
				}
			}],
			responses: {
				200: ok("Indicadores con procedencia"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/opportunities": { get: {
			summary: "Oportunidades del radar (hipótesis con puntuaciones versionadas)",
			"x-scope": "opportunities:read",
			parameters: [
				city,
				{
					name: "sector",
					in: "query",
					schema: { type: "string" }
				},
				{
					name: "category",
					in: "query",
					schema: { type: "string" }
				}
			],
			responses: {
				200: ok("Oportunidades"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/opportunities/{id}": { get: {
			summary: "Ficha completa de una oportunidad",
			"x-scope": "opportunities:read",
			parameters: [{
				name: "id",
				in: "path",
				required: true,
				schema: {
					type: "string",
					format: "uuid"
				}
			}],
			responses: {
				200: ok("Ficha"),
				400: err("id no válido"),
				404: err("Inexistente"),
				...common
			}
		} },
		"/v1/analysis": { post: {
			summary: "Solicitar un análisis (NO DISPONIBLE todavía)",
			"x-scope": "analysis:request",
			responses: {
				501: err("Pendiente de implementar"),
				...common
			}
		} },
		"/v1/analysis/{run_id}": { get: {
			summary: "Estado de un análisis (NO DISPONIBLE todavía)",
			"x-scope": "analysis:request",
			parameters: [{
				name: "run_id",
				in: "path",
				required: true,
				schema: {
					type: "string",
					format: "uuid"
				}
			}],
			responses: {
				501: err("Pendiente de implementar"),
				...common
			}
		} },
		"/v1/compare": { get: {
			summary: "Comparar 2–6 municipios",
			"x-scope": "compare:read",
			parameters: [
				{
					name: "cities",
					in: "query",
					schema: { type: "string" },
					example: "nerja,torrox"
				},
				{
					name: "a",
					in: "query",
					schema: { type: "string" }
				},
				{
					name: "b",
					in: "query",
					schema: { type: "string" }
				},
				{
					name: "topic",
					in: "query",
					schema: { type: "string" }
				}
			],
			responses: {
				200: ok("Indicadores por municipio"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/data-status": { get: {
			summary: "Estado de las fuentes de datos",
			"x-scope": "data_status:read",
			responses: {
				200: ok("Fuentes y última ejecución"),
				...common
			}
		} },
		"/v1/reports/{id}": { get: {
			summary: "Metadatos y URL firmada (5 min) de un informe PDF",
			"x-scope": "reports:read",
			parameters: [{
				name: "id",
				in: "path",
				required: true,
				schema: {
					type: "string",
					format: "uuid"
				}
			}],
			responses: {
				200: ok("Informe"),
				400: err("id no válido"),
				404: err("Inexistente"),
				...common
			}
		} },
		"/v1/places": { get: {
			summary: "Negocios/locales registrados con estado de web, dirección y ubicación (sin datos de contacto)",
			"x-scope": "places:read",
			description: "Ejemplo: negocios de Nerja sin web anotada, sin cadenas: ?city=nerja&web=not_listed&chains=exclude. La ausencia de web anotada NO prueba que el negocio no tenga web: hay que verificarlo.",
			parameters: [
				{
					...city,
					required: true
				},
				{
					name: "sector",
					in: "query",
					schema: { type: "string" },
					description: "Sector normalizado (accommodation, food_drink, retail_other…)"
				},
				{
					name: "web",
					in: "query",
					schema: {
						type: "string",
						enum: [
							"listed",
							"not_listed",
							"not_tracked"
						]
					},
					description: "listed: la fuente registra web (hecho). not_listed: la fuente no la tiene anotada (no implica que no exista). not_tracked: la fuente no registra webs."
				},
				{
					name: "chains",
					in: "query",
					schema: {
						type: "string",
						enum: ["exclude", "only"]
					},
					description: "Excluir o mostrar sólo cadenas/marcas (etiqueta brand en OSM)"
				},
				{
					name: "q",
					in: "query",
					schema: {
						type: "string",
						maxLength: 80
					},
					description: "Texto en el nombre"
				},
				{
					name: "street",
					in: "query",
					schema: {
						type: "string",
						maxLength: 120
					},
					description: "Texto en la calle (addr:street)"
				},
				{
					name: "postcode",
					in: "query",
					schema: {
						type: "string",
						pattern: "^[0-9]{5}$"
					},
					description: "Código postal"
				},
				{
					name: "zone",
					in: "query",
					schema: {
						type: "string",
						format: "uuid"
					},
					description: "Zona de /v1/zones"
				},
				{
					name: "lat",
					in: "query",
					schema: { type: "number" },
					description: "Centro de búsqueda (con lon)"
				},
				{
					name: "lon",
					in: "query",
					schema: { type: "number" },
					description: "Centro de búsqueda (con lat)"
				},
				{
					name: "radius",
					in: "query",
					schema: {
						type: "integer",
						minimum: 50,
						maximum: 5e3,
						default: 500
					},
					description: "Radio en metros"
				},
				{
					name: "limit",
					in: "query",
					schema: {
						type: "integer",
						minimum: 1,
						maximum: 500,
						default: 50
					}
				},
				{
					name: "offset",
					in: "query",
					schema: {
						type: "integer",
						minimum: 0,
						default: 0
					}
				}
			],
			responses: {
				200: ok("Negocios, recuentos por estado de web y notas"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/zones": { get: {
			summary: "Zonas cargadas (barrios, núcleos, secciones) para filtrar /v1/places",
			"x-scope": "places:read",
			parameters: [{
				...city,
				required: true
			}],
			responses: {
				200: ok("Zonas"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/prospects": { get: {
			summary: "Prospectos digitales: negocios independientes a los que podría interesar una web, app o automatización (método digital-v1)",
			"x-scope": "places:read",
			description: "Puntuación determinista con desglose por regla. La necesidad es una HIPÓTESIS por categoría y «sin web anotada» no prueba que no tenga web. Ejemplo: ?cities=nerja,torrox&limit=20",
			parameters: [
				{
					name: "cities",
					in: "query",
					schema: { type: "string" },
					example: "nerja,torrox",
					description: "Municipios separados por comas (por defecto todos)"
				},
				{
					name: "limit",
					in: "query",
					schema: {
						type: "integer",
						minimum: 1,
						maximum: 100,
						default: 20
					},
					description: "Total, repartido a partes iguales entre municipios"
				},
				{
					name: "per_need",
					in: "query",
					schema: {
						type: "integer",
						minimum: 1,
						maximum: 100,
						default: 3
					},
					description: "Tamaño de los bloques por tipo de necesidad y municipio (variedad)"
				},
				{
					name: "offset",
					in: "query",
					schema: {
						type: "integer",
						minimum: 0,
						default: 0
					},
					description: "Paginación estable: usa nextOffset de la respuesta anterior para los siguientes"
				},
				{
					name: "need",
					in: "query",
					schema: { type: "string" },
					example: "citas,restauracion",
					description: "Filtrar por necesidad: citas, restauracion, pedidos, alojamiento, socios, servicios, comercio"
				},
				{
					name: "sector",
					in: "query",
					schema: { type: "string" },
					description: "Filtrar por sector normalizado"
				},
				{
					name: "include_marked",
					in: "query",
					schema: {
						type: "boolean",
						default: false
					},
					description: "Incluir locales ya marcados (contactado, descartado, cliente, ya tiene web)"
				}
			],
			responses: {
				200: ok("Prospectos con puntuación explicada"),
				400: err("Parámetros no válidos"),
				...common
			}
		} },
		"/v1/prospects/{id}/status": { post: {
			summary: "Marcar un prospecto: contacted, discarded, client, has_website o none (deshacer). Queda historial con el nombre de la clave.",
			"x-scope": "prospects:write",
			parameters: [{
				name: "id",
				in: "path",
				required: true,
				schema: { type: "string" },
				example: "est:00000000-0000-4000-8000-000000000000"
			}],
			requestBody: {
				required: true,
				content: { "application/json": { schema: {
					type: "object",
					required: ["status"],
					properties: { status: {
						type: "string",
						enum: [
							"contacted",
							"discarded",
							"client",
							"has_website",
							"none"
						]
					} }
				} } }
			},
			responses: {
				200: ok("Estado nuevo y anterior"),
				400: err("Parámetros no válidos"),
				404: err("Local inexistente"),
				...common
			}
		} }
	}
};

// supabase/functions/api-v1/api.ts
/**
* API v1 de CITYPULSE para integraciones (JARVIS u otros). Lógica pura con dependencias
* inyectadas: `main.ts` sólo conecta Deno, Supabase y Storage.
*
* - Autenticación: `Authorization: Bearer cp_<prefijo 8 hex>_<secreto 64 hex>`. Se busca
*   el cliente por prefijo y se compara el SHA-256 de la clave en tiempo constante.
* - Permisos por *scope*; auditoría de cada llamada autenticada; 60 llamadas/minuto.
* - Las respuestas reutilizan las mismas lecturas que el asistente: cada valor lleva su
*   naturaleza (hecho/estimación/hipótesis), periodo y referencia (`obs:`, `src:`…).
* - El cliente nunca recibe claves de Supabase ni acceso a la BD.
*/
const RATE_LIMIT_PER_MINUTE = 60;
const KEY_RE = /^cp_([0-9a-f]{8})_([0-9a-f]{64})$/;
const CITY_RE = /^[a-z0-9-]{1,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Comparación en tiempo constante (longitudes iguales: ambos son SHA-256 en hex). */
function timingSafeEqual(a, b) {
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	return diff === 0;
}
/** Error de la base de datos con el código HTTP de PostgREST (400 validación, 404 inexistente…). */
var RpcError = class extends Error {
	httpStatus;
	constructor(httpStatus, message) {
		super(message);
		this.httpStatus = httpStatus;
	}
};
const NEED_CODES = [
	"citas",
	"restauracion",
	"pedidos",
	"alojamiento",
	"socios",
	"servicios",
	"comercio"
];
const PROSPECT_STATUSES = [
	"contacted",
	"discarded",
	"client",
	"has_website",
	"none"
];
const error = (status, code, message, headers) => ({
	status,
	body: { error: {
		code,
		message
	} },
	headers
});
const ROUTES = [
	{
		method: "GET",
		pattern: /^\/v1\/cities$/,
		scope: "stats:read",
		name: "cities"
	},
	{
		method: "GET",
		pattern: /^\/v1\/stats$/,
		scope: "stats:read",
		name: "stats"
	},
	{
		method: "GET",
		pattern: /^\/v1\/opportunities$/,
		scope: "opportunities:read",
		name: "opportunities"
	},
	{
		method: "GET",
		pattern: /^\/v1\/opportunities\/([^/]+)$/,
		scope: "opportunities:read",
		name: "opportunity"
	},
	{
		method: "POST",
		pattern: /^\/v1\/analysis$/,
		scope: "analysis:request",
		name: "analysis"
	},
	{
		method: "GET",
		pattern: /^\/v1\/analysis\/([^/]+)$/,
		scope: "analysis:request",
		name: "analysis"
	},
	{
		method: "GET",
		pattern: /^\/v1\/compare$/,
		scope: "compare:read",
		name: "compare"
	},
	{
		method: "GET",
		pattern: /^\/v1\/data-status$/,
		scope: "data_status:read",
		name: "data-status"
	},
	{
		method: "GET",
		pattern: /^\/v1\/reports\/([^/]+)$/,
		scope: "reports:read",
		name: "report"
	},
	{
		method: "GET",
		pattern: /^\/v1\/places$/,
		scope: "places:read",
		name: "places"
	},
	{
		method: "GET",
		pattern: /^\/v1\/zones$/,
		scope: "places:read",
		name: "zones"
	},
	{
		method: "GET",
		pattern: /^\/v1\/prospects$/,
		scope: "places:read",
		name: "prospects"
	},
	{
		method: "POST",
		pattern: /^\/v1\/prospects\/([^/]+)\/status$/,
		scope: "prospects:write",
		name: "prospect-status"
	}
];
const ROUTE_PATHS = ROUTES.map((r) => r.pattern.source);
async function authenticate(header, deps) {
	const key = /^Bearer (\S+)$/.exec(header ?? "")?.[1] ?? "";
	const m = KEY_RE.exec(key);
	if (!m) return error(401, "unauthorized", "Falta la clave de API o tiene un formato no válido (Bearer cp_…)");
	const client = await deps.lookup(m[1]);
	const hash = await deps.sha256Hex(key);
	if (!client || !timingSafeEqual(hash, client.keyHash)) return error(401, "unauthorized", "Clave de API no válida");
	if (!client.active) return error(401, "revoked", "Clave de API revocada");
	return client;
}
const envelope = (data, now) => ({
	data,
	meta: {
		apiVersion: "1",
		generatedAt: now.toISOString(),
		notice: "Cada valor indica su naturaleza (fact/estimate/hypothesis), periodo y referencia. Las oportunidades son hipótesis de estudio, no recomendaciones de inversión."
	}
});
const WEB_STATUSES = [
	"listed",
	"not_listed",
	"not_tracked"
];
/**
* Traduce los parámetros de `/v1/places` a los de `establishments_search`, validando
* antes de llegar a la base de datos (la función SQL vuelve a validar).
*/
function parsePlacesQuery(q) {
	const args = {};
	const text = (name, max) => {
		const v = q.get(name)?.trim();
		if (!v) return void 0;
		return v.length <= max ? v : null;
	};
	const sector = q.get("sector");
	if (sector !== null) {
		if (!Sector.safeParse(sector).success) return { error: `sector no válido; valores: ${Sector.options.join(", ")}` };
		args.p_sector = sector;
	}
	const web = q.get("web");
	if (web !== null) {
		if (!WEB_STATUSES.includes(web)) return { error: `web no válido; valores: ${WEB_STATUSES.join(", ")}` };
		args.p_web = web;
	}
	const chains = q.get("chains");
	if (chains !== null) {
		if (chains !== "exclude" && chains !== "only") return { error: "chains debe ser exclude u only" };
		args.p_chains = chains;
	}
	for (const [name, key, max] of [[
		"q",
		"p_query",
		80
	], [
		"street",
		"p_street",
		120
	]]) {
		const v = text(name, max);
		if (v === null) return { error: `${name} demasiado largo (máx. ${max})` };
		if (v !== void 0) args[key] = v;
	}
	const postcode = q.get("postcode");
	if (postcode !== null) {
		if (!/^\d{5}$/.test(postcode)) return { error: "postcode debe tener 5 dígitos" };
		args.p_postcode = postcode;
	}
	const zone = q.get("zone");
	if (zone !== null) {
		if (!UUID_RE.test(zone)) return { error: "zone no válido (id de /v1/zones)" };
		args.p_zone = zone;
	}
	const num = (name) => {
		const v = q.get(name);
		if (v === null) return void 0;
		const n = Number(v);
		return v.trim() !== "" && Number.isFinite(n) ? n : NaN;
	};
	const lat = num("lat"), lon = num("lon"), radius = num("radius");
	if ([
		lat,
		lon,
		radius
	].some((n) => Number.isNaN(n))) return { error: "lat, lon y radius deben ser números" };
	if (lat === void 0 !== (lon === void 0) || radius !== void 0 && lat === void 0) return { error: "lat, lon y radius van juntos" };
	if (lat !== void 0 && lon !== void 0) {
		if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return { error: "coordenadas fuera de rango" };
		if (radius !== void 0 && (!Number.isInteger(radius) || radius < 50 || radius > 5e3)) return { error: "radius en metros, entero entre 50 y 5000" };
		Object.assign(args, {
			p_lat: lat,
			p_lon: lon,
			p_radius_m: radius ?? 500
		});
	}
	const limit = num("limit"), offset = num("offset");
	if (limit !== void 0) {
		if (!Number.isInteger(limit) || limit < 1 || limit > 500) return { error: "limit entre 1 y 500" };
		args.p_limit = limit;
	}
	if (offset !== void 0) {
		if (!Number.isInteger(offset) || offset < 0) return { error: "offset debe ser un entero ≥ 0" };
		args.p_offset = offset;
	}
	return { args };
}
async function dispatch(route, match, url, deps, client, body) {
	const q = url.searchParams;
	const city = (name = "city") => {
		const v = q.get(name);
		return v && CITY_RE.test(v) ? v : null;
	};
	/** Un municipio sin datos cargados no es un municipio sin negocios: se dice, en vez de devolver una lista vacía. */
	const notLoaded = async (wanted) => {
		const known = await deps.rpc("ai_cities", {});
		if (!Array.isArray(known)) return null;
		const ids = known.map((k) => k.id);
		const missing = wanted.filter((c) => !ids.includes(c));
		return missing.length ? error(404, "city_not_loaded", `Todavía no hay datos de: ${missing.join(", ")}. Municipios disponibles: ${ids.join(", ")}`) : null;
	};
	switch (route.name) {
		case "cities": return {
			status: 200,
			body: envelope(await deps.rpc("ai_cities", {}), deps.now())
		};
		case "stats": {
			const c = city();
			if (!c) return error(400, "bad_request", "Parámetro city obligatorio (p. ej. nerja)");
			const missing = await notLoaded([c]);
			if (missing) return missing;
			const [indicators, sectors] = await Promise.all([deps.rpc("ai_latest_indicators", {
				p_city: c,
				p_topic: q.get("topic")
			}), deps.rpc("ai_sector_counts", { p_city: c })]);
			return {
				status: 200,
				body: envelope({
					city: c,
					indicators,
					sectors
				}, deps.now())
			};
		}
		case "opportunities": {
			const c = q.get("city");
			if (c !== null && !CITY_RE.test(c)) return error(400, "bad_request", "city no válido");
			const s = q.get("sector");
			if (s !== null && !Sector.safeParse(s).success) return error(400, "bad_request", `sector no válido; valores: ${Sector.options.join(", ")}`);
			const missing = c === null ? null : await notLoaded([c]);
			if (missing) return missing;
			const category = q.get("category");
			const res = await deps.rpc("ai_opportunities", {
				p_city: c,
				p_sector: s
			});
			const items = (res.items ?? []).filter((o) => !category || o.category === category);
			return {
				status: 200,
				body: envelope({
					...res,
					items
				}, deps.now())
			};
		}
		case "opportunity": {
			const id = match[1];
			if (!UUID_RE.test(id)) return error(400, "bad_request", "id no válido");
			const o = await deps.rpc("opportunity_detail", { p_id: id });
			return o === null ? error(404, "not_found", "Oportunidad inexistente") : {
				status: 200,
				body: envelope(o, deps.now())
			};
		}
		case "analysis": return error(501, "not_implemented", "El análisis bajo demanda se habilitará cuando el asistente esté probado con la API de IA y se conozca el protocolo asíncrono del cliente. Mientras tanto, usa los endpoints de lectura.");
		case "compare": {
			const list = (q.get("cities") ?? [q.get("a"), q.get("b")].filter(Boolean).join(",")).split(",").map((x) => x.trim()).filter(Boolean);
			const unique = [...new Set(list)];
			if (unique.length < 2 || unique.length > 6 || !unique.every((x) => CITY_RE.test(x))) return error(400, "bad_request", "Indica entre 2 y 6 municipios: cities=nerja,torrox (o a=…&b=…)");
			const missing = await notLoaded(unique);
			if (missing) return missing;
			const rows = await Promise.all(unique.map(async (c) => ({
				city: c,
				indicators: await deps.rpc("ai_latest_indicators", {
					p_city: c,
					p_topic: q.get("topic")
				}),
				sectors: await deps.rpc("ai_sector_counts", { p_city: c })
			})));
			return {
				status: 200,
				body: envelope({
					cities: rows,
					note: "Valores tal como los publica cada fuente; comprobar periodos antes de comparar."
				}, deps.now())
			};
		}
		case "places": {
			const c = city();
			if (!c) return error(400, "bad_request", "Parámetro city obligatorio (p. ej. nerja)");
			const parsed = parsePlacesQuery(q);
			if ("error" in parsed) return error(400, "bad_request", parsed.error);
			const missing = await notLoaded([c]);
			if (missing) return missing;
			return {
				status: 200,
				body: envelope(await deps.rpc("establishments_search", {
					p_city: c,
					...parsed.args
				}), deps.now())
			};
		}
		case "zones": {
			const c = city();
			if (!c) return error(400, "bad_request", "Parámetro city obligatorio (p. ej. nerja)");
			const missing = await notLoaded([c]);
			if (missing) return missing;
			return {
				status: 200,
				body: envelope({
					city: c,
					zones: await deps.rpc("zones_list", { p_city: c })
				}, deps.now())
			};
		}
		case "prospects": {
			const raw = q.get("cities") ?? q.get("city");
			const list = raw === null ? null : [...new Set(raw.split(",").map((x) => x.trim()).filter(Boolean))];
			if (list && (list.length === 0 || list.length > 10 || !list.every((x) => CITY_RE.test(x)))) return error(400, "bad_request", "cities: entre 1 y 10 municipios (p. ej. nerja,torrox)");
			const int = (name, min, max, def) => {
				const v = q.get(name);
				if (v === null) return def;
				const n = Number(v);
				return Number.isInteger(n) && n >= min && n <= max ? n : null;
			};
			const limit = int("limit", 1, 100, 20), perNeed = int("per_need", 1, 100, 3), offset = int("offset", 0, 1e5, 0);
			if (limit === null) return error(400, "bad_request", "limit entre 1 y 100");
			if (perNeed === null) return error(400, "bad_request", "per_need entre 1 y 100");
			if (offset === null) return error(400, "bad_request", "offset debe ser un entero ≥ 0 (usa nextOffset de la respuesta anterior)");
			const needRaw = q.get("need");
			const needs = needRaw === null ? null : [...new Set(needRaw.split(",").map((x) => x.trim()).filter(Boolean))];
			if (needs && (needs.length === 0 || !needs.every((n) => NEED_CODES.includes(n)))) return error(400, "bad_request", `need no válido; valores: ${NEED_CODES.join(", ")}`);
			const sector = q.get("sector");
			if (sector !== null && !Sector.safeParse(sector).success) return error(400, "bad_request", `sector no válido; valores: ${Sector.options.join(", ")}`);
			const marked = q.get("include_marked");
			if (marked !== null && marked !== "true" && marked !== "false") return error(400, "bad_request", "include_marked debe ser true o false");
			const missing = list && await notLoaded(list);
			if (missing) return missing;
			return {
				status: 200,
				body: envelope(await deps.rpc("digital_prospects", {
					p_cities: list,
					p_limit: limit,
					p_per_need: perNeed,
					p_offset: offset,
					p_needs: needs,
					p_sector: sector,
					p_include_marked: marked === "true"
				}), deps.now())
			};
		}
		case "prospect-status": {
			const id = match[1].replace(/^est:/, "");
			if (!UUID_RE.test(id)) return error(400, "bad_request", "id no válido: usa el ref del prospecto (est:<uuid>) o el uuid");
			const status = body?.status;
			if (typeof status !== "string" || !PROSPECT_STATUSES.includes(status)) return error(400, "bad_request", `Cuerpo JSON {"status": …}; valores: ${PROSPECT_STATUSES.join(", ")} (none deshace la marca)`);
			try {
				return {
					status: 200,
					body: envelope(await deps.rpc("prospect_set_status_api", {
						p_establishment: id,
						p_status: status,
						p_client: client.id
					}), deps.now())
				};
			} catch (e) {
				if (e instanceof RpcError && e.httpStatus === 404) return error(404, "not_found", "Local inexistente");
				throw e;
			}
		}
		case "data-status": return {
			status: 200,
			body: envelope(await deps.rpc("ai_data_status", {}), deps.now())
		};
		case "report": {
			const id = match[1];
			if (!UUID_RE.test(id)) return error(400, "bad_request", "id no válido");
			const r = await deps.report(id);
			return r ? {
				status: 200,
				body: envelope(r, deps.now())
			} : error(404, "not_found", "Informe inexistente");
		}
	}
	return error(404, "not_found", "Ruta desconocida");
}
/** Punto de entrada: `path` es la ruta tras el nombre de la función (p. ej. `/v1/stats`). */
async function handleApi(method, path, url, authorization, deps, body = null) {
	if (method === "GET" && path === "/v1/openapi.json") return {
		status: 200,
		body: OPENAPI
	};
	const candidates = ROUTES.map((r) => ({
		r,
		m: r.pattern.exec(path)
	})).filter((x) => x.m);
	if (candidates.length === 0) return error(404, "not_found", "Ruta desconocida. Consulta /v1/openapi.json");
	const hit = candidates.find((x) => x.r.method === method);
	const auth = await authenticate(authorization, deps);
	if (!("keyHash" in auth)) return auth;
	const endpoint = `${method} ${path}`.slice(0, 200);
	const finish = async (res) => {
		await deps.audit(auth.id, endpoint, res.status);
		return res;
	};
	if (await deps.recentCalls(auth.id) >= 60) return finish(error(429, "rate_limited", `Máximo ${60} llamadas por minuto`, { "Retry-After": "60" }));
	if (!hit) return finish(error(405, "method_not_allowed", "Método no permitido", { Allow: candidates.map((x) => x.r.method).join(", ") }));
	if (!auth.scopes.includes(hit.r.scope)) return finish(error(403, "forbidden", `La clave no tiene el permiso ${hit.r.scope}`));
	try {
		return await finish(await dispatch(hit.r, hit.m, url, deps, auth, body));
	} catch {
		return finish(error(500, "internal_error", "Error interno; inténtalo más tarde"));
	}
}

// supabase/functions/api-v1/main.ts
/**
* Edge Function `api-v1` (Deno). Fuente: este archivo + api.ts; `index.ts` es el BUNDLE
* generado con `npm run build:functions`. Se despliega con verify_jwt=false porque NO usa
* sesiones de Supabase: se autentica con claves `cp_…` (ver api.ts).
*/
function env(name) {
	const v = Deno.env.get(name);
	if (!v) throw new Error(`Falta la variable de entorno ${name}`);
	return v;
}
const headers = (extra = {}) => ({
	apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
	Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
	...extra
});
async function rpc(fn, args) {
	const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
		method: "POST",
		headers: headers({ "Content-Type": "application/json" }),
		body: JSON.stringify(args)
	});
	const text = await res.text();
	if (!res.ok) throw new RpcError(res.status, `${fn}: HTTP ${res.status}`);
	return text ? JSON.parse(text) : null;
}
const deps = {
	async lookup(prefix) {
		return await rpc("api_lookup", { p_prefix: prefix });
	},
	recentCalls: async (id) => Number(await rpc("api_recent_calls", { p_client: id })),
	audit: async (id, endpoint, status) => {
		if (id) await rpc("api_audit", {
			p_client: id,
			p_endpoint: endpoint,
			p_status: status
		});
	},
	rpc,
	async report(id) {
		const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/reports?id=eq.${id}&select=id,kind,title,data_as_of,sources_cited,storage_path`, { headers: headers() });
		if (!res.ok) throw new Error(`reports: HTTP ${res.status}`);
		const row = (await res.json())[0];
		if (!row) return null;
		const sign = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/reports/${row.storage_path}`, {
			method: "POST",
			headers: headers({ "Content-Type": "application/json" }),
			body: JSON.stringify({ expiresIn: 300 })
		});
		if (!sign.ok) throw new Error(`firma: HTTP ${sign.status}`);
		const { signedURL } = await sign.json();
		return {
			id: row.id,
			kind: row.kind,
			title: row.title,
			dataAsOf: row.data_as_of,
			sources: row.sources_cited,
			url: `${env("SUPABASE_URL")}/storage/v1${signedURL}`,
			expiresIn: 300
		};
	},
	async sha256Hex(text) {
		const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
		return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
	},
	now: () => /* @__PURE__ */ new Date()
};
Deno.serve(async (req) => {
	const url = new URL(req.url);
	const path = url.pathname.replace(/^.*?\/api-v1(?=\/|$)/, "") || "/";
	let result;
	try {
		let body = null;
		if (req.method === "POST") {
			const text = await req.text();
			if (text.length > 4096) return new Response(JSON.stringify({ error: {
				code: "payload_too_large",
				message: "Cuerpo de más de 4 KB"
			} }), {
				status: 413,
				headers: { "Content-Type": "application/json; charset=utf-8" }
			});
			try {
				body = text ? JSON.parse(text) : null;
			} catch {
				body = null;
			}
		}
		result = await handleApi(req.method, path, url, req.headers.get("authorization"), deps, body);
	} catch {
		result = {
			status: 500,
			body: { error: {
				code: "internal_error",
				message: "Error interno; inténtalo más tarde"
			} }
		};
	}
	return new Response(JSON.stringify(result.body), {
		status: result.status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			...result.headers ?? {}
		}
	});
});
