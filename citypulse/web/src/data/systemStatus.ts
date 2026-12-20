import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

/** Contrato de `public.system_status()` (migraciones 20261221000000, 20261222000000 y 20261223000000). */
export const SystemStatusData = z.discriminatedUnion('isAdmin', [
  z.object({ isAdmin: z.literal(false), serverTime: z.string() }),
  z.object({
    isAdmin: z.literal(true),
    serverTime: z.string(),
    postgres: z.string(),
    postgis: z.string().nullable(),
    schemaVersion: z.string(),
    counts: z.object({
      cities: z.number(), sources: z.number(), sourcesEnabled: z.number(),
      establishments: z.number(), indicatorObservations: z.number(), opportunities: z.number(),
    }),
    lastIngestionAt: z.string().nullable(),
  }),
])
export type SystemStatusData = z.infer<typeof SystemStatusData>

/** Versión de esquema que espera ESTE frontend; si difiere, faltan migraciones. */
export const EXPECTED_SCHEMA_VERSION = '20261223000000'

export type SystemStatusResult =
  | { state: 'unconfigured' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: SystemStatusData; latencyMs: number }

export async function fetchSystemStatus(client: SupabaseClient | null): Promise<SystemStatusResult> {
  if (!client) return { state: 'unconfigured' }
  const t0 = performance.now()
  const { data, error } = await client.rpc('system_status')
  const latencyMs = Math.round(performance.now() - t0)
  if (error) return { state: 'error', message: error.message }
  const parsed = SystemStatusData.safeParse(data)
  if (!parsed.success) return { state: 'error', message: 'Respuesta de system_status no válida (¿migraciones pendientes?)' }
  return { state: 'ready', data: parsed.data, latencyMs }
}
