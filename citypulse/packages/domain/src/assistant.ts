/**
 * IA central (Fase 7): orquestador + 6 agentes con herramientas de SÓLO LECTURA.
 *
 * Este módulo es puro (sin SDK ni E/S): define las referencias citables, las herramientas,
 * los esquemas de salida y el bucle de orquestación con dependencias inyectadas
 * (`AIProvider`, `ToolExecutor`, `RefResolver`). La Edge Function `assistant` aporta las
 * implementaciones reales (SDK oficial de Anthropic + RPC de Supabase); las pruebas usan
 * dobles deterministas. Reglas:
 *  - la IA no calcula puntuaciones ni inventa cifras: sólo puede citar registros que las
 *    herramientas devolvieron y que existen en la BD (se comprueba antes de responder);
 *  - toda afirmación lleva naturaleza (hecho / estimación / hipótesis);
 *  - ausencia de datos ≠ ausencia de negocios (se indica en las instrucciones y en las
 *    respuestas de las herramientas).
 */
import { z } from 'zod';
import { AgentId } from './agents.ts';
import { DataNature } from './provenance.ts';
import { Sector } from './taxonomy.ts';

// ---------------------------------------------------------------------------
// Referencias citables
// ---------------------------------------------------------------------------

/** obs = indicator_observations, est = establishments, opp = opportunities, run = ingestion_runs, src = sources. */
export const REF_KINDS = ['obs', 'est', 'opp', 'run', 'src'] as const;
export type RefKind = (typeof REF_KINDS)[number];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SOURCE_ID = '[a-z0-9_.-]{2,40}';
const REF_BODY = `(?:(?:obs|est|opp|run):${UUID}|src:${SOURCE_ID})`;
/** Una referencia aislada (p. ej. en `refs` de un hallazgo). */
export const REF_PATTERN = new RegExp(`^${REF_BODY}$`);
/** Citas en el texto de la respuesta: `[obs:…]`, admite varias separadas por comas: `[obs:…, src:ine.padron]`. */
const CITATION_GROUP = new RegExp(`\\[((?:${REF_BODY})(?:\\s*,\\s*${REF_BODY})*)\\]`, 'g');
/** Cualquier cosa con aspecto de cita aunque esté mal formada (para no dejar pasar inventos). */
const CITATION_LIKE = /\[(?:obs|est|opp|run|src):[^\]]*\]/g;

export const Ref = z.string().regex(REF_PATTERN, 'Referencia no válida');
export type Ref = z.infer<typeof Ref>;

export function parseRef(ref: string): { kind: RefKind; id: string } | null {
  if (!REF_PATTERN.test(ref)) return null;
  const i = ref.indexOf(':');
  return { kind: ref.slice(0, i) as RefKind, id: ref.slice(i + 1) };
}

/** Referencias citadas en un texto, sin duplicados y en orden de aparición. */
export function extractRefs(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITATION_GROUP)) {
    for (const r of m[1]!.split(',').map((s) => s.trim())) if (!out.includes(r)) out.push(r);
  }
  return out;
}

/** Referencias que aparecen en cualquier valor (resultado de herramienta), recorriendo el JSON. */
export function collectRefs(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (typeof value === 'string') { if (REF_PATTERN.test(value)) into.add(value); }
  else if (Array.isArray(value)) for (const v of value) collectRefs(v, into);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) collectRefs(v, into);
  return into;
}

export const NOT_VERIFIED = '[cita no verificada]';

/**
 * Deja en el texto sólo las citas permitidas (existentes en la BD y vistas en herramientas).
 * Las demás —y cualquier cita mal formada— se sustituyen por `[cita no verificada]`.
 */
