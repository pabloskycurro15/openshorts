/**
 * Edge Function `scoring` (Deno): Opportunity Radar. Fuente: este archivo; `index.ts` es
 * el BUNDLE generado con `npm run build:functions`.
 *
 * POST sin cuerpo, autorizado con:
 *   `x-citypulse-cron: <secreto>` (Vault `citypulse_cron_secret`, desde pg_cron) o
 *   `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
 *
 * Lee el contexto (`radar_context`), genera los candidatos con las reglas deterministas
 * del dominio, los valida con el contrato `Opportunity` y los aplica (`radar_apply`).
 * La IA no interviene. Escribe SÓLO mediante funciones `radar_*` (service_role).
 */
import { generateRadar, Opportunity, RADAR_RULESET_VERSION, type RadarContext } from '../../../packages/domain/src/index.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-citypulse-cron',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(500, `Falta la variable de entorno ${name}`);
  return v;
}
const SUPABASE_URL = () => env('SUPABASE_URL');
const SERVICE_KEY = () => env('SUPABASE_SERVICE_ROLE_KEY');
const serviceHeaders = (extra: Record<string, string> = {}) => ({ apikey: SERVICE_KEY(), Authorization: `Bearer ${SERVICE_KEY()}`, ...extra });

class RpcError extends Error {
  constructor(message: string, readonly code: string | undefined) { super(message); }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text; let code: string | undefined;
    try { const e = JSON.parse(text) as { message?: string; code?: string }; msg = e.message ?? text; code = e.code; } catch { /* texto plano */ }
    throw new RpcError(`${fn}: ${msg}`, code);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function authorize(req: Request): Promise<'cron' | 'manual'> {
  const cron = req.headers.get('x-citypulse-cron');
  if (cron) {
    if (await rpc<boolean>('verify_cron_secret', { p_secret: cron })) return 'cron';
    throw new HttpError(401, 'Secreto de programación no válido');
  }
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token || token === SERVICE_KEY()) throw new HttpError(401, 'Se requiere sesión de administrador');
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? SERVICE_KEY();
  const u = await fetch(`${SUPABASE_URL()}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
  if (!u.ok) throw new HttpError(401, 'Sesión no válida');
  const user = (await u.json()) as { id?: string };
  if (!user.id || !/^[0-9a-f-]{36}$/.test(user.id)) throw new HttpError(401, 'Sesión no válida');
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/app_admins?user_id=eq.${user.id}&select=user_id`, { headers: serviceHeaders() });
  if (!res.ok) throw new Error(`Consulta app_admins: HTTP ${res.status}`);
  if (((await res.json()) as unknown[]).length !== 1) throw new HttpError(403, 'Acceso restringido al administrador');
  return 'manual';
}

const CandidateContract = Opportunity.omit({ id: true });

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido');
  const trigger = await authorize(req);

  let runId: string;
  try {
    runId = await rpc<string>('radar_begin', { p_trigger: trigger, p_ruleset_version: RADAR_RULESET_VERSION });
  } catch (e) {
    throw new HttpError(e instanceof RpcError && e.code === '55P03' ? 409 : 500, errorMessage(e));
  }

  try {
    const ctx = await rpc<RadarContext>('radar_context', {});
    if (!ctx || !Array.isArray(ctx.cities)) throw new Error('radar_context devolvió una forma inesperada');
    const result = generateRadar(ctx, new Date());
    for (const { ruleKey, ...c } of result.candidates) {
      const check = CandidateContract.safeParse(c);
      if (!check.success) throw new Error(`Candidato ${ruleKey} no cumple el contrato: ${check.error.issues[0]?.message ?? 'desconocido'}`);
    }
    const applied = await rpc<Record<string, number>>('radar_apply', {
      p_run_id: runId,
      p_result: { candidates: result.candidates, evaluated: result.evaluated },
    });
    const byCategory: Record<string, number> = {};
    for (const c of result.candidates) byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
    const stats = {
      rulesetVersion: result.rulesetVersion,
      cities: ctx.cities.length,
      evaluated: result.evaluated.length,
      candidates: result.candidates.length,
      byCategory,
      skipped: result.skipped,
      applied,
    };
    await rpc('radar_finish', { p_run_id: runId, p_status: 'succeeded', p_error: null, p_stats: stats });
    return json(200, { runId, status: 'succeeded', stats });
  } catch (e) {
    const error = errorMessage(e);
    try { await rpc('radar_finish', { p_run_id: runId, p_status: 'failed', p_error: error, p_stats: null }); } catch { /* ya registrado o sin conexión */ }
    return json(500, { runId, status: 'failed', error });
  }
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
  }
});
