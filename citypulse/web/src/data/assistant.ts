import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { env } from '../config/env'
import type { Loaded } from './geo'

// ---------------------------------------------------------------------------
// Eventos del asistente (Edge Function `assistant`, text/event-stream)
// ---------------------------------------------------------------------------

const AgentIdView = z.enum(['business_intelligence', 'need_detector', 'tourism_intelligence', 'competitor_analyst', 'geo_intelligence', 'trend_analyst'])
export type AgentIdView = z.infer<typeof AgentIdView>

export const AnswerView = z.object({
  text: z.string(),
  refs: z.array(z.object({ ref: z.string(), label: z.string() })).default([]),
  removedRefs: z.array(z.string()).default([]),
  failed: z.boolean().optional(),
})
export type AnswerView = z.infer<typeof AnswerView>

const Usage = z.object({ inputTokens: z.number(), outputTokens: z.number(), cacheReadTokens: z.number(), cacheWriteTokens: z.number() })

export const AssistantStreamEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('run'), runId: z.string(), conversationId: z.string(), model: z.string() }),
  z.object({ type: z.literal('plan'), tasks: z.array(z.object({ taskId: z.string(), agent: AgentIdView, question: z.string() })) }),
  z.object({ type: z.literal('agent'), taskId: z.string(), agent: AgentIdView, status: z.enum(['running', 'ok', 'partial', 'failed']), findings: z.number().optional(), detail: z.string().optional() }),
  z.object({ type: z.literal('tool'), agent: AgentIdView, tool: z.string() }),
  z.object({ type: z.literal('text'), delta: z.string() }),
  z.object({
    type: z.literal('final'), status: z.enum(['succeeded', 'partial', 'failed']), answer: AnswerView.nullable(), error: z.string().nullable(),
    usage: Usage,
    agents: z.array(z.object({ agent: AgentIdView, status: z.string(), findings: z.number(), dataGaps: z.array(z.string()), error: z.string().nullable() })),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
])
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEvent>

/**
 * Separa un búfer SSE en eventos `data:` completos. Devuelve lo que sobra para el siguiente
 * trozo. Ignora comentarios (`: ping`) y eventos que no validan.
 */
export function parseSse(buffer: string): { events: AssistantStreamEvent[]; rest: string } {
  const events: AssistantStreamEvent[] = []
  const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n')
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n')
    if (!data) continue
    try {
      const parsed = AssistantStreamEvent.safeParse(JSON.parse(data))
      if (parsed.success) events.push(parsed.data)
    } catch { /* evento mal formado: se ignora */ }
  }
  return { events, rest }
}

// ---------------------------------------------------------------------------
// Citas en el texto
// ---------------------------------------------------------------------------

export type TextPart = { kind: 'text'; text: string } | { kind: 'cite'; refs: string[] } | { kind: 'unverified' }

const CITE = /\[((?:obs|est|opp|run|src):[^\]]+)\]|\[cita no verificada\]/g

/** Trocea una línea en texto, grupos de citas y marcas de cita eliminada. */
export function splitCitations(line: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const m of line.matchAll(CITE)) {
    if (m.index > last) parts.push({ kind: 'text', text: line.slice(last, m.index) })
    parts.push(m[1] ? { kind: 'cite', refs: m[1].split(',').map((s) => s.trim()) } : { kind: 'unverified' })
    last = m.index + m[0].length
  }
  if (last < line.length) parts.push({ kind: 'text', text: line.slice(last) })
  return parts
}

/** Enlace interno a la ficha del registro citado (o null si no hay vista propia). */
export function refLink(ref: string): string | null {
  const [kind, id] = ref.split(':')
  if (!id) return null
  if (kind === 'opp') return `/radar?o=${encodeURIComponent(id)}`
  if (kind === 'obs') return '/comparar'
  if (kind === 'est') return '/mapa'
  if (kind === 'run' || kind === 'src') return '/datos'
  return null
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export const ConversationSummary = z.object({ id: z.string(), title: z.string().nullable(), updated_at: z.string() })
export type ConversationSummary = z.infer<typeof ConversationSummary>

export const StoredMessage = z.object({ id: z.number(), role: z.enum(['user', 'assistant']), content: z.record(z.string(), z.unknown()), created_at: z.string() })
export type StoredMessage = z.infer<typeof StoredMessage>

export interface AssistantStatus { configured: boolean; model: string }

export async function fetchAssistantStatus(client: SupabaseClient | null): Promise<Loaded<AssistantStatus>> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.functions.invoke('assistant', { body: { action: 'status' } })
  if (error) return { state: 'error', message: error.message }
  const parsed = z.object({ configured: z.boolean(), model: z.string() }).safeParse(data)
  return parsed.success ? { state: 'ready', data: parsed.data } : { state: 'error', message: 'Respuesta de estado no válida' }
}

export async function listConversations(client: SupabaseClient | null): Promise<Loaded<ConversationSummary[]>> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.from('assistant_conversations').select('id,title,updated_at').order('updated_at', { ascending: false }).limit(50)
  if (error) return { state: 'error', message: error.message }
  const parsed = z.array(ConversationSummary).safeParse(data)
  return parsed.success ? { state: 'ready', data: parsed.data } : { state: 'error', message: 'Conversaciones con formato inesperado' }
}

export async function loadConversation(client: SupabaseClient | null, id: string): Promise<Loaded<StoredMessage[]>> {
  if (!client) return { state: 'unconfigured' }
  const { data, error } = await client.from('assistant_messages').select('id,role,content,created_at').eq('conversation_id', id).order('id').limit(200)
  if (error) return { state: 'error', message: error.message }
  const parsed = z.array(StoredMessage).safeParse(data)
  return parsed.success ? { state: 'ready', data: parsed.data } : { state: 'error', message: 'Mensajes con formato inesperado' }
}

/** Contenido guardado de un mensaje del asistente → vista (tolerante con mensajes antiguos). */
export function toAnswer(content: Record<string, unknown>): AnswerView {
  const parsed = AnswerView.safeParse(content)
  return parsed.success ? parsed.data : { text: typeof content.text === 'string' ? content.text : '', refs: [], removedRefs: [] }
}

/**
 * Envía una pregunta y entrega los eventos a medida que llegan. La sesión del administrador
 * viaja como JWT; la clave de Anthropic nunca pasa por el navegador.
 */
export async function askAssistant(
  client: SupabaseClient | null,
  input: { question: string; conversationId: string | null },
  onEvent: (e: AssistantStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!client || env.state !== 'configured') throw new Error('Supabase no está configurado')
  const { data: { session } } = await client.auth.getSession()
  if (!session) throw new Error('Sesión caducada: vuelve a iniciar sesión')
  const res = await fetch(`${env.supabaseUrl}/functions/v1/assistant`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', apikey: env.supabaseAnonKey, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(input),
  })
  if (!res.ok || !res.body) {
    let msg = `HTTP ${res.status}`
    try { msg = ((await res.json()) as { error?: string }).error ?? msg } catch { /* sin cuerpo JSON */ }
    throw new Error(msg)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const { events, rest } = parseSse(buffer + value)
    buffer = rest
    for (const e of events) onEvent(e)
  }
  if (buffer.trim()) for (const e of parseSse(buffer + '\n\n').events) onEvent(e)
}
