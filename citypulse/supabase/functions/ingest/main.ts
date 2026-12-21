/**
 * Edge Function `ingest` (Deno). Fuente: este archivo. `index.ts` es el BUNDLE generado
 * con `npm run build:functions` (incluye @citypulse/connectors y el dominio) para no
 * depender de imports fuera de `supabase/functions` al desplegar.
 *
 * Dos modos:
 *   · Descarga: POST { source, city } con
 *       `x-citypulse-cron: <secreto>` (Vault `citypulse_cron_secret`, desde pg_cron) o
 *       desde la web, sin sesión; como máximo una ejecución manual por fuente y municipio
 *       cada MANUAL_COOLDOWN_MIN minutos (evita martillear las fuentes oficiales).
 *   · Envío (fuentes «push», p. ej. osm.geofabrik desde GitHub Actions): token OIDC de
 *       GitHub en `x-citypulse-oidc` (sin secretos; ver oidc.ts) o bien
 *       POST ?source=…&city=… con cuerpo JSON comprimido (gzip) y
 *       `x-citypulse-push: <secreto>` (Vault `citypulse_push_secret`). Ese secreto SÓLO
 *       sirve para fuentes push, y éstas no se pueden lanzar en modo descarga.
 * Escribe SÓLO mediante las funciones `ingest_*` (service_role). Nunca expone la clave.
 */
import { errorMessage, hasConnector, PUSH_SOURCES, runIngestion, type ConnectorCity, type IngestDeps, type PlannedRequest } from '../../../packages/connectors/src/index.ts';
import { GITHUB_OIDC_JWKS_URL, type Jwk, verifyGithubOidc } from './oidc.ts';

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

/** Límites del envío: comprimido (cabecera) y descomprimido (lectura en flujo). */
/** Minutos entre ejecuciones manuales de la misma fuente y municipio. */
const MANUAL_COOLDOWN_MIN = 10;

const MAX_PUSH_GZIP_BYTES = 25 * 1024 * 1024;
const MAX_PUSH_JSON_BYTES = 150 * 1024 * 1024;

