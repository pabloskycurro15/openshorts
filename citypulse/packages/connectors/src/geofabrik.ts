import { sectorFromOsmTags } from '@citypulse/domain/taxonomy';
import { DROPPED_TAG } from './overpass.ts';
import type { BoundaryRecord, ConnectorCity, EstablishmentRecord, ParseStats } from './types.ts';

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
export const OSM_EXTRACT_FORMAT = 'citypulse-osm-extract/1';
/** Tope defensivo: un municipio de este tamaño tiene del orden de miles de elementos. */
export const OSM_EXTRACT_MAX_FEATURES = 50_000;

type Position = [number, number];
interface GeoFeature {
  type: 'Feature';
  id?: string | number;
  geometry: { type: string; coordinates: unknown } | null;
  properties?: Record<string, unknown> | null;
}

export interface OsmExtractPayload {
  format: typeof OSM_EXTRACT_FORMAT;
  /** Marca temporal de replicación del extracto (cabecera del PBF). */
  osmTimestamp: string | null;
  /** Fecha de descarga del extracto en el trabajo de GitHub Actions. */
  extractedAt: string;
  relationId: number;
  boundary: GeoFeature | null;
  pois: GeoFeature[];
}

const OSM_TYPE: Record<string, string> = { n: 'node', w: 'way', r: 'relation' };

function isPosition(p: unknown): p is Position {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

/** Centroide de un anillo (fórmula del área); si es degenerado, media de vértices. */
function ringCentroid(ring: Position[]): Position | null {
  if (ring.length === 0) return null;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j]!, [x1, y1] = ring[i]!;
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-14) {
    const n = ring.length;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

function ringArea(ring: Position[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  return Math.abs(a / 2);
}

/** Punto representativo: el propio punto, el centroide del anillo exterior o el vértice central de una línea. */
export function representativePoint(geometry: GeoFeature['geometry']): Position | null {
  if (!geometry) return null;
  const c = geometry.coordinates;
  const ok = (r: unknown): r is Position[] => Array.isArray(r) && r.length > 0 && r.every(isPosition);
  switch (geometry.type) {
    case 'Point': return isPosition(c) ? [c[0], c[1]] : null;
    case 'LineString': return ok(c) ? c[Math.floor(c.length / 2)]! : null;
    case 'Polygon': return Array.isArray(c) && ok(c[0]) ? ringCentroid(c[0]) : null;
    case 'MultiPolygon': {
      if (!Array.isArray(c)) return null;
      const outers = c.map((poly) => (Array.isArray(poly) && ok(poly[0]) ? poly[0] : null)).filter((r): r is Position[] => r !== null);
      if (outers.length === 0) return null;
      return ringCentroid(outers.reduce((big, r) => (ringArea(r) > ringArea(big) ? r : big)));
    }
    default: return null;
  }
}

const round7 = (v: number) => Math.round(v * 1e7) / 1e7;

/** "n1" → node/1, "w2" → way/2, "a4" → way/2, "a5" → relation/2. */
export function osmOriginalId(id: unknown): string | null {
  const m = /^([nwra])(\d{1,15})$/.exec(String(id ?? ''));
  if (!m) return null;
  if (m[1] !== 'a') return `${OSM_TYPE[m[1]!]}/${m[2]}`;
  const n = Number(m[2]);
  return n % 2 === 0 ? `way/${n / 2}` : `relation/${(n - 1) / 2}`;
}

/** Valida la forma general del envío (no confía en el cliente aunque esté autenticado). */
export function assertOsmExtract(json: unknown, city: ConnectorCity): OsmExtractPayload {
  const p = json as Partial<OsmExtractPayload> | null;
  if (!p || p.format !== OSM_EXTRACT_FORMAT) throw new Error(`Formato de extracto no reconocido (se esperaba ${OSM_EXTRACT_FORMAT})`);
  if (p.relationId !== city.osmRelationId) throw new Error(`El extracto es de la relación ${String(p.relationId)} y la ciudad ${city.id} usa ${city.osmRelationId}`);
  if (!Array.isArray(p.pois)) throw new Error('El extracto no trae "pois"');
  if (p.pois.length > OSM_EXTRACT_MAX_FEATURES) throw new Error(`El extracto trae ${p.pois.length} elementos (máximo ${OSM_EXTRACT_MAX_FEATURES})`);
  if (typeof p.extractedAt !== 'string' || Number.isNaN(Date.parse(p.extractedAt))) throw new Error('El extracto no trae "extractedAt" válido');
  return p as OsmExtractPayload;
}

export function parseOsmExtractPois(payload: OsmExtractPayload): { records: EstablishmentRecord[]; stats: ParseStats; sourceUpdatedAt: string | null } {
  // Una vía cerrada sale dos veces (línea "w…" y área "a…"): se conserva el área.
  const rank = (f: GeoFeature) => (f.geometry?.type === 'LineString' ? 1 : 0);
  const best = new Map<string, GeoFeature>();
  let badId = 0;
  for (const f of payload.pois) {
    const id = osmOriginalId(f.id);
    if (!id) { badId++; continue; }
    const cur = best.get(id);
    if (!cur || rank(f) < rank(cur)) best.set(id, f);
  }
  const records: EstablishmentRecord[] = [];
  let withoutCoords = 0, notMatched = 0;
  for (const [originalId, f] of best) {
    const tags: Record<string, string> = {};
    for (const [k, v] of Object.entries(f.properties ?? {})) {
      if (k.startsWith('@') || typeof v !== 'string') continue;
      tags[k] = v;
    }
    const sector = sectorFromOsmTags(tags);
    // `osmium tags-filter` arrastra objetos referenciados (nodos de una vía, etc.): sólo
    // se conservan los que la taxonomía reconoce, igual que con la consulta de Overpass.
    if (sector === 'unclassified') { notMatched++; continue; }
    const pt = representativePoint(f.geometry);
    if (!pt) { withoutCoords++; continue; }
    const attributes: Record<string, string> = {};
    for (const [k, v] of Object.entries(tags)) if (!DROPPED_TAG.test(k)) attributes[k] = v;
    records.push({ originalId, name: tags.name?.trim() || null, sector, status: 'unknown', lon: round7(pt[0]), lat: round7(pt[1]), attributes });
  }
  const ts = payload.osmTimestamp && !Number.isNaN(Date.parse(payload.osmTimestamp)) ? new Date(payload.osmTimestamp).toISOString() : null;
  return { records, stats: { features: payload.pois.length, records: records.length, notMatched, withoutCoords, badId }, sourceUpdatedAt: ts };
}

/** Anillos del polígono del límite como líneas (mismo camino que con Overpass: PostGIS reconstruye el área). */
export function parseOsmExtractBoundary(payload: OsmExtractPayload): BoundaryRecord {
  const g = payload.boundary?.geometry;
  if (!g) throw new Error('El extracto no trae el límite municipal');
  if (osmOriginalId(payload.boundary?.id) !== `relation/${payload.relationId}`) throw new Error(`El límite no es la relación ${payload.relationId}`);
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? (g.coordinates as unknown[]) : null;
  if (!Array.isArray(polys)) throw new Error(`Geometría de límite no admitida: ${g.type}`);
  const lines: Position[][] = [];
  for (const poly of polys) {
    if (!Array.isArray(poly)) continue;
    for (const ring of poly) if (Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition)) lines.push(ring.map((p: Position) => [p[0], p[1]]));
  }
  if (lines.length === 0) throw new Error('El límite municipal no tiene anillos válidos');
  return { type: 'MultiLineString', coordinates: lines };
}
