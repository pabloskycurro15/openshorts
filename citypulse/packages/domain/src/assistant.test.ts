import { describe, expect, it } from 'vitest';
import {
  AGENT_TOOLS, NOT_VERIFIED, TOOL_DEFINITIONS, TOOL_INPUTS, TOOL_NAMES, argsHash, collectRefs, extractRefs, normalizePlan,
  parseRef, runAssistant, sanitizeAnswer, sanitizeFindings,
  type AIProvider, type AIRequest, type AIResponse, type AssistantEvent, type ToolName,
} from './assistant.ts';
import { AgentId } from './agents.ts';

const OBS = 'obs:11111111-1111-4111-8111-111111111111';
const EST = 'est:22222222-2222-4222-8222-222222222222';
const FAKE = 'obs:99999999-9999-4999-8999-999999999999'; // con formato válido pero inexistente
const SRC = 'src:ine.padron';

describe('referencias', () => {
  it('parsea y extrae citas', () => {
    expect(parseRef(OBS)).toEqual({ kind: 'obs', id: OBS.slice(4) });
    expect(parseRef('obs:123')).toBeNull();
    expect(parseRef('xyz:11111111-1111-4111-8111-111111111111')).toBeNull();
    expect(extractRefs(`Hay 10 [${OBS}] y [${EST}, ${SRC}] y otra vez [${OBS}]`)).toEqual([OBS, EST, SRC]);
  });

  it('recoge referencias anidadas en resultados de herramientas', () => {
    expect([...collectRefs({ rows: [{ ref: OBS, x: 1 }, { ref: 'no' }], source: { ref: SRC } })].sort()).toEqual([OBS, SRC].sort());
  });

  it('sanea la respuesta: deja sólo citas permitidas y marca las demás', () => {
    const allowed = new Set([OBS, SRC]);
    const r = sanitizeAnswer(`A [${OBS}]. B [${FAKE}]. C [${EST}, ${SRC}]. D [obs:123]. E [est: inventado]`, allowed);
    expect(r.refs).toEqual([OBS, SRC]);
    expect(r.removed).toEqual(expect.arrayContaining([FAKE, EST, '[obs:123]', '[est: inventado]']));
    expect(r.text).toContain(`[${OBS}]`);
    expect(r.text).toContain(`[${SRC}]`);
    expect(r.text).not.toContain(FAKE);
    expect(r.text).not.toContain(EST);
    expect(r.text.split(NOT_VERIFIED).length - 1).toBe(3);
    for (const ref of extractRefs(r.text)) expect(allowed.has(ref)).toBe(true);
  });

  it('descarta hechos sin referencias verificables y conserva estimaciones e hipótesis', () => {
    const { result, removedRefs, droppedFacts } = sanitizeFindings({
      findings: [
        { text: 'Hecho bueno', nature: 'fact', refs: [OBS, FAKE] },
        { text: 'Hecho inventado', nature: 'fact', refs: [FAKE] },
        { text: 'Hipótesis', nature: 'hypothesis', refs: [] },
      ],
      dataGaps: [],
    }, new Set([OBS]));
    expect(result.findings.map((f) => f.text)).toEqual(['Hecho bueno', 'Hipótesis']);
    expect(result.findings[0]!.refs).toEqual([OBS]);
    expect(removedRefs).toEqual([FAKE]);
    expect(droppedFacts).toBe(1);
    expect(result.dataGaps[0]).toContain('Hecho inventado');
  });
});

describe('herramientas y plan', () => {
  it('cada agente tiene herramientas definidas y con esquema estricto', () => {
    for (const a of AgentId.options) {
      expect(AGENT_TOOLS[a].length).toBeGreaterThan(0);
      for (const t of AGENT_TOOLS[a]) expect(TOOL_NAMES).toContain(t);
    }
    for (const t of TOOL_NAMES) {
      const def = TOOL_DEFINITIONS[t];
      expect(def.name).toBe(t);
      expect(def.input_schema.additionalProperties).toBe(false);
      expect([...def.input_schema.required].sort()).toEqual(Object.keys(def.input_schema.properties).sort());
    }
  });

  it('valida los argumentos de las herramientas', () => {
    expect(TOOL_INPUTS.search_establishments.safeParse({ city: 'nerja', sector: 'health', query: null, limit: 10 }).success).toBe(true);
    expect(TOOL_INPUTS.search_establishments.safeParse({ city: 'nerja', sector: 'casino', query: null, limit: 10 }).success).toBe(false);
    expect(TOOL_INPUTS.indicator_series.safeParse({ city: "nerja'; drop", code: 'x', limit: 5 }).success).toBe(false);
    expect(TOOL_INPUTS.indicator_series.safeParse({ city: 'nerja', code: 'population.total', limit: 500 }).success).toBe(false);
  });

  it('normaliza el plan: sin agentes repetidos ni municipios desconocidos', () => {
    const p = normalizePlan({ tasks: [{ agent: 'trend_analyst', question: 'a' }, { agent: 'trend_analyst', question: 'b' }], cities: ['nerja', 'marbella', 'nerja'] }, new Set(['nerja', 'torrox']));
    expect(p.tasks).toHaveLength(1);
    expect(p.cities).toEqual(['nerja']);
  });

  it('el hash de argumentos es estable', () => {
    expect(argsHash({ city: 'nerja' })).toBe(argsHash({ city: 'nerja' }));
    expect(argsHash({ city: 'nerja' })).not.toBe(argsHash({ city: 'torrox' }));
  });
});

