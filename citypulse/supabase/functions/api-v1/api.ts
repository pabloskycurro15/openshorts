/**
 * API v1 de CITYPULSE para integraciones (JARVIS u otros). Lógica pura con dependencias
 * inyectadas: `main.ts` sólo conecta Deno, Supabase y Storage.
 *
 * - Autenticación: `Authorization: Bearer cp_<prefijo 8 hex>_<secreto 64 hex>`. Se busca
 *   el cliente por prefijo y se compara el SHA-256 de la clave en tiempo constante.
 * - Permisos por *scope*; auditoría de cada llamada autenticada; 60 llamadas/minuto.
 * - Las respuestas reutilizan las mismas lecturas que el asistente: cada valor lleva su
 *   naturaleza (hecho/estimación/hipótesis), periodo y referencia (`obs:`, `src:`…).
 * - El cliente nunca recibe claves de Supabase ni acceso a la BD.
 */
import { Sector } from '../../../packages/domain/src/index.ts';
import { OPENAPI } from './openapi.ts';

export const API_SCOPES = ['stats:read', 'opportunities:read', 'analysis:request', 'compare:read', 'data_status:read', 'reports:read'] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const RATE_LIMIT_PER_MINUTE = 60;

export interface ClientRecord { id: string; keyHash: string; scopes: string[]; active: boolean }
export interface ApiDeps {
  lookup(prefix: string): Promise<ClientRecord | null>;
  recentCalls(clientId: string): Promise<number>;
  audit(clientId: string | null, endpoint: string, status: number): Promise<void>;
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  report(id: string): Promise<{ id: string; kind: string; title: string; dataAsOf: string; sources: string[]; url: string; expiresIn: number } | null>;
  sha256Hex(text: string): Promise<string>;
  now(): Date;
}

