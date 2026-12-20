import type { Sector } from '@citypulse/domain/taxonomy';
import type { ConnectorCity, EstablishmentRecord, ObservationRecord, ParseStats, PlannedRequest } from './types.ts';
import { normalizeName } from './util.ts';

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
export const RTA_BASE = 'https://datos.juntadeandalucia.es/api/v0/openrta';
/**
 * La API devuelve 1000 registros salvo que se pida otro tamaño (Nerja supera los 4.600) y
 * rechaza tamaños > 10.000 (límite de su motor de búsqueda). Si un municipio superase
 * 10.000 inscripciones, `parseRta` falla por listado incompleto en vez de truncar.
 */
export const RTA_PAGE_SIZE = 10000;

export function rtaMunicipality(city: Pick<ConnectorCity, 'name'>): string {
  return normalizeName(city.name);
}

export function planRta(city: Pick<ConnectorCity, 'name'>): PlannedRequest[] {
  const params: Record<string, string> = {
    id: '-', object_type: '-', category: '-', group: '-', modality: '-', province: '-',
    municipality: rtaMunicipality(city), order_by: 'id', mode: 'ASC', format: 'json', size: String(RTA_PAGE_SIZE),
  };
  const q = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return [
    { key: 'updated', url: `${RTA_BASE}/search/lastUpdateData`, method: 'GET' },
    { key: 'search', url: `${RTA_BASE}/search?${q}`, method: 'GET' },
  ];
}

type Treatment = { kind: 'point'; sector: Sector; accommodation: boolean } | { kind: 'aggregate'; accommodation: boolean; vut?: boolean } | { kind: 'exclude' };

/** Clasificación por tipo de inscripción (`objects_type_id`). */
export function rtaTreatment(objectType: string | null | undefined): Treatment {
  const t = (objectType ?? '').trim();
  if (t === 'Vivienda de uso turístico') return { kind: 'aggregate', accommodation: true, vut: true };
  if (t === 'Vivienda turística de alojamiento rural' || t === 'Casa rural') return { kind: 'aggregate', accommodation: true };
  if (t === 'Guía de turismo') return { kind: 'exclude' };
  if (t === 'Establecimiento Hotelero' || t === 'Apartamento turístico' || t === 'Campamento de turismo' || t === 'Complejo turístico rural' || t.startsWith('Área de pernocta')) {
    return { kind: 'point', sector: 'accommodation', accommodation: true };
  }
  if (t.startsWith('Agencia')) return { kind: 'point', sector: 'professional', accommodation: false };
  if (t === 'Empresa de turismo activo' || t === 'AIAT. Actividades deportivas' || t === 'AIAT. Campos de golf' || t === 'AIAT. Puertos deportivos') {
    return { kind: 'point', sector: 'sport', accommodation: false };
  }
  if (t === 'Oficina de turismo') return { kind: 'point', sector: 'public_services', accommodation: false };
  if (t.startsWith('REST.')) return { kind: 'point', sector: 'food_drink', accommodation: false };
  if (t.startsWith('AIAT.') || t.startsWith('Organización de congresos')) return { kind: 'point', sector: 'leisure_culture', accommodation: false };
  return { kind: 'aggregate', accommodation: false };
}

interface RtaRow {
  id: number;
  objects_type_id?: string | null;
  name?: string | null;
  group?: string | null;
  categories?: string | null;
  modalities?: string | null;
  municipalities?: string | null;
  coord_x?: string | null;
  coord_y?: string | null;
  srid?: string | null;
  registration_date?: string | null;
  tot_gen_places?: number | null;
  tot_gen_ua?: number | null;
}

/** Fecha de última actualización publicada por la API (`{"date": "..."}`). */
export function parseRtaUpdated(json: unknown): string | null {
  const d = (json as { date?: string } | null)?.date;
  return d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null;
}

const ALLOWED_SRID = new Set([4326, 25829, 25830, 25831, 23030]);

export interface RtaParsed {
  establishments: EstablishmentRecord[];
  observations: ObservationRecord[];
  /** Copia minimizada (sin datos personales) para la instantánea en bruto. */
  minimized: unknown[];
  stats: ParseStats;
}

/**
 * @param snapshotDate fecha (YYYY-MM-DD) del estado del registro: periodo de los indicadores.
 */
export function parseRta(json: unknown, city: Pick<ConnectorCity, 'name'>, snapshotDate: string, sourceUpdatedAt: string | null): RtaParsed {
  const res = json as { results?: RtaRow[]; total_hits?: number; hits?: number };
  if (!res || !Array.isArray(res.results)) throw new Error('Respuesta de OpenRTA sin "results"');
  if (typeof res.total_hits === 'number' && res.results.length < res.total_hits) {
    // Un listado truncado falsearía recuentos y marcaría altas como desaparecidas.
    throw new Error(`OpenRTA devolvió ${res.results.length} de ${res.total_hits} registros: listado incompleto`);
  }
  const want = rtaMunicipality(city);
  const establishments: EstablishmentRecord[] = [];
  const minimized: unknown[] = [];
  let places = 0, placesMissing = 0, vutUnits = 0, vutPlaces = 0, accomBusinesses = 0;
  let excluded = 0, otherMunicipality = 0, aggregateOnly = 0, withoutCoords = 0;

  for (const r of res.results) {
    if (normalizeName(r.municipalities ?? '') !== want) { otherMunicipality++; continue; }
    const tr = rtaTreatment(r.objects_type_id);
    if (tr.kind === 'exclude') { excluded++; continue; }
    const p = typeof r.tot_gen_places === 'number' ? r.tot_gen_places : null;
    if (tr.accommodation) {
      if (p === null) placesMissing++; else places += p;
    }
    if (tr.kind === 'aggregate') {
      aggregateOnly++;
      if (tr.vut) { vutUnits++; vutPlaces += p ?? 0; }
      minimized.push({ id: r.id, type: r.objects_type_id, places: p });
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
      units: typeof r.tot_gen_ua === 'number' ? r.tot_gen_ua : null,
      registration_date: r.registration_date ?? null,
    };
    minimized.push({ ...attributes, name: r.name ?? null, coord_x: r.coord_x ?? null, coord_y: r.coord_y ?? null, srid: r.srid ?? null });
    const x = Number(r.coord_x), y = Number(r.coord_y), srid = Number(r.srid);
    if (!r.coord_x || !r.coord_y || !Number.isFinite(x) || !Number.isFinite(y) || !ALLOWED_SRID.has(srid)) { withoutCoords++; continue; }
    establishments.push({ originalId: `rta/${r.id}`, name: r.name?.trim() || null, sector: tr.sector, status: 'active', x, y, srid, attributes, sourceUpdatedAt });
  }

  const obs = (indicatorCode: string, value: number): ObservationRecord => ({
    indicatorCode, periodStart: snapshotDate, periodEnd: snapshotDate, value, nature: 'fact',
    originalId: `openrta:${indicatorCode}:${want}:${snapshotDate}`, sourceUpdatedAt,
  });
  return {
    establishments,
    observations: [
      obs('accommodation.registered_places', places),
      obs('accommodation.vut_units', vutUnits),
      obs('accommodation.vut_places', vutPlaces),
      obs('accommodation.registered_establishments', accomBusinesses),
    ],
    minimized,
    stats: { rows: res.results.length, points: establishments.length, aggregateOnly, excluded, otherMunicipality, withoutCoords, placesMissing },
  };
}
