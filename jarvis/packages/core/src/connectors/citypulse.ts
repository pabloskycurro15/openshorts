import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../tools/registry';
import { cityWork } from './citypulse-office';
import type { PfLive } from './pf/live';
import type { ConnectorCtx, ConnectorDef } from './framework';

/**
 * CityPulse — cliente de su API v1 (citypulse/supabase/functions/api-v1/api.ts, clave «cp_<prefijo>_<secreto>»
 * con permisos). JARVIS no duplica sus fuentes ni su puntuación: solo pregunta. El análisis bajo demanda
 * (/v1/analysis) no está aquí porque CityPulse responde 501: todavía no lo ofrece.
 */
const CITY = z.string().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Municipio en minúsculas (p. ej. «nerja»); lista en citypulse.cities');
const CITIES = z.array(CITY).min(1).max(10);
const SECTOR = z.string().min(3).max(30).regex(/^[a-z_]+$/).describe('food_drink, accommodation, retail_food, retail_other, health, education, personal_services, professional, leisure_culture, sport, transport, public_services… (si no existe, CityPulse devuelve la lista válida)');
const NEED = z.enum(['citas', 'restauracion', 'pedidos', 'alojamiento', 'socios', 'servicios', 'comercio']);
const UUID = z.string().uuid();
const PLACE_ID = z.string().regex(/^(est:)?[0-9a-f-]{36}$/, 'El «ref» del negocio (est:…)');

