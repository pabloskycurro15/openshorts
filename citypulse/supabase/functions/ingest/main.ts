/**
 * Edge Function `ingest` (Deno). Fuente: este archivo. `index.ts` es el BUNDLE generado
 * con `npm run build:functions` (incluye @citypulse/connectors y el dominio) para no
 * depender de imports fuera de `supabase/functions` al desplegar.
 *
 * POST { source: string, city: string }
 * Autorización (una de dos):
 *   · `x-citypulse-cron: <secreto>` → comparado con Vault (`citypulse_cron_secret`) en la BD.
 *   · `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
 * Escribe SÓLO mediante las funciones `ingest_*` (service_role). Nunca expone la clave.
 */
import { errorMessage, hasConnector, runIngestion, type ConnectorCity, type IngestDeps, type PlannedRequest } from '../../../packages/connectors/src/index.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const BUCKET = 'raw-snapshots';
const ID = /^[a-z0-9_.-]{1,64}$/;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-citypulse-cron',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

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

function serviceHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: SERVICE_KEY(), Authorization: `Bearer ${SERVICE_KEY()}`, ...extra };
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { const e = JSON.parse(text) as { message?: string; code?: string }; msg = `${e.message ?? text}${e.code ? ` [${e.code}]` : ''}`; } catch { /* texto plano */ }
    throw new Error(`${fn}: ${msg}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function select<T>(path: string): Promise<T[]> {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, { headers: serviceHeaders() });
  if (!res.ok) throw new Error(`Consulta ${path.split('?')[0]}: HTTP ${res.status}`);
  return (await res.json()) as T[];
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
  const admin = await select<{ user_id: string }>(`app_admins?user_id=eq.${user.id}&select=user_id`);
  if (admin.length !== 1) throw new HttpError(403, 'Acceso restringido al administrador');
  return 'manual';
}

async function fetchJson(req: PlannedRequest) {
  const attempt = async () => {
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} en ${new URL(req.url).host}`), { status: res.status });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, json: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  };
  try {
    return await attempt();
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 429 && status !== 502 && status !== 503 && status !== 504) throw e;
    await new Promise((r) => setTimeout(r, 15_000)); // un único reintento, con espera
    return attempt();
  }
}

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const res = await fetch(`${SUPABASE_URL()}/storage/v1/bucket`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  if (!res.ok && res.status !== 409 && !/already exists/i.test(await res.text())) throw new Error(`No se pudo crear el bucket: HTTP ${res.status}`);
  bucketReady = true;
}

async function saveSnapshot(path: string, data: Uint8Array<ArrayBuffer>) {
  await ensureBucket();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const sha256 = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
  const gz = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const res = await fetch(`${SUPABASE_URL()}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/gzip', 'x-upsert': 'true' }), body: gz,
  });
  if (!res.ok) throw new Error(`Storage HTTP ${res.status}`);
  return { sha256, bytes: data.length };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido');
  const trigger = await authorize(req);
  const body = (await req.json().catch(() => ({}))) as { source?: unknown; city?: unknown };
  const source = typeof body.source === 'string' && ID.test(body.source) ? body.source : null;
  const cityId = typeof body.city === 'string' && ID.test(body.city) ? body.city : null;
  if (!source || !cityId) throw new HttpError(400, 'Parámetros obligatorios: source y city');
  if (!hasConnector(source)) throw new HttpError(400, `No hay conector implementado para ${source}`);

  const [row] = await select<{ id: string; name: string; ine_code: string; province: string; osm_relation_id: number }>(
    `cities?id=eq.${cityId}&select=id,name,ine_code,province,osm_relation_id`);
  if (!row) throw new HttpError(404, `Ciudad desconocida: ${cityId}`);
  if (trigger === 'cron') {
    const [sched] = await select<{ enabled: boolean }>(`ingestion_schedules?source_id=eq.${source}&city_id=eq.${cityId}&select=enabled`);
    if (!sched?.enabled) return json(200, { skipped: true, reason: 'Programación desactivada' });
  }
  const city: ConnectorCity = { id: row.id, name: row.name, ineCode: row.ine_code, province: row.province, osmRelationId: Number(row.osm_relation_id) };
  const contact = Deno.env.get('CITYPULSE_OSM_CONTACT');
  const deps: IngestDeps = {
    fetchJson, rpc, saveSnapshot, now: () => new Date(),
    userAgent: `CityPulse/1.0 (private territorial analysis tool${contact ? `; ${contact}` : ''})`,
  };
  try {
    return json(200, await runIngestion(source, city, deps, trigger));
  } catch (e) {
    // ingest_begin rechazó: fuente desactivada o ejecución en curso. No se creó ejecución.
    throw new HttpError(409, errorMessage(e));
  }
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json(status, { error: errorMessage(e) });
  }
});
