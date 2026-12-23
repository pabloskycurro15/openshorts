import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { defineTool, type ToolDefinition } from '../../tools/registry';
import type { AIService } from '../../ai/service';
import { monthStart } from '../../ai/budget';
import { costUsd } from '../../ai/pricing';
import type { ConnectorCtx, ConnectorDef } from '../framework';
import type { PfLive } from './live';
import { orderForm } from './orders';
import { PF_AGENTS, PF_AI, PF_BEST, PF_IDS, classify, hasPassphrase, pfId, type PfId } from './catalog';
import { PfError, PfService } from './service';

const MAX_TEXT = 40_000;
const WAIT_MS = 45_000;
const OPEN_LIST = 60;
/** Servicios que PF COMMERCE sabe presupuestar y en qué se cobran. */
export const PF_PRICES = { web: 'proyecto', reservas: 'mes', app: 'proyecto', automatizacion: 'proyecto', asistente: 'mes', digitalizacion: 'proyecto' } as const;

/** IA de los agentes: apagada hasta que el usuario la enciende, con un modelo común, excepciones por agente y su tope. */
interface PfAi { on: boolean; model: string; perAgent: Partial<Record<PfId, string>>; monthlyUsd: number }
const NO_AI: PfAi = { on: false, model: '', perAgent: {}, monthlyUsd: 2 };

interface Notice { at: string; from: PfId; kind: 'result' | 'assignment'; title: string; needsYou: boolean; data: Record<string, unknown> }

const AGENT = z.string().min(2).max(40).refine((v) => pfId(v) !== null, `Agente PF desconocido. Hay: ${PF_IDS.join(', ')}`);
const PATH = z.string().max(500).refine((p) => (p === '/agent' || p.startsWith('/v1/')) && !/\.\.|\/\/|[\s\\#%]/.test(p.split('?')[0]!), 'Ruta de la API del agente (empieza por /v1/); mírala en pf.guide');
const BODY = z.record(z.string(), z.unknown());

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const cut = (v: unknown, max = MAX_TEXT): unknown => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length <= max ? v : `${s.slice(0, max)}\n[recortado: pide una parte más concreta]`;
};
const readJson = (file: string): Record<string, unknown> | null => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>; } catch { return null; } };
const writeJson = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
};
/** Un Chrome o Edge ya instalado sirve para que los agentes hagan PDF. */
const browser = () => [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

type Schema = Record<string, unknown>;
/** Deshace las referencias de un OpenAPI para que la IA vea el cuerpo completo de una vez. */
function flatten(s: unknown, root: Schema, depth = 0): unknown {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map((x) => flatten(x, root, depth));
  const o = s as Schema;
  if (typeof o.$ref === 'string') {
    if (depth > 6) return {};
    return flatten(o.$ref.replace(/^#\//, '').split('/').reduce<unknown>((v, k) => (v as Schema | undefined)?.[k], root), root, depth + 1);
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, flatten(v, root, depth + 1)]));
}

function guide(id: PfId, api: Schema) {
  const read: unknown[] = [];
  const work: unknown[] = [];
  const confirm: unknown[] = [];
  const people: string[] = [];
  for (const [p, item] of Object.entries((api.paths ?? {}) as Record<string, Record<string, Schema>>)) {
    if (p !== '/agent' && (!p.startsWith('/v1/') || p.endsWith('/stream'))) continue;
    for (const [m, op] of Object.entries(item)) {
      const method = m.toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) continue;
      const what = text(op.summary, 300);
      const kind = classify(id, method, p.replace(/\{[^}]+\}/g, 'x'));
      if (kind === 'person') { people.push(`${method} ${p}: ${what}`); continue; }
      const query = ((flatten(op.parameters, api) ?? []) as Schema[]).filter((x) => x.in === 'query').map((x) => x.name);
      if (kind === 'read') { read.push(`${p}${query.length ? `?${query.join('&')}` : ''}: ${what}`); continue; }
      const c = flatten((op.requestBody as Schema | undefined)?.content, api) as Record<string, Schema> | undefined;
      const j = c?.['application/json'];
      (kind === 'work' ? work : confirm).push({ method, path: p, what, ...(j?.example ? { example: j.example } : {}), ...(j?.schema && !(j.example && Object.keys(j.schema).length <= 1) ? { body: j.schema } : {}) });
    }
  }
  return { read, work, confirm, people };
}

