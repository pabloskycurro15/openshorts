import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { Loaded } from './geo'

export const API_SCOPES = [
  { id: 'stats:read', label: 'Indicadores y sectores' },
  { id: 'opportunities:read', label: 'Oportunidades del radar' },
  { id: 'compare:read', label: 'Comparativas' },
  { id: 'data_status:read', label: 'Estado de las fuentes' },
  { id: 'reports:read', label: 'Informes PDF (URL firmada)' },
  { id: 'analysis:request', label: 'Análisis bajo demanda (aún no disponible)' },
] as const

export const IntegrationClient = z.object({
  id: z.string(), name: z.string(), key_prefix: z.string(), scopes: z.array(z.string()), active: z.boolean(),
  created_at: z.string(), revoked_at: z.string().nullable(),
})
export type IntegrationClient = z.infer<typeof IntegrationClient>
export const CreatedClient = z.object({ id: z.string(), name: z.string(), prefix: z.string(), key: z.string().regex(/^cp_[0-9a-f]{8}_[0-9a-f]{64}$/) })
export type CreatedClient = z.infer<typeof CreatedClient>

export async function listIntegrationClients(client: SupabaseClient | null): Promise<Loaded<{ clients: IntegrationClient[]; callsLast24h: Record<string, number> }>> {
  if (!client) return { state: 'unconfigured' }
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const [c, a] = await Promise.all([
    client.from('integration_clients').select('id,name,key_prefix,scopes,active,created_at,revoked_at').order('created_at', { ascending: false }),
    client.from('integration_audit_log').select('client_id').gte('created_at', since).limit(5000),
  ])
  if (c.error) return { state: 'error', message: c.error.message }
  if (a.error) return { state: 'error', message: a.error.message }
  const parsed = z.array(IntegrationClient).safeParse(c.data)
  if (!parsed.success) return { state: 'error', message: 'Clientes con formato inesperado' }
  const callsLast24h: Record<string, number> = {}
  for (const row of (a.data ?? []) as { client_id: string | null }[]) if (row.client_id) callsLast24h[row.client_id] = (callsLast24h[row.client_id] ?? 0) + 1
  return { state: 'ready', data: { clients: parsed.data, callsLast24h } }
}

export async function createIntegrationClient(client: SupabaseClient | null, name: string, scopes: string[]): Promise<CreatedClient> {
  if (!client) throw new Error('Supabase no está configurado')
  const { data, error } = await client.rpc('api_client_create', { p_name: name, p_scopes: scopes })
  if (error) throw new Error(error.message)
  const r = CreatedClient.safeParse(data)
  if (!r.success) throw new Error('Respuesta con formato inesperado')
  return r.data
}

export async function revokeIntegrationClient(client: SupabaseClient | null, id: string): Promise<string | null> {
  if (!client) return 'Supabase no está configurado'
  const { error } = await client.rpc('api_client_revoke', { p_id: id })
  return error ? error.message : null
}
