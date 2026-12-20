import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';

/**
 * CityPulse — API interna para JARVIS tal como está DISEÑADA en citypulse/docs/04-integraciones.md §4.4
 * (Edge Function «api-v1», clave «cp_<prefijo>_<secreto>» con scopes). CityPulse la implementará en su
 * Fase 10: hasta entonces la prueba de conexión lo dice claramente. JARVIS no duplica sus conectores de
 * datos ni su puntuación: solo pregunta a CityPulse.
 */
const CITY = z.string().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Ciudad en minúsculas (p. ej. «nerja»)');

export function citypulseConnector(): ConnectorDef {
  const call = async (ctx: ConnectorCtx, method: 'GET' | 'POST', path: string, query: Record<string, string | undefined> = {}, body?: unknown) => {
    const base = (ctx.get('baseUrl') ?? '').replace(/\/+$/, '');
    const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1])).toString();
    const r = await ctx.fetch(`${base}${path}${qs ? `?${qs}` : ''}`, {
      method, headers: { authorization: `Bearer ${ctx.get('apiKey')}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 401 || r.status === 403) throw new Error('CityPulse rechazó la clave (o le falta el permiso para esta consulta)');
    if (r.status === 404) throw new Error('CityPulse no tiene esa ruta: su API para JARVIS todavía no está publicada (Fase 10 de CityPulse)');
    if (!r.ok) throw new Error(`CityPulse respondió ${r.status}`);
    ctx.log(path.split('/')[2] ?? path, 'ok', `${method} ${path}`);
    return r.json() as Promise<unknown>;
  };

  const ro = { risk: 'low' as const, sideEffects: false, risks: [] as string[], permissions: ['citypulse.read'] };
  const tools = (ctx: ConnectorCtx): ToolDefinition[] => [
    defineTool({ ...ro, name: 'citypulse.stats', description: 'Indicadores de una ciudad en CityPulse (con fuente, fecha y naturaleza de cada dato).',
      parameters: z.object({ city: CITY }).strict(), returns: 'Indicadores con procedencia.',
      execute: ({ city }) => call(ctx, 'GET', '/v1/stats', { city }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.opportunities', description: 'Hipótesis de oportunidad de CityPulse (puntuación determinista, no probabilidad).',
      parameters: z.object({ city: CITY.optional(), sector: z.string().max(60).optional(), category: z.string().max(60).optional() }).strict(), returns: 'Oportunidades con su justificación.',
      execute: ({ city, sector, category }) => call(ctx, 'GET', '/v1/opportunities', { city, sector, category }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.opportunity', description: 'Detalle de una oportunidad de CityPulse.',
      parameters: z.object({ id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/) }).strict(), returns: 'La oportunidad.',
      execute: ({ id }) => call(ctx, 'GET', `/v1/opportunities/${id}`) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.compare', description: 'Compara dos ciudades en CityPulse.',
      parameters: z.object({ a: CITY, b: CITY, topics: z.string().max(200).optional() }).strict(), returns: 'Comparativa.',
      execute: ({ a, b, topics }) => call(ctx, 'GET', '/v1/compare', { a, b, topics }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.data_status', description: 'Estado de las fuentes de datos de CityPulse (actualización, cobertura).',
      parameters: z.object({}).strict(), returns: 'Estado de los datos.',
      execute: () => call(ctx, 'GET', '/v1/data-status') }) as ToolDefinition,
    defineTool({ name: 'citypulse.analysis', description: 'Pide a CityPulse un análisis (asíncrono). Devuelve run_id; consulta el resultado con citypulse.analysis_result.',
      parameters: z.object({ city: CITY, question: z.string().min(5).max(1000) }).strict(),
      permissions: ['citypulse.analysis'], risk: 'medium', sideEffects: true, risks: ['CityPulse usa su IA (gasto en la cuenta de CityPulse)'], returns: 'run_id.',
      execute: ({ city, question }) => call(ctx, 'POST', '/v1/analysis', {}, { city, question }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'citypulse.analysis_result', description: 'Resultado de un análisis de CityPulse.',
      parameters: z.object({ runId: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/) }).strict(), returns: 'Estado y resultado.',
      execute: ({ runId }) => call(ctx, 'GET', `/v1/analysis/${runId}`) }) as ToolDefinition,
  ];

  return {
    id: 'citypulse', name: 'CityPulse', official: true,
    description: 'Inteligencia territorial (Nerja y Torrox): indicadores, oportunidades y comparativas, siempre con fuente.',
    warning: 'Usa la API diseñada en CityPulse (docs/04-integraciones.md). CityPulse la publicará en su Fase 10; hasta entonces no responderá.',
    docsUrl: 'https://supabase.com/docs/guides/functions',
    fields: [
      { key: 'baseUrl', label: 'Dirección de la API', secret: false, required: true, placeholder: 'https://<proyecto>.supabase.co/functions/v1/api-v1', help: 'La Edge Function api-v1 de CityPulse.' },
      { key: 'apiKey', label: 'Clave de JARVIS', secret: true, required: true, placeholder: 'cp_…', help: 'Clave con scopes creada en CityPulse.' },
    ],
    tools,
    test: async (ctx) => {
      if (!/^https:\/\//.test(ctx.get('baseUrl') ?? '')) return { ok: false, detail: 'La dirección debe empezar por https://' };
      if (!/^cp_[A-Za-z0-9]+_[A-Za-z0-9_-]{16,}$/.test(ctx.get('apiKey') ?? '')) return { ok: false, detail: 'La clave debe tener la forma cp_<prefijo>_<secreto>' };
      await call(ctx, 'GET', '/v1/data-status');
      return { ok: true, detail: 'CityPulse responde' };
    },
  };
}