export function sanitizeAnswer(text: string, allowed: ReadonlySet<string>): { text: string; refs: string[]; removed: string[] } {
  const refs: string[] = [];
  const removed: string[] = [];
  // Un solo recorrido sobre todo lo que parece una cita (también las mal formadas).
  const out = text.replace(CITATION_LIKE, (m) => {
    const parts = m.slice(1, -1).split(',').map((s) => s.trim());
    const ok = parts.filter((r) => REF_PATTERN.test(r) && allowed.has(r));
    for (const r of parts) {
      if (ok.includes(r)) { if (!refs.includes(r)) refs.push(r); }
      else {
        const shown = REF_PATTERN.test(r) ? r : m;
        if (!removed.includes(shown)) removed.push(shown);
      }
    }
    return ok.length ? `[${ok.join(', ')}]` : NOT_VERIFIED;
  });
  return { text: out, refs, removed };
}

// ---------------------------------------------------------------------------
// Hallazgos de los agentes (salida estructurada) y su saneado
// ---------------------------------------------------------------------------

export const Finding = z.object({ text: z.string().min(1).max(1200), nature: DataNature, refs: z.array(z.string()).max(20) }).strict();
export type Finding = z.infer<typeof Finding>;

export const AgentFindings = z.object({ findings: z.array(Finding).max(15), dataGaps: z.array(z.string().max(400)).max(15) }).strict();
export type AgentFindings = z.infer<typeof AgentFindings>;

/** Esquema JSON para `output_config.format` (salida estructurada del modelo). */
export const AGENT_FINDINGS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['findings', 'dataGaps'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'nature', 'refs'],
        properties: {
          text: { type: 'string', description: 'Afirmación en español, concreta y breve.' },
          nature: { type: 'string', enum: ['fact', 'estimate', 'hypothesis'] },
          refs: { type: 'array', items: { type: 'string' }, description: 'Referencias exactas devueltas por las herramientas (obs:…, est:…, opp:…, run:…, src:…).' },
        },
      },
    },
    dataGaps: { type: 'array', items: { type: 'string' }, description: 'Datos que harían falta y no están disponibles.' },
  },
} as const;

/**
 * Quita de los hallazgos las referencias que no están permitidas. Un `fact` que se queda sin
 * referencias deja de ser válido: se descarta y se anota como laguna (no se rebaja a
 * estimación para no maquillarlo).
 */
export function sanitizeFindings(f: AgentFindings, allowed: ReadonlySet<string>): { result: AgentFindings; removedRefs: string[]; droppedFacts: number } {
  const removedRefs: string[] = [];
  const findings: Finding[] = [];
  const dataGaps = [...f.dataGaps];
  let droppedFacts = 0;
  for (const x of f.findings) {
    const refs = x.refs.filter((r) => { const ok = allowed.has(r); if (!ok && !removedRefs.includes(r)) removedRefs.push(r); return ok; });
    if (x.nature === 'fact' && refs.length === 0) {
      droppedFacts++;
      dataGaps.push(`Afirmación descartada por no citar registros verificables: «${x.text.slice(0, 160)}»`);
      continue;
    }
    findings.push({ ...x, refs: [...new Set(refs)] });
  }
  return { result: { findings, dataGaps }, removedRefs, droppedFacts };
}

// ---------------------------------------------------------------------------
// Herramientas de sólo lectura
// ---------------------------------------------------------------------------

const CityId = z.string().regex(/^[a-z0-9-]{2,40}$/);
const Topic = z.enum(['population', 'economy', 'employment', 'tourism', 'accommodation', 'business', 'transport', 'services']);
const IndicatorCode = z.string().regex(/^[a-z0-9_.]{3,80}$/);

