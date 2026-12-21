/**
 * Edge Function `assistant` (Deno): IA central de CITYPULSE. Fuente: este archivo; `index.ts`
 * es el BUNDLE generado con `npm run build:functions`.
 *
 * POST, sólo con `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
 *   { "action": "status" }                         → { configured, model }
 *   { "question": "…", "conversationId": "<uuid>"? } → text/event-stream con eventos
 *        run · plan · agent · tool · text · final · error
 *
 * El orquestador y los 6 agentes viven en `packages/domain/src/assistant.ts` (puro y probado).
 * Aquí sólo se conectan: SDK oficial de Anthropic (clave en el secreto ANTHROPIC_API_KEY,
 * nunca en el cliente), herramientas = RPC `ai_*` de sólo lectura con service_role, y el
 * registro de la ejecución (plan, resultados, uso) en `agent_runs` / `agent_results`.
 */
import Anthropic from '@anthropic-ai/sdk';
import { MAX_QUESTION_LENGTH, runAssistant, type AgentOutcome, type ToolName } from '../../../packages/domain/src/index.ts';
import { AnthropicProvider } from './anthropic.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const DEFAULT_MODEL = 'claude-opus-5-5';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(500, `Falta la variable de entorno ${name}`);
  return v;
}
const SUPABASE_URL = () => env('SUPABASE_URL');
const SERVICE_KEY = () => env('SUPABASE_SERVICE_ROLE_KEY');
const serviceHeaders = (extra: Record<string, string> = {}) => ({ apikey: SERVICE_KEY(), Authorization: `Bearer ${SERVICE_KEY()}`, ...extra });
const model = () => Deno.env.get('CITYPULSE_AI_MODEL') || DEFAULT_MODEL;

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = (JSON.parse(text) as { message?: string }).message ?? text; } catch { /* texto plano */ }
    throw new Error(`${fn}: ${msg}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function authorizeAdmin(req: Request): Promise<void> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token || token === SERVICE_KEY()) throw new HttpError(401, 'Se requiere sesión de administrador');
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? SERVICE_KEY();
  const u = await fetch(`${SUPABASE_URL()}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
  if (!u.ok) throw new HttpError(401, 'Sesión no válida');
  const user = (await u.json()) as { id?: string };
  if (!user.id || !UUID_RE.test(user.id)) throw new HttpError(401, 'Sesión no válida');
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/app_admins?user_id=eq.${user.id}&select=user_id`, { headers: serviceHeaders() });
  if (!res.ok) throw new Error(`Consulta app_admins: HTTP ${res.status}`);
  if (((await res.json()) as unknown[]).length !== 1) throw new HttpError(403, 'Acceso restringido al administrador');
}

// ---------------------------------------------------------------------------
// Herramientas → RPC de sólo lectura
// ---------------------------------------------------------------------------

async function executeTool(name: ToolName, input: unknown): Promise<unknown> {
  const a = input as Record<string, unknown>;
  switch (name) {
    case 'list_cities': return rpc('ai_cities', {});
    case 'latest_indicators': return rpc('ai_latest_indicators', { p_city: a.city, p_topic: a.topic });
    case 'indicator_series': return rpc('ai_indicator_series', { p_city: a.city, p_code: a.code, p_limit: a.limit });
    case 'sector_counts': return rpc('ai_sector_counts', { p_city: a.city });
    case 'search_establishments': return rpc('ai_search_establishments', { p_city: a.city, p_sector: a.sector, p_query: a.query, p_limit: a.limit });
    case 'list_opportunities': return rpc('ai_opportunities', { p_city: a.city, p_sector: a.sector });
    case 'data_status': return rpc('ai_data_status', {});
  }
}

async function resolveRefs(refs: string[]): Promise<Map<string, { label: string }>> {
  const out = await rpc<Record<string, string>>('ai_resolve_refs', { p_refs: refs });
  return new Map(Object.entries(out ?? {}).map(([k, label]) => [k, { label }]));
}

function describeAIError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'La clave ANTHROPIC_API_KEY no es válida';
  if (e instanceof Anthropic.PermissionDeniedError) return 'La clave de Anthropic no tiene permiso para este modelo';
  if (e instanceof Anthropic.RateLimitError) return 'Límite de uso de la API de Anthropic alcanzado; inténtalo más tarde';
  if (e instanceof Anthropic.BadRequestError) return `Petición rechazada por la API de Anthropic: ${e.message}`;
  if (e instanceof Anthropic.APIError) return `Error de la API de Anthropic (${e.status ?? 'sin estado'}): ${e.message}`;
  return errorMessage(e);
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido');
  await authorizeAdmin(req);
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; question?: unknown; conversationId?: unknown };
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (body.action === 'status') return json(200, { configured: Boolean(apiKey), model: model() });

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > MAX_QUESTION_LENGTH) throw new HttpError(400, `La pregunta debe tener entre 1 y ${MAX_QUESTION_LENGTH} caracteres`);
  const conversationId = body.conversationId == null ? null : String(body.conversationId);
  if (conversationId !== null && !UUID_RE.test(conversationId)) throw new HttpError(400, 'conversationId no válido');
  if (!apiKey) throw new HttpError(503, 'El asistente no está configurado: falta el secreto ANTHROPIC_API_KEY en Supabase');

  const begin = await rpc<{ conversationId: string; runId: string; history: { role: 'user' | 'assistant'; text: string }[] }>(
    'ai_begin', { p_conversation_id: conversationId, p_question: question, p_model: model() });
  const cities = await rpc<{ id: string; name: string }[]>('ai_cities', {});
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: Record<string, unknown>) => {
        if (!open) return;
        try { controller.enqueue(enc.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch { open = false; }
      };
      // Comentario SSE periódico para que proxies intermedios no corten la conexión.
      const keepAlive = setInterval(() => { if (open) try { controller.enqueue(enc.encode(': ping\n\n')); } catch { open = false; } }, 15_000);
      send({ type: 'run', runId: begin.runId, conversationId: begin.conversationId, model: model() });
      try {
        const outcome = await runAssistant(
          { question, cities, history: begin.history /* turnos anteriores: ai_begin lo lee antes de guardar la pregunta */ },
          {
            ai: new AnthropicProvider(apiKey, model()),
            tools: executeTool,
            resolveRefs,
            newId: () => crypto.randomUUID(),
            emit: (e) => send(e as unknown as Record<string, unknown>),
            recordAgent: (o: AgentOutcome) => rpc('ai_record_result', {
              p_run_id: begin.runId, p_task_id: o.taskId, p_agent: o.agent,
              p_input: { question: o.question }, p_output: { ...o.result, removedRefs: o.removedRefs },
              p_status: o.status, p_tool_calls: o.toolCalls, p_error: o.error ?? null,
            }),
          },
        );
        const answer = outcome.answer ? { text: outcome.answer.text, refs: outcome.answer.refs, removedRefs: outcome.answer.removedRefs, stopReason: outcome.answer.stopReason } : null;
        await rpc('ai_finish', {
          p_run_id: begin.runId, p_status: outcome.status, p_plan: outcome.plan, p_usage: outcome.usage,
          p_error: outcome.error ?? null, p_answer: answer,
        });
        send({ type: 'final', status: outcome.status, answer, error: outcome.error ?? null, usage: outcome.usage.totals, agents: outcome.agents.map((a) => ({ agent: a.agent, status: a.status, findings: a.result.findings.length, dataGaps: a.result.dataGaps, error: a.error ?? null })) });
      } catch (e) {
        const message = describeAIError(e);
        await rpc('ai_finish', { p_run_id: begin.runId, p_status: 'failed', p_plan: null, p_usage: null, p_error: message, p_answer: null }).catch(() => undefined);
        send({ type: 'error', message });
      } finally {
        clearInterval(keepAlive);
        open = false;
        try { controller.close(); } catch { /* ya cerrado */ }
      }
    },
  });
  return new Response(stream, { headers: { ...CORS, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' } });
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
  }
});