/** Los agentes PF como un conector más: activado, JARVIS los arranca cuando hacen falta y les encarga trabajo. */
export function pfConnector(o: { dir?: string; citypulse?: () => { url: string; key: string } | null; idleMs?: number; ai?: AIService; live?: PfLive } = {}): ConnectorDef {
  let svc: PfService | null = null;
  let ctx: ConnectorCtx;
  let off: (() => void) | null = null;
  const root = (c: ConnectorCtx) => path.join(c.dataDir, 'pf');
  const agencyFile = (c: ConnectorCtx) => path.join(root(c), 'email-writer', 'agencia.json');
  const servicesFile = (c: ConnectorCtx) => path.join(root(c), 'commerce', 'servicios.json');
  const list = <T>(c: ConnectorCtx, key: string): T[] => { try { return JSON.parse(c.get(key) ?? '[]') as T[]; } catch { return []; } };
  const keys = (c: ConnectorCtx) => { try { return JSON.parse(c.get('keys') ?? '{}') as Record<string, string>; } catch { return {}; } };

  // ── IA de los agentes: el cerebro de JARVIS, con su clave y su presupuesto ──
  const aiCfg = (c: ConnectorCtx): PfAi => { try { return { ...NO_AI, ...(JSON.parse(c.get('ai') ?? '{}') as Partial<PfAi>) }; } catch { return NO_AI; } };
  const aiModel = (c: ConnectorCtx, id: PfId): string => { const cfg = aiCfg(c); return cfg.on && PF_AI[id] ? (cfg.perAgent[id] ?? cfg.model) : ''; };
  const spentBy = (id: PfId) => o.ai?.budget.spentBy(`pf:${id}`, monthStart()) ?? 0;
  const spent = () => PF_IDS.reduce((t, id) => t + spentBy(id), 0);
  const aiEnv = (id: PfId): Record<string, string> => {
    const model = aiModel(ctx, id);
    const m = model ? o.ai?.catalogue().find((x) => x.id === model) : null;
    if (!m) return {};
    const roles = PF_AI[id]!;
    if (!roles.length) return { PF_AI: '1' };
    const key = m.id.replace(/[^\w.-]/g, '_');
    const file = path.join(root(ctx), id, `modelos-${key}.json`);
    const wanted = { models: [{ id: key, provider: 'ollama', model: m.id, label: `${m.label} (a través de JARVIS)`, inputPerM: m.price.input, outputPerM: m.price.output }], roles: Object.fromEntries(roles.map((r) => [r, [key]])) };
    if (JSON.stringify(readJson(file)) !== JSON.stringify(wanted)) writeJson(file, wanted);
    const limit = String(aiCfg(ctx).monthlyUsd);
    return { MODELS_FILE: file, USE_MODELS: '1', MODELS_FOR_PROPOSALS: '1', MODEL_TIMEOUT_S: '120', MODEL_BUDGET_DAILY_USD: limit, MODEL_BUDGET_MONTHLY_USD: limit, MODEL_BUDGET_TASK_USD: '0.25', MODEL_BUDGET_PROJECT_USD: '0.25' };
  };
  const think = async (id: PfId, system: string, prompt: string, signal: AbortSignal) => {
    try {
      const model = aiModel(ctx, id);
      if (!o.ai || !model) throw new Error('La IA de este agente está desactivada');
      const found = o.ai.pick(model);
      if (!found) throw new Error('Falta la clave del modelo elegido para los agentes');
      const paid = found.model.price.output > 0;
      if (paid && o.ai.budget.state().blocked) throw new Error('Se ha llegado al límite de gasto mensual de JARVIS');
      if (paid && spent() >= aiCfg(ctx).monthlyUsd) throw new Error('Se ha llegado al tope mensual de IA de los agentes');
      const r = await found.provider.runTurn({ model, system, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }], tools: [], effort: 'low', signal });
      const served = found.model.id === r.servedModel ? found.model : found.provider.models.find((m) => m.id === r.servedModel) ?? found.model;
      o.ai.budget.record({ conversationId: `pf:${id}`, provider: found.provider.id, model: r.servedModel, usage: r.usage, costUsd: costUsd(served, r.usage) });
      if (r.stopReason === 'refusal') throw new Error('El modelo no ha querido responder');
      if (ctx.get('aiError')) ctx.set('aiError', '');
      return { text: r.message.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), inputTokens: r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens, outputTokens: r.usage.outputTokens };
    } catch (e) {
      // El agente sigue con sus plantillas; aquí queda dicho por qué, para que no parezca que ha usado IA.
      if (!signal.aborted) ctx.set('aiError', JSON.stringify({ at: new Date().toISOString(), from: id, text: (e as Error).message.slice(0, 300) }));
      throw e;
    }
  };

  const env = (id: PfId): Record<string, string> => {
    const out: Record<string, string> = aiEnv(id);
    const cp = id === 'contact-researcher' || id === 'research' ? o.citypulse?.() : null;
    if (cp) Object.assign(out, { CITYPULSE_API_URL: cp.url, [id === 'research' ? 'CITYPULSE_API_TOKEN' : 'CITYPULSE_API_KEY']: cp.key });
    if (id === 'commerce' || id === 'reports') { const b = browser(); if (b) out.PDF_BROWSER = b; }
    if (id === 'email-sender') {
      const key = ctx.get('resendKey');
      const from = ctx.get('senderFrom');
      if (key && from) Object.assign(out, { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: key, SENDER_FROM: from, ...(ctx.get('senderReplyTo') ? { SENDER_REPLY_TO: ctx.get('senderReplyTo')! } : {}) });
    }
    return out;
  };

  const notice = (from: PfId, kind: Notice['kind'], body: Record<string, unknown>) => {
    const name = PF_AGENTS[from].name;
    const type = text(body.type, 60);
    const needsYou = /authorization_required|pending_approval/.test(type) || /^(borrador|pendiente_revision)$/.test(text(body.status, 40)) && !body.example;
    const title = text(body.title) || text(body.subject) || text(body.task) || (kind === 'assignment' ? 'Encargo de un proyecto' : 'Trabajo terminado');
    const data = JSON.stringify(body).length > 2500 ? Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v !== 'object' && String(v).length < 600)) : body;
    o.live?.notice(from, title);
    const n: Notice = { at: new Date().toISOString(), from, kind, title, needsYou, data };
    ctx.set('inbox', JSON.stringify([n, ...list<Notice>(ctx, 'inbox')].slice(0, OPEN_LIST)));
    ctx.log(kind === 'assignment' ? 'encargo' : 'aviso', 'info', `${name}: ${title}`);
    ctx.emit(kind === 'assignment' ? 'assignment' : 'result', { agent: from, title, type, needsYou });
    if (needsYou) ctx.bus.emit('notification', { title: `${name} necesita que lo revises`, body: `${title}. Está en Agentes → Agentes PF.`, source: 'pf' });
  };

  const agencyServices = (c: ConnectorCtx): [string, string][] => ((readJson(agencyFile(c))?.services ?? []) as { id?: string; name?: string | { es?: string } }[])
    .filter((s) => s.id).map((s) => [s.id!, (typeof s.name === 'string' ? s.name : s.name?.es) ?? s.id!]);
  const live = () => { if (!svc) throw new Error('Los agentes PF están apagados: actívalos en Conectores'); return svc; };
  const missing = (c: ConnectorCtx, id: PfId): string[] => {
    const out: string[] = [];
    if (PF_AGENTS[id].keyCommand === 'autorizador' && !keys(c)[id]) out.push('Tu clave de aprobación');
    if (id === 'email-sender') {
      if (!keys(c)['email-sender:usuario'] || !keys(c)['email-sender:adulto']) out.push('Las claves de los dos aprobadores');
      if (!c.get('resendKey') || !c.get('senderFrom')) out.push('Envío real (de momento, simulación)');
    }
    if (id === 'email-writer' && !fs.existsSync(agencyFile(c))) out.push('Los datos de tu agencia');
    if (id === 'commerce' && !fs.existsSync(servicesFile(c))) out.push('Tus precios');
    if ((id === 'contact-researcher' || id === 'research') && !o.citypulse?.()) out.push('CityPulse (opcional)');
    return out;
  };
  const overview = (c: ConnectorCtx) => PF_IDS.map((id) => ({ id, name: PF_AGENTS[id].name, role: PF_AGENTS[id].role, missing: missing(c, id), ...(svc?.view(id) ?? { installed: false, running: false, starting: false, busy: false, lastError: null }) }));

  /** Si el encargo se procesa en segundo plano, espera un poco al resultado para no obligar a la IA a preguntar en bucle. */
  const follow = async (id: PfId, p: string, data: unknown, signal: AbortSignal) => {
    const kind = /^\/v1\/(tasks|reviews)(?:\/([^/]+)\/(?:retry|resume))?$/.exec(p);
    const o1 = (data ?? {}) as Schema;
    const item = (o1.task ?? o1.review ?? o1) as Schema;
    const key = kind?.[2] ?? (item.id ?? o1.taskId ?? o1.reviewId) as string | undefined;
    if (!kind || typeof key !== 'string') return { result: data };
    const until = Date.now() + WAIT_MS;
    for (;;) {
      const now = (await live().request(id, 'GET', `/v1/${kind[1]}/${encodeURIComponent(key)}`, undefined, signal)).data as Schema | null;
      const status = text((now?.task as Schema | undefined)?.status ?? (now?.review as Schema | undefined)?.status ?? now?.status, 40);
      if (!/^(pendiente|en_curso|en_cola|investigando|redactando|trabajando|revisando|recibid)/.test(status)) return { status, result: now };
      if (Date.now() > until) return { status, note: `Sigue trabajando. Consúltalo más tarde con pf.read en /v1/${kind[1]}/${key}`, result: now };
      await new Promise((r) => setTimeout(r, 400));
    }
  };

  const call = async (agent: string, method: string, p: string, body: Record<string, unknown> | undefined, want: 'work' | 'sensitive', signal: AbortSignal, byUser = false) => {
    const id = pfId(agent)!;
    const kind = classify(id, method, p);
    if (kind === 'person') throw new Error('Eso solo lo hace una persona en el panel del agente (Agentes → Agentes PF → Abrir panel). Díselo al usuario.');
    if (kind !== want) throw new Error(kind === 'sensitive' ? 'Esa operación necesita confirmación: usa pf.confirm' : kind === 'read' ? 'Para consultar usa pf.read' : 'Para esa operación usa pf.work');
    if (hasPassphrase(body)) throw new Error('Las claves de aprobación no pasan por JARVIS: la persona las escribe en el panel del agente');
    const r = await live().request(id, method, p, body ?? (method === 'DELETE' ? undefined : {}), signal, byUser ? 'persona' : 'jarvis');
    const done = await follow(id, p, r.data, signal);
    return { agent: PF_AGENTS[id].name, ...done, result: cut(done.result) };
  };

  const ro = { risk: 'low' as const, sideEffects: false, risks: [] as string[], permissions: ['pf.read'] };
  const tools = (c: ConnectorCtx): ToolDefinition[] => [
    defineTool({ ...ro, name: 'pf.agents', description: 'Los 14 agentes de PF Digital (contactos, comercial, correos, proyectos, calidad, investigación, análisis, diseño, webs, marketing, soporte, finanzas, informes): qué hace cada uno, qué le falta por configurar y sus últimos avisos. Empieza por aquí para saber a quién encargar algo.',
      parameters: z.object({}).strict(), returns: 'Agentes y avisos recientes.',
      execute: () => ({ agents: overview(c).map((a) => ({ id: a.id, name: a.name, does: a.role, ...(a.installed ? {} : { notInstalled: true }), working: a.busy, missing: a.missing })), notices: list<Notice>(c, 'inbox').slice(0, 15) }) }) as ToolDefinition,
    defineTool({ ...ro, name: 'pf.guide', description: 'Qué se le puede pedir a un agente PF y con qué datos exactos. Consúltalo antes de usar pf.read, pf.work o pf.confirm con ese agente.',
      parameters: z.object({ agent: AGENT }).strict(), returns: 'Consultas, encargos (con su cuerpo), operaciones que se confirman y lo que solo hace una persona.',
      async execute({ agent }, { signal }) {
        const id = pfId(agent)!;
        const api = (await live().request(id, 'GET', '/openapi.json', undefined, signal)).data as Schema;
        const g = guide(id, api);
        return { agent: PF_AGENTS[id].name, does: PF_AGENTS[id].role, missing: missing(c, id), 'pf.read': g.read, 'pf.work': g.work, 'pf.confirm': g.confirm, soloPersonas: g.people };
      } }) as ToolDefinition,
    defineTool({ ...ro, name: 'pf.read', description: 'Consulta datos de un agente PF (tareas, fichas, borradores, proyectos, informes…). No cambia nada.',
      parameters: z.object({ agent: AGENT, path: PATH, query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional() }).strict(), returns: 'La respuesta del agente.',
      async execute({ agent, path: p, query }, { signal }) {
        if (p.split('?')[0]!.endsWith('/stream')) throw new Error('Los avisos en directo no se pueden leer así');
        const qs = new URLSearchParams(Object.entries(query ?? {}).map(([k, v]): [string, string] => [k, String(v)])).toString();
        const r = await live().request(pfId(agent)!, 'GET', qs ? `${p}${p.includes('?') ? '&' : '?'}${qs}` : p, undefined, signal);
        return r.data === null && r.raw.length ? { file: r.name, type: r.type, bytes: r.raw.length, note: 'Es un archivo: guárdalo con pf.save' } : cut(r.data);
      } }) as ToolDefinition,
    defineTool({ name: 'pf.work', description: 'Encarga trabajo interno a un agente PF: investigar contactos, redactar borradores, crear proyectos, analizar, diseñar, preparar webs, revisar calidad… Mira antes pf.guide. Nada de esto envía, publica ni paga.',
      parameters: z.object({ agent: AGENT, method: z.enum(['POST', 'PUT', 'PATCH']).default('POST'), path: PATH, body: BODY.optional() }).strict(),
      permissions: (a) => [`pf.work:${pfId(a.agent) ?? 'x'}`], risk: 'medium', sideEffects: true, risks: ['Crea o cambia trabajo dentro de ese agente (no envía ni publica nada)'], returns: 'El resultado, o el estado si sigue trabajando.',
      execute: ({ agent, method, path: p, body }, { signal, principal }) => call(agent, method, p, body, 'work', signal, principal.kind === 'user') }) as ToolDefinition,
    defineTool({ name: 'pf.confirm', description: 'Operaciones de un agente PF que siempre confirma el usuario: enviar un correo ya aprobado por las dos personas (email-sender) o borrar. Mira antes pf.guide y di exactamente qué se enviará o borrará.',
      parameters: z.object({ agent: AGENT, method: z.enum(['POST', 'DELETE']), path: PATH, body: BODY.optional(), summary: z.string().min(5).max(300).describe('Qué se va a enviar o borrar, en una frase para el usuario') }).strict(),
      permissions: (a) => [`pf.confirm:${pfId(a.agent) ?? 'x'}`], risk: 'high', sideEffects: true, risks: ['Envía un correo o borra datos: no se puede deshacer'], returns: 'El resultado.',
      execute: ({ agent, method, path: p, body }, { signal }) => call(agent, method, p, body, 'sensitive', signal) }) as ToolDefinition,
    defineTool({ name: 'pf.save', description: 'Guarda en una carpeta autorizada un archivo preparado por un agente PF (web en ZIP, diseño, propuesta, informe, CSV…). La ruta de descarga sale en pf.guide.',
      parameters: z.object({ agent: AGENT, path: PATH, output: z.string().min(1).max(300).describe('Archivo de destino con su extensión'), folder: z.string().optional() }).strict(),
      permissions: (a) => { c.resolveWritable(a.output, a.folder); return ['pf.save']; }, risk: 'medium', sideEffects: true, risks: ['Crea un archivo en tu carpeta'], returns: 'Ruta guardada y tamaño.',
      async execute({ agent, path: p, output, folder }, { signal }) {
        const out = c.resolveWritable(output, folder);
        if (fs.existsSync(out)) throw new Error('Ya existe un archivo con ese nombre (nunca sobrescribo)');
        const r = await live().request(pfId(agent)!, 'GET', p, undefined, signal);
        fs.writeFileSync(out, r.raw, { flag: 'wx' });
        return { saved: out, bytes: r.raw.length };
      } }) as ToolDefinition,
  ];

  const one = (body: Record<string, unknown>) => { const id = pfId(text(body.agent)); if (!id) throw new Error('Agente PF desconocido'); return id; };
  const Agency = z.object({
    name: z.string().trim().min(1, 'Falta el nombre de la agencia').max(120), senderName: z.string().trim().min(1, 'Falta quién firma los correos').max(120), senderRole: z.string().trim().max(120).default(''),
    email: z.string().trim().email('El correo de contacto no es válido').max(200), phone: z.string().trim().max(40).default(''), website: z.string().trim().max(200).default(''),
    services: z.array(z.object({ id: z.string().trim().max(40).default(''), name: z.string().trim().min(1, 'Cada servicio necesita un nombre').max(120), description: z.string().trim().min(1, 'Cada servicio necesita una descripción').max(600), price: z.string().trim().max(120).default('') })).min(1, 'Añade al menos un servicio').max(20),
  });
  const Ai = z.object({ on: z.boolean(), model: z.string().max(120).default(''), perAgent: z.record(z.string().max(40), z.string().max(120)).default({}), monthlyUsd: z.number('Escribe el tope mensual').min(0).max(1000) });
  const Price = z.object({ min: z.number().min(0).max(1_000_000), max: z.number().min(0).max(1_000_000) }).refine((p) => p.max >= p.min, 'El precio máximo no puede ser menor que el mínimo');
  const parse = <S extends z.ZodType>(s: S, v: unknown): z.infer<S> => { const r = s.safeParse(v); if (!r.success) throw new Error(r.error.issues[0]?.message ?? 'Datos no válidos'); return r.data; };
  const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  return {
    id: 'pf', name: 'Agentes PF', official: true,
    description: 'Los 14 agentes de PF Digital, funcionando en este equipo. JARVIS los arranca cuando hacen falta y les encarga el trabajo; aprobar, enviar y publicar sigue siendo cosa tuya.',
    docsUrl: 'https://github.com/pabloskycurro15/openshorts',
    fields: [
      { key: 'senderFrom', label: 'Remitente de los correos', secret: false, required: false, placeholder: 'PF Digital <hola@tudominio.com>', help: 'De un dominio tuyo verificado en Resend. Sin esto, los envíos son simulados.' },
      { key: 'senderReplyTo', label: 'Responder a', secret: false, required: false },
      { key: 'resendKey', label: 'Clave de Resend', secret: true, required: false, help: 'Solo para enviar correos de verdad. Cada envío sigue necesitando las dos aprobaciones y tu confirmación.' },
    ],
    autoEnable: () => !!o.dir && PF_IDS.every((id) => fs.existsSync(path.join(o.dir!, `pf-${id}`, 'src', 'server.js'))),
    tools,
    async test(c) {
      if (!o.dir) return { ok: false, detail: 'Esta instalación de JARVIS no incluye los agentes PF' };
      const s = svc ?? new PfService({ dir: o.dir, dataDir: root(c), logger: c.logger, env: () => ({}), onNotice: () => undefined, blocked: () => false });
      const gone = s.missing();
      return gone.length ? { ok: false, detail: `Faltan agentes en esta instalación: ${gone.join(', ')}` } : { ok: true, detail: `${PF_IDS.length} agentes listos en este equipo` };
    },
    async start(c) {
      ctx = c;
      if (!o.dir) throw new Error('Esta instalación de JARVIS no incluye los agentes PF');
      const s = new PfService({ dir: o.dir, dataDir: root(c), logger: c.logger, env, onNotice: notice, think, blocked: c.lockdown, idleMs: o.idleMs, live: o.live, onBusy: (ids) => c.set('busy', JSON.stringify(ids)) });
      await s.open();
      svc = s;
      if (o.live) o.live.source = () => overview(c).map(({ id, ...a }) => ({ ...a, id, model: o.ai?.catalogue().find((m) => m.id === aiModel(c, id))?.label ?? null, order: orderForm(id, agencyServices(c)) }));
      off = c.bus.on('emergency.changed', ({ lockdown }) => { if (lockdown) void s.stopAll(); });
      // Los que se quedaron a medias al cerrar JARVIS retoman su trabajo.
      for (const id of list<string>(c, 'busy')) { const known = pfId(id); if (known) void s.ensure(known).catch(() => undefined); }
    },
    async stop() {
      off?.();
      if (o.live) o.live.source = null;
      const s = svc;
      svc = null;
      await s?.sweep().catch(() => undefined);
      await s?.close();
    },
    status: (c) => {
      const all = overview(c);
      return { instalados: all.filter((a) => a.installed).length, enMarcha: all.filter((a) => a.running).length };
    },
    readActions: ['status'],
    actions: {
      status: async (c) => ({
        on: !!svc, agents: overview(c), keys: keys(c), notices: list<Notice>(c, 'inbox').slice(0, 20),
        agency: readJson(agencyFile(c)), prices: (readJson(servicesFile(c))?.services as Schema | undefined) ?? null, units: PF_PRICES,
        ai: { ...aiCfg(c), best: PF_BEST, uses: PF_IDS.filter((id) => PF_AI[id]), spentUsd: spent(), byAgent: Object.fromEntries(PF_IDS.filter((id) => PF_AI[id]).map((id) => [id, spentBy(id)])), error: ((): unknown => { try { return JSON.parse(c.get('aiError') || 'null'); } catch { return null; } })() },
        citypulse: !!o.citypulse?.(), realSending: !!(c.get('resendKey') && c.get('senderFrom')), pdf: !!browser(),
      }),
      start: async (_c, b) => { await live().ensure(one(b)); return { ok: true }; },
      stop: async (_c, b) => { await live().stop(one(b)); return { ok: true }; },
      open: async (_c, b) => ({ url: await live().panelLink(one(b)) }),
      clearNotices: async (c) => { c.set('inbox', '[]'); return { ok: true }; },
      /** Fija a la vez la clave de quien aprueba en todos los agentes que la usan. */
      setKey: async (c, b) => {
        const name = text(b.name, 80);
        const key = typeof b.key === 'string' ? b.key : '';
        if (name.length < 2) throw new Error('Escribe el nombre de quien aprueba');
        if (/[\r\n]/.test(name + key) || key.trim() !== key) throw new Error('La clave no puede empezar ni acabar con espacios');
        if (key.length < 10) throw new Error('La clave debe tener al menos 10 caracteres');
        const s = live();
        const adult = b.role === 'adulto';
        const targets = adult ? (['email-sender'] as PfId[]) : PF_IDS.filter((id) => PF_AGENTS[id].keyCommand);
        const done: string[] = [];
        const failed: string[] = [];
        for (const id of targets) {
          try {
            await s.setKey(id, name, key, adult ? 'adulto' : 'usuario');
            c.set('keys', JSON.stringify({ ...keys(c), [id === 'email-sender' ? `${id}:${adult ? 'adulto' : 'usuario'}` : id]: name }));
            done.push(PF_AGENTS[id].name);
          } catch (e) {
            failed.push(e instanceof PfError ? e.message : `${PF_AGENTS[id].name}: no se ha podido guardar`);
          }
        }
        return { done, failed };
      },
      /** Qué modelo usa cada agente y cuánto pueden gastar entre todos. Se aplica a cada uno la próxima vez que se usa. */
      saveAi: async (c, b) => {
        const v = parse(Ai, b);
        const known = new Set(o.ai?.catalogue().map((m) => m.id));
        const perAgent: PfAi['perAgent'] = {};
        for (const [id, m] of Object.entries(v.perAgent)) {
          if (!(id in PF_AI)) throw new Error('Ese agente no usa IA');
          if (m && !known.has(m)) throw new Error('Modelo desconocido');
          perAgent[id as PfId] = m;
        }
        if (v.on && !known.has(v.model)) throw new Error('Elige un modelo');
        if (v.on && !o.ai?.pick(v.model)) throw new Error('Antes pon la clave de ese modelo');
        const free = new Set(o.ai?.catalogue().filter((m) => m.provider === 'google').map((m) => m.id));
        const g = o.ai?.budget.getSettings();
        if (v.on && !g?.allowFreeGoogle && !g?.googlePaid && [v.model, ...Object.values(perAgent)].some((m) => free.has(m!))) throw new Error('Tienes desactivado el Gemini gratis en Configuración → Cerebro IA');
        c.set('ai', JSON.stringify({ ...v, perAgent }));
        c.set('aiError', '');
        return { ok: true };
      },
      saveAgency: async (c, b) => {
        const a = parse(Agency, b);
        const old = readJson(agencyFile(c));
        const used = new Set<string>();
        const services = a.services.map((s) => {
          let id = /^[\w-]{1,40}$/.test(s.id) ? s.id : slug(s.name) || 'servicio';
          for (let n = 2; used.has(id); n++) id = `${id.replace(/-\d+$/, '').slice(0, 36)}-${n}`;
          used.add(id);
          return { id, name: { es: s.name }, description: { es: s.description }, price: s.price || null };
        });
        writeJson(agencyFile(c), { commercialLabel: { position: 'asunto', text: { es: 'Publi', en: 'Ad' } }, ...old, ...a, services });
        return { ok: true };
      },
      savePrices: async (c, b) => {
        const input = (b.services ?? {}) as Record<string, unknown>;
        const old = (readJson(servicesFile(c)) ?? {}) as { services?: Record<string, Schema> };
        const services: Record<string, unknown> = {};
        for (const [id, unit] of Object.entries(PF_PRICES)) if (input[id]) services[id] = { ...old.services?.[id], ...parse(Price, input[id]), unit };
        if (Object.keys(services).length) writeJson(servicesFile(c), { ...old, currency: 'EUR', ejemplo: false, services });
        else fs.rmSync(servicesFile(c), { force: true });
        // PF COMMERCE lee los precios al arrancar.
        await svc?.stop('commerce');
        return { ok: true };
      },
    },
  };
}