export const TOOL_INPUTS = {
  list_cities: z.object({}).strict(),
  latest_indicators: z.object({ city: CityId, topic: Topic.nullable() }).strict(),
  indicator_series: z.object({ city: CityId, code: IndicatorCode, limit: z.number().int().min(1).max(120) }).strict(),
  sector_counts: z.object({ city: CityId }).strict(),
  search_establishments: z.object({ city: CityId, sector: Sector.nullable(), query: z.string().max(60).nullable(), limit: z.number().int().min(1).max(50) }).strict(),
  list_opportunities: z.object({ city: CityId.nullable(), sector: Sector.nullable() }).strict(),
  data_status: z.object({}).strict(),
} as const;
export type ToolName = keyof typeof TOOL_INPUTS;
export const TOOL_NAMES = Object.keys(TOOL_INPUTS) as ToolName[];

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });
const sectorEnum = { type: 'string', enum: [...Sector.options] };

export interface ToolDefinition {
  name: ToolName;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
}

/** Definiciones enviadas al modelo (`strict: true` lo añade el proveedor). Orden fijo: favorece la caché. */
export const TOOL_DEFINITIONS: Record<ToolName, ToolDefinition> = {
  list_cities: {
    name: 'list_cities',
    description: 'Municipios disponibles (id, nombre, código INE). Úsala si no sabes el id de un municipio.',
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
  latest_indicators: {
    name: 'latest_indicators',
    description: 'Último valor de cada indicador de un municipio (población, renta, paro, pernoctaciones, establecimientos…), con periodo, naturaleza, fuente y referencia obs:… para citar. topic filtra por tema; null = todos.',
    input_schema: { type: 'object', properties: { city: { type: 'string' }, topic: nullable({ type: 'string', enum: [...Topic.options] }) }, required: ['city', 'topic'], additionalProperties: false },
  },
  indicator_series: {
    name: 'indicator_series',
    description: 'Serie histórica (más reciente primero) de un indicador en un municipio. Cada punto trae su referencia obs:…',
    input_schema: { type: 'object', properties: { city: { type: 'string' }, code: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 120 } }, required: ['city', 'code', 'limit'], additionalProperties: false },
  },
  sector_counts: {
    name: 'sector_counts',
    description: 'Establecimientos registrados por sector en un municipio según las fuentes cargadas (OSM, registros de turismo). Cuenta lo REGISTRADO, no el total real: un recuento bajo puede ser falta de datos.',
    input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false },
  },
  search_establishments: {
    name: 'search_establishments',
    description: 'Busca establecimientos registrados de un municipio por sector y/o texto en el nombre. Devuelve referencias est:… y la fuente de cada uno.',
    input_schema: {
      type: 'object',
      properties: { city: { type: 'string' }, sector: nullable(sectorEnum), query: nullable({ type: 'string' }), limit: { type: 'integer', minimum: 1, maximum: 50 } },
      required: ['city', 'sector', 'query', 'limit'], additionalProperties: false,
    },
  },
  list_opportunities: {
    name: 'list_opportunities',
    description: 'Oportunidades del Opportunity Radar (generadas por reglas deterministas) con sus puntuaciones versionadas y referencia opp:… Las puntuaciones NO se recalculan ni se modifican.',
    input_schema: { type: 'object', properties: { city: nullable({ type: 'string' }), sector: nullable(sectorEnum) }, required: ['city', 'sector'], additionalProperties: false },
  },
  data_status: {
    name: 'data_status',
    description: 'Estado de las fuentes: activas, frecuencia de publicación, última ejecución (referencia run:…) y referencia src:… de cada fuente.',
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
};

/** Herramientas de cada agente: el alcance acotado evita trabajo duplicado entre agentes. */
export const AGENT_TOOLS: Record<AgentId, readonly ToolName[]> = {
  business_intelligence: ['list_cities', 'latest_indicators', 'sector_counts', 'list_opportunities', 'data_status'],
  need_detector: ['list_cities', 'list_opportunities', 'sector_counts', 'latest_indicators'],
  tourism_intelligence: ['list_cities', 'latest_indicators', 'indicator_series', 'data_status'],
  competitor_analyst: ['list_cities', 'search_establishments', 'sector_counts'],
  geo_intelligence: ['list_cities', 'sector_counts', 'search_establishments', 'latest_indicators'],
  trend_analyst: ['list_cities', 'indicator_series', 'latest_indicators', 'data_status'],
};

