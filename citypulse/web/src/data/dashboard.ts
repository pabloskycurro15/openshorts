import type { SupabaseClient } from '@supabase/supabase-js'
import { DataNature, UpdateFrequency } from '@citypulse/domain'
import { z } from 'zod'

/** Contrato de `public.dashboard_snapshot()` (supabase/migrations/20261220000000_dashboard_snapshot.sql). */
const ts = z.string().min(1)

export const IndicatorValue = z.object({
  code: z.string(),
  name: z.string(),
  unit: z.string(),
  topic: z.string(),
  value: z.number(),
  nature: DataNature,
  method: z.string().nullable(),
  periodStart: z.string(),
  periodEnd: z.string(),
  observationId: z.string(),
  provenance: z.object({
    sourceId: z.string(),
    sourceName: z.string(),
    attribution: z.string(),
    retrievedAt: ts,
    sourceUpdatedAt: ts.nullable(),
  }),
})
export type IndicatorValue = z.infer<typeof IndicatorValue>

export const EstablishmentSummary = z.object({
  sourceId: z.string(),
  sourceName: z.string(),
  total: z.number().int(),
  retrievedAt: ts,
  bySector: z.array(z.object({ sector: z.string(), count: z.number().int() })),
})
export type EstablishmentSummary = z.infer<typeof EstablishmentSummary>

export const CitySnapshot = z.object({
  id: z.string(),
  name: z.string(),
  ineCode: z.string(),
  indicators: z.array(IndicatorValue),
  establishments: z.array(EstablishmentSummary),
  opportunities: z.object({ open: z.number().int(), byCategory: z.record(z.string(), z.number().int()) }),
})
export type CitySnapshot = z.infer<typeof CitySnapshot>

export const SeriesPoint = z.object({ periodEnd: z.string(), value: z.number(), nature: DataNature, sourceId: z.string() })
export const Series = z.object({ cityId: z.string(), indicatorCode: z.string(), points: z.array(SeriesPoint) })
export type Series = z.infer<typeof Series>

export const SourceStatus = z.object({
  id: z.string(),
  name: z.string(),
  updateFrequency: UpdateFrequency,
  enabled: z.boolean(),
  termsReviewed: z.boolean(),
  lastRun: z
    .object({
      status: z.enum(['queued', 'running', 'succeeded', 'partial', 'failed']),
      startedAt: ts.nullable(),
      finishedAt: ts.nullable(),
      error: z.string().nullable(),
      recordsSeen: z.number().int(),
    })
    .nullable(),
})
export type SourceStatus = z.infer<typeof SourceStatus>

export const ActivityItem = z.object({
  kind: z.enum(['ingestion', 'notification', 'opportunity']),
  id: z.string(),
  at: ts,
  status: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
})
export type ActivityItem = z.infer<typeof ActivityItem>

export const DashboardSnapshot = z.object({
  generatedAt: ts,
  cities: z.array(CitySnapshot),
  series: z.array(Series),
  sources: z.array(SourceStatus),
  activity: z.array(ActivityItem),
  unreadNotifications: z.number().int(),
})
export type DashboardSnapshot = z.infer<typeof DashboardSnapshot>

export type DashboardResult =
  | { state: 'unconfigured' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: DashboardSnapshot }

/** Lee la instantánea. Un payload que no cumple el contrato es un error, no se "arregla". */
export async function fetchDashboard(client: SupabaseClient | null): Promise<DashboardResult> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.rpc('dashboard_snapshot')
  if (error) return { state: 'error', message: error.message }
  const parsed = DashboardSnapshot.safeParse(data)
  if (!parsed.success) return { state: 'error', message: `Respuesta no válida: ${parsed.error.issues[0]?.message ?? 'formato'}` }
  return { state: 'ready', data: parsed.data }
}
