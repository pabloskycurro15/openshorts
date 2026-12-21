/**
 * Edge Function `api-v1` (Deno). Fuente: este archivo + api.ts; `index.ts` es el BUNDLE
 * generado con `npm run build:functions`. Se despliega con verify_jwt=false porque NO usa
 * sesiones de Supabase: se autentica con claves `cp_…` (ver api.ts).
 */
import { type ApiDeps, handleApi, RpcError } from './api.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}
const headers = (extra: Record<string, string> = {}) => ({ apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`, ...extra });

async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) throw new RpcError(res.status, `${fn}: HTTP ${res.status}`);
  return text ? JSON.parse(text) : null;
}

const deps: ApiDeps = {
  async lookup(prefix) {
    const r = (await rpc('api_lookup', { p_prefix: prefix })) as { id: string; keyHash: string; scopes: string[]; active: boolean } | null;
    return r;
  },
  recentCalls: async (id) => Number(await rpc('api_recent_calls', { p_client: id })),
  audit: async (id, endpoint, status) => { if (id) await rpc('api_audit', { p_client: id, p_endpoint: endpoint, p_status: status }); },
  rpc,
  async report(id) {
    const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/reports?id=eq.${id}&select=id,kind,title,data_as_of,sources_cited,storage_path`, { headers: headers() });
    if (!res.ok) throw new Error(`reports: HTTP ${res.status}`);
    const row = ((await res.json()) as { id: string; kind: string; title: string; data_as_of: string; sources_cited: string[]; storage_path: string }[])[0];
    if (!row) return null;
    const sign = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/sign/reports/${row.storage_path}`, {
      method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify({ expiresIn: 300 }),
    });
    if (!sign.ok) throw new Error(`firma: HTTP ${sign.status}`);
    const { signedURL } = (await sign.json()) as { signedURL: string };
    return { id: row.id, kind: row.kind, title: row.title, dataAsOf: row.data_as_of, sources: row.sources_cited, url: `${env('SUPABASE_URL')}/storage/v1${signedURL}`, expiresIn: 300 };
  },
  async sha256Hex(text) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  },
  now: () => new Date(),
};

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // La ruta llega como /api-v1/v1/... (o /functions/v1/api-v1/v1/... según el entorno).
  const path = url.pathname.replace(/^.*?\/api-v1(?=\/|$)/, '') || '/';
  let result;
  try {
    // Cuerpo JSON sólo en POST y con tamaño acotado (4 KB).
    let body: unknown = null;
    if (req.method === 'POST') {
      const text = await req.text();
      if (text.length > 4096) {
        return new Response(JSON.stringify({ error: { code: 'payload_too_large', message: 'Cuerpo de más de 4 KB' } }), { status: 413, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      }
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    }
    result = await handleApi(req.method, path, url, req.headers.get('authorization'), deps, body);
  } catch {
    result = { status: 500, body: { error: { code: 'internal_error', message: 'Error interno; inténtalo más tarde' } } };
  }
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(result.headers ?? {}) },
  });
});
