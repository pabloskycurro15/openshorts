import { OSM_TAG_FILTERS, sectorFromOsmTags } from '@citypulse/domain/taxonomy';
import type { BoundaryRecord, ConnectorCity, EstablishmentRecord, ParseStats, PlannedRequest } from './types.ts';

/**
 * OpenStreetMap vía Overpass API (instancia pública).
 * Política de uso: consultas ocasionales y User-Agent identificable; nunca usar la
 * instancia pública como backend en tiempo real. CITYPULSE consulta como mucho una
 * vez por semana y ciudad y guarda el resultado en su propia base de datos.
 * Licencia ODbL 1.0: atribución "© OpenStreetMap contributors".
 */
export const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';

/** Etiquetas de contacto que no se almacenan (minimización de datos). */
/**
 * Etiquetas que no se guardan (minimización): medios de contacto en cualquier posición
 * (`phone`, `contact:phone`, `emergency:phone`, `phone:mobile`…), perfiles en redes
 * sociales y `operator`/`owner`, que en negocios de autónomos suelen ser nombres de
 * personas. Se conserva la web (`website`, `contact:website`): sirve para la cobertura.
 */
export const DROPPED_TAG = /(?:^|:)(?:phone|mobile|fax|email|whatsapp|telegram|facebook|instagram|twitter|tiktok|youtube|linkedin|vk|pinterest)(?::|$)|^(?:operator|owner)$/;
const SAFE_VALUE = /^[a-z0-9_]+$/;

export function overpassAreaId(osmRelationId: number): number {
  return 3_600_000_000 + osmRelationId;
}

function filterClause(key: string, values: readonly string[] | '*'): string {
  if (values === '*') return `["${key}"]`;
  for (const v of values) if (!SAFE_VALUE.test(v)) throw new Error(`Valor de etiqueta no seguro: ${v}`);
  return `["${key}"~"^(${values.join('|')})$"]`;
}

/** Consulta de POIs dentro del área administrativa de la ciudad. */
export function buildPoiQuery(city: Pick<ConnectorCity, 'osmRelationId'>, timeoutSec = 90): string {
  const area = overpassAreaId(city.osmRelationId);
  const parts = OSM_TAG_FILTERS.map((f) => `  nwr(area.a)${filterClause(f.key, f.values)};`);
  return `[out:json][timeout:${timeoutSec}];\narea(id:${area})->.a;\n(\n${parts.join('\n')}\n);\nout center tags;`;
}

/** Consulta de la geometría del límite municipal (relación administrativa). */
export function buildBoundaryQuery(city: Pick<ConnectorCity, 'osmRelationId'>, timeoutSec = 60): string {
  return `[out:json][timeout:${timeoutSec}];\nrelation(${city.osmRelationId});\nout geom;`;
}

export function planOverpass(city: ConnectorCity, userAgent: string): PlannedRequest[] {
  // Las cabeceras HTTP sólo admiten ASCII: un acento en el User-Agent hace que Overpass responda 406.
  if (!/^[\x20-\x7e]+$/.test(userAgent)) throw new Error('El User-Agent debe ser ASCII imprimible');
  const req = (key: string, q: string): PlannedRequest => ({
    key,
    url: OVERPASS_ENDPOINT,
    method: 'POST',
    body: `data=${encodeURIComponent(q)}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': userAgent, Accept: 'application/json' },
  });
  return [req('boundary', buildBoundaryQuery(city)), req('pois', buildPoiQuery(city))];
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
  members?: Array<{ type: string; ref: number; role: string; geometry?: Array<{ lat: number; lon: number }> }>;
}
interface OverpassResponse {
  osm3s?: { timestamp_osm_base?: string };
  elements: OverpassElement[];
  remark?: string;
}

function asResponse(json: unknown): OverpassResponse {
  const r = json as OverpassResponse;
  if (!r || !Array.isArray(r.elements)) throw new Error('Respuesta de Overpass sin "elements"');
  // Overpass devuelve 200 con un "remark" cuando la consulta se corta por tiempo o memoria:
  // aceptar ese resultado parcial marcaría como desaparecidos negocios que siguen existiendo.
  if (r.remark && /runtime error|timed out|out of memory/i.test(r.remark)) {
    throw new Error(`Overpass devolvió un resultado incompleto: ${r.remark}`);
  }
  return r;
}

export function parsePois(json: unknown): { records: EstablishmentRecord[]; stats: ParseStats; sourceUpdatedAt: string | null } {
  const r = asResponse(json);
  const seen = new Set<string>();
  const records: EstablishmentRecord[] = [];
  let withoutCoords = 0;
  let unclassified = 0;
  for (const el of r.elements) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat === undefined || lon === undefined) { withoutCoords++; continue; }
    const originalId = `${el.type}/${el.id}`;
    if (seen.has(originalId)) continue;
    seen.add(originalId);
    const sector = sectorFromOsmTags(tags);
    if (sector === 'unclassified') unclassified++;
    const attributes: Record<string, string> = {};
    for (const [k, v] of Object.entries(tags)) if (!DROPPED_TAG.test(k)) attributes[k] = v;
    records.push({ originalId, name: tags.name?.trim() || null, sector, status: 'unknown', lon, lat, attributes });
  }
  return {
    records,
    stats: { elements: r.elements.length, records: records.length, withoutCoords, unclassified },
    sourceUpdatedAt: r.osm3s?.timestamp_osm_base ?? null,
  };
}

/** Líneas del límite (miembros outer/inner con geometría). */
export function parseBoundary(json: unknown, osmRelationId: number): BoundaryRecord {
  const r = asResponse(json);
  const rel = r.elements.find((e) => e.type === 'relation' && e.id === osmRelationId);
  if (!rel?.members) throw new Error(`La relación OSM ${osmRelationId} no está en la respuesta`);
  const lines = rel.members
    .filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === 'inner' || m.role === '') && (m.geometry?.length ?? 0) >= 2)
    .map((m) => m.geometry!.map((p) => [p.lon, p.lat] as [number, number]));
  if (lines.length === 0) throw new Error(`La relación OSM ${osmRelationId} no tiene vías con geometría`);
  return { type: 'MultiLineString', coordinates: lines };
}