export const AGENT_LABEL: Record<AgentId, string> = {
  business_intelligence: 'Inteligencia de negocio',
  need_detector: 'Detector de necesidades',
  tourism_intelligence: 'Inteligencia turística',
  competitor_analyst: 'Analista de competencia',
  geo_intelligence: 'Inteligencia geográfica',
  trend_analyst: 'Analista de tendencias',
};

const AGENT_FOCUS: Record<AgentId, string> = {
  business_intelligence: 'visión económica general del municipio: población, renta, paro, tejido empresarial y oportunidades del radar.',
  need_detector: 'necesidades de servicio no cubiertas: relaciona oportunidades del radar con la oferta registrada por sector y la población.',
  tourism_intelligence: 'turismo: pernoctaciones hoteleras, alojamiento y estacionalidad (sólo con series publicadas).',
  competitor_analyst: 'competencia: establecimientos registrados de un sector, su número y su fuente.',
  geo_intelligence: 'distribución territorial: oferta registrada por sector en relación con la población del municipio.',
  trend_analyst: 'evolución temporal: variaciones en las series históricas (población, paro, pernoctaciones, renta, establecimientos).',
};

const COMMON_RULES = `Reglas obligatorias:
- Usa SÓLO datos devueltos por tus herramientas. No inventes cifras, establecimientos, estadísticas ni referencias.
- Cada hallazgo lleva "nature": "fact" (dato publicado tal cual, con al menos una referencia), "estimate" (cálculo tuyo a partir de datos citados; di cómo) o "hypothesis" (interpretación a comprobar).
- En "refs" copia exactamente las referencias que devolvieron las herramientas (obs:…, est:…, opp:…, run:…, src:…).
- Indica siempre periodo y fuente de los datos que cites.
- Ausencia de datos NO es ausencia de negocios: un recuento bajo de establecimientos registrados puede deberse a cobertura incompleta de la fuente.
- No recalcules ni modifiques puntuaciones del radar: son deterministas y versionadas.
- Si falta un dato, añádelo a "dataGaps" en lugar de suponerlo.
- Responde en español. Termina con el JSON pedido.`;

export function agentSystemPrompt(agent: AgentId): string {
  return `Eres el agente «${AGENT_LABEL[agent]}» de CITYPULSE, plataforma privada de inteligencia territorial (municipios de la Costa del Sol oriental, Málaga).
Tu ámbito: ${AGENT_FOCUS[agent]}
${COMMON_RULES}`;
}

// ---------------------------------------------------------------------------
// Plan del orquestador
// ---------------------------------------------------------------------------

export const MAX_AGENTS_PER_RUN = 4;
export const MAX_AGENT_STEPS = 6;
export const MAX_QUESTION_LENGTH = 2000;

export const OrchestratorPlan = z
  .object({
    tasks: z.array(z.object({ agent: AgentId, question: z.string().min(1).max(600) }).strict()).min(1).max(MAX_AGENTS_PER_RUN),
    cities: z.array(CityId).max(10),
  })
  .strict();
export type OrchestratorPlan = z.infer<typeof OrchestratorPlan>;

export const ORCHESTRATOR_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tasks', 'cities'],
  properties: {
    tasks: {
      type: 'array',
      description: `Entre 1 y ${MAX_AGENTS_PER_RUN} tareas, una por agente, sin repetir agente.`,
      items: {
        type: 'object', additionalProperties: false, required: ['agent', 'question'],
        properties: { agent: { type: 'string', enum: [...AgentId.options] }, question: { type: 'string', description: 'Subpregunta concreta para ese agente.' } },
      },
    },
    cities: { type: 'array', items: { type: 'string' }, description: 'Ids de municipio implicados (de la lista dada).' },
  },
} as const;

