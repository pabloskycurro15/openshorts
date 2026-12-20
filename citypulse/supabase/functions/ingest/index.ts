// GENERADO por scripts/build-functions.mjs desde main.ts. NO EDITAR A MANO.
// deno-lint-ignore-file
// @ts-nocheck
// packages/connectors/src/util.ts
/** Quita acentos y pasa a mayúsculas ("Málaga" → "MALAGA"). */
function normalizeName(s) {
	return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
}
function isoDate(d) {
	return d.toISOString().slice(0, 10);
}
function chunk(items, size) {
	const out = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

// packages/domain/src/taxonomy.ts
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
/** Clasifica un elemento OSM por sus etiquetas. La primera regla que encaja gana. */
function sectorFromOsmTags(tags) {
	for (const rule of RULES) {
		const v = tags[rule.key];
		if (v === void 0) continue;
		if (rule.values === "*" || rule.values.includes(v)) return rule.sector;
	}
	return "unclassified";
}

// packages/connectors/src/overpass.ts
/**
* OpenStreetMap vía Overpass API (instancia pública).
* Política de uso: consultas ocasionales y User-Agent identificable; nunca usar la
* instancia pública como backend en tiempo real. CITYPULSE consulta como mucho una
* vez por semana y ciudad y guarda el resultado en su propia base de datos.
* Licencia ODbL 1.0: atribución "© OpenStreetMap contributors".
*/
const OVERPASS_ENDPOINT = "https://overpass-api.de/api/interpreter";
/** Etiquetas de contacto que no se almacenan (minimización de datos). */
const DROPPED_TAG = /^(?:contact:)?(?:phone|mobile|fax|email|whatsapp|telegram)(?::.*)?$/;
const SAFE_VALUE = /^[a-z0-9_]+$/;
function overpassAreaId(osmRelationId) {
	return 36e8 + osmRelationId;
}
function filterClause(key, values) {
	if (values === "*") return `["${key}"]`;
	for (const v of values) if (!SAFE_VALUE.test(v)) throw new Error(`Valor de etiqueta no seguro: ${v}`);
	return `["${key}"~"^(${values.join("|")})$"]`;
}
/** Consulta de POIs dentro del área administrativa de la ciudad. */
function buildPoiQuery(city, timeoutSec = 90) {
	return `[out:json][timeout:${timeoutSec}];\narea(id:${overpassAreaId(city.osmRelationId)})->.a;\n(\n${OSM_TAG_FILTERS.map((f) => `  nwr(area.a)${filterClause(f.key, f.values)};`).join("\n")}\n);\nout center tags;`;
}
/** Consulta de la geometría del límite municipal (relación administrativa). */
function buildBoundaryQuery(city, timeoutSec = 60) {
	return `[out:json][timeout:${timeoutSec}];\nrelation(${city.osmRelationId});\nout geom;`;
}
function planOverpass(city, userAgent) {
	if (!/^[\x20-\x7e]+$/.test(userAgent)) throw new Error("El User-Agent debe ser ASCII imprimible");
	const req = (key, q) => ({
		key,
		url: OVERPASS_ENDPOINT,
		method: "POST",
		body: `data=${encodeURIComponent(q)}`,
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
			"User-Agent": userAgent,
			Accept: "application/json"
		}
	});
	return [req("boundary", buildBoundaryQuery(city)), req("pois", buildPoiQuery(city))];
}
function asResponse(json) {
	const r = json;
	if (!r || !Array.isArray(r.elements)) throw new Error("Respuesta de Overpass sin \"elements\"");
	if (r.remark && /runtime error|timed out|out of memory/i.test(r.remark)) throw new Error(`Overpass devolvió un resultado incompleto: ${r.remark}`);
	return r;
}
function parsePois(json) {
	const r = asResponse(json);
	const seen = /* @__PURE__ */ new Set();
	const records = [];
	let withoutCoords = 0;
	let unclassified = 0;
	for (const el of r.elements) {
		const tags = el.tags ?? {};
		const lat = el.lat ?? el.center?.lat;
		const lon = el.lon ?? el.center?.lon;
		if (lat === void 0 || lon === void 0) {
			withoutCoords++;
			continue;
		}
		const originalId = `${el.type}/${el.id}`;
		if (seen.has(originalId)) continue;
		seen.add(originalId);
		const sector = sectorFromOsmTags(tags);
		if (sector === "unclassified") unclassified++;
		const attributes = {};
		for (const [k, v] of Object.entries(tags)) if (!DROPPED_TAG.test(k)) attributes[k] = v;
		records.push({
			originalId,
			name: tags.name?.trim() || null,
			sector,
			status: "unknown",
			lon,
			lat,
			attributes
		});
	}
	return {
		records,
		stats: {
			elements: r.elements.length,
			records: records.length,
			withoutCoords,
			unclassified
		},
		sourceUpdatedAt: r.osm3s?.timestamp_osm_base ?? null
	};
}
/** Líneas del límite (miembros outer/inner con geometría). */
function parseBoundary(json, osmRelationId) {
	const rel = asResponse(json).elements.find((e) => e.type === "relation" && e.id === osmRelationId);
	if (!rel?.members) throw new Error(`La relación OSM ${osmRelationId} no está en la respuesta`);
	const lines = rel.members.filter((m) => m.type === "way" && (m.role === "outer" || m.role === "inner" || m.role === "") && (m.geometry?.length ?? 0) >= 2).map((m) => m.geometry.map((p) => [p.lon, p.lat]));
	if (lines.length === 0) throw new Error(`La relación OSM ${osmRelationId} no tiene vías con geometría`);
	return {
		type: "MultiLineString",
		coordinates: lines
	};
}

