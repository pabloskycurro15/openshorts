import type { Sector } from '@citypulse/domain/taxonomy';

/** Ciudad tal como la necesita un conector (subconjunto de `public.cities`). */
export interface ConnectorCity {
  id: string;
  name: string;
  ineCode: string;
  province: string;
  osmRelationId: number;
}

/** Petición HTTP que la Edge Function ejecutará (los conectores no hacen E/S). */
export interface PlannedRequest {
  key: string;
  url: string;
  method: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
  /** Cómo interpretar la respuesta: JSON (por defecto) o texto (p. ej. CSV). */
  responseType?: 'json' | 'text';
  /** Codificación del texto cuando `responseType` es `text` (por defecto utf-8). */
  charset?: 'utf-8' | 'windows-1252';
  /** Tiempo máximo de la petición (por defecto 120 s). Un tiempo agotado en GET se reintenta una vez. */
  timeoutMs?: number;
}

/**
 * Establecimiento normalizado. Coordenadas en WGS84 (`lon`/`lat`) o en proyección
 * de origen (`x`/`y`/`srid`): la transformación la hace PostGIS, no el conector.
 */
export interface EstablishmentRecord {
  originalId: string;
  name: string | null;
  sector: Sector;
  status: 'active' | 'closed' | 'unknown';
  lon?: number;
  lat?: number;
  x?: number;
  y?: number;
  srid?: number;
  /** Atributos de la fuente ya MINIMIZADOS (sin datos personales). */
  attributes: Record<string, string | number | boolean | null>;
  sourceUpdatedAt?: string | null;
}

/** Observación de indicador. Sólo hechos publicados por la fuente (`nature: 'fact'`). */
export interface ObservationRecord {
  indicatorCode: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;
  value: number;
  nature: 'fact';
  originalId: string;
  sourceUpdatedAt?: string | null;
}

/** Límite municipal como líneas (PostGIS reconstruye el polígono con ST_BuildArea). */
export interface BoundaryRecord {
  type: 'MultiLineString';
  coordinates: [number, number][][];
}

export interface ParseStats {
  [k: string]: number;
}