export function orchestratorSystemPrompt(cities: { id: string; name: string }[]): string {
  const list = cities.map((c) => `${c.id} (${c.name})`).join(', ');
  const agents = AgentId.options.map((a) => `- ${a}: ${AGENT_FOCUS[a]}`).join('\n');
  return `Eres el orquestador de CITYPULSE. Reparte la pregunta del administrador entre los agentes especializados, eligiendo SÓLO los necesarios (máximo ${MAX_AGENTS_PER_RUN}, sin repetir) y dando a cada uno una subpregunta concreta que no se solape con las demás.
Agentes:
${agents}
Municipios disponibles: ${list}.
Si la pregunta no trata de estos municipios o de sus datos, asigna igualmente un único agente (business_intelligence) para que explique qué datos hay. Devuelve sólo el JSON pedido.`;
}

/** Normaliza el plan: sin agentes repetidos y sólo municipios conocidos. */
export function normalizePlan(plan: OrchestratorPlan, knownCities: ReadonlySet<string>): OrchestratorPlan {
  const seen = new Set<AgentId>();
  const tasks = plan.tasks.filter((t) => (seen.has(t.agent) ? false : (seen.add(t.agent), true)));
  return { tasks, cities: [...new Set(plan.cities)].filter((c) => knownCities.has(c)) };
}

export const SYNTHESIS_SYSTEM_PROMPT = `Eres el asistente de CITYPULSE. Redacta la respuesta final al administrador a partir de los hallazgos VERIFICADOS de los agentes que recibes en JSON.
Reglas obligatorias:
- Usa sólo esos hallazgos. No añadas cifras, establecimientos ni fuentes que no estén en ellos.
- Cita cada dato con sus referencias entre corchetes tal cual aparecen, p. ej. [obs:…] o [est:…, src:…]. No inventes referencias: las no verificadas se eliminan automáticamente.
- Distingue claramente hechos, estimaciones e hipótesis (escribe «Estimación:» o «Hipótesis:» delante cuando corresponda).
- Ausencia de datos no es ausencia de negocios. Menciona las lagunas de datos relevantes.
- Las oportunidades son hipótesis de estudio, no negocios garantizados.
- Español, claro y conciso, en Markdown sencillo (títulos cortos y listas).`;

// ---------------------------------------------------------------------------
// Contratos de las dependencias inyectadas
// ---------------------------------------------------------------------------

export type AIPurpose = 'orchestrator' | 'agent' | 'synthesis';
export interface AIToolCall { id: string; name: string; input: unknown }
export interface AIToolResult { toolUseId: string; content: string; isError: boolean }
/** El contenido del asistente se devuelve tal cual al modelo (`raw`): conserva los bloques de razonamiento. */
export type AIMessage = { role: 'user'; content: string } | { role: 'user'; toolResults: AIToolResult[] } | { role: 'assistant'; raw: unknown };
export interface AIUsage { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }
export type AIStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'pause_turn' | 'other';
export interface AIRequest {
  purpose: AIPurpose;
  system: string;
  messages: AIMessage[];
  tools?: ToolDefinition[];
  jsonSchema?: Record<string, unknown>;
  effort: 'low' | 'medium' | 'high';
  maxTokens: number;
  /** Sólo síntesis: recibe el texto a medida que llega. */
  onText?: (delta: string) => void;
}
export interface AIResponse { raw: unknown; text: string; toolCalls: AIToolCall[]; stopReason: AIStopReason; usage: AIUsage; model: string }

/** Proveedor de IA (Anthropic por defecto; la interfaz permite añadir otros). */
export interface AIProvider { readonly model: string; complete(req: AIRequest): Promise<AIResponse> }
/** Ejecuta una herramienta YA validada y devuelve JSON serializable. */
export type ToolExecutor = (name: ToolName, input: unknown) => Promise<unknown>;
/** Devuelve, de las referencias dadas, las que existen en la BD con su etiqueta. */
export type RefResolver = (refs: string[]) => Promise<Map<string, { label: string }>>;

