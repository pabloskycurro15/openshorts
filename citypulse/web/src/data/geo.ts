import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

/**
 * Contratos de las RPC de lectura de la Fase 4
 * (supabase/migrations/20261223000000_ingestion.sql): `map_features`,
 * `establishment_detail`, `osm_coverage` y `data_center`.
 */
const ts = z.string().min(1)
const count = z.coerce.number().int()

const Position = z.tuple([z.number(), z.number()])
export const BoundaryGeometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: z.array(z.array(Position)) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(z.array(Position))) }),
])

export const EstablishmentFeature = z.object({
  type: z.literal('Feature'),
  geometry: z.object({ type: z.literal('Point'), coordinates: Position }),
  properties: z.object({
    id: z.string(),
    name: z.string().nullable(),
    sector: z.string(),
    sourceId: z.string(),
    status: z.string(),
    missing: z.boolean(),
  }),
})
export type EstablishmentFeature = z.infer<typeof EstablishmentFeature>

export const MapSource = z.object({
  id: z.string(),
  name: z.string(),
  attribution: z.string(),
  license: z.string().nullable(),
  retrievedAt: ts,
  count,
})
export type MapSource = z.infer<typeof MapSource>

export const MapFeatures = z.object({
  cityId: z.string(),
  name: z.string(),
  bbox: z.array(z.number()).length(4).nullable(),
  boundary: BoundaryGeometry.nullable(),
  establishments: z.object({ type: z.literal('FeatureCollection'), features: z.array(EstablishmentFeature) }),
  sources: z.array(MapSource),
})
export type MapFeatures = z.infer<typeof MapFeatures>

export const EstablishmentDetail = z.object({
  id: z.string(),
  name: z.string().nullable(),
  sector: z.string(),
  status: z.string(),
  cityId: z.string(),
  lon: z.number(),
  lat: z.number(),
  attributes: z.record(z.string(), z.unknown()).nullable(),
  originalId: z.string(),
  firstSeenAt: ts,
  lastSeenAt: ts,
  missingSince: ts.nullable(),
  versions: count,
  provenance: z.object({
    sourceId: z.string(),
    sourceName: z.string(),
    attribution: z.string(),
    license: z.string().nullable(),
    homepage: z.string().nullable(),
    retrievedAt: ts,
    sourceUpdatedAt: ts.nullable(),
    ingestionRunId: z.string().nullable(),
  }),
})
export type EstablishmentDetail = z.infer<typeof EstablishmentDetail>

export const OsmCoverage = z.object({
  cityId: z.string(),
  osmRetrievedAt: ts.nullable(),
  sectors: z.array(z.object({
    sector: z.string(),
    osm: count,
    withName: count,
    withOpeningHours: count,
    withWebsite: count,
  })),
  reference: z.object({
    sector: z.string(),
    sourceId: z.string(),
    official: count,
    matched: count,
    method: z.string(),
  }).nullable().optional(),
})
export type OsmCoverage = z.infer<typeof OsmCoverage>

export const RunStatus = z.enum(['queued', 'running', 'succeeded', 'partial', 'failed'])

export const IngestionRun = z.object({
  id: z.string(),
  cityId: z.string().nullable(),
  status: RunStatus,
  startedAt: ts.nullable(),
  finishedAt: ts.nullable(),
  recordsSeen: count,
  recordsInserted: count,
  recordsUpdated: count,
  error: z.string().nullable(),
  stats: z.record(z.string(), z.unknown()).nullable(),
  createdAt: ts,
})
export type IngestionRun = z.infer<typeof IngestionRun>

export const DataCenterSource = z.object({
  id: z.string(),
  name: z.string(),
  publisher: z.string(),
  kind: z.string(),
  homepage: z.string().nullable(),
  license: z.string().nullable(),
  attribution: z.string(),
  updateFrequency: z.string(),
  termsReviewed: z.boolean(),
  termsNotes: z.string().nullable(),
  enabled: z.boolean(),
  schedules: z.array(z.object({
    cityId: z.string(), cron: z.string(), description: z.string().nullable(), enabled: z.boolean(),
    /** Quién lanza la carga: pg_cron (Supabase) o un trabajo de GitHub Actions que envía los datos. */
    runner: z.enum(['pg_cron', 'github_actions']).default('pg_cron'),
  })),
  establishments: count,
  missing: count,
  observations: count,
  runs: z.array(IngestionRun),
})
export type DataCenterSource = z.infer<typeof DataCenterSource>