export function citypulseConnector(o: { live?: PfLive } = {}): ConnectorDef {
  const call = async (ctx: ConnectorCtx, method: 'GET' | 'POST', path: string, query: Record<string, string | number | boolean | undefined> = {}, body?: unknown) => {
    const base = (ctx.get('baseUrl') ?? '').replace(/\/+$/, '').replace(/\/v1$/, '');
    const qs = new URLSearchParams(Object.entries(query).filter((e) => e[1] !== undefined && e[1] !== '').map(([k, v]): [string, string] => [k, String(v)])).toString();
    const r = await ctx.fetch(`${base}${path}${qs ? `?${qs}` : ''}`, {
      method, headers: { authorization: `Bearer ${ctx.get('apiKey')}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000),
    });
    const data = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
    const why = typeof data?.error === 'object' ? data.error.message?.slice(0, 400) : undefined;
    if (!r.ok) {
      if (r.status === 401) throw new Error(`CityPulse rechazó la clave: ${why ?? 'no es válida'}`);
      if (r.status === 429) throw new Error('CityPulse admite 60 consultas por minuto: espera un poco');
      if (r.status === 404 && !why) throw new Error('No encuentro la API de CityPulse en esa dirección (debe acabar en /functions/v1/api-v1)');
      throw new Error(why ? `CityPulse: ${why}` : `CityPulse respondió ${r.status}`);
    }
    return data as unknown;
  };

  /**
   * Un municipio que CityPulse no tiene cargado no es un municipio sin negocios. Su API puede devolver una lista vacía,
   * así que se comprueba antes. Si la lista no se puede leer (clave sin ese permiso), se pregunta igualmente.
   */
  const inCities = async (ctx: ConnectorCtx, wanted: string[] | undefined) => {
    if (!wanted?.length) return;
    const r = await call(ctx, 'GET', '/v1/cities').catch(() => null) as { data?: { id?: string }[] } | null;
    if (!Array.isArray(r?.data) || !r.data.length) return;
    const ids = r.data.map((c) => c.id);
    const missing = wanted.filter((c) => !ids.includes(c));
    if (missing.length) throw new Error(`CityPulse todavía no tiene datos de: ${missing.join(', ')}. Municipios disponibles: ${ids.join(', ')}`);
  };

  const ro = { risk: 'low' as const, sideEffects: false, risks: [] as string[], permissions: ['citypulse.read'] };
  const tools = (ctx: ConnectorCtx): ToolDefinition[] => [
    defineTool({ ...ro, name: 'citypulse.prospects',
      description: 'Lista de negocios independientes que podrían necesitar una web, app o automatización (posibles clientes), repartida entre municipios y necesidades. Es la herramienta para «hazme una lista de negocios de Nerja que necesiten web». La necesidad es una hipótesis. Para más resultados usa offset con el nextOffset devuelto.',
      parameters: z.object({
        cities: CITIES.optional().describe('Sin indicar, todos los municipios'), limit: z.number().int().min(1).max(100).default(20), offset: z.number().int().min(0).max(100_000).optional(),
        needs: z.array(NEED).max(7).optional(), sector: SECTOR.optional(), perNeed: z.number().int().min(1).max(100).optional().describe('Máximo por tipo de necesidad y municipio (3 si no se indica; súbelo si pides un solo tipo)'),
        includeMarked: z.boolean().optional().describe('Incluir los ya contactados, clientes o descartados'),
      }).strict(), returns: 'Negocios con categoría, dirección, posible necesidad, puntuación y total de candidatos.',
      execute: async ({ cities, limit, offset, needs, sector, perNeed, includeMarked }) => { await inCities(ctx, cities); return call(ctx, 'GET', '/v1/prospects', { cities: cities?.join(','), limit, offset, need: needs?.join(','), sector, per_need: perNeed, include_marked: includeMarked }); } }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.places', description: 'Busca locales y negocios registrados en un municipio por nombre, sector, calle, código postal, zona o estado de su web (not_listed = no consta web, que no prueba que no la tenga). Sin datos de contacto.',
      parameters: z.object({
        city: CITY, q: z.string().max(80).optional(), sector: SECTOR.optional(), web: z.enum(['listed', 'not_listed', 'not_tracked']).optional(), chains: z.enum(['exclude', 'only']).optional(),
        street: z.string().max(120).optional(), postcode: z.string().regex(/^\d{5}$/).optional(), zone: UUID.optional().describe('id de citypulse.zones'), limit: z.number().int().min(1).max(200).default(50), offset: z.number().int().min(0).optional(),
      }).strict(), returns: 'Locales con categoría, dirección, estado de la web y fuente.',
      execute: async (a) => { await inCities(ctx, [a.city]); return call(ctx, 'GET', '/v1/places', a); } }) as ToolDefinition,
    defineTool({ name: 'citypulse.mark_prospect', description: 'Marca un negocio en CityPulse: contacted, client, discarded, has_website (tiene web) o none (quitar la marca). Solo cuando el usuario lo diga.',
      parameters: z.object({ id: PLACE_ID, status: z.enum(['contacted', 'discarded', 'client', 'has_website', 'none']) }).strict(),
      permissions: ['citypulse.prospects.write'], risk: 'medium', sideEffects: true, risks: ['Cambia el estado de un posible cliente en CityPulse (se puede deshacer)'], returns: 'El estado guardado.',
      execute: ({ id, status }) => call(ctx, 'POST', `/v1/prospects/${id}/status`, {}, { status }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.cities', description: 'Municipios disponibles en CityPulse.', parameters: z.object({}).strict(), returns: 'Municipios con su id.',
      execute: () => call(ctx, 'GET', '/v1/cities') }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.zones', description: 'Zonas (barrios, núcleos, secciones) de un municipio, para filtrar citypulse.places.', parameters: z.object({ city: CITY }).strict(), returns: 'Zonas con su id.',
      execute: async ({ city }) => { await inCities(ctx, [city]); return call(ctx, 'GET', '/v1/zones', { city }); } }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.stats', description: 'Indicadores de un municipio en CityPulse (con fuente, fecha y naturaleza de cada dato) y negocios por sector.',
      parameters: z.object({ city: CITY, topic: z.string().max(60).optional() }).strict(), returns: 'Indicadores con procedencia.',
      execute: async ({ city, topic }) => { await inCities(ctx, [city]); return call(ctx, 'GET', '/v1/stats', { city, topic }); } }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.compare', description: 'Compara de 2 a 6 municipios en CityPulse.',
      parameters: z.object({ cities: z.array(CITY).min(2).max(6), topic: z.string().max(60).optional() }).strict(), returns: 'Comparativa.',
      execute: async ({ cities, topic }) => { await inCities(ctx, cities); return call(ctx, 'GET', '/v1/compare', { cities: cities.join(','), topic }); } }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.opportunities', description: 'Hipótesis de oportunidad de CityPulse (puntuación determinista, no probabilidad).',
      parameters: z.object({ city: CITY.optional(), sector: SECTOR.optional(), category: z.string().max(60).optional() }).strict(), returns: 'Oportunidades con su justificación.',
      execute: async ({ city, sector, category }) => { await inCities(ctx, city ? [city] : undefined); return call(ctx, 'GET', '/v1/opportunities', { city, sector, category }); } }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.opportunity', description: 'Detalle de una oportunidad de CityPulse.', parameters: z.object({ id: UUID }).strict(), returns: 'La oportunidad.',
      execute: ({ id }) => call(ctx, 'GET', `/v1/opportunities/${id}`) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.data_status', description: 'Estado de las fuentes de datos de CityPulse (actualización, cobertura).', parameters: z.object({}).strict(), returns: 'Estado de los datos.',
      execute: () => call(ctx, 'GET', '/v1/data-status') }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.report', description: 'Datos y enlace temporal (5 minutos) de un informe PDF de CityPulse.', parameters: z.object({ id: UUID }).strict(), returns: 'Título, fecha y enlace.',
      execute: ({ id }) => call(ctx, 'GET', `/v1/reports/${id}`) }) as ToolDefinition,
  ];

  /** Lo que JARVIS o la persona le piden también se ve en su sala mientras dura. */
  const seen = (t: ToolDefinition): ToolDefinition => ({ ...t, execute: async (args, x) => {
    const job = o.live?.begin('citypulse', x.principal.kind === 'user' ? 'persona' : 'jarvis', t.name, null, cityWork(t.name, args as { city?: string }));
    try { const r: unknown = await t.execute(args, x); job?.end(true); return r; } catch (e) { job?.end(false, (e as Error).message); throw e; }
  } });

  return {
    id: 'citypulse', name: 'CityPulse', official: true,
    description: 'Negocios que podrían necesitar tus servicios, locales por zona, indicadores y oportunidades de Nerja y Torrox, siempre con fuente.',
    docsUrl: 'https://supabase.com/docs/guides/functions',
    fields: [
      { key: 'baseUrl', label: 'Dirección de la API', secret: false, required: true, placeholder: 'https://<proyecto>.supabase.co/functions/v1/api-v1', help: 'La Edge Function api-v1 de CityPulse.' },
      { key: 'apiKey', label: 'Clave de JARVIS', secret: true, required: true, placeholder: 'cp_…', help: 'Se crea en CityPulse, con permiso para leer locales (places:read) y, si quieres marcar clientes, prospects:write.' },
    ],
    tools: (ctx) => tools(ctx).map(seen),
    test: async (ctx) => {
      if (!/^https:\/\//.test(ctx.get('baseUrl') ?? '')) return { ok: false, detail: 'La dirección debe empezar por https://' };
      if (!/^cp_[0-9a-f]{8}_[0-9a-f]{64}$/.test(ctx.get('apiKey') ?? '')) return { ok: false, detail: 'La clave no tiene la forma de las de CityPulse (cp_ + 8 caracteres + _ + 64 caracteres)' };
      await call(ctx, 'GET', '/v1/data-status');
      return { ok: true, detail: 'CityPulse responde' };
    },
  };
}
