import type { ToolDescriptor } from '@jarvis/shared';
import { ProviderError, type AIProvider, type ChatMessage, type ContentBlock, type TurnRequest, type TurnResult } from './provider';
import { LOCAL_MODELS } from './pricing';
import { fromApiToolName, toApiToolName } from './anthropic';

/**
 * IA local con Ollama (ollama.com): modelos libres que se ejecutan en tu propio equipo,
 * gratis, sin Internet y sin que los datos salgan del ordenador. API /api/chat con
 * herramientas. El nombre real del modelo (p. ej. «qwen3:8b») lo elige el usuario.
 */
type OllamaMsg = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_calls?: { function: { name: string; arguments: unknown } }[]; tool_name?: string };

export const DEFAULT_LOCAL_URL = 'http://127.0.0.1:11434';
/** Contexto amplio: el aviso del sistema y las herramientas de JARVIS no caben en los 2.048 por defecto. */
const NUM_CTX = 16384;

export function toOllamaTools(tools: ToolDescriptor[]) {
  return tools.map((t) => {
    const { $schema, ...schema } = t.parameters as { $schema?: string } & Record<string, unknown>;
    void $schema;
    return { type: 'function', function: { name: toApiToolName(t.name), description: `${t.description} Devuelve: ${t.returns}`, parameters: { type: 'object', ...schema } } };
  });
}

export function toOllamaMessages(system: string, messages: ChatMessage[]): OllamaMsg[] {
  const out: OllamaMsg[] = [{ role: 'system', content: system }];
  const names = new Map<string, string>();
  for (const m of messages) {
    const text = m.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('\n');
    if (m.role === 'assistant') {
      const calls = m.content.filter((b) => b.type === 'tool_use') as Extract<ContentBlock, { type: 'tool_use' }>[];
      for (const c of calls) names.set(c.id, c.name);
      out.push({ role: 'assistant', content: text, ...(calls.length ? { tool_calls: calls.map((c) => ({ function: { name: toApiToolName(c.name), arguments: c.input ?? {} } })) } : {}) });
      continue;
    }
    for (const b of m.content) {
      if (b.type === 'tool_result') out.push({ role: 'tool', content: b.isError ? `ERROR: ${b.content}` : b.content, tool_name: toApiToolName(names.get(b.toolUseId) ?? '') });
    }
    if (text) out.push({ role: 'user', content: text });
  }
  return out;
}

/** Quita el razonamiento visible que algunos modelos locales escriben entre <think>…</think>. */
export const stripThinking = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

export class OllamaProvider implements AIProvider {
  readonly id = 'ollama';
  readonly displayName = 'IA local (Ollama)';
  readonly models = LOCAL_MODELS;
  private seq = 0;

  constructor(private localModel: string, private baseUrl = DEFAULT_LOCAL_URL, private fetchImpl: typeof fetch = (...a) => fetch(...a)) {}

  private async post(path: string, body: unknown, signal?: AbortSignal) {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new ProviderError('Ollama no está abierto en este equipo (instálalo y ábrelo: ollama.com).', 'network', { cause: err });
    }
    const text = await res.text();
    if (res.status === 404 && /not found|pull/i.test(text)) throw new ProviderError(`El modelo local «${this.localModel}» no está descargado. En una terminal: ollama pull ${this.localModel}`, 'bad_request');
    if (!res.ok) throw new ProviderError(`Ollama respondió ${res.status}: ${text.slice(0, 200)}`, res.status >= 500 ? 'overloaded' : 'bad_request');
    return JSON.parse(text) as Record<string, unknown>;
  }

  async runTurn(req: TurnRequest): Promise<TurnResult> {
    const r = await this.post('/api/chat', {
      model: this.localModel,
      messages: toOllamaMessages(req.system, req.messages),
      ...(req.tools.length ? { tools: toOllamaTools(req.tools) } : {}),
      stream: false,
      options: { num_ctx: NUM_CTX },
    }, req.signal) as { message?: OllamaMsg; done_reason?: string; prompt_eval_count?: number; eval_count?: number };
    const msg = r.message ?? { role: 'assistant', content: '' };
    const blocks: ContentBlock[] = [];
    const text = stripThinking(msg.content ?? '');
    if (text) {
      blocks.push({ type: 'text', text });
      req.onText?.(text);
    }
    for (const c of msg.tool_calls ?? []) {
      let input: unknown = c.function.arguments ?? {};
      if (typeof input === 'string') { try { input = JSON.parse(input); } catch { input = { __invalid_json: input }; } }
      blocks.push({ type: 'tool_use', id: `local_${Date.now().toString(36)}_${++this.seq}`, name: fromApiToolName(c.function.name), input });
    }
    const hasTools = blocks.some((b) => b.type === 'tool_use');
    return {
      message: { role: 'assistant', content: blocks },
      stopReason: hasTools ? 'tool_use' : r.done_reason === 'length' ? 'max_tokens' : 'end_turn',
      usage: { inputTokens: r.prompt_eval_count ?? 0, outputTokens: r.eval_count ?? 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      servedModel: 'local',
    };
  }

  /** Lista de modelos descargados en Ollama. */
  async installed(): Promise<{ name: string; sizeGb: number }[]> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl.replace(/\/+$/, '')}/api/tags`);
    } catch (err) {
      throw new ProviderError('Ollama no está abierto en este equipo (instálalo y ábrelo: ollama.com).', 'network', { cause: err });
    }
    if (!res.ok) throw new ProviderError(`Ollama respondió ${res.status}`, 'other');
    const j = (await res.json()) as { models?: { name: string; size?: number }[] };
    return (j.models ?? []).map((m) => ({ name: m.name, sizeGb: Math.round(((m.size ?? 0) / 1e9) * 10) / 10 }));
  }

  async healthCheck(): Promise<{ ok: boolean; detail: string }> {
    try {
      const list = await this.installed();
      if (!this.localModel) return { ok: false, detail: 'Elige qué modelo local usar.' };
      const found = list.some((m) => m.name === this.localModel || m.name === `${this.localModel}:latest`);
      return found ? { ok: true, detail: `IA local lista: ${this.localModel}` } : { ok: false, detail: `El modelo «${this.localModel}» no está descargado. En una terminal: ollama pull ${this.localModel}` };
    } catch (err) {
      return { ok: false, detail: (err as Error).message };
    }
  }
}
