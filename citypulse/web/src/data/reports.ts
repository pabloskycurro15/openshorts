import type { ReportRequest } from '@citypulse/domain'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { Loaded } from './geo'

// ---------------------------------------------------------------------------
// Informes (tabla `reports` + Edge Function `reports`)
// ---------------------------------------------------------------------------

export const StoredReport = z.object({
  id: z.string(), kind: z.enum(['territorial', 'comparison', 'sector', 'opportunity', 'research']), title: z.string(),
  sources_cited: z.array(z.string()), data_as_of: z.string(), created_at: z.string(),
})
export type StoredReport = z.infer<typeof StoredReport>

export const ReportOptions = z.object({
  cities: z.array(z.object({ id: z.string(), name: z.string() })),
  opportunities: z.array(z.object({ id: z.string(), name: z.string(), city_id: z.string() })),
  runs: z.array(z.object({ id: z.string(), question: z.string(), started_at: z.string() })),
})
export type ReportOptions = z.infer<typeof ReportOptions>

export const CreatedReport = z.object({ id: z.string(), title: z.string(), sources: z.number(), unresolved: z.number(), bytes: z.number() })
export type CreatedReport = z.infer<typeof CreatedReport>

async function parse<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>, schema: z.ZodType<T>, what: string): Promise<Loaded<T>> {
  const { data, error } = await p
  if (error) return { state: 'error', message: error.message }
  const r = schema.safeParse(data)
  return r.success ? { state: 'ready', data: r.data } : { state: 'error', message: `${what} con formato inesperado` }
}

export async function listReports(client: SupabaseClient | null): Promise<Loaded<StoredReport[]>> {
  if (!client) return { state: 'unconfigured' }
  return parse(client.from('reports').select('id,kind,title,sources_cited,data_as_of,created_at').order('created_at', { ascending: false }).limit(100),
    z.array(StoredReport), 'Informes')
}

/** Opciones reales para el formulario: municipios, oportunidades abiertas y ejecuciones del asistente con respuesta. */
export async function loadReportOptions(client: SupabaseClient | null): Promise<Loaded<ReportOptions>> {
  if (!client) return { state: 'unconfigured' }
  const [cities, opportunities, runs] = await Promise.all([
    parse(client.from('cities').select('id,name').order('name'), ReportOptions.shape.cities, 'Municipios'),
    parse(client.from('opportunities').select('id,name,city_id').eq('status', 'open').order('name').limit(200), ReportOptions.shape.opportunities, 'Oportunidades'),
    parse(client.from('agent_runs').select('id,question,started_at').eq('trigger', 'assistant').in('status', ['succeeded', 'partial']).order('started_at', { ascending: false }).limit(30),
      ReportOptions.shape.runs, 'Ejecuciones'),
  ])
  if (cities.state !== 'ready') return cities
  if (opportunities.state !== 'ready') return opportunities
  if (runs.state !== 'ready') return runs
  return { state: 'ready', data: { cities: cities.data, opportunities: opportunities.data, runs: runs.data } }
}

async function invokeReports<T>(client: SupabaseClient | null, body: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
  if (!client) throw new Error('Supabase no está configurado')
  const { data, error } = await client.functions.invoke('reports', { body })
  if (error) {
    let msg = error.message
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) { try { msg = ((await ctx.json()) as { error?: string }).error ?? msg } catch { /* sin cuerpo JSON */ } }
    throw new Error(msg)
  }
  const r = schema.safeParse(data)
  if (!r.success) throw new Error('Respuesta del servidor con formato inesperado')
  return r.data
}

export const createReport = (client: SupabaseClient | null, request: ReportRequest) =>
  invokeReports(client, { action: 'create', request }, CreatedReport)

/** URL firmada de 5 minutos (el bucket es privado). */
export const reportDownloadUrl = (client: SupabaseClient | null, id: string) =>
  invokeReports(client, { action: 'download', id }, z.object({ url: z.string().url() })).then((r) => r.url)

// ---------------------------------------------------------------------------
// Notificaciones
// ---------------------------------------------------------------------------

export const NotificationKind = z.enum(['data_updated', 'relevant_change', 'new_opportunity', 'connection_problem', 'update_error'])
export type NotificationKind = z.infer<typeof NotificationKind>

export const NotificationRow = z.object({
  id: z.string(), kind: NotificationKind, title: z.string(), body: z.string().nullable(), link: z.string().nullable(),
  occurrences: z.number(), read_at: z.string().nullable(), created_at: z.string(), last_seen_at: z.string(),
})
export type NotificationRow = z.infer<typeof NotificationRow>

export async function listNotifications(client: SupabaseClient | null, unreadOnly: boolean): Promise<Loaded<NotificationRow[]>> {
  if (!client) return { state: 'unconfigured' }
  let q = client.from('notifications').select('id,kind,title,body,link,occurrences,read_at,created_at,last_seen_at')
  if (unreadOnly) q = q.is('read_at', null)
  return parse(q.order('last_seen_at', { ascending: false }).limit(200), z.array(NotificationRow), 'Avisos')
}

/** Marca como leídos los avisos indicados (o todos los no leídos si `ids` es null). */
export async function markNotificationsRead(client: SupabaseClient | null, ids: string[] | null): Promise<string | null> {
  if (!client) return 'Supabase no está configurado'
  let q = client.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
  if (ids) q = q.in('id', ids)
  const { error } = await q
  return error ? error.message : null
}

export async function countUnreadNotifications(client: SupabaseClient | null): Promise<number | null> {
  if (!client) return null
  const { count, error } = await client.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
  return error ? null : count
}