export interface UsageEntry extends AIUsage { purpose: AIPurpose; agent?: AgentId; model: string; stopReason: AIStopReason }
export interface UsageSummary { model: string; calls: UsageEntry[]; totals: AIUsage }

export function summarizeUsage(model: string, calls: UsageEntry[]): UsageSummary {
  const totals: AIUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for (const c of calls) {
    totals.inputTokens += c.inputTokens; totals.outputTokens += c.outputTokens;
    totals.cacheReadTokens += c.cacheReadTokens; totals.cacheWriteTokens += c.cacheWriteTokens;
  }
  return { model, calls, totals };
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

export type AssistantEvent =
  | { type: 'plan'; tasks: { taskId: string; agent: AgentId; question: string }[] }
  | { type: 'agent'; taskId: string; agent: AgentId; status: 'running' | 'ok' | 'partial' | 'failed'; findings?: number; detail?: string }
  | { type: 'tool'; agent: AgentId; tool: ToolName }
  | { type: 'text'; delta: string };

export interface AgentOutcome {
  taskId: string;
  agent: AgentId;
  question: string;
  status: 'ok' | 'partial' | 'failed';
  result: AgentFindings;
  toolCalls: { tool: ToolName; argsHash: string }[];
  removedRefs: string[];
  error?: string;
}

export interface AssistantAnswer {
  text: string;
  refs: { ref: string; label: string }[];
  removedRefs: string[];
  stopReason: AIStopReason;
}

export interface RunOutcome {
  status: 'succeeded' | 'partial' | 'failed';
  plan: OrchestratorPlan | null;
  agents: AgentOutcome[];
  answer: AssistantAnswer | null;
  usage: UsageSummary;
  error?: string;
}

export interface RunDeps {
  ai: AIProvider;
  tools: ToolExecutor;
  resolveRefs: RefResolver;
  newId: () => string;
  emit?: (e: AssistantEvent) => void;
  /** Guarda el resultado de un agente (auditoría); los fallos aquí no detienen la respuesta. */
  recordAgent?: (o: AgentOutcome) => Promise<void>;
}

export interface RunInput {
  question: string;
  cities: { id: string; name: string }[];
  /** Turnos previos de la conversación (sólo texto). */
  history: { role: 'user' | 'assistant'; text: string }[];
}

/** Hash corto y estable (FNV-1a) de los argumentos de una herramienta, para auditoría. */
export function argsHash(input: unknown): string {
  const s = JSON.stringify(input) ?? '';
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(t);
}

const usageOf = (r: AIResponse, purpose: AIPurpose, agent?: AgentId): UsageEntry => ({ ...r.usage, purpose, agent, model: r.model, stopReason: r.stopReason });

const MAX_TOOL_RESULT_CHARS = 30_000;

async function runAgent(
  deps: RunDeps, task: { taskId: string; agent: AgentId; question: string }, cities: string[], usage: UsageEntry[], seenRefs: Set<string>,
): Promise<AgentOutcome> {
  const { agent } = task;
  const allowedTools = AGENT_TOOLS[agent];
  const tools = allowedTools.map((n) => TOOL_DEFINITIONS[n]);
  const toolCalls: AgentOutcome['toolCalls'] = [];
  const localRefs = new Set<string>();
  const messages: AIMessage[] = [{ role: 'user', content: `Municipios implicados: ${cities.join(', ') || '(no indicados)'}.\nTarea: ${task.question}` }];
  const base = { taskId: task.taskId, agent, question: task.question, toolCalls };
  const empty: AgentFindings = { findings: [], dataGaps: [] };

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    const last = step === MAX_AGENT_STEPS - 1;
    const res = await deps.ai.complete({
      purpose: 'agent', system: agentSystemPrompt(agent), messages, tools: last ? undefined : tools,
      jsonSchema: AGENT_FINDINGS_JSON_SCHEMA, effort: 'low', maxTokens: 16_000,
    });
    usage.push(usageOf(res, 'agent', agent));
    if (res.stopReason === 'refusal') return { ...base, status: 'failed', result: empty, removedRefs: [], error: 'El modelo rechazó la tarea' };
    if (res.stopReason === 'max_tokens') return { ...base, status: 'failed', result: empty, removedRefs: [], error: 'Respuesta truncada (max_tokens)' };
    if (res.stopReason === 'pause_turn') { messages.push({ role: 'assistant', raw: res.raw }); continue; }

    if (res.stopReason === 'tool_use' && res.toolCalls.length) {
      messages.push({ role: 'assistant', raw: res.raw });
      const results = await Promise.all(res.toolCalls.map(async (call): Promise<AIToolResult> => {
        const name = call.name as ToolName;
        if (!allowedTools.includes(name)) return { toolUseId: call.id, content: `Herramienta no disponible para este agente: ${call.name}`, isError: true };
        const parsed = TOOL_INPUTS[name].safeParse(call.input);
        if (!parsed.success) return { toolUseId: call.id, content: `Argumentos no válidos: ${parsed.error.issues.map((i) => i.message).join('; ')}`, isError: true };
        toolCalls.push({ tool: name, argsHash: argsHash(parsed.data) });
        deps.emit?.({ type: 'tool', agent, tool: name });
        try {
          const out = await deps.tools(name, parsed.data);
          collectRefs(out, localRefs);
          let content = JSON.stringify(out);
          if (content.length > MAX_TOOL_RESULT_CHARS) content = content.slice(0, MAX_TOOL_RESULT_CHARS) + '…(recortado: pide menos filas)';
          return { toolUseId: call.id, content, isError: false };
        } catch (e) {
          return { toolUseId: call.id, content: `Error de la herramienta: ${e instanceof Error ? e.message : String(e)}`, isError: true };
        }
      }));
      messages.push({ role: 'user', toolResults: results });
      continue;
    }

    // Respuesta final: JSON estructurado.
    let findings: AgentFindings;
    try {
      findings = AgentFindings.parse(parseJson(res.text));
    } catch {
      return { ...base, status: 'failed', result: empty, removedRefs: [], error: 'Salida estructurada no válida' };
    }
    for (const r of localRefs) seenRefs.add(r);
    const { result, removedRefs } = sanitizeFindings(findings, localRefs);
    const status = removedRefs.length || result.findings.length < findings.findings.length ? 'partial' : 'ok';
    return { ...base, status, result, removedRefs };
  }
  return { ...base, status: 'failed', result: empty, removedRefs: [], error: `Sin respuesta tras ${MAX_AGENT_STEPS} pasos` };
}

