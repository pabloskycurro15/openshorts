/**
 * Edge Function `reports` (Deno): informes PDF. Fuente: este archivo; `index.ts` es el
 * BUNDLE generado con `npm run build:functions`.
 *
 * POST, sólo con `Authorization: Bearer <JWT>` de un usuario presente en `app_admins`.
 *   { "action": "create", "request": ReportRequest } → { id, title, storagePath, sources, bytes }
 *   { "action": "download", "id": "<uuid>" }         → { url } (URL firmada de 5 minutos)
 *
 * Datos: RPC de sólo lectura (las mismas `ai_*` del asistente, `opportunity_detail` y
 * `report_research`). Construcción del documento: `packages/domain/src/report.ts` (puro).
 * PDF: `pdf.ts`. Almacenamiento: bucket PRIVADO `reports`; registro en `public.reports`.
 * La IA no interviene: todo lo que aparece en el informe está almacenado y citado.
 */
import {
  CityRow, LatestIndicators, OpportunityDetailIn, Opportunities, ReportRequest, ResearchIn, SectorCounts, Series,
  buildComparisonReport, buildOpportunityReport, buildResearchReport, buildSectorReport, buildTerritorialReport,
  type ReportDoc,
} from '../../../packages/domain/src/index.ts';
import { z } from 'zod';
import { renderReportPdf } from './pdf.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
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

async function rpc<T>(fn: string, args: Record<string, unknown>, schema?: z.ZodType<T>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = (JSON.parse(text) as { message?: string }).message ?? text; } catch { /* texto plano */ }
    throw new Error(`${fn}: ${msg}`);
  }
  const data = text ? JSON.parse(text) : null;
  if (!schema) return data as T;
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error(`${fn}: respuesta con formato inesperado (${parsed.error.issues[0]?.message ?? ''})`);
  return parsed.data;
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

async function cityById(id: string): Promise<z.infer<typeof CityRow>> {
  const cities = await rpc('ai_cities', {}, z.array(CityRow));
  const c = cities.find((x) => x.id === id);
  if (!c) throw new HttpError(400, `Municipio desconocido: ${id}`);
  return c;
}

const SearchTotal = z.object({ total: z.number(), items: z.array(z.object({ ref: z.string(), name: z.string().nullable() })) });

async function buildDoc(r: ReportRequest, now: string): Promise<ReportDoc> {
  switch (r.kind) {
    case 'territorial': {
      const city = await cityById(r.city);
      const [latest, population, sectors, opportunities] = await Promise.all([
        rpc('ai_latest_indicators', { p_city: r.city, p_topic: null }, LatestIndicators),
        rpc('ai_indicator_series', { p_city: r.city, p_code: 'population.total', p_limit: 30 }, Series),
        rpc('ai_sector_counts', { p_city: r.city }, SectorCounts),
        rpc('ai_opportunities', { p_city: r.city, p_sector: null }, Opportunities),
      ]);
      return buildTerritorialReport({ city, latest, population, sectors, opportunities }, now);
    }
    case 'comparison': {
      const cities = await Promise.all([...new Set(r.cities)].map(async (id) => ({
        city: await cityById(id),
        latest: await rpc('ai_latest_indicators', { p_city: id, p_topic: null }, LatestIndicators),
        sectors: await rpc('ai_sector_counts', { p_city: id }, SectorCounts),
      })));
      return buildComparisonReport({ cities }, now);
    }
    case 'sector': {
      const ids = [...new Set(r.cities)];
      const cities = await Promise.all(ids.map(async (id) => ({
        city: await cityById(id),
        sectors: await rpc('ai_sector_counts', { p_city: id }, SectorCounts),
        establishments: await rpc('ai_search_establishments', { p_city: id, p_sector: r.sector, p_query: null, p_limit: 1 }, SearchTotal),
      })));
      const opp = await rpc('ai_opportunities', { p_city: null, p_sector: r.sector }, Opportunities);
      return buildSectorReport({ sector: r.sector, cities, opportunities: { items: opp.items.filter((o) => ids.includes(o.city)) } }, now);
    }
    case 'opportunity': {
      const raw = await rpc<unknown>('opportunity_detail', { p_id: r.opportunityId });
      if (raw === null) throw new HttpError(404, 'Oportunidad inexistente');
      const o = OpportunityDetailIn.safeParse(raw);
      if (!o.success) throw new Error('opportunity_detail: formato inesperado');
      return buildOpportunityReport(o.data, now);
    }
    case 'research': {
      const raw = await rpc<unknown>('report_research', { p_run_id: r.runId });
      if (raw === null) throw new HttpError(404, 'Ejecución del asistente inexistente');
      const x = ResearchIn.safeParse(raw);
      if (!x.success) throw new Error('report_research: formato inesperado');
      return buildResearchReport(x.data, now);
    }
  }
}

async function create(request: unknown): Promise<Response> {
  const parsed = ReportRequest.safeParse(request);
  if (!parsed.success) throw new HttpError(400, `Petición de informe no válida: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  const now = new Date().toISOString();
  const doc = await buildDoc(parsed.data, now);
  // Sólo se imprimen como fuentes las referencias que existen en la BD.
  const resolved = doc.refs.length ? await rpc<Record<string, string>>('ai_resolve_refs', { p_refs: doc.refs }) : {};
  const sources = doc.refs.filter((r) => resolved[r]).map((r) => ({ ref: r, label: resolved[r]! }));
  const bytes = await renderReportPdf(doc, sources);
  const id = crypto.randomUUID();
  const storagePath = `${now.slice(0, 4)}/${doc.kind}/${id}.pdf`;
  const up = await fetch(`${SUPABASE_URL()}/storage/v1/object/reports/${storagePath}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/pdf', 'x-upsert': 'false' }), body: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
  });
  if (!up.ok) throw new Error(`Subida a Storage: HTTP ${up.status} ${(await up.text()).slice(0, 200)}`);
  await rpc('report_record', {
    p_id: id, p_kind: doc.kind, p_title: doc.title, p_params: parsed.data, p_storage_path: storagePath,
    p_sources: sources.map((s) => s.ref), p_data_as_of: doc.dataAsOf,
  });
  return json(200, { id, title: doc.title, storagePath, sources: sources.length, unresolved: doc.refs.length - sources.length, bytes: bytes.byteLength });
}

async function download(id: unknown): Promise<Response> {
  if (typeof id !== 'string' || !UUID_RE.test(id)) throw new HttpError(400, 'id no válido');
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/reports?id=eq.${id}&select=storage_path`, { headers: serviceHeaders() });
  if (!res.ok) throw new Error(`Consulta reports: HTTP ${res.status}`);
  const row = ((await res.json()) as { storage_path: string }[])[0];
  if (!row) throw new HttpError(404, 'Informe inexistente');
  const sign = await fetch(`${SUPABASE_URL()}/storage/v1/object/sign/reports/${row.storage_path}`, {
    method: 'POST', headers: serviceHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ expiresIn: 300 }),
  });
  if (!sign.ok) throw new Error(`Firma de URL: HTTP ${sign.status}`);
  const { signedURL } = (await sign.json()) as { signedURL: string };
  return json(200, { url: `${SUPABASE_URL()}/storage/v1${signedURL}`, expiresIn: 300 });
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido');
  await authorizeAdmin(req);
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; request?: unknown; id?: unknown };
  if (body.action === 'create') return create(body.request);
  if (body.action === 'download') return download(body.id);
  throw new HttpError(400, 'Acción desconocida');
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    return json(e instanceof HttpError ? e.status : 500, { error: errorMessage(e) });
  }
});