// ---------------------------------------------------------------------------
// Orquestación con un proveedor simulado (sin red ni clave)
// ---------------------------------------------------------------------------

const usage = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0 };
const reply = (p: Partial<AIResponse>): AIResponse => ({ raw: [], text: '', toolCalls: [], stopReason: 'end_turn', usage, model: 'test-model', ...p });

function scriptedProvider(script: (req: AIRequest, n: number) => AIResponse): AIProvider & { requests: AIRequest[] } {
  const requests: AIRequest[] = [];
  return {
    model: 'test-model',
    requests,
    async complete(req) { requests.push(req); const r = script(req, requests.length); if (req.onText && r.text) for (const ch of r.text.match(/.{1,20}/g) ?? []) req.onText(ch); return r; },
  };
}

describe('runAssistant', () => {
  const cities = [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }];
  let ids = 0;
  const newId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
  // La BD sólo conoce OBS y SRC.
  const resolveRefs = async (refs: string[]) => new Map<string, { label: string }>(refs.filter((r) => r === OBS || r === SRC).map((r) => [r, { label: `etiqueta ${r}` }]));

  it('cada referencia de la respuesta final existe en la BD; las inventadas se eliminan', async () => {
    const toolsCalled: ToolName[] = [];
    const ai = scriptedProvider((req) => {
      if (req.purpose === 'orchestrator') return reply({ text: JSON.stringify({ tasks: [{ agent: 'business_intelligence', question: 'Población de Nerja' }], cities: ['nerja'] }) });
      if (req.purpose === 'agent') {
        const hadTool = req.messages.some((m) => 'toolResults' in m);
        if (!hadTool) return reply({ stopReason: 'tool_use', toolCalls: [{ id: 't1', name: 'latest_indicators', input: { city: 'nerja', topic: 'population' } }] });
        return reply({ text: JSON.stringify({
          findings: [
            { text: 'Nerja tiene 21.000 habitantes', nature: 'fact', refs: [OBS, SRC] },
            // Referencia con formato válido que la herramienta devolvió pero que NO existe en la BD:
            { text: 'Dato fantasma', nature: 'fact', refs: [FAKE] },
            // Referencia que nunca devolvió la herramienta:
            { text: 'Establecimiento inventado', nature: 'fact', refs: [EST] },
          ],
          dataGaps: [],
        }) });
      }
      return reply({ text: `## Población\nNerja: 21.000 hab. [${OBS}, ${SRC}]. Otro [${FAKE}] y [${EST}] y [obs:mal].` });
    });
    const events: AssistantEvent[] = [];
    const recorded: string[] = [];
    const out = await runAssistant(
      { question: '¿Cuánta población tiene Nerja?', cities, history: [] },
      {
        ai, newId, resolveRefs, emit: (e) => events.push(e),
        tools: async (name) => { toolsCalled.push(name); return { rows: [{ ref: OBS }, { ref: FAKE }], source: { ref: SRC } }; },
        recordAgent: async (o) => { recorded.push(o.taskId); },
      },
    );

    expect(toolsCalled).toEqual(['latest_indicators']);
    expect(out.answer).not.toBeNull();
    // Prueba central de la fase: toda referencia que queda en la respuesta existe en la BD.
    const known = await resolveRefs(extractRefs(out.answer!.text));
    for (const ref of extractRefs(out.answer!.text)) expect(known.has(ref)).toBe(true);
    for (const { ref } of out.answer!.refs) expect(known.has(ref)).toBe(true);
    expect(out.answer!.removedRefs).toEqual(expect.arrayContaining([FAKE, EST]));
    // Los hallazgos guardados también sólo citan registros existentes.
    for (const a of out.agents) for (const f of a.result.findings) for (const r of f.refs) expect(known.has(r) || (await resolveRefs([r])).has(r)).toBe(true);
    expect(out.agents[0]!.result.findings).toHaveLength(1);
    expect(out.status).toBe('partial');
    expect(recorded).toHaveLength(1);
    // Uso registrado: 1 plan + 2 pasos del agente + 1 síntesis.
    expect(out.usage.calls.map((c) => c.purpose)).toEqual(['orchestrator', 'agent', 'agent', 'synthesis']);
    expect(out.usage.totals.inputTokens).toBe(400);
    // Streaming: el texto llega por eventos.
    expect(events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta).join('')).toContain('## Población');
    expect(events.some((e) => e.type === 'plan')).toBe(true);
  });

  it('rechaza herramientas fuera del ámbito del agente y argumentos no válidos', async () => {
    const results: string[] = [];
    const ai = scriptedProvider((req) => {
      if (req.purpose === 'orchestrator') return reply({ text: JSON.stringify({ tasks: [{ agent: 'competitor_analyst', question: 'x' }], cities: ['nerja'] }) });
      if (req.purpose === 'agent') {
        const tr = req.messages.find((m) => 'toolResults' in m);
        if (!tr) return reply({ stopReason: 'tool_use', toolCalls: [
          { id: 'a', name: 'indicator_series', input: { city: 'nerja', code: 'population.total', limit: 5 } },
          { id: 'b', name: 'search_establishments', input: { city: 'nerja', sector: 'casino', query: null, limit: 5 } },
        ] });
        if ('toolResults' in tr) for (const r of tr.toolResults) results.push(`${r.isError}:${r.content.slice(0, 30)}`);
        return reply({ text: JSON.stringify({ findings: [{ text: 'Sin datos', nature: 'hypothesis', refs: [] }], dataGaps: ['x'] }) });
      }
      return reply({ text: 'Respuesta sin citas.' });
    });
    const out = await runAssistant({ question: 'q', cities, history: [] }, { ai, newId, resolveRefs, tools: async () => { throw new Error('no debería llamarse'); } });
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.startsWith('true:'))).toBe(true);
    expect(out.status).toBe('succeeded');
  });

  it('un rechazo del modelo o un plan inválido termina en fallo controlado', async () => {
    const refusal = scriptedProvider(() => reply({ stopReason: 'refusal' }));
    expect((await runAssistant({ question: 'q', cities, history: [] }, { ai: refusal, newId, resolveRefs, tools: async () => ({}) })).status).toBe('failed');
    const badPlan = scriptedProvider(() => reply({ text: '{"tasks":[]}' }));
    const out = await runAssistant({ question: 'q', cities, history: [] }, { ai: badPlan, newId, resolveRefs, tools: async () => ({}) });
    expect(out.status).toBe('failed');
    expect(out.error).toContain('Plan');
  });

  it('si todos los agentes fallan no se redacta respuesta', async () => {
    const ai = scriptedProvider((req) => {
      if (req.purpose === 'orchestrator') return reply({ text: JSON.stringify({ tasks: [{ agent: 'trend_analyst', question: 'x' }], cities: [] }) });
      return reply({ text: 'no es json' });
    });
    const out = await runAssistant({ question: 'q', cities, history: [] }, { ai, newId, resolveRefs, tools: async () => ({}) });
    expect(out.status).toBe('failed');
    expect(out.answer).toBeNull();
    expect(ai.requests.some((r) => r.purpose === 'synthesis')).toBe(false);
  });

  it('limita los pasos del agente y en el último no ofrece herramientas', async () => {
    const ai = scriptedProvider((req) => {
      if (req.purpose === 'orchestrator') return reply({ text: JSON.stringify({ tasks: [{ agent: 'trend_analyst', question: 'x' }], cities: ['nerja'] }) });
      if (req.purpose === 'agent') {
        if (req.tools) return reply({ stopReason: 'tool_use', toolCalls: [{ id: `t${Math.random()}`, name: 'list_cities', input: {} }] });
        return reply({ text: JSON.stringify({ findings: [], dataGaps: ['sin datos'] }) });
      }
      return reply({ text: 'ok' });
    });
    await runAssistant({ question: 'q', cities, history: [] }, { ai, newId, resolveRefs, tools: async () => [] });
    const agentReqs = ai.requests.filter((r) => r.purpose === 'agent');
    expect(agentReqs).toHaveLength(6);
    expect(agentReqs.at(-1)!.tools).toBeUndefined();
  });
});