let jwksCache: { at: number; keys: Jwk[] } | null = null;
async function githubJwks(): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const res = await fetch(GITHUB_OIDC_JWKS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Claves de GitHub: HTTP ${res.status}`);
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache = { at: Date.now(), keys };
  return keys;
}

async function authorize(req: Request): Promise<'cron' | 'manual' | 'push'> {
  // Envío desde GitHub Actions sin secretos: token OIDC firmado por GitHub (ver oidc.ts).
  const oidc = req.headers.get('x-citypulse-oidc');
  if (oidc) {
    try {
      await verifyGithubOidc(oidc, { jwks: githubJwks, now: () => new Date() });
      return 'push';
    } catch (e) {
      throw new HttpError(401, `Token de GitHub no válido: ${errorMessage(e)}`);
    }
  }
  const push = req.headers.get('x-citypulse-push');
  if (push) {
    if (await rpc<boolean>('verify_push_secret', { p_secret: push })) return 'push';
    throw new HttpError(401, 'Secreto de envío no válido');
  }
  const cron = req.headers.get('x-citypulse-cron');
  if (cron) {
    if (await rpc<boolean>('verify_cron_secret', { p_secret: cron })) return 'cron';
    throw new HttpError(401, 'Secreto de programación no válido');
  }
  // Sin inicio de sesión (migración 20261230): cualquier visitante de la web puede lanzar
  // una ingesta manual. El límite de frecuencia está en `handle` (MANUAL_COOLDOWN_MIN).
  return 'manual';
}

async function fetchJson(req: PlannedRequest) {
  const attempt = async () => {
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(req.timeoutMs ?? 120_000) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} en ${new URL(req.url).host}`), { status: res.status });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder(req.charset ?? 'utf-8').decode(bytes);
    const lastModified = res.headers.get('last-modified');
    if (req.responseType === 'text') {
      // Un portal que responde 200 con una página HTML (p. ej. «no encontrado») no es un CSV.
      if (/^\s*<(!doctype|html)/i.test(text)) throw Object.assign(new Error(`Respuesta HTML en lugar de datos en ${new URL(req.url).host}`), { status: 404 });
      return { bytes, json: text as unknown, lastModified };
    }
    return { bytes, json: JSON.parse(text) as unknown, lastModified };
  };
  try {
    return await attempt();
  } catch (e) {
    const status = (e as { status?: number }).status;
    // Un GET que agota su tiempo es seguro de repetir (sin espera: el tiempo ya se ha gastado).
    if (req.method === 'GET' && (e as { name?: string }).name === 'TimeoutError') return attempt();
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

/** Lee un cuerpo gzip con tope de tamaño (no se confía en el cliente aunque esté autenticado). */
async function readGzipJson(req: Request): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_PUSH_GZIP_BYTES) throw new HttpError(413, 'Envío demasiado grande');
  if (!req.body) throw new HttpError(400, 'Envío vacío');
  const reader = req.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_PUSH_JSON_BYTES) throw new HttpError(413, 'Envío demasiado grande una vez descomprimido');
      parts.push(value);
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'El cuerpo no es gzip válido');
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { buf.set(p, off); off += p.length; }
  try {
    return JSON.parse(new TextDecoder().decode(buf)) as unknown;
  } catch {
    throw new HttpError(400, 'El cuerpo no es JSON válido');
  }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido');
  const trigger = await authorize(req);
  let rawSource: unknown, rawCity: unknown;
  if (trigger === 'push') {
    const q = new URL(req.url).searchParams;
    rawSource = q.get('source'); rawCity = q.get('city');
  } else {
    const body = (await req.json().catch(() => ({}))) as { source?: unknown; city?: unknown };
    rawSource = body.source; rawCity = body.city;
  }
  const source = typeof rawSource === 'string' && ID.test(rawSource) ? rawSource : null;
  const cityId = typeof rawCity === 'string' && ID.test(rawCity) ? rawCity : null;
  if (!source || !cityId) throw new HttpError(400, 'Parámetros obligatorios: source y city');
  if (!hasConnector(source)) throw new HttpError(400, `No hay conector implementado para ${source}`);
  if ((trigger === 'push') !== PUSH_SOURCES.has(source)) {
    throw new HttpError(400, trigger === 'push' ? `${source} no admite datos enviados` : `${source} sólo recibe datos enviados (se ejecuta desde GitHub Actions)`);
  }

  const [row] = await select<{ id: string; name: string; ine_code: string; province: string; osm_relation_id: number }>(
    `cities?id=eq.${cityId}&select=id,name,ine_code,province,osm_relation_id`);
  if (!row) throw new HttpError(404, `Ciudad desconocida: ${cityId}`);
  if (trigger === 'manual') {
    const since = new Date(Date.now() - MANUAL_COOLDOWN_MIN * 60_000).toISOString();
    const recent = await select<{ id: string }>(
      `ingestion_runs?source_id=eq.${source}&city_id=eq.${cityId}&created_at=gte.${encodeURIComponent(since)}&select=id&limit=1`);
    if (recent.length) throw new HttpError(429, `Ya se ejecutó hace menos de ${MANUAL_COOLDOWN_MIN} minutos; espera un poco`);
  }
  if (trigger === 'cron' || trigger === 'push') {
    const [sched] = await select<{ enabled: boolean }>(`ingestion_schedules?source_id=eq.${source}&city_id=eq.${cityId}&select=enabled`);
    if (!sched?.enabled) return json(200, { skipped: true, reason: 'Programación desactivada' });
  }
  const city: ConnectorCity = { id: row.id, name: row.name, ineCode: row.ine_code, province: row.province, osmRelationId: Number(row.osm_relation_id) };
  const contact = Deno.env.get('CITYPULSE_OSM_CONTACT');
  const deps: IngestDeps = {
    fetchJson, rpc, saveSnapshot, now: () => new Date(),
    userAgent: `CityPulse/1.0 (private territorial analysis tool${contact ? `; ${contact}` : ''})`,
  };
  // Antes del try: un cuerpo inválido es un 400/413 del cliente, no un conflicto.
  const payload = trigger === 'push' ? await readGzipJson(req) : undefined;
  try {
    return json(200, await runIngestion(source, city, deps, trigger, payload));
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
