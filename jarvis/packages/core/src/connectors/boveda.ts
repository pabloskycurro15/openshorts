import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { ConnectorCtx, ConnectorDef } from './framework';

/**
 * Bóveda de apps (boveda/netlify/functions/api.ts). Su API actual abre sesión con el código de
 * acceso (POST /api/login → cookie «bv») y después lista las fichas (GET /api/items).
 * JARVIS solo LEE: no hay herramientas para modificar ni borrar.
 * El código se guarda cifrado en la bóveda de secretos de JARVIS. Tras 5 fallos la Bóveda se bloquea
 * 15 minutos, así que JARVIS no reintenta un código incorrecto.
 */
interface Item { id: string; kind?: string; title?: string; text?: string; url?: string; app?: string; pinned?: boolean; fileName?: string; links?: unknown; updatedAt?: string }

export function bovedaConnector(): ConnectorDef {
  let cookie: string | null = null;
  let badCode = false;

  const base = (ctx: ConnectorCtx) => (ctx.get('baseUrl') ?? '').replace(/\/+$/, '');

  async function login(ctx: ConnectorCtx) {
    if (badCode) throw new Error('El código de la Bóveda era incorrecto. Corrígelo en Conectores (no se reintenta para no bloquearla).');
    const r = await ctx.fetch(`${base(ctx)}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: ctx.get('accessCode') }), signal: AbortSignal.timeout(15_000) });
    if (r.status === 401) { badCode = true; throw new Error('Código de acceso incorrecto'); }
    if (r.status === 429) throw new Error('La Bóveda está bloqueada temporalmente por intentos fallidos. Prueba en 15 minutos.');
    if (!r.ok) throw new Error(`La Bóveda respondió ${r.status}`);
    const m = /(?:^|[;,]\s*)bv=([A-Za-z0-9_-]{20,})/.exec(r.headers.get('set-cookie') ?? '');
    if (!m) throw new Error('La Bóveda no devolvió sesión');
    cookie = m[1]!;
  }

  async function items(ctx: ConnectorCtx): Promise<Item[]> {
    if (!cookie) await login(ctx);
    let r = await ctx.fetch(`${base(ctx)}/api/items`, { headers: { cookie: `bv=${cookie}` }, signal: AbortSignal.timeout(15_000) });
    if (r.status === 401) { cookie = null; await login(ctx); r = await ctx.fetch(`${base(ctx)}/api/items`, { headers: { cookie: `bv=${cookie}` }, signal: AbortSignal.timeout(15_000) }); }
    if (!r.ok) throw new Error(`La Bóveda respondió ${r.status}`);
    return ((await r.json()) as { items: Item[] }).items ?? [];
  }

  const brief = (i: Item) => ({ id: i.id, kind: i.kind ?? 'item', title: i.title ?? i.fileName ?? '(sin título)', url: i.url, app: i.app, pinned: !!i.pinned, text: i.text?.slice(0, 300), updatedAt: i.updatedAt });
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  const tools = (ctx: ConnectorCtx): ToolDefinition[] => [
    defineTool({
      name: 'boveda.items', description: 'Busca en la Bóveda de apps del usuario (aplicaciones, enlaces, notas, archivos). Sin texto, lista todo.',
      parameters: z.object({ query: z.string().max(120).optional(), kind: z.string().max(30).optional() }).strict(),
      permissions: ['boveda.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Fichas que coinciden (título, tipo, enlace, app).',
      execute: async ({ query, kind }) => {
        const q = query ? norm(query) : '';
        const list = (await items(ctx)).filter((i) => (!kind || i.kind === kind) && (!q || norm(`${i.title ?? ''} ${i.text ?? ''} ${i.app ?? ''} ${i.url ?? ''} ${i.fileName ?? ''}`).includes(q)));
        ctx.log('items', 'ok', `${list.length} fichas`);
        return { count: list.length, items: list.slice(0, 50).map(brief) };
      },
    }) as ToolDefinition,
    defineTool({
      name: 'boveda.item', description: 'Lee una ficha concreta de la Bóveda por su id.',
      parameters: z.object({ id: z.string().min(1).max(80) }).strict(),
      permissions: ['boveda.read'], risk: 'low', sideEffects: false, risks: [], returns: 'La ficha completa (sin contenido de archivos).',
      execute: async ({ id }) => {
        const it = (await items(ctx)).find((i) => i.id === id);
        if (!it) throw new Error('No existe esa ficha');
        return it;
      },
    }) as ToolDefinition,
  ];

  return {
    id: 'boveda', name: 'Bóveda de apps', official: true,
    description: 'Consulta tu Bóveda de apps (solo lectura): JARVIS encuentra tus aplicaciones, enlaces y notas.',
    warning: 'La Bóveda aún no tiene un token de solo lectura: JARVIS usa tu código de acceso (guardado cifrado) y solo lee.',
    docsUrl: 'https://docs.netlify.com/',
    fields: [
      { key: 'baseUrl', label: 'Dirección de tu Bóveda', secret: false, required: true, placeholder: 'https://tu-boveda.netlify.app', help: 'La web donde abres la Bóveda.' },
      { key: 'accessCode', label: 'Código de acceso', secret: true, required: true, help: 'El mismo código con el que entras. Se guarda cifrado.' },
    ],
    tools,
    start: async () => { cookie = null; badCode = false; },
    stop: async () => { cookie = null; },
    test: async (ctx) => {
      if (!/^https:\/\/[^\s/]+/.test(ctx.get('baseUrl') ?? '')) return { ok: false, detail: 'La dirección debe empezar por https://' };
      cookie = null; badCode = false;
      const n = (await items(ctx)).length;
      return { ok: true, detail: `Bóveda conectada: ${n} fichas` };
    },
    status: () => ({ session: !!cookie, badCode }),
  };
}
