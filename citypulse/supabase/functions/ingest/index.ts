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
/**
* Etiquetas que no se guardan (minimización): medios de contacto en cualquier posición
* (`phone`, `contact:phone`, `emergency:phone`, `phone:mobile`…), perfiles en redes
* sociales y `operator`/`owner`, que en negocios de autónomos suelen ser nombres de
* personas. Se conserva la web (`website`, `contact:website`): sirve para la cobertura.
*/
const DROPPED_TAG = /(?:^|:)(?:phone|mobile|fax|email|whatsapp|telegram|facebook|instagram|twitter|tiktok|youtube|linkedin|vk|pinterest)(?::|$)|^(?:operator|owner)$/;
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
/** Último año de la tabla provincial del Padrón: sirve para resolver el Id INE del municipio. */
function planPadronLatest(tableId) {
	return {
		key: "municipality",
		url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=1&tip=AM`,
		method: "GET"
	};
}
/**
* Id interno de Tempus3 del valor «Municipios» con ese código INE. Es el que aceptan los
* filtros (`g1=19:<id>`) y el que usan otras operaciones (p. ej. puntos turísticos de la EOH).
* Se resuelve desde la tabla del Padrón porque la lista completa de municipios del INE es
* demasiado lenta (>150 s) para una Edge Function.
*/
function findMunicipalityValueId(json, ineCode) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (datos del Padrón)");
	const ids = /* @__PURE__ */ new Set();
	for (const s of json) {
		const m = s.MetaData?.find((x) => x.T3_Variable === "Municipios" && x.Codigo === ineCode);
		if (m?.Id !== void 0) ids.add(m.Id);
	}
	if (ids.size !== 1) throw new Error(`Se esperaba 1 identificador INE para el municipio ${ineCode} y hay ${ids.size}`);
	return [...ids][0];
}
function planIneSeries(key, cod, nult) {
	if (!/^[A-Z0-9]{3,20}$/.test(cod)) throw new Error(`Código de serie INE no válido: ${cod}`);
	return {
		key,
		url: `${INE_BASE}/DATOS_SERIE/${cod}?nult=${nult}`,
		method: "GET"
	};
}
/**
* Puntos publicados de una serie (`DATOS_SERIE`, sin `tip`): omite secretos y vacíos.
* `period` es FK_Periodo del INE: 1–12 para meses; 28 para el dato anual.
*/
function parseIneSeriesData(json, cod) {
	const s = json;
	if (!s || typeof s !== "object" || s.COD !== cod || !Array.isArray(s.Data)) throw new Error(`Respuesta del INE inesperada (serie ${cod})`);
	const out = [];
	for (const d of s.Data) {
		if (d.Secreto || d.Valor === null || d.Valor === void 0 || !d.Anyo || d.FK_Periodo === void 0) continue;
		out.push({
			year: d.Anyo,
			period: d.FK_Periodo,
			value: d.Valor
		});
	}
	return out;
}

// packages/connectors/src/ine-adrh.ts
/**
* INE — Atlas de Distribución de Renta de los Hogares (ADRH, operación 353), API Tempus3.
* Licencia CC BY 4.0 (aviso legal del INE). Publicación ANUAL con unos dos años de desfase
* (en otoño de 2026 se publicó la renta de 2024): la fecha del dato es el año de la renta,
* no el de la publicación.
*
* Flujo: Id del municipio (vía Padrón) → series del municipio filtradas por ese Id →
* serie «Dato base · Renta neta media por hogar» → datos.
*/
const ADRH_OPERATION = "ADRH";
const ADRH_MEASURE = "Renta neta media por hogar";
function planAdrhSeriesSearch(municipalityValueId) {
	if (!Number.isInteger(municipalityValueId) || municipalityValueId <= 0) throw new Error("Identificador de municipio no válido");
	return {
		key: "series",
		url: `${INE_BASE}/SERIE_METADATAOPERACION/${ADRH_OPERATION}?g1=19:${municipalityValueId}&p=12&det=2&tip=M`,
		method: "GET"
	};
}
function variables(s) {
	const m = /* @__PURE__ */ new Map();
	for (const x of s.MetaData ?? []) {
		const v = x.Variable?.Nombre ?? x.T3_Variable;
		if (v) m.set(v, {
			nombre: (x.Nombre ?? "").trim(),
			codigo: x.Codigo ?? ""
		});
	}
	return m;
}
/**
* La serie municipal exacta: SÓLO las variables Municipios (= código INE), Tipo de dato
* «Dato base» y la medida pedida. Cualquier desglose adicional (sexo, edad, nacionalidad)
* la descarta. Exactamente una o error: nunca se elige «la más parecida».
*/
function findAdrhSeries(json, ineCode, measure = ADRH_MEASURE) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (series ADRH)");
	const found = json.filter((s) => {
		const v = variables(s);
		return v.size === 3 && v.get("Municipios")?.codigo === ineCode && v.get("Tipo de dato")?.nombre === "Dato base" && v.get("SALDOS CONTABLES")?.nombre === measure;
	});
	if (found.length !== 1) throw new Error(`Se esperaba 1 serie ADRH «${measure}» para ${ineCode} y hay ${found.length}`);
	return found[0].COD;
}
/** Una observación por año de renta (periodo = año natural completo). */
function parseAdrh(json, cod, sourceUpdatedAt) {
	const points = parseIneSeriesData(json, cod).filter((p) => p.period === 28);
	if (points.length === 0) throw new Error(`La serie ${cod} no trae valores anuales publicados`);
	return points.map((p) => ({
		indicatorCode: "economy.household_income_mean",
		periodStart: `${p.year}-01-01`,
		periodEnd: `${p.year}-12-31`,
		value: p.value,
		nature: "fact",
		originalId: `${cod}:${p.year}`,
		sourceUpdatedAt
	})).sort((a, b) => a.periodStart.localeCompare(b.periodStart));
}
/** Última modificación de las tablas ADRH (todas comparten fecha de publicación). */
function planAdrhTables() {
	return {
		key: "adrh-tables",
		url: `${INE_BASE}/TABLAS_OPERACION/353`,
		method: "GET"
	};
}
function adrhUpdatedAt(json) {
	if (!Array.isArray(json)) return null;
	let best = null;
	for (const t of json) {
		const d = parseIneTimestamp(t.Ultima_Modificacion);
		if (d && (!best || d > best)) best = d;
	}
	return best;
}

// packages/connectors/src/ine-eoh.ts
/**
* INE — Encuesta de Ocupación Hotelera (EOH, operación 238), tabla «Viajeros y pernoctaciones
* por puntos turísticos». Licencia CC BY 4.0. Publicación MENSUAL (los últimos meses son
* provisionales y el INE los revisa: la ingesta registra la revisión).
*
* Sólo existe para los municipios que el INE trata como «punto turístico» (Nerja sí; Torrox
* no). Si el municipio no figura, NO hay dato municipal: se deja constancia y no se estima.
*
* El INE publica las pernoctaciones de residentes en España y en el extranjero por separado;
* el total que se guarda es la SUMA EXACTA de ambas para el mismo mes (identidad contable, sin
* estimación). Si falta o es secreta una de las dos, ese mes no se guarda.
*/
const EOH_OPERATION_ID = 238;
const EOH_TABLE_NAME = "Viajeros y pernoctaciones por puntos turísticos";
function planEohTables() {
	return {
		key: "eoh-tables",
		url: `${INE_BASE}/TABLAS_OPERACION/${238}`,
		method: "GET"
	};
}
/**
* El INE mantiene dos tablas con ese nombre (histórica desde 2005 y otra desde 2025) con las
* MISMAS series; se usa la de inicio más antiguo.
*/
function findEohTable(json) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (tablas EOH)");
	const matches = json.filter((t) => t.Nombre?.trim() === EOH_TABLE_NAME);
	if (matches.length === 0) throw new Error(`No se encuentra la tabla «${EOH_TABLE_NAME}»`);
	matches.sort((a, b) => Number(a.Anyo_Periodo_ini ?? 9999) - Number(b.Anyo_Periodo_ini ?? 9999) || a.Id - b.Id);
	const t = matches[0];
	return {
		id: t.Id,
		updatedAt: parseIneTimestamp(t.Ultima_Modificacion)
	};
}
function planEohLatest(tableId) {
	return {
		key: "latest",
		url: `${INE_BASE}/DATOS_TABLA/${tableId}?nult=1&tip=AM`,
		method: "GET"
	};
}
/**
* Series de pernoctaciones (total categorías) del punto turístico cuyo Id coincide con el Id
* INE del municipio. `null` si el municipio no es punto turístico.
*/
function findEohSeries(json, municipalityValueId) {
	if (!Array.isArray(json)) throw new Error("Respuesta del INE inesperada (datos EOH)");
	const pick = (residence) => json.filter((s) => {
		const m = new Map((s.MetaData ?? []).map((x) => [x.T3_Variable ?? "", x]));
		return m.get("PUNTOS TURISTÍCOS")?.Id === municipalityValueId && m.get("Concepto turístico")?.Nombre === "Pernoctaciones" && m.get("TIPO DE CATEGORIA")?.Nombre === "Total categorías" && m.get("RESIDENCIA/ORIGEN")?.Nombre === residence;
	});
	const spain = pick("Residentes en España");
	const abroad = pick("Residentes en el Extranjero");
	if (spain.length === 0 && abroad.length === 0) return null;
	if (spain.length !== 1 || abroad.length !== 1) throw new Error(`Series EOH ambiguas para el punto ${municipalityValueId}`);
	return {
		spain: spain[0].COD,
		abroad: abroad[0].COD
	};
}
function lastDay$1(year, month) {
	return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}
const key = (p) => `${p.year}-${String(p.period).padStart(2, "0")}`;
function parseEoh(spainJson, abroadJson, cods, sourceUpdatedAt) {
	const monthly = (p) => p.period >= 1 && p.period <= 12;
	const spain = new Map(parseIneSeriesData(spainJson, cods.spain).filter(monthly).map((p) => [key(p), p]));
	const abroad = new Map(parseIneSeriesData(abroadJson, cods.abroad).filter(monthly).map((p) => [key(p), p]));
	const observations = [];
	let incompleteMonths = 0;
	for (const k of /* @__PURE__ */ new Set([...spain.keys(), ...abroad.keys()])) {
		const a = spain.get(k);
		const b = abroad.get(k);
		if (!a || !b) {
			incompleteMonths++;
			continue;
		}
		observations.push({
			indicatorCode: "tourism.hotel_overnight_stays",
			periodStart: `${k}-01`,
			periodEnd: lastDay$1(a.year, a.period),
			value: a.value + b.value,
			nature: "fact",
			originalId: `${cods.spain}+${cods.abroad}:${k}`,
			sourceUpdatedAt
		});
	}
	if (observations.length === 0) throw new Error("Las series EOH no traen ningún mes completo");
	return {
		observations: observations.sort((x, y) => x.periodStart.localeCompare(y.periodStart)),
		incompleteMonths
	};
}

// packages/connectors/src/sepe.ts
/**
* SEPE — Paro registrado por municipios (datos abiertos). Un CSV por año natural, que el SEPE
* amplía cada mes (publicación mensual, primeros días del mes siguiente). Reutilización
* conforme a la Ley 37/2007 y al aviso legal del SEPE, citando la fuente.
*
* Se piden el año en curso y el anterior (en enero el dato de diciembre está en el anterior).
* Los valores inferiores a 5 se publican como «<5» por secreto estadístico: no se guardan.
*/
const SEPE_PARO_URL = (year) => `https://sede.sepe.gob.es/es/portaltrabaja/resources/sede/datos_abiertos/datos/Paro_por_municipios_${year}_csv.csv`;
/** Primer año con fichero publicado en este formato que se usa como suelo de seguridad. */
const MIN_YEAR = 2006;
function planSepeParo(year) {
	if (!Number.isInteger(year) || year < MIN_YEAR || year > 2100) throw new Error(`Año no válido: ${year}`);
	return {
		key: `paro-${year}`,
		url: SEPE_PARO_URL(year),
		method: "GET",
		responseType: "text",
		charset: "windows-1252"
	};
}
function norm(s) {
	return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function lastDay(year, month) {
	return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}
/**
* Busca la cabecera por nombre (no por posición) y filtra por el código INE de 5 dígitos.
* Un formato inesperado es un error: nunca se interpreta una columna por aproximación.
*/
function parseSepeParo(text, ineCode, sourceUpdatedAt) {
	if (typeof text !== "string") throw new Error("Respuesta del SEPE inesperada (se esperaba CSV)");
	const lines = text.split(/\r?\n/);
	const headerIdx = lines.findIndex((l) => norm(l).startsWith("codigo mes"));
	if (headerIdx < 0) throw new Error("CSV del SEPE sin cabecera reconocible");
	const header = lines[headerIdx].split(";").map(norm);
	const col = (name) => {
		const i = header.indexOf(name);
		if (i < 0) throw new Error(`CSV del SEPE sin la columna «${name}»`);
		return i;
	};
	const cMonth = col("codigo mes");
	const cMun = col("codigo municipio");
	const cTotal = col("total paro registrado");
	const observations = [];
	const rows = [];
	let suppressed = 0;
	for (const line of lines.slice(headerIdx + 1)) {
		if (!line.trim()) continue;
		const f = line.split(";");
		if ((f[cMun] ?? "").trim() !== ineCode) continue;
		rows.push(line);
		const ym = (f[cMonth] ?? "").trim();
		if (!/^\d{6}$/.test(ym)) throw new Error(`Mes no válido en el CSV del SEPE: ${ym}`);
		const raw = (f[cTotal] ?? "").trim();
		if (raw.startsWith("<")) {
			suppressed++;
			continue;
		}
		if (!/^\d+$/.test(raw)) throw new Error(`Valor no válido en el CSV del SEPE (${ym}): ${raw}`);
		const year = Number(ym.slice(0, 4));
		const month = Number(ym.slice(4));
		observations.push({
			indicatorCode: "employment.registered_unemployed",
			periodStart: `${ym.slice(0, 4)}-${ym.slice(4)}-01`,
			periodEnd: lastDay(year, month),
			value: Number(raw),
			nature: "fact",
			originalId: `sepe:paro:${ineCode}:${ym}`,
			sourceUpdatedAt
		});
	}
	return {
		observations,
		rows,
		suppressed
	};
}
/** `Last-Modified` HTTP → ISO, o null. */
function httpDateToIso(v) {
	if (!v) return null;
	const t = Date.parse(v);
	return Number.isNaN(t) ? null : new Date(t).toISOString();
}

// packages/connectors/src/ieca.ts
/**
* IECA — Directorio de Empresas y Establecimientos con actividad económica en Andalucía.
* Consulta BADEA 289 «Establecimientos por sector de actividad y municipio» (CNAE-2009) vía la
* API REST pública del IECA. Licencia CC BY 4.0 (Portal de Datos Abiertos de la Junta).
*
* Publicación ANUAL, con datos referidos a 1 de enero del año. Desde la referencia 2021 la
* serie incluye las secciones A (agricultura) y O (Administración pública): los años anteriores
* no son comparables y no se cargan.
*
* Es el recuento OFICIAL de establecimientos: sirve de referencia para medir cuánto recoge
* OpenStreetMap. Un año aún no publicado llega con valores vacíos: se ignora, no es cero.
*/
const IECA_API = "https://www.juntadeandalucia.es/institutodeestadisticaycartografia/intranet/admin/rest/v1.0";
const IECA_ESTABLISHMENTS_QUERY = 289;
/** Primer año comparable (cambio de cobertura sectorial en 2021). */
const IECA_FIRST_YEAR = 2021;
/**
* La API de BADEA tarda ~8 s por consulta, pero a veces no responde: se corta a los 40 s y se
* reintenta una vez, para no agotar el tiempo de la Edge Function en una sola petición.
*/
const TIMEOUT_MS = 4e4;
const id = (v) => {
	if (!Number.isInteger(v) || v <= 0) throw new Error(`Identificador IECA no válido: ${v}`);
	return v;
};
function planIecaTerritory() {
	return {
		key: "territory",
		url: `${IECA_API}/jerarquia/425?consultaId=${289}&alias=D_TERRITORIO_0`,
		method: "GET",
		timeoutMs: TIMEOUT_MS
	};
}
function planIecaYears() {
	return {
		key: "years",
		url: `${IECA_API}/jerarquia/2?consultaId=${289}&alias=D_TEMPORAL_0`,
		method: "GET",
		timeoutMs: TIMEOUT_MS
	};
}
/** Sin año: la consulta devuelve el último publicado. La API sólo admite UN año por petición. */
function planIecaEstablishments(territoryId, yearId) {
	const year = yearId === void 0 ? "" : `&D_TEMPORAL_0=${id(yearId)}`;
	return {
		key: yearId === void 0 ? "latest" : `year-${yearId}`,
		url: `${IECA_API}/consulta/${289}?D_TERRITORIO_0=${id(territoryId)}${year}`,
		method: "GET",
		timeoutMs: TIMEOUT_MS
	};
}
function members(json) {
	const root = json?.data;
	if (!root || typeof root !== "object") throw new Error("Respuesta del IECA inesperada (jerarquía)");
	const out = [];
	const walk = (n) => {
		out.push(n);
		for (const c of n.children ?? []) walk(c);
	};
	walk(root);
	return out;
}
/** Miembro «Municipios» (nivel 580) con el código INE dado. Exactamente uno o error. */
function findIecaMunicipality(json, ineCode) {
	const found = members(json).filter((m) => m.levelId === 580 && m.cod === ineCode && typeof m.id === "number");
	if (found.length !== 1) throw new Error(`Se esperaba 1 municipio IECA con código ${ineCode} y hay ${found.length}`);
	return found[0].id;
}
/** Identificadores de los años [desde, hasta] en la jerarquía temporal. */
function iecaYearIds(json, from, to) {
	const out = /* @__PURE__ */ new Map();
	for (const m of members(json)) {
		if (typeof m.id !== "number" || !/^\d{4}$/.test(m.cod ?? "")) continue;
		const y = Number(m.cod);
		if (y >= from && y <= to) out.set(y, m.id);
	}
	return out;
}
/**
* Filas de la consulta 289 para UN municipio. Valida el municipio de cada fila. Devuelve
* `null` si el año aún no está publicado (todas las celdas vacías).
*/
function parseIecaEstablishments(json, ineCode) {
	const rows = json?.data;
	if (!Array.isArray(rows)) throw new Error("Respuesta del IECA inesperada (datos)");
	let year = null;
	let total = null;
	const sectors = {};
	let empty = 0;
	for (const r of rows) {
		const [activity, territory, period, value] = r;
		if (territory?.cod?.at(-1) !== ineCode) throw new Error(`Fila de otro municipio en la respuesta del IECA: ${territory?.des ?? "?"}`);
		const y = Number(period?.cod?.[0]);
		if (!Number.isInteger(y)) throw new Error("Fila del IECA sin año");
		if (year !== null && y !== year) throw new Error("La respuesta del IECA mezcla años");
		year = y;
		const raw = (value?.val ?? "").trim();
		if (raw === "") {
			empty++;
			continue;
		}
		const v = Number(raw);
		if (!Number.isFinite(v) || v < 0) throw new Error(`Valor no válido en el IECA: ${raw}`);
		const cod = activity?.cod ?? [];
		if (cod.length === 1 && cod[0] === "00") total = v;
		else sectors[activity?.des?.trim() || cod.join(".")] = v;
	}
	if (year === null) throw new Error("El IECA no devolvió filas");
	if (empty === rows.length) return null;
	if (total === null) throw new Error(`El IECA no trae el TOTAL de ${year}`);
	const sum = Object.values(sectors).reduce((a, b) => a + b, 0);
	if (Object.keys(sectors).length > 0 && sum !== total) throw new Error(`Los sectores del IECA (${sum}) no suman el total (${total}) en ${year}`);
	return {
		year,
		total,
		sectors
	};
}
function iecaObservation(y, ineCode) {
	const day = `${y.year}-01-01`;
	return {
		indicatorCode: "business.establishments_total",
		periodStart: day,
		periodEnd: day,
		value: y.total,
		nature: "fact",
		originalId: `ieca:${289}:${ineCode}:${y.year}`,
		sourceUpdatedAt: null
	};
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

// packages/connectors/src/geofabrik.ts
/**
* OpenStreetMap a partir del extracto regional de Geofabrik (ODbL 1.0).
*
* Por qué así: la instancia pública de Overpass no admite uso automatizado. El extracto
* de Andalucía lo descarga un trabajo semanal de GitHub Actions, que lo recorta al
* límite municipal con `osmium` y ENVÍA el resultado (`OsmExtractPayload`) a la Edge
* Function `ingest`. Aquí sólo se valida y normaliza: no hay E/S.
*
* Generado con `osmium export --add-unique-id=type_id`: cada objeto lleva `id` "n123",
* "w123" o, si es un área, "a<2·id>" (vía cerrada) / "a<2·id+1>" (relación), y sus
* etiquetas como `properties`. Se traducen a los identificadores de Overpass (`way/123`…).
*/
const OSM_EXTRACT_FORMAT = "citypulse-osm-extract/1";
/** Tope defensivo: un municipio de este tamaño tiene del orden de miles de elementos. */
const OSM_EXTRACT_MAX_FEATURES = 5e4;
const OSM_TYPE = {
	n: "node",
	w: "way",
	r: "relation"
};
function isPosition(p) {
	return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}
/** Centroide de un anillo (fórmula del área); si es degenerado, media de vértices. */
function ringCentroid(ring) {
	if (ring.length === 0) return null;
	let a = 0, cx = 0, cy = 0;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [x0, y0] = ring[j], [x1, y1] = ring[i];
		const f = x0 * y1 - x1 * y0;
		a += f;
		cx += (x0 + x1) * f;
		cy += (y0 + y1) * f;
	}
	if (Math.abs(a) < 1e-14) {
		const n = ring.length;
		return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
	}
	return [cx / (3 * a), cy / (3 * a)];
}
function ringArea(ring) {
	let a = 0;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
	return Math.abs(a / 2);
}
/** Punto representativo: el propio punto, el centroide del anillo exterior o el vértice central de una línea. */
function representativePoint(geometry) {
	if (!geometry) return null;
	const c = geometry.coordinates;
	const ok = (r) => Array.isArray(r) && r.length > 0 && r.every(isPosition);
	switch (geometry.type) {
		case "Point": return isPosition(c) ? [c[0], c[1]] : null;
		case "LineString": return ok(c) ? c[Math.floor(c.length / 2)] : null;
		case "Polygon": return Array.isArray(c) && ok(c[0]) ? ringCentroid(c[0]) : null;
		case "MultiPolygon": {
			if (!Array.isArray(c)) return null;
			const outers = c.map((poly) => Array.isArray(poly) && ok(poly[0]) ? poly[0] : null).filter((r) => r !== null);
			if (outers.length === 0) return null;
			return ringCentroid(outers.reduce((big, r) => ringArea(r) > ringArea(big) ? r : big));
		}
		default: return null;
	}
}
const round7 = (v) => Math.round(v * 1e7) / 1e7;
/** "n1" → node/1, "w2" → way/2, "a4" → way/2, "a5" → relation/2. */
function osmOriginalId(id) {
	const m = /^([nwra])(\d{1,15})$/.exec(String(id ?? ""));
	if (!m) return null;
	if (m[1] !== "a") return `${OSM_TYPE[m[1]]}/${m[2]}`;
	const n = Number(m[2]);
	return n % 2 === 0 ? `way/${n / 2}` : `relation/${(n - 1) / 2}`;
}
/** Valida la forma general del envío (no confía en el cliente aunque esté autenticado). */
function assertOsmExtract(json, city) {
	const p = json;
	if (!p || p.format !== "citypulse-osm-extract/1") throw new Error(`Formato de extracto no reconocido (se esperaba ${OSM_EXTRACT_FORMAT})`);
	if (p.relationId !== city.osmRelationId) throw new Error(`El extracto es de la relación ${String(p.relationId)} y la ciudad ${city.id} usa ${city.osmRelationId}`);
	if (!Array.isArray(p.pois)) throw new Error("El extracto no trae \"pois\"");
	if (p.pois.length > 5e4) throw new Error(`El extracto trae ${p.pois.length} elementos (máximo ${OSM_EXTRACT_MAX_FEATURES})`);
	if (typeof p.extractedAt !== "string" || Number.isNaN(Date.parse(p.extractedAt))) throw new Error("El extracto no trae \"extractedAt\" válido");
	return p;
}
function parseOsmExtractPois(payload) {
	const rank = (f) => f.geometry?.type === "LineString" ? 1 : 0;
	const best = /* @__PURE__ */ new Map();
	let badId = 0;
	for (const f of payload.pois) {
		const id = osmOriginalId(f.id);
		if (!id) {
			badId++;
			continue;
		}
		const cur = best.get(id);
		if (!cur || rank(f) < rank(cur)) best.set(id, f);
	}
	const records = [];
	let withoutCoords = 0, notMatched = 0;
	for (const [originalId, f] of best) {
		const tags = {};
		for (const [k, v] of Object.entries(f.properties ?? {})) {
			if (k.startsWith("@") || typeof v !== "string") continue;
			tags[k] = v;
		}
		const sector = sectorFromOsmTags(tags);
		if (sector === "unclassified") {
			notMatched++;
			continue;
		}
		const pt = representativePoint(f.geometry);
		if (!pt) {
			withoutCoords++;
			continue;
		}
		const attributes = {};
		for (const [k, v] of Object.entries(tags)) if (!DROPPED_TAG.test(k)) attributes[k] = v;
		records.push({
			originalId,
			name: tags.name?.trim() || null,
			sector,
			status: "unknown",
			lon: round7(pt[0]),
			lat: round7(pt[1]),
			attributes
		});
	}
	const ts = payload.osmTimestamp && !Number.isNaN(Date.parse(payload.osmTimestamp)) ? new Date(payload.osmTimestamp).toISOString() : null;
	return {
		records,
		stats: {
			features: payload.pois.length,
			records: records.length,
			notMatched,
			withoutCoords,
			badId
		},
		sourceUpdatedAt: ts
	};
}
/** Anillos del polígono del límite como líneas (mismo camino que con Overpass: PostGIS reconstruye el área). */
function parseOsmExtractBoundary(payload) {
	const g = payload.boundary?.geometry;
	if (!g) throw new Error("El extracto no trae el límite municipal");
	if (osmOriginalId(payload.boundary?.id) !== `relation/${payload.relationId}`) throw new Error(`El límite no es la relación ${payload.relationId}`);
	const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : null;
	if (!Array.isArray(polys)) throw new Error(`Geometría de límite no admitida: ${g.type}`);
	const lines = [];
	for (const poly of polys) {
		if (!Array.isArray(poly)) continue;
		for (const ring of poly) if (Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition)) lines.push(ring.map((p) => [p[0], p[1]]));
	}
	if (lines.length === 0) throw new Error("El límite municipal no tiene anillos válidos");
	return {
		type: "MultiLineString",
		coordinates: lines
	};
}

// packages/connectors/src/runner.ts
/** Versión del código de conectores (se guarda en cada ejecución para trazabilidad). */
const CONNECTORS_VERSION = "1.2.0";
const BATCH = 400;
/** Tiempo máximo antes de dejar de pedir años anteriores al IECA (la Edge Function tiene ~150 s). */
const IECA_TIME_BUDGET_MS = 9e4;
/** Recuento de elementos OSM clasificados: hecho sobre el CONTENIDO de OSM, no sobre el tejido empresarial. */
async function osmPoisObservation(ctx, count, sourceUpdatedAt) {
	const day = isoDate(ctx.deps.now());
	await ctx.observations([{
		indicatorCode: "business.osm_pois_total",
		periodStart: day,
		periodEnd: day,
		value: count,
		nature: "fact",
		originalId: `osm:pois:${ctx.city.osmRelationId}:${day}`,
		sourceUpdatedAt
	}]);
}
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
	await osmPoisObservation(ctx, parsed.records.filter((r) => r.sector !== "unclassified").length, parsed.sourceUpdatedAt);
};
/** Extracto de Geofabrik recortado y enviado por GitHub Actions (ver geofabrik.ts). */
const osmGeofabrik = async (ctx) => {
	const payload = assertOsmExtract(ctx.payload, ctx.city);
	const parsed = parseOsmExtractPois(payload);
	ctx.stats.parse = parsed.stats;
	ctx.stats.osmTimestamp = parsed.sourceUpdatedAt;
	ctx.stats.extractedAt = payload.extractedAt;
	await ctx.snapshot("records", encoder.encode(JSON.stringify({
		osmTimestamp: parsed.sourceUpdatedAt,
		records: parsed.records
	})));
	try {
		ctx.stats.boundary = await ctx.deps.rpc("ingest_city_boundary", {
			p_run_id: ctx.runId,
			p_geojson: parseOsmExtractBoundary(payload)
		});
	} catch (e) {
		ctx.warnings.push(`Límite municipal no actualizado: ${errorMessage(e)}`);
	}
	if (parsed.records.length === 0) throw new Error("El extracto no contiene ningún elemento reconocido: no se modifica nada");
	await ctx.upsertEstablishments(parsed.records.map((r) => ({
		...r,
		sourceUpdatedAt: parsed.sourceUpdatedAt
	})));
	await ctx.markMissing();
	await osmPoisObservation(ctx, parsed.records.length, parsed.sourceUpdatedAt);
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
/** Id interno de Tempus3 del municipio, resuelto desde la tabla provincial del Padrón. */
async function ineMunicipalityId(ctx) {
	const tables = await ctx.deps.fetchJson(planPadronTables());
	const table = findProvinceTable(tables.json, ctx.city.province);
	const latest = await ctx.deps.fetchJson(planPadronLatest(table.id));
	const id = findMunicipalityValueId(latest.json, ctx.city.ineCode);
	ctx.stats.ineMunicipalityId = id;
	return id;
}
const ineAdrh = async (ctx) => {
	const municipality = await ineMunicipalityId(ctx);
	const series = await ctx.deps.fetchJson(planAdrhSeriesSearch(municipality));
	const cod = findAdrhSeries(series.json, ctx.city.ineCode);
	ctx.stats.series = cod;
	let updatedAt = null;
	try {
		updatedAt = adrhUpdatedAt((await ctx.deps.fetchJson(planAdrhTables())).json);
	} catch (e) {
		ctx.warnings.push(`Fecha de publicación ADRH no disponible: ${errorMessage(e)}`);
	}
	ctx.stats.sourceUpdatedAt = updatedAt;
	const data = await ctx.deps.fetchJson(planIneSeries("data", cod, 30));
	await ctx.snapshot("data", data.bytes);
	await ctx.observations(parseAdrh(data.json, cod, updatedAt));
};
const ineEoh = async (ctx) => {
	const municipality = await ineMunicipalityId(ctx);
	const table = findEohTable((await ctx.deps.fetchJson(planEohTables())).json);
	ctx.stats.table = table.id;
	ctx.stats.sourceUpdatedAt = table.updatedAt;
	const latest = await ctx.deps.fetchJson(planEohLatest(table.id));
	const cods = findEohSeries(latest.json, municipality);
	if (!cods) {
		ctx.stats.published = false;
		ctx.stats.note = "El municipio no figura como punto turístico en la EOH: no hay dato municipal publicado.";
		return;
	}
	ctx.stats.published = true;
	ctx.stats.series = cods;
	const spain = await ctx.deps.fetchJson(planIneSeries("spain", cods.spain, 300));
	const abroad = await ctx.deps.fetchJson(planIneSeries("abroad", cods.abroad, 300));
	await ctx.snapshot("spain", spain.bytes);
	await ctx.snapshot("abroad", abroad.bytes);
	const parsed = parseEoh(spain.json, abroad.json, cods, table.updatedAt);
	ctx.stats.incompleteMonths = parsed.incompleteMonths;
	await ctx.observations(parsed.observations);
};
const sepeParo = async (ctx) => {
	const year = ctx.deps.now().getUTCFullYear();
	let suppressed = 0;
	let total = 0;
	for (const y of [year - 1, year]) {
		let res;
		try {
			res = await ctx.deps.fetchJson(planSepeParo(y));
		} catch (e) {
			if (y === year && e.status === 404) {
				ctx.stats[`file${y}`] = "no publicado todavía";
				continue;
			}
			throw e;
		}
		const updatedAt = httpDateToIso(res.lastModified);
		const parsed = parseSepeParo(res.json, ctx.city.ineCode, updatedAt);
		if (parsed.rows.length === 0) throw new Error(`El fichero ${y} del SEPE no contiene el municipio ${ctx.city.ineCode}`);
		await ctx.snapshot(`paro-${y}`, encoder.encode(JSON.stringify({
			year: y,
			lastModified: updatedAt,
			rows: parsed.rows
		})));
		ctx.stats[`file${y}`] = {
			lastModified: updatedAt,
			months: parsed.rows.length
		};
		suppressed += parsed.suppressed;
		total += parsed.observations.length;
		await ctx.observations(parsed.observations);
	}
	if (total === 0 && suppressed === 0) throw new Error("El SEPE no devolvió ningún mes para el municipio");
	if (suppressed > 0) ctx.stats.suppressed = suppressed;
};
const iecaEstablishments = async (ctx) => {
	const started = ctx.deps.now().getTime();
	const territory = findIecaMunicipality((await ctx.deps.fetchJson(planIecaTerritory())).json, ctx.city.ineCode);
	ctx.stats.iecaTerritoryId = territory;
	const latestRes = await ctx.deps.fetchJson(planIecaEstablishments(territory));
	const latest = parseIecaEstablishments(latestRes.json, ctx.city.ineCode);
	if (!latest) throw new Error("El IECA no devuelve ningún año publicado para el municipio");
	const years = [latest];
	const pending = [...iecaYearIds((await ctx.deps.fetchJson(planIecaYears())).json, IECA_FIRST_YEAR, latest.year - 1)].sort((a, b) => b[0] - a[0]);
	for (const [i, [y, yearId]] of pending.entries()) {
		if (ctx.deps.now().getTime() - started > IECA_TIME_BUDGET_MS) {
			ctx.warnings.push(`IECA lento: años ${pending.slice(i).map((p) => p[0]).join(", ")} no cargados en esta ejecución`);
			break;
		}
		try {
			const parsed = parseIecaEstablishments((await ctx.deps.fetchJson(planIecaEstablishments(territory, yearId))).json, ctx.city.ineCode);
			if (parsed) years.push(parsed);
		} catch (e) {
			ctx.warnings.push(`IECA ${y} no cargado: ${errorMessage(e)}`);
		}
	}
	years.sort((a, b) => a.year - b.year);
	ctx.stats.latestYear = latest.year;
	ctx.stats.years = years.map((y) => y.year);
	await ctx.snapshot("establishments", encoder.encode(JSON.stringify({
		query: 289,
		ineCode: ctx.city.ineCode,
		years
	})));
	await ctx.observations(years.map((y) => iecaObservation(y, ctx.city.ineCode)));
};
const CONNECTORS = {
	"osm.overpass": osm,
	"ine.padron": inePadron,
	"ine.adrh": ineAdrh,
	"ine.eoh": ineEoh,
	"sepe.paro": sepeParo,
	"ieca.establecimientos": iecaEstablishments,
	"junta.rta": rta,
	"osm.geofabrik": osmGeofabrik
};
/** Fuentes cuyos datos llegan en la petición (no se pueden lanzar desde la app ni desde pg_cron). */
const PUSH_SOURCES = /* @__PURE__ */ new Set(["osm.geofabrik"]);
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
async function runIngestion(sourceId, city, deps, trigger, payload) {
	const connector = CONNECTORS[sourceId];
	if (!connector) throw new Error(`No hay conector implementado para ${sourceId}`);
	if (PUSH_SOURCES.has(sourceId) !== (payload !== void 0)) throw new Error(PUSH_SOURCES.has(sourceId) ? `${sourceId} necesita los datos en la petición` : `${sourceId} no admite datos en la petición`);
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
		payload,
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

// supabase/functions/ingest/oidc.ts
/**
* Verificación del token OIDC de GitHub Actions: un envío «push» sin secretos compartidos.
*
* GitHub firma, para cada ejecución de un flujo, un JWT (RS256) que dice qué repositorio,
* rama y flujo lo pidieron. La función `ingest` comprueba la firma con las claves públicas de
* GitHub y exige que venga del flujo semanal de OSM, en `main`, de ESTE repositorio (por id,
* que no cambia aunque se renombre). Un fork o una rama de pruebas reciben un token distinto
* y quedan fuera. El secreto `x-citypulse-push` sigue valiendo como alternativa.
*
* Puro y con dependencias inyectadas (claves y reloj) para poder probarlo sin red.
*/
const GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com";
const GITHUB_OIDC_JWKS_URL = `${GITHUB_OIDC_ISSUER}/.well-known/jwks`;
const CITYPULSE_OIDC_AUDIENCE = "citypulse-ingest";
/** Quién puede enviar datos de OpenStreetMap: el flujo semanal de `main` de este repositorio. */
const OSM_PUSH_POLICY = {
	repositoryId: "1464063326",
	repository: "pabloskycurro15/openshorts",
	ref: "refs/heads/main",
	workflowPath: ".github/workflows/citypulse-osm.yml",
	events: ["schedule", "workflow_dispatch"]
};
var OidcError = class extends Error {};
const b64urlToBytes = (s) => {
	const pad = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
	const bin = atob(pad);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
};
const decodeJson = (part) => {
	try {
		const v = JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
		if (v && typeof v === "object" && !Array.isArray(v)) return v;
	} catch {}
	throw new OidcError("Token mal formado");
};
/** Devuelve los claims si el token es válido para la política; si no, lanza OidcError. */
async function verifyGithubOidc(token, deps, policy = OSM_PUSH_POLICY) {
	const parts = token.split(".");
	if (parts.length !== 3 || token.length > 8192) throw new OidcError("Token mal formado");
	const [h, p, s] = parts;
	const header = decodeJson(h);
	if (header.alg !== "RS256" || typeof header.kid !== "string") throw new OidcError("Algoritmo no admitido");
	const jwk = (await deps.jwks()).find((k) => k.kid === header.kid && k.kty === "RSA");
	if (!jwk) throw new OidcError("Clave de firma desconocida");
	const key = await crypto.subtle.importKey("jwk", {
		kty: "RSA",
		n: jwk.n,
		e: jwk.e,
		alg: "RS256",
		ext: true
	}, {
		name: "RSASSA-PKCS1-v1_5",
		hash: "SHA-256"
	}, false, ["verify"]);
	if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`))) throw new OidcError("Firma no válida");
	const c = decodeJson(p);
	const now = Math.floor(deps.now().getTime() / 1e3);
	const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
	const checks = [
		[c.iss === GITHUB_OIDC_ISSUER, "Emisor no válido"],
		[aud.includes(CITYPULSE_OIDC_AUDIENCE), "Audiencia no válida"],
		[typeof c.exp === "number" && c.exp > now - 60, "Token caducado"],
		[typeof c.nbf !== "number" || c.nbf <= now + 60, "Token aún no válido"],
		[String(c.repository_id) === policy.repositoryId && c.repository === policy.repository, "Repositorio no autorizado"],
		[c.ref === policy.ref, "Rama no autorizada"],
		[typeof c.workflow_ref === "string" && c.workflow_ref === `${policy.repository}/${policy.workflowPath}@${policy.ref}`, "Flujo no autorizado"],
		[typeof c.event_name === "string" && policy.events.includes(c.event_name), "Evento no autorizado"]
	];
	for (const [pass, msg] of checks) if (!pass) throw new OidcError(msg);
	return c;
}

// supabase/functions/ingest/main.ts
/**
* Edge Function `ingest` (Deno). Fuente: este archivo. `index.ts` es el BUNDLE generado
* con `npm run build:functions` (incluye @citypulse/connectors y el dominio) para no
* depender de imports fuera de `supabase/functions` al desplegar.
*
* Dos modos:
*   · Descarga: POST { source, city } con
*       `x-citypulse-cron: <secreto>` (Vault `citypulse_cron_secret`, desde pg_cron) o
*       desde la web, sin sesión; como máximo una ejecución manual por fuente y municipio
*       cada MANUAL_COOLDOWN_MIN minutos (evita martillear las fuentes oficiales).
*   · Envío (fuentes «push», p. ej. osm.geofabrik desde GitHub Actions): token OIDC de
*       GitHub en `x-citypulse-oidc` (sin secretos; ver oidc.ts) o bien
*       POST ?source=…&city=… con cuerpo JSON comprimido (gzip) y
*       `x-citypulse-push: <secreto>` (Vault `citypulse_push_secret`). Ese secreto SÓLO
*       sirve para fuentes push, y éstas no se pueden lanzar en modo descarga.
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
/** Límites del envío: comprimido (cabecera) y descomprimido (lectura en flujo). */
/** Minutos entre ejecuciones manuales de la misma fuente y municipio. */
const MANUAL_COOLDOWN_MIN = 10;
const MAX_PUSH_GZIP_BYTES = 26214400;
const MAX_PUSH_JSON_BYTES = 0x9600000;
let jwksCache = null;
async function githubJwks() {
	if (jwksCache && Date.now() - jwksCache.at < 36e5) return jwksCache.keys;
	const res = await fetch(GITHUB_OIDC_JWKS_URL, { signal: AbortSignal.timeout(1e4) });
	if (!res.ok) throw new Error(`Claves de GitHub: HTTP ${res.status}`);
	const keys = (await res.json()).keys ?? [];
	jwksCache = {
		at: Date.now(),
		keys
	};
	return keys;
}
async function authorize(req) {
	const oidc = req.headers.get("x-citypulse-oidc");
	if (oidc) try {
		await verifyGithubOidc(oidc, {
			jwks: githubJwks,
			now: () => /* @__PURE__ */ new Date()
		});
		return "push";
	} catch (e) {
		throw new HttpError(401, `Token de GitHub no válido: ${errorMessage(e)}`);
	}
	const push = req.headers.get("x-citypulse-push");
	if (push) {
		if (await rpc("verify_push_secret", { p_secret: push })) return "push";
		throw new HttpError(401, "Secreto de envío no válido");
	}
	const cron = req.headers.get("x-citypulse-cron");
	if (cron) {
		if (await rpc("verify_cron_secret", { p_secret: cron })) return "cron";
		throw new HttpError(401, "Secreto de programación no válido");
	}
	return "manual";
}
async function fetchJson(req) {
	const attempt = async () => {
		const res = await fetch(req.url, {
			method: req.method,
			headers: req.headers,
			body: req.body,
			signal: AbortSignal.timeout(req.timeoutMs ?? 12e4)
		});
		if (!res.ok) throw Object.assign(/* @__PURE__ */ new Error(`HTTP ${res.status} en ${new URL(req.url).host}`), { status: res.status });
		const bytes = new Uint8Array(await res.arrayBuffer());
		const text = new TextDecoder(req.charset ?? "utf-8").decode(bytes);
		const lastModified = res.headers.get("last-modified");
		if (req.responseType === "text") {
			if (/^\s*<(!doctype|html)/i.test(text)) throw Object.assign(/* @__PURE__ */ new Error(`Respuesta HTML en lugar de datos en ${new URL(req.url).host}`), { status: 404 });
			return {
				bytes,
				json: text,
				lastModified
			};
		}
		return {
			bytes,
			json: JSON.parse(text),
			lastModified
		};
	};
	try {
		return await attempt();
	} catch (e) {
		const status = e.status;
		if (req.method === "GET" && e.name === "TimeoutError") return attempt();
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
/** Lee un cuerpo gzip con tope de tamaño (no se confía en el cliente aunque esté autenticado). */
async function readGzipJson(req) {
	if (Number(req.headers.get("content-length") ?? "0") > MAX_PUSH_GZIP_BYTES) throw new HttpError(413, "Envío demasiado grande");
	if (!req.body) throw new HttpError(400, "Envío vacío");
	const reader = req.body.pipeThrough(new DecompressionStream("gzip")).getReader();
	const parts = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.length;
			if (total > MAX_PUSH_JSON_BYTES) throw new HttpError(413, "Envío demasiado grande una vez descomprimido");
			parts.push(value);
		}
	} catch (e) {
		if (e instanceof HttpError) throw e;
		throw new HttpError(400, "El cuerpo no es gzip válido");
	}
	const buf = new Uint8Array(total);
	let off = 0;
	for (const p of parts) {
		buf.set(p, off);
		off += p.length;
	}
	try {
		return JSON.parse(new TextDecoder().decode(buf));
	} catch {
		throw new HttpError(400, "El cuerpo no es JSON válido");
	}
}
async function handle(req) {
	if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
	if (req.method !== "POST") throw new HttpError(405, "Método no permitido");
	const trigger = await authorize(req);
	let rawSource, rawCity;
	if (trigger === "push") {
		const q = new URL(req.url).searchParams;
		rawSource = q.get("source");
		rawCity = q.get("city");
	} else {
		const body = await req.json().catch(() => ({}));
		rawSource = body.source;
		rawCity = body.city;
	}
	const source = typeof rawSource === "string" && ID.test(rawSource) ? rawSource : null;
	const cityId = typeof rawCity === "string" && ID.test(rawCity) ? rawCity : null;
	if (!source || !cityId) throw new HttpError(400, "Parámetros obligatorios: source y city");
	if (!hasConnector(source)) throw new HttpError(400, `No hay conector implementado para ${source}`);
	if (trigger === "push" !== PUSH_SOURCES.has(source)) throw new HttpError(400, trigger === "push" ? `${source} no admite datos enviados` : `${source} sólo recibe datos enviados (se ejecuta desde GitHub Actions)`);
	const [row] = await select(`cities?id=eq.${cityId}&select=id,name,ine_code,province,osm_relation_id`);
	if (!row) throw new HttpError(404, `Ciudad desconocida: ${cityId}`);
	if (trigger === "manual") {
		const since = (/* @__PURE__ */ new Date(Date.now() - MANUAL_COOLDOWN_MIN * 6e4)).toISOString();
		if ((await select(`ingestion_runs?source_id=eq.${source}&city_id=eq.${cityId}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=1`)).length) throw new HttpError(429, `Ya se ejecutó hace menos de ${MANUAL_COOLDOWN_MIN} minutos; espera un poco`);
	}
	if (trigger === "cron" || trigger === "push") {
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
	const payload = trigger === "push" ? await readGzipJson(req) : void 0;
	try {
		return json(200, await runIngestion(source, city, deps, trigger, payload));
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
