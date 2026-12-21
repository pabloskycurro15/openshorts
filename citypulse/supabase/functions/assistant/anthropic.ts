/**
 * Proveedor de IA de CITYPULSE sobre el SDK oficial de Anthropic (Messages API, beta para
 * `fallbacks`). Implementa la interfaz `AIProvider` del dominio; sin dependencias de Deno
 * para poder probarlo en Node con un `fetch` simulado.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaMessage, BetaMessageParam, BetaToolUnion } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { AIMessage, AIProvider, AIRequest, AIResponse, AIStopReason } from '../../../packages/domain/src/index.ts';

function toParam(m: AIMessage): BetaMessageParam {
  if (m.role === 'assistant') return { role: 'assistant', content: m.raw as BetaContentBlockParam[] };
  if ('toolResults' in m) {
    return { role: 'user', content: m.toolResults.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.toolUseId, content: r.content, is_error: r.isError })) };
  }
  return { role: 'user', content: m.content };
}

function stopReason(r: BetaMessage['stop_reason']): AIStopReason {
  return r === 'end_turn' || r === 'tool_use' || r === 'max_tokens' || r === 'refusal' || r === 'pause_turn' ? r : 'other';
}

export class AnthropicProvider implements AIProvider {
  readonly model: string;
  private readonly client: Anthropic;
  constructor(apiKey: string, modelId: string, options: { fetch?: typeof fetch; maxRetries?: number } = {}) {
    this.model = modelId;
    // Reintentos del SDK (429/5xx) y tiempo máximo por petición acorde al límite de la función.
    this.client = new Anthropic({ apiKey, maxRetries: options.maxRetries ?? 2, timeout: 120_000, ...(options.fetch ? { fetch: options.fetch } : {}) });
  }

  async complete(req: AIRequest): Promise<AIResponse> {
    const tools: BetaToolUnion[] | undefined = req.tools?.map((t) => ({ ...t, strict: true }));
    const params = {
      model: this.model,
      max_tokens: req.maxTokens,
      // Sistema estable + herramientas en orden fijo: prefijo cacheable.
      system: [{ type: 'text' as const, text: req.system, cache_control: { type: 'ephemeral' as const } }],
      messages: req.messages.map(toParam),
      ...(tools ? { tools } : {}),
      thinking: { type: 'adaptive' as const },
      output_config: { effort: req.effort, ...(req.jsonSchema ? { format: { type: 'json_schema' as const, schema: req.jsonSchema } } : {}) },
      // Si el modelo declina por política, la API reintenta con el modelo de respaldo por defecto.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default' as const,
    };
    let msg: BetaMessage;
    if (req.onText) {
      const stream = this.client.beta.messages.stream(params);
      stream.on('text', (d) => req.onText!(d));
      msg = await stream.finalMessage();
    } else {
      msg = await this.client.beta.messages.create(params);
    }
    const u = msg.usage;
    return {
      raw: msg.content,
      text: msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''),
      toolCalls: msg.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : [])),
      stopReason: stopReason(msg.stop_reason),
      usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0 },
      model: msg.model,
    };
  }
}
