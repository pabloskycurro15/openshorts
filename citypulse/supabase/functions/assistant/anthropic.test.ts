// Prueba del proveedor Anthropic con un `fetch` simulado: forma de la petición (modelo,
// herramientas estrictas, salida estructurada, fallbacks, caché) y lectura de la respuesta,
// también en streaming. No usa red ni clave real.
import { describe, expect, it } from 'vitest';
import { TOOL_DEFINITIONS } from '../../../packages/domain/src/index.ts';
import { AnthropicProvider } from './anthropic.ts';

interface Captured { url: string; headers: Headers; body: Record<string, unknown> }

const message = {
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [
    { type: 'thinking', thinking: '', signature: 'sig' },
    { type: 'tool_use', id: 'toolu_1', name: 'list_cities', input: {} },
  ],
  stop_reason: 'tool_use', stop_sequence: null, stop_details: null,
  usage: { input_tokens: 120, output_tokens: 30, cache_read_input_tokens: 100, cache_creation_input_tokens: 0 },
};

function fakeFetch(captured: Captured[], response: () => Response): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    captured.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    return response();
  }) as typeof fetch;
}

function sse(events: Record<string, unknown>[]): Response {
  const body = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

describe('AnthropicProvider', () => {
  it('envía herramientas estrictas, salida estructurada, fallbacks y caché; devuelve el contenido sin tocar', async () => {
    const captured: Captured[] = [];
    const p = new AnthropicProvider('sk-test', 'claude-opus-5-5', {
      maxRetries: 0, fetch: fakeFetch(captured, () => new Response(JSON.stringify(message), { status: 200, headers: { 'content-type': 'application/json' } })),
    });
    const r = await p.complete({
      purpose: 'agent', system: 'SYS', effort: 'low', maxTokens: 1000,
      messages: [{ role: 'user', content: 'hola' }, { role: 'assistant', raw: [{ type: 'text', text: 'x' }] }, { role: 'user', toolResults: [{ toolUseId: 't', content: '{}', isError: false }] }],
      tools: [TOOL_DEFINITIONS.list_cities], jsonSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    });
    const req = captured[0]!;
    expect(req.url).toContain('/v1/messages');
    expect(req.headers.get('x-api-key') ?? req.headers.get('authorization')).toMatch(/^(Bearer )?sk-test$/);
    expect(req.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(req.body.model).toBe('claude-opus-5-5');
    expect(req.body.fallbacks).toBe('default');
    expect(req.body.thinking).toEqual({ type: 'adaptive' });
    expect(req.body.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema: { type: 'object', properties: {}, required: [], additionalProperties: false } } });
    expect((req.body.tools as { strict: boolean; name: string }[])[0]).toMatchObject({ name: 'list_cities', strict: true });
    expect((req.body.system as { cache_control: unknown }[])[0]!.cache_control).toEqual({ type: 'ephemeral' });
    expect((req.body.messages as { role: string; content: unknown }[])[2]!.content).toEqual([{ type: 'tool_result', tool_use_id: 't', content: '{}', is_error: false }]);
    expect(req.body).not.toHaveProperty('temperature');

    expect(r.stopReason).toBe('tool_use');
    expect(r.toolCalls).toEqual([{ id: 'toolu_1', name: 'list_cities', input: {} }]);
    expect(r.raw).toEqual(message.content); // el bloque de razonamiento se conserva para el siguiente turno
    expect(r.usage).toEqual({ inputTokens: 120, outputTokens: 30, cacheReadTokens: 100, cacheWriteTokens: 0 });
  });

  it('en streaming entrega el texto por partes y el mensaje final', async () => {
    const captured: Captured[] = [];
    const final = { ...message, content: [], stop_reason: null, usage: { input_tokens: 50, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
    const p = new AnthropicProvider('sk-test', 'claude-opus-5-5', {
      maxRetries: 0,
      fetch: fakeFetch(captured, () => sse([
        { type: 'message_start', message: final },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hola ' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '[src:ine.padron]' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 7 } },
        { type: 'message_stop' },
      ])),
    });
    const parts: string[] = [];
    const r = await p.complete({ purpose: 'synthesis', system: 'S', effort: 'medium', maxTokens: 2000, messages: [{ role: 'user', content: 'q' }], onText: (d) => parts.push(d) });
    expect(captured[0]!.body.stream).toBe(true);
    expect(captured[0]!.body).not.toHaveProperty('tools');
    expect(parts).toEqual(['Hola ', '[src:ine.padron]']);
    expect(r.text).toBe('Hola [src:ine.padron]');
    expect(r.stopReason).toBe('end_turn');
    expect(r.usage.outputTokens).toBe(7);
  });

  it('propaga los errores tipados de la API', async () => {
    const p = new AnthropicProvider('sk-bad', 'claude-opus-5-5', {
      maxRetries: 0,
      fetch: fakeFetch([], () => new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } })),
    });
    await expect(p.complete({ purpose: 'orchestrator', system: 'S', effort: 'low', maxTokens: 100, messages: [{ role: 'user', content: 'q' }] })).rejects.toMatchObject({ status: 401 });
  });
});