const KEY_RE = /^cp_([0-9a-f]{8})_([0-9a-f]{64})$/;
const CITY_RE = /^[a-z0-9-]{1,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Comparación en tiempo constante (longitudes iguales: ambos son SHA-256 en hex). */
export function timingSafeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export interface ApiResult { status: number; body: unknown; headers?: Record<string, string> }
const error = (status: number, code: string, message: string, headers?: Record<string, string>): ApiResult =>
  ({ status, body: { error: { code, message } }, headers });

interface Route { method: 'GET' | 'POST'; pattern: RegExp; scope: ApiScope; name: string }
const ROUTES: Route[] = [
  { method: 'GET', pattern: /^\/v1\/cities$/, scope: 'stats:read', name: 'cities' },
  { method: 'GET', pattern: /^\/v1\/stats$/, scope: 'stats:read', name: 'stats' },
  { method: 'GET', pattern: /^\/v1\/opportunities$/, scope: 'opportunities:read', name: 'opportunities' },
  { method: 'GET', pattern: /^\/v1\/opportunities\/([^/]+)$/, scope: 'opportunities:read', name: 'opportunity' },
  { method: 'POST', pattern: /^\/v1\/analysis$/, scope: 'analysis:request', name: 'analysis' },
  { method: 'GET', pattern: /^\/v1\/analysis\/([^/]+)$/, scope: 'analysis:request', name: 'analysis' },
  { method: 'GET', pattern: /^\/v1\/compare$/, scope: 'compare:read', name: 'compare' },
  { method: 'GET', pattern: /^\/v1\/data-status$/, scope: 'data_status:read', name: 'data-status' },
  { method: 'GET', pattern: /^\/v1\/reports\/([^/]+)$/, scope: 'reports:read', name: 'report' },
];
export const ROUTE_PATHS = ROUTES.map((r) => r.pattern.source);

async function authenticate(header: string | null, deps: ApiDeps): Promise<ClientRecord | ApiResult> {
  const key = /^Bearer (\S+)$/.exec(header ?? '')?.[1] ?? '';
  const m = KEY_RE.exec(key);
  if (!m) return error(401, 'unauthorized', 'Falta la clave de API o tiene un formato no válido (Bearer cp_…)');
  const client = await deps.lookup(m[1]!);
  // Se calcula el hash aunque el prefijo no exista: el tiempo de respuesta no revela qué prefijos hay.
  const hash = await deps.sha256Hex(key);
  if (!client || !timingSafeEqual(hash, client.keyHash)) return error(401, 'unauthorized', 'Clave de API no válida');
  if (!client.active) return error(401, 'revoked', 'Clave de API revocada');
  return client;
}

const envelope = (data: unknown, now: Date) => ({
  data,
  meta: {
    apiVersion: '1', generatedAt: now.toISOString(),
    notice: 'Cada valor indica su naturaleza (fact/estimate/hypothesis), periodo y referencia. Las oportunidades son hipótesis de estudio, no recomendaciones de inversión.',
  },
});

async function dispatch(route: Route, match: RegExpExecArray, url: URL, deps: ApiDeps): Promise<ApiResult> {
  const q = url.searchParams;
  const city = (name = 'city') => {
    const v = q.get(name);
    return v && CITY_RE.test(v) ? v : null;
  };
  switch (route.name) {
    case 'cities': return { status: 200, body: envelope(await deps.rpc('ai_cities', {}), deps.now()) };
    case 'stats': {
      const c = city();
      if (!c) return error(400, 'bad_request', 'Parámetro city obligatorio (p. ej. nerja)');
      const [indicators, sectors] = await Promise.all([
        deps.rpc('ai_latest_indicators', { p_city: c, p_topic: q.get('topic') }),
        deps.rpc('ai_sector_counts', { p_city: c }),
      ]);
      return { status: 200, body: envelope({ city: c, indicators, sectors }, deps.now()) };
    }
    case 'opportunities': {
      const c = q.get('city');
      if (c !== null && !CITY_RE.test(c)) return error(400, 'bad_request', 'city no válido');
      const s = q.get('sector');
      if (s !== null && !Sector.safeParse(s).success) return error(400, 'bad_request', `sector no válido; valores: ${Sector.options.join(', ')}`);
      const category = q.get('category');
      const res = (await deps.rpc('ai_opportunities', { p_city: c, p_sector: s })) as { items?: { category?: string }[] } & Record<string, unknown>;
      const items = (res.items ?? []).filter((o) => !category || o.category === category);
      return { status: 200, body: envelope({ ...res, items }, deps.now()) };
    }
    case 'opportunity': {
      const id = match[1]!;
      if (!UUID_RE.test(id)) return error(400, 'bad_request', 'id no válido');
      const o = await deps.rpc('opportunity_detail', { p_id: id });
      return o === null ? error(404, 'not_found', 'Oportunidad inexistente') : { status: 200, body: envelope(o, deps.now()) };
    }
    case 'analysis':
      return error(501, 'not_implemented',
        'El análisis bajo demanda se habilitará cuando el asistente esté probado con la API de IA y se conozca el protocolo asíncrono del cliente. Mientras tanto, usa los endpoints de lectura.');
    case 'compare': {
      const list = (q.get('cities') ?? [q.get('a'), q.get('b')].filter(Boolean).join(',')).split(',').map((x) => x.trim()).filter(Boolean);
      const unique = [...new Set(list)];
      if (unique.length < 2 || unique.length > 6 || !unique.every((x) => CITY_RE.test(x))) return error(400, 'bad_request', 'Indica entre 2 y 6 municipios: cities=nerja,torrox (o a=…&b=…)');
      const rows = await Promise.all(unique.map(async (c) => ({
        city: c,
        indicators: await deps.rpc('ai_latest_indicators', { p_city: c, p_topic: q.get('topic') }),
        sectors: await deps.rpc('ai_sector_counts', { p_city: c }),
      })));
      return { status: 200, body: envelope({ cities: rows, note: 'Valores tal como los publica cada fuente; comprobar periodos antes de comparar.' }, deps.now()) };
    }
    case 'data-status': return { status: 200, body: envelope(await deps.rpc('ai_data_status', {}), deps.now()) };
    case 'report': {
      const id = match[1]!;
      if (!UUID_RE.test(id)) return error(400, 'bad_request', 'id no válido');
      const r = await deps.report(id);
      return r ? { status: 200, body: envelope(r, deps.now()) } : error(404, 'not_found', 'Informe inexistente');
    }
  }
  return error(404, 'not_found', 'Ruta desconocida');
}

/** Punto de entrada: `path` es la ruta tras el nombre de la función (p. ej. `/v1/stats`). */
export async function handleApi(method: string, path: string, url: URL, authorization: string | null, deps: ApiDeps): Promise<ApiResult> {
  if (method === 'GET' && path === '/v1/openapi.json') return { status: 200, body: OPENAPI };
  const candidates = ROUTES.map((r) => ({ r, m: r.pattern.exec(path) })).filter((x) => x.m);
  if (candidates.length === 0) return error(404, 'not_found', 'Ruta desconocida. Consulta /v1/openapi.json');
  const hit = candidates.find((x) => x.r.method === method);

  const auth = await authenticate(authorization, deps);
  if (!('keyHash' in auth)) return auth; // 401: sin cliente identificado, no se audita (evita llenar el registro).
  const endpoint = `${method} ${path}`.slice(0, 200);
  const finish = async (res: ApiResult) => { await deps.audit(auth.id, endpoint, res.status); return res; };

  if ((await deps.recentCalls(auth.id)) >= RATE_LIMIT_PER_MINUTE) {
    return finish(error(429, 'rate_limited', `Máximo ${RATE_LIMIT_PER_MINUTE} llamadas por minuto`, { 'Retry-After': '60' }));
  }
  if (!hit) return finish(error(405, 'method_not_allowed', 'Método no permitido', { Allow: candidates.map((x) => x.r.method).join(', ') }));
  if (!auth.scopes.includes(hit.r.scope)) return finish(error(403, 'forbidden', `La clave no tiene el permiso ${hit.r.scope}`));
  try {
    return await finish(await dispatch(hit.r, hit.m!, url, deps));
  } catch {
    // No se filtran detalles internos (nombres de tablas, SQL) al cliente externo.
    return finish(error(500, 'internal_error', 'Error interno; inténtalo más tarde'));
  }
}