export const DataCenter = z.object({
  generatedAt: ts,
  cities: z.array(z.object({ id: z.string(), name: z.string(), hasBoundary: z.boolean() })),
  sources: z.array(DataCenterSource),
})
export type DataCenter = z.infer<typeof DataCenter>

/** Fuentes con conector implementado. */
export const IMPLEMENTED_CONNECTORS = ['osm.overpass', 'osm.geofabrik', 'ine.padron', 'junta.rta'] as const
/**
 * Fuentes cuyos datos llegan ENVIADOS desde fuera (GitHub Actions): la app no puede
 * lanzarlas, sólo activar o pausar su programación.
 */
export const PUSH_SOURCES = ['osm.geofabrik'] as const

export type Loaded<T> = { state: 'ready'; data: T } | { state: 'error'; message: string } | { state: 'unconfigured' }

export async function callRpc<T>(client: SupabaseClient | null, fn: string, args: Record<string, unknown> | undefined, schema: z.ZodType<T>): Promise<Loaded<T>> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.rpc(fn, args)
  if (error) return { state: 'error', message: error.message }
  if (data === null) return { state: 'error', message: `${fn}: sin resultado (¿identificador desconocido o sin permiso?)` }
  const parsed = schema.safeParse(data)
  if (!parsed.success) return { state: 'error', message: `Respuesta de ${fn} no válida (¿migraciones pendientes?)` }
  return { state: 'ready', data: parsed.data }
}

export const fetchMapFeatures = (c: SupabaseClient | null, cityId: string) => callRpc(c, 'map_features', { p_city_id: cityId }, MapFeatures)
export const fetchEstablishmentDetail = (c: SupabaseClient | null, id: string) => callRpc(c, 'establishment_detail', { p_id: id }, EstablishmentDetail)
export const fetchOsmCoverage = (c: SupabaseClient | null, cityId: string) => callRpc(c, 'osm_coverage', { p_city_id: cityId }, OsmCoverage)
export const fetchDataCenter = (c: SupabaseClient | null) => callRpc(c, 'data_center', undefined, DataCenter)

export type RunNowResult = { ok: true; status: string; detail: string } | { ok: false; message: string }

/**
 * Ejecuta un conector con la sesión del administrador (Edge Function `ingest`,
 * que comprueba `app_admins`). La clave de servicio nunca sale del servidor.
 */
export async function runIngestNow(client: SupabaseClient | null, source: string, city: string): Promise<RunNowResult> {
  if (!client) return { ok: false, message: 'Supabase no está configurado' }
  const { data, error } = await client.functions.invoke('ingest', { body: { source, city } })
  if (error) {
    let message = error.message
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      const body = await ctx.json().catch(() => null) as { error?: string } | null
      if (body?.error) message = body.error
    }
    return { ok: false, message }
  }
  const r = data as { status?: string; error?: string; skipped?: boolean; reason?: string } | null
  if (r?.skipped) return { ok: true, status: 'skipped', detail: r.reason ?? 'Omitida' }
  return { ok: true, status: r?.status ?? 'desconocido', detail: r?.error ?? '' }
}

export async function setSourceEnabled(client: SupabaseClient | null, id: string, enabled: boolean): Promise<string | null> {
  if (!client) return 'Supabase no está configurado'
  const { error } = await client.from('sources').update({ enabled }).eq('id', id)
  return error?.message ?? null
}

export async function setScheduleEnabled(client: SupabaseClient | null, source: string, city: string, enabled: boolean): Promise<string | null> {
  if (!client) return 'Supabase no está configurado'
  const { error } = await client.from('ingestion_schedules').update({ enabled }).eq('source_id', source).eq('city_id', city)
  return error?.message ?? null
}