/**
 * Orquestación completa: plan → agentes en paralelo → comprobación de referencias en la BD
 * → síntesis en streaming → saneado final de citas. No lanza por fallos de un agente.
 */
export async function runAssistant(input: RunInput, deps: RunDeps): Promise<RunOutcome> {
  const usage: UsageEntry[] = [];
  const done = (o: Omit<RunOutcome, 'usage'>): RunOutcome => ({ ...o, usage: summarizeUsage(deps.ai.model, usage) });
  const known = new Set(input.cities.map((c) => c.id));

  // 1. Plan
  const planRes = await deps.ai.complete({
    purpose: 'orchestrator', system: orchestratorSystemPrompt(input.cities),
    messages: [{ role: 'user', content: input.question }], jsonSchema: ORCHESTRATOR_JSON_SCHEMA, effort: 'low', maxTokens: 4000,
  });
  usage.push(usageOf(planRes, 'orchestrator'));
  if (planRes.stopReason === 'refusal') return done({ status: 'failed', plan: null, agents: [], answer: null, error: 'El modelo rechazó la pregunta' });
  let plan: OrchestratorPlan;
  try {
    plan = normalizePlan(OrchestratorPlan.parse(parseJson(planRes.text)), known);
  } catch {
    return done({ status: 'failed', plan: null, agents: [], answer: null, error: 'Plan del orquestador no válido' });
  }
  const tasks = plan.tasks.map((t) => ({ taskId: deps.newId(), agent: t.agent, question: t.question }));
  deps.emit?.({ type: 'plan', tasks });

  // 2. Agentes en paralelo
  const seenRefs = new Set<string>();
  const agents = await Promise.all(tasks.map(async (t) => {
    deps.emit?.({ type: 'agent', taskId: t.taskId, agent: t.agent, status: 'running' });
    let o: AgentOutcome;
    try {
      o = await runAgent(deps, t, plan.cities, usage, seenRefs);
    } catch (e) {
      o = { ...t, status: 'failed', result: { findings: [], dataGaps: [] }, toolCalls: [], removedRefs: [], error: e instanceof Error ? e.message : String(e) };
    }
    deps.emit?.({ type: 'agent', taskId: t.taskId, agent: t.agent, status: o.status, findings: o.result.findings.length, detail: o.error });
    return o;
  }));

  // 3. Comprobación de existencia en la BD de TODAS las referencias usadas
  const used = [...new Set(agents.flatMap((a) => a.result.findings.flatMap((f) => f.refs)))];
  const existing = used.length ? await deps.resolveRefs(used) : new Map<string, { label: string }>();
  const verified = new Set(used.filter((r) => existing.has(r)));
  for (const a of agents) {
    const { result, removedRefs } = sanitizeFindings(a.result, verified);
    if (removedRefs.length) { a.removedRefs.push(...removedRefs); if (a.status === 'ok') a.status = 'partial'; }
    a.result = result;
  }
  await Promise.all(agents.map((a) => deps.recordAgent?.(a).catch(() => undefined)));

  if (agents.every((a) => a.status === 'failed')) {
    return done({ status: 'failed', plan, agents, answer: null, error: agents.map((a) => `${a.agent}: ${a.error ?? 'fallo'}`).join('; ') });
  }

  // 4. Síntesis en streaming
  const payload = {
    pregunta: input.question,
    hallazgos: agents.map((a) => ({ agente: AGENT_LABEL[a.agent], estado: a.status, hallazgos: a.result.findings, lagunas: a.result.dataGaps })),
    etiquetas: Object.fromEntries([...verified].map((r) => [r, existing.get(r)!.label])),
  };
  const history: AIMessage[] = [];
  for (const h of input.history.slice(-6)) {
    // El historial se pasa como texto plano (la API exige alternancia y empezar por usuario).
    if (h.role === 'user') history.push({ role: 'user', content: h.text });
    else history.push({ role: 'user', content: `(Respuesta anterior del asistente, como contexto)\n${h.text}` });
  }
  const synthRes = await deps.ai.complete({
    purpose: 'synthesis', system: SYNTHESIS_SYSTEM_PROMPT,
    messages: [...history, { role: 'user', content: JSON.stringify(payload) }],
    effort: 'medium', maxTokens: 16_000, onText: (d) => deps.emit?.({ type: 'text', delta: d }),
  });
  usage.push(usageOf(synthRes, 'synthesis'));
  if (synthRes.stopReason === 'refusal') return done({ status: 'failed', plan, agents, answer: null, error: 'El modelo rechazó redactar la respuesta' });

  const clean = sanitizeAnswer(synthRes.text, verified);
  const answer: AssistantAnswer = {
    text: clean.text,
    refs: clean.refs.map((r) => ({ ref: r, label: existing.get(r)!.label })),
    removedRefs: clean.removed,
    stopReason: synthRes.stopReason,
  };
  const partial = agents.some((a) => a.status !== 'ok') || synthRes.stopReason !== 'end_turn' || clean.removed.length > 0;
  return done({ status: partial ? 'partial' : 'succeeded', plan, agents, answer });
}