// packages/connectors/src/ine.ts
/**
* INE — Cifras oficiales de población (Revisión del Padrón Municipal), API Tempus3.
* Licencia CC BY 4.0: citar "Fuente: INE" y la fecha de última actualización.
* Publicación ANUAL (cifras a 1 de enero): comprobar con más frecuencia sólo
* detecta antes la publicación; la ingesta es idempotente.
*/
const INE_BASE = "https://servicios.ine.es/wstempus/js/ES";
const PADRON_OPERATION_ID = 22;
/** Años de histórico que se piden (la serie municipal empieza en 1996). */
const PADRON_YEARS = 40;
function planPadronTables() {
	return {
		key: "tables",
		url: `${INE_BASE}/TABLAS_OPERACION/${22}`,
		method: "GET"
	};
}
function planPadronData(tableId) {
	return {
		key: "data",
		url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=${40}&tip=AM`,
		method: "GET"
	};
}
/** Tabla "<Provincia>: Población por municipios y sexo." de la operación del Padrón. */
function findProvinceTable(json, province) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (lista de tablas)");
	const want = normalizeName(province);
	const matches = json.filter((t) => {
		const [prov, rest] = t.Nombre.split(":");
		return prov !== void 0 && rest !== void 0 && normalizeName(prov) === want && /municipios y sexo/i.test(rest);
	});
	if (matches.length !== 1) throw new Error(`Se esperaba 1 tabla de municipios para "${province}" y hay ${matches.length}`);
	const t = matches[0];
	return {
		id: t.Id,
		updatedAt: parseIneTimestamp(t.Ultima_Modificacion)
	};
}
const MONTHS = {
	Jan: "01",
	Feb: "02",
	Mar: "03",
	Apr: "04",
	May: "05",
	Jun: "06",
	Jul: "07",
	Aug: "08",
	Sep: "09",
	Oct: "10",
	Nov: "11",
	Dec: "12"
};
/** Acepta milisegundos epoch o el formato "Fri Dec 04 11:00:00 CET 2026". */
function parseIneTimestamp(v) {
	if (v === null || v === void 0) return null;
	if (typeof v === "number") return new Date(v).toISOString();
	const m = /^\w{3} (\w{3}) (\d{2}) (\d{2}):(\d{2}):(\d{2}) (CET|CEST) (\d{4})$/.exec(v.trim());
	if (!m || !MONTHS[m[1]]) return null;
	const offset = m[6] === "CEST" ? "+02:00" : "+01:00";
	return (/* @__PURE__ */ new Date(`${m[7]}-${MONTHS[m[1]]}-${m[2]}T${m[3]}:${m[4]}:${m[5]}${offset}`)).toISOString();
}
function meta(s, variable) {
	return s.MetaData?.find((m) => (m.T3_Variable ?? m.Variable?.Nombre) === variable)?.Codigo;
}
/**
* Serie "Total habitantes" del municipio, identificada por su CÓDIGO INE (no por el
* nombre, que puede repetirse o cambiar). Devuelve una observación por año publicado.
*/
function parsePadron(json, city, sourceUpdatedAt) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (datos de tabla)");
	const candidates = json.filter((s) => meta(s, "Municipios") === city.ineCode && meta(s, "Sexo") === "0" && (meta(s, "Tamaño de los municipios") ?? "0") === "0");
	if (candidates.length !== 1) throw new Error(`Se esperaba 1 serie total para el municipio ${city.ineCode} y hay ${candidates.length}`);
	const s = candidates[0];
	const out = [];
	for (const d of s.Data ?? []) {
		if (d.Secreto || d.Valor === null || d.Valor === void 0 || !d.Anyo) continue;
		const day = `${d.Anyo}-01-01`;
		out.push({
			indicatorCode: "population.total",
			periodStart: day,
			periodEnd: day,
			value: d.Valor,
			nature: "fact",
			originalId: `${s.COD}:${d.Anyo}`,
			sourceUpdatedAt
		});
	}
	if (out.length === 0) throw new Error(`La serie ${s.COD} no trae valores publicados`);
	return out.sort((a, b) => a.periodStart.localeCompare(b.periodStart));
}

// packages/connectors/src/rta.ts
/**
* Registro de Turismo de Andalucía (OpenRTA, Junta de Andalucía). Licencia CC BY 4.0.
*
* PRIVACIDAD: el registro publica datos de titulares (nombre, NIF, email, teléfono).
* CITYPULSE no los guarda. Además:
*  - Viviendas de uso turístico, viviendas rurales y casas rurales suelen ser
*    domicilios de particulares: sólo se usan AGREGADAS (recuentos y plazas por
*    municipio), nunca como puntos en el mapa.
*  - Guías de turismo son personas físicas: se excluyen por completo.
*  - Tipos desconocidos: sólo agregados (por defecto, lo más prudente).
*/
const RTA_BASE = "https://datos.juntadeandalucia.es/api/v0/openrta";
/**
* La API devuelve 1000 registros salvo que se pida otro tamaño (Nerja supera los 4.600) y
* rechaza tamaños > 10.000 (límite de su motor de búsqueda). Si un municipio superase
* 10.000 inscripciones, `parseRta` falla por listado incompleto en vez de truncar.
*/
const RTA_PAGE_SIZE = 1e4;
function rtaMunicipality(city) {
	return normalizeName(city.name);
}
function planRta(city) {
	const params = {
		id: "-",
		object_type: "-",
		category: "-",
		group: "-",
		modality: "-",
		province: "-",
		municipality: rtaMunicipality(city),
		order_by: "id",
		mode: "ASC",
		format: "json",
		size: String(RTA_PAGE_SIZE)
	};
	const q = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
	return [{
		key: "updated",
		url: `${RTA_BASE}/search/lastUpdateData`,
		method: "GET"
	}, {
		key: "search",
		url: `${RTA_BASE}/search?${q}`,
		method: "GET"
	}];
}
/** Clasificación por tipo de inscripción (`objects_type_id`). */
function rtaTreatment(objectType) {
	const t = (objectType ?? "").trim();
	if (t === "Vivienda de uso turístico") return {
		kind: "aggregate",
		accommodation: true,
		vut: true
	};
	if (t === "Vivienda turística de alojamiento rural" || t === "Casa rural") return {
		kind: "aggregate",
		accommodation: true
	};
	if (t === "Guía de turismo") return { kind: "exclude" };
	if (t === "Establecimiento Hotelero" || t === "Apartamento turístico" || t === "Campamento de turismo" || t === "Complejo turístico rural" || t.startsWith("Área de pernocta")) return {
		kind: "point",
		sector: "accommodation",
		accommodation: true
	};
	if (t.startsWith("Agencia")) return {
		kind: "point",
		sector: "professional",
		accommodation: false
	};
	if (t === "Empresa de turismo activo" || t === "AIAT. Actividades deportivas" || t === "AIAT. Campos de golf" || t === "AIAT. Puertos deportivos") return {
		kind: "point",
		sector: "sport",
		accommodation: false
	};
	if (t === "Oficina de turismo") return {
		kind: "point",
		sector: "public_services",
		accommodation: false
	};
	if (t.startsWith("REST.")) return {
		kind: "point",
		sector: "food_drink",
		accommodation: false
	};
	if (t.startsWith("AIAT.") || t.startsWith("Organización de congresos")) return {
		kind: "point",
		sector: "leisure_culture",
		accommodation: false
	};
	return {
		kind: "aggregate",
		accommodation: false
	};
}
/** Fecha de última actualización publicada por la API (`{"date": "..."}`). */
function parseRtaUpdated(json) {
	const d = json?.date;
	return d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null;
}
const ALLOWED_SRID = /* @__PURE__ */ new Set([
	4326,
	25829,
	25830,
	25831,
	23030
]);
/**
* @param snapshotDate fecha (YYYY-MM-DD) del estado del registro: periodo de los indicadores.
*/
function parseRta(json, city, snapshotDate, sourceUpdatedAt) {
	const res = json;
	if (!res || !Array.isArray(res.results)) throw new Error("Respuesta de OpenRTA sin \"results\"");
	if (typeof res.total_hits === "number" && res.results.length < res.total_hits) throw new Error(`OpenRTA devolvió ${res.results.length} de ${res.total_hits} registros: listado incompleto`);
	const want = rtaMunicipality(city);
	const establishments = [];
	const minimized = [];
	let places = 0, placesMissing = 0, vutUnits = 0, vutPlaces = 0, accomBusinesses = 0;
	let excluded = 0, otherMunicipality = 0, aggregateOnly = 0, withoutCoords = 0;
	for (const r of res.results) {
		if (normalizeName(r.municipalities ?? "") !== want) {
			otherMunicipality++;
			continue;
		}
		const tr = rtaTreatment(r.objects_type_id);
		if (tr.kind === "exclude") {
			excluded++;
			continue;
		}
		const p = typeof r.tot_gen_places === "number" ? r.tot_gen_places : null;
		if (tr.accommodation) {
			if (p === null) placesMissing++;
			else places += p;
		}
		if (tr.kind === "aggregate") {
			aggregateOnly++;
			if (tr.vut) {
				vutUnits++;
				vutPlaces += p ?? 0;
			}
			minimized.push({
				id: r.id,
				type: r.objects_type_id,
				places: p
			});
			continue;
		}
		if (tr.accommodation) accomBusinesses++;
		const attributes = {
			rta_id: r.id,
			object_type: r.objects_type_id ?? null,
			group: r.group ?? null,
			category: r.categories ?? null,
			modality: r.modalities ?? null,
			places: p,
			units: typeof r.tot_gen_ua === "number" ? r.tot_gen_ua : null,
			registration_date: r.registration_date ?? null
		};
		minimized.push({
			...attributes,
			name: r.name ?? null,
			coord_x: r.coord_x ?? null,
			coord_y: r.coord_y ?? null,
			srid: r.srid ?? null
		});
		const x = Number(r.coord_x), y = Number(r.coord_y), srid = Number(r.srid);
		if (!r.coord_x || !r.coord_y || !Number.isFinite(x) || !Number.isFinite(y) || !ALLOWED_SRID.has(srid)) {
			withoutCoords++;
			continue;
		}
		establishments.push({
			originalId: `rta/${r.id}`,
			name: r.name?.trim() || null,
			sector: tr.sector,
			status: "active",
			x,
			y,
			srid,
			attributes,
			sourceUpdatedAt
		});
	}
	const obs = (indicatorCode, value) => ({
		indicatorCode,
		periodStart: snapshotDate,
		periodEnd: snapshotDate,
		value,
		nature: "fact",
		originalId: `openrta:${indicatorCode}:${want}:${snapshotDate}`,
		sourceUpdatedAt
	});
	return {
		establishments,
		observations: [
			obs("accommodation.registered_places", places),
			obs("accommodation.vut_units", vutUnits),
			obs("accommodation.vut_places", vutPlaces),
			obs("accommodation.registered_establishments", accomBusinesses)
		],
		minimized,
		stats: {
			rows: res.results.length,
			points: establishments.length,
			aggregateOnly,
			excluded,
			otherMunicipality,
			withoutCoords,
			placesMissing
		}
	};
}

// packages/connectors/src/runner.ts
/** Versión del código de conectores (se guarda en cada ejecución para trazabilidad). */
const CONNECTORS_VERSION = "1.0.0";
const BATCH = 400;
const encoder = new TextEncoder();
const osm = async (ctx) => {
	const [boundaryReq, poisReq] = planOverpass(ctx.city, ctx.deps.userAgent);
	try {
		const b = await ctx.deps.fetchJson(boundaryReq);
		await ctx.snapshot("boundary", b.bytes);
		ctx.stats.boundary = await ctx.deps.rpc("ingest_city_boundary", {
			p_run_id: ctx.runId,
			p_geojson: parseBoundary(b.json, ctx.city.osmRelationId)
		});
	} catch (e) {
		ctx.warnings.push(`Límite municipal no actualizado: ${errorMessage(e)}`);
	}
	const p = await ctx.deps.fetchJson(poisReq);
	await ctx.snapshot("pois", p.bytes);
	const parsed = parsePois(p.json);
	ctx.stats.parse = parsed.stats;
	await ctx.upsertEstablishments(parsed.records.map((r) => ({
		...r,
		sourceUpdatedAt: parsed.sourceUpdatedAt
	})));
	await ctx.markMissing();
	const day = isoDate(ctx.deps.now());
	await ctx.observations([{
		indicatorCode: "business.osm_pois_total",
		periodStart: day,
		periodEnd: day,
		value: parsed.records.filter((r) => r.sector !== "unclassified").length,
		nature: "fact",
		originalId: `osm:pois:${ctx.city.osmRelationId}:${day}`,
		sourceUpdatedAt: parsed.sourceUpdatedAt
	}]);
};
const inePadron = async (ctx) => {
	const tables = await ctx.deps.fetchJson(planPadronTables());
	const table = findProvinceTable(tables.json, ctx.city.province);
	ctx.stats.table = table.id;
	const data = await ctx.deps.fetchJson(planPadronData(table.id));
	await ctx.snapshot("data", data.bytes);
	await ctx.observations(parsePadron(data.json, ctx.city, table.updatedAt));
};
const rta = async (ctx) => {
	const [updatedReq, searchReq] = planRta(ctx.city);
	const updated = parseRtaUpdated((await ctx.deps.fetchJson(updatedReq)).json);
	const res = await ctx.deps.fetchJson(searchReq);
	const parsed = parseRta(res.json, ctx.city, isoDate(ctx.deps.now()), updated);
	ctx.stats.parse = parsed.stats;
	ctx.stats.sourceUpdatedAt = updated;
	await ctx.snapshot("minimized", encoder.encode(JSON.stringify(parsed.minimized)));
	await ctx.upsertEstablishments(parsed.establishments);
	await ctx.markMissing();
	await ctx.observations(parsed.observations);
};
const CONNECTORS = {
	"osm.overpass": osm,
	"ine.padron": inePadron,
	"junta.rta": rta
};
function hasConnector(sourceId) {
	return Object.hasOwn(CONNECTORS, sourceId);
}
function errorMessage(e) {
	return e instanceof Error ? e.message : String(e);
}
/**
* Ejecuta un conector para una ciudad. `ingest_begin` falla (y no se crea ejecución)
* si la fuente no está activada o ya hay otra ejecución en curso: ese error se propaga.
*/
async function runIngestion(sourceId, city, deps, trigger) {
	const connector = CONNECTORS[sourceId];
	if (!connector) throw new Error(`No hay conector implementado para ${sourceId}`);
	const runId = await deps.rpc("ingest_begin", {
		p_source_id: sourceId,
		p_city_id: city.id,
		p_params: {
			trigger,
			connectorsVersion: CONNECTORS_VERSION
		}
	});
	const day = isoDate(deps.now());
	const totals = {
		establishments: {
			received: 0,
			inserted: 0,
			changed: 0,
			outOfBounds: 0
		},
		missing: 0,
		observations: {
			inserted: 0,
			revised: 0,
			unchanged: 0
		}
	};
	const ctx = {
		city,
		runId,
		deps,
		stats: { totals },
		warnings: [],
		async snapshot(key, data) {
			const path = `${sourceId}/${city.id}/${day}/${runId}-${key}.json.gz`;
			try {
				const s = await deps.saveSnapshot(path, data);
				await deps.rpc("ingest_raw_snapshot", {
					p_run_id: runId,
					p_storage_path: path,
					p_sha256: s.sha256,
					p_bytes: s.bytes
				});
			} catch (e) {
				ctx.warnings.push(`Instantánea "${key}" no guardada: ${errorMessage(e)}`);
			}
		},
		async upsertEstablishments(records) {
			for (const batch of chunk(records, BATCH)) {
				const r = await deps.rpc("ingest_establishments", {
					p_run_id: runId,
					p_records: batch
				});
				totals.establishments.received += r.received ?? 0;
				totals.establishments.inserted += r.inserted ?? 0;
				totals.establishments.changed += r.changed ?? 0;
				totals.establishments.outOfBounds += r.outOfBounds ?? 0;
			}
		},
		async markMissing() {
			totals.missing += await deps.rpc("ingest_mark_missing", { p_run_id: runId });
		},
		async observations(records) {
			for (const batch of chunk(records, BATCH)) {
				const r = await deps.rpc("ingest_observations", {
					p_run_id: runId,
					p_records: batch
				});
				totals.observations.inserted += r.inserted ?? 0;
				totals.observations.revised += r.revised ?? 0;
				totals.observations.unchanged += r.unchanged ?? 0;
			}
		}
	};
	try {
		await connector(ctx);
		const status = ctx.warnings.length > 0 ? "partial" : "succeeded";
		const stats = {
			...ctx.stats,
			warnings: ctx.warnings
		};
		await deps.rpc("ingest_finish", {
			p_run_id: runId,
			p_status: status,
			p_error: ctx.warnings.join(" | ") || null,
			p_stats: stats
		});
		return {
			runId,
			status,
			stats,
			warnings: ctx.warnings
		};
	} catch (e) {
		const error = errorMessage(e);
		const stats = {
			...ctx.stats,
			warnings: ctx.warnings
		};
		try {
			await deps.rpc("ingest_finish", {
				p_run_id: runId,
				p_status: "failed",
				p_error: error,
				p_stats: stats
			});
		} catch {}
		return {
			runId,
			status: "failed",
			stats,
			warnings: ctx.warnings,
			error
		};
	}
}

// supabase/functions/ingest/main.ts
/**
* Edge Function `ingest` (Deno). Fuente: este archivo. `index.ts` es el BUNDLE generado
* con `npm run build:functions` (incluye @citypulse/connectors y el dominio) para no
* depender de imports fuera de `supabase/functions` al desplegar.
*
* POST { source: string, city: string }
* Autorización (una de dos):
*   · `x-citypulse-cron: <secreto>` → comparado con Vault (`citypulse_cron_secret`) en la BD.
*   · `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
* Escribe SÓLO mediante las funciones `ingest_*` (service_role). Nunca expone la clave.
*/
const BUCKET = "raw-snapshots";
const ID = /^[a-z0-9_.-]{1,64}$/;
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
function serviceHeaders(extra = {}) {
	return {
		apikey: SERVICE_KEY(),
		Authorization: `Bearer ${SERVICE_KEY()}`,
		...extra
	};
}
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
			const e = JSON.parse(text);
			msg = `${e.message ?? text}${e.code ? ` [${e.code}]` : ""}`;
		} catch {}
		throw new Error(`${fn}: ${msg}`);
	}
	return text ? JSON.parse(text) : null;
}
async function select(path) {
	const res = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, { headers: serviceHeaders() });
	if (!res.ok) throw new Error(`Consulta ${path.split("?")[0]}: HTTP ${res.status}`);
	return await res.json();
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
	if ((await select(`app_admins?user_id=eq.${user.id}&select=user_id`)).length !== 1) throw new HttpError(403, "Acceso restringido al administrador");
	return "manual";
}
async function fetchJson(req) {
	const attempt = async () => {
		const res = await fetch(req.url, {
			method: req.method,
			headers: req.headers,
			body: req.body,
			signal: AbortSignal.timeout(12e4)
		});
		if (!res.ok) throw Object.assign(/* @__PURE__ */ new Error(`HTTP ${res.status} en ${new URL(req.url).host}`), { status: res.status });
		const bytes = new Uint8Array(await res.arrayBuffer());
		return {
			bytes,
			json: JSON.parse(new TextDecoder().decode(bytes))
		};
	};
	try {
		return await attempt();
	} catch (e) {
		const status = e.status;
		if (status !== 429 && status !== 502 && status !== 503 && status !== 504) throw e;
		await new Promise((r) => setTimeout(r, 15e3));
		return attempt();
	}
}
let bucketReady = false;
async function ensureBucket() {
	if (bucketReady) return;
	const res = await fetch(`${SUPABASE_URL()}/storage/v1/bucket`, {
		method: "POST",
		headers: serviceHeaders({ "Content-Type": "application/json" }),
		body: JSON.stringify({
			id: BUCKET,
			name: BUCKET,
			public: false
		})
	});
	if (!res.ok && res.status !== 409 && !/already exists/i.test(await res.text())) throw new Error(`No se pudo crear el bucket: HTTP ${res.status}`);
	bucketReady = true;
}
async function saveSnapshot(path, data) {
	await ensureBucket();
	const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
	const gz = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
	const res = await fetch(`${SUPABASE_URL()}/storage/v1/object/${BUCKET}/${path}`, {
		method: "POST",
		headers: serviceHeaders({
			"Content-Type": "application/gzip",
			"x-upsert": "true"
		}),
		body: gz
	});
	if (!res.ok) throw new Error(`Storage HTTP ${res.status}`);
	return {
		sha256,
		bytes: data.length
	};
}
async function handle(req) {
	if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
	if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
	const trigger = await authorize(req);
	const body = await req.json().catch(() => ({}));
	const source = typeof body.source === "string" && ID.test(body.source) ? body.source : null;
	const cityId = typeof body.city === "string" && ID.test(body.city) ? body.city : null;
	if (!source || !cityId) throw new HttpError(400, "Parámetros obligatorios: source y city");
	if (!hasConnector(source)) throw new HttpError(400, `No hay conector implementado para ${source}`);
	const [row] = await select(`cities?id=eq.${cityId}&select=id,name,ine_code,province,osm_relation_id`);
	if (!row) throw new HttpError(404, `Ciudad desconocida: ${cityId}`);
	if (trigger === "cron") {
		const [sched] = await select(`ingestion_schedules?source_id=eq.${source}&city_id=eq.${cityId}&select=enabled`);
		if (!sched?.enabled) return json(200, {
			skipped: true,
			reason: "Programación desactivada"
		});
	}
	const city = {
		id: row.id,
		name: row.name,
		ineCode: row.ine_code,
		province: row.province,
		osmRelationId: Number(row.osm_relation_id)
	};
	const contact = Deno.env.get("CITYPULSE_OSM_CONTACT");
	const deps = {
		fetchJson,
		rpc,
		saveSnapshot,
		now: () => /* @__PURE__ */ new Date(),
		userAgent: `CityPulse/1.0 (private territorial analysis tool${contact ? `; ${contact}` : ""})`
	};
	try {
		return json(200, await runIngestion(source, city, deps, trigger));
	} catch (e) {
		throw new HttpError(409, errorMessage(e));
	}
}
Deno.serve(async (req) => {
	try {
		return await handle(req);
	} catch (e) {
		return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
	}
});
