import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { Loaded } from './geo'

const ts = z.string()
const Claim = z.object({ text: z.string(), nature: z.enum(['fact', 'estimate', 'hypothesis']), refs: z.array(z.string()) })
export type ClaimView = z.infer<typeof Claim>

export const ScoreView = z.object({
  status: z.enum(['computed', 'insufficient_data']),
  value: z.number().nullable(),
  methodVersion: z.string(),
  inputs: z.array(z.object({ name: z.string(), value: z.number(), ref: z.string() })),
  missingInputs: z.array(z.string()),
  computedAt: ts.optional(),
})
export type ScoreView = z.infer<typeof ScoreView>

export const SCORE_KINDS = ['demand', 'competition', 'potential', 'evidenceQuality'] as const
export type ScoreKey = (typeof SCORE_KINDS)[number]
const Scores = z.object({
  demand: ScoreView.optional(), competition: ScoreView.optional(), potential: ScoreView.optional(), evidenceQuality: ScoreView.optional(),
})

export const OpportunityStatus = z.enum(['open', 'dismissed', 'archived'])
export type OpportunityStatus = z.infer<typeof OpportunityStatus>

export const OpportunitySummary = z.object({
  id: z.string(),
  ruleKey: z.string().nullable(),
  cityId: z.string(),
  sector: z.string(),
  type: z.string(),
  name: z.string(),
  category: z.enum(['high', 'medium', 'low', 'insufficient_evidence']),
  status: OpportunityStatus,
  analyzedAt: ts,
  lastDetectedAt: ts.nullable(),
  staleSince: ts.nullable(),
  scores: Scores,
})
export type OpportunitySummary = z.infer<typeof OpportunitySummary>

export const ScoringRun = z.object({
  id: z.string(),
  trigger: z.string(),
  status: z.string(),
  rulesetVersion: z.string().nullable(),
  startedAt: ts,
  finishedAt: ts.nullable(),
  error: z.string().nullable(),
  stats: z.object({
    evaluated: z.number().optional(),
    candidates: z.number().optional(),
    skipped: z.array(z.object({ cityId: z.string(), sector: z.string(), reason: z.string() })).optional(),
  }).passthrough().nullable(),
})
export type ScoringRun = z.infer<typeof ScoringRun>

export const RadarOverview = z.object({
  generatedAt: ts,
  cities: z.array(z.object({ id: z.string(), name: z.string() })),
  lastRun: ScoringRun.nullable(),
  opportunities: z.array(OpportunitySummary),
})
export type RadarOverview = z.infer<typeof RadarOverview>

const SourceRef = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('observation'), ref: z.string(), indicator: z.string(), unit: z.string(), value: z.number(),
    periodStart: z.string(), periodEnd: z.string(), nature: z.string(), source: z.string(), attribution: z.string(),
    license: z.string().nullable(), retrievedAt: ts,
  }),
  z.object({ kind: z.literal('ingestion'), ref: z.string(), source: z.string(), attribution: z.string(), license: z.string().nullable(), retrievedAt: ts.nullable() }),
])
export type SourceRef = z.infer<typeof SourceRef>

export const OpportunityDetail = OpportunitySummary.omit({ scores: true }).extend({
  description: z.string(),
  cityName: z.string(),
  zoneId: z.string().nullable(),
  detectedNeed: Claim,
  evidence: z.array(Claim),
  dataUsed: z.array(z.string()),
  advantages: z.array(Claim),
  risks: z.array(Claim),
  barriers: z.array(Claim),
  recommendations: z.array(Claim),
  scores: Scores,
  versions: z.number(),
  competitorCount: z.number(),
  competitors: z.array(z.object({
    id: z.string(), name: z.string().nullable(), sector: z.string(), sourceId: z.string(), missing: z.boolean(), lon: z.number(), lat: z.number(),
  })),
  sources: z.array(SourceRef),
})
export type OpportunityDetail = z.infer<typeof OpportunityDetail>

async function rpc<T>(client: SupabaseClient | null, fn: string, args: Record<string, unknown> | undefined, schema: z.ZodType<T>): Promise<Loaded<T>> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.rpc(fn, args)
  if (error) return { state: 'error', message: error.message }
  if (data === null) return { state: 'error', message: `${fn}: sin resultado (¿identificador desconocido o sin permiso?)` }
  const parsed = schema.safeParse(data)
  if (!parsed.success) return { state: 'error', message: `Respuesta de ${fn} no válida (¿migraciones pendientes?)` }
  return { state: 'ready', data: parsed.data }
}

export const fetchRadarOverview = (c: SupabaseClient | null) => rpc(c, 'radar_overview', undefined, RadarOverview)
export const fetchOpportunityDetail = (c: SupabaseClient | null, id: string) => rpc(c, 'opportunity_detail', { p_id: id }, OpportunityDetail)

export type RadarRunResult = { ok: true; detail: string } | { ok: false; message: string }

/** Recalcula el radar con la sesión del administrador (Edge Function `scoring`). */
export async function runRadarNow(client: SupabaseClient | null): Promise<RadarRunResult> {
  if (!client) return { ok: false, message: 'Supabase no está configurado' }
  const { data, error } = await client.functions.invoke('scoring', { body: {} })
  if (error) {
    let message = error.message
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      const body = await ctx.json().catch(() => null) as { error?: string } | null
      if (body?.error) message = body.error
    }
    return { ok: false, message }
  }
  const s = (data as { stats?: { candidates?: number; evaluated?: number; applied?: { inserted?: number } } } | null)?.stats
  return { ok: true, detail: `${s?.evaluated ?? 0} combinaciones evaluadas · ${s?.candidates ?? 0} oportunidades · ${s?.applied?.inserted ?? 0} nuevas` }
}

/** El único cambio que el cliente puede hacer sobre una oportunidad (RLS + permiso de columna). */
export async function setOpportunityStatus(client: SupabaseClient | null, id: string, status: OpportunityStatus): Promise<string | null> {
  if (!client) return 'Supabase no está configurado'
  const { error } = await client.from('opportunities').update({ status }).eq('id', id)
  return error?.message ?? null
}
