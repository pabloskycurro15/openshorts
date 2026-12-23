import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { buildServer } from '../src/server/http';
import { route, M } from '../src/ai/router';
import { DEFAULT_AI_SETTINGS } from '../src/ai/budget';
import { stripThinking, toOllamaMessages } from '../src/ai/ollama';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const running: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of running.splice(0)) await c().catch(() => undefined); });

/** Ollama simulado por HTTP de verdad (misma API que el programa real). */
async function fakeOllama(script: ((body: Record<string, unknown>) => unknown)[]) {
  const seen: Record<string, unknown>[] = [];
  const srv = http.createServer((req, res) => {
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen3:8b', size: 5_200_000_000 }, { name: 'llama3.2:3b', size: 2_000_000_000 }] }));
      if (req.url === '/api/chat') {
        const body = JSON.parse(d) as Record<string, unknown>;
        seen.push(body);
        if (body.model !== 'qwen3:8b') { res.statusCode = 404; return res.end(JSON.stringify({ error: `model "${String(body.model)}" not found, try pulling it first` })); }
        const step = script.shift();
        return res.end(JSON.stringify(step ? step(body) : { message: { role: 'assistant', content: '(sin guion)' }, done_reason: 'stop' }));
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  running.push(() => new Promise((r) => srv.close(r)));
  return { url: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, seen };
}

async function setup() {
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:', embedder: null, connectors: [] });
  await j.start();
  running.push(() => j.stop());
  return j;
}

describe('IA local (Ollama)', () => {
  it('traducción de mensajes y limpieza del razonamiento visible', () => {
    const msgs = toOllamaMessages('Eres JARVIS', [
      { role: 'user', content: [{ type: 'text', text: '¿Qué hora es?' }] },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'system.datetime', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', toolUseId: 't1', content: '10:00' }] },
    ]);
    expect(msgs).toEqual([
      { role: 'system', content: 'Eres JARVIS' },
      { role: 'user', content: '¿Qué hora es?' },
      { role: 'assistant', content: '', tool_calls: [{ function: { name: 'system__datetime', arguments: {} } }] },
      { role: 'tool', content: '10:00', tool_name: 'system__datetime' },
    ]);
    expect(stripThinking('<think>a ver…</think>Son las diez.')).toBe('Son las diez.');
  });

  it('el repartidor: primera en lo sensible, primera si se prefiere, y si no último respaldo', () => {
    const s = { ...DEFAULT_AI_SETTINGS, localModel: 'qwen3:8b' };
    const opts = (o: object = {}) => ({ settings: { ...s, ...o }, configured: new Set(['google', 'anthropic', 'ollama']), freeModels: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'], coolingDown: () => false });
    expect(route('Hola', opts()).chain.at(-1)).toEqual(M.local);
    expect(route('Hola', opts({ preferLocal: true })).chain[0]).toEqual(M.local);
    const sens = route('Mi DNI es 12345678Z y mi tarjeta 4111 1111 1111 1111', opts());
    expect(sens.sensitive).toBe(true);
    expect(sens.chain[0]).toEqual(M.local);
    expect(sens.chain.some((c) => c.provider === 'google')).toBe(false);
    // Solo IA local: también sirve para lo sensible y lo complejo.
    const onlyLocal = { settings: s, configured: new Set(['ollama']), freeModels: [], coolingDown: () => false };
    expect(route('Planifica una estrategia de negocio paso a paso', onlyLocal).chain).toEqual([M.local]);
  });

  it('conversación con herramientas a través de JARVIS, coste 0, y lista de modelos descargados', async () => {
    const o = await fakeOllama([
      () => ({ message: { role: 'assistant', content: '<think>Necesito la hora.</think>', tool_calls: [{ function: { name: 'system__datetime', arguments: {} } }] }, done_reason: 'stop', prompt_eval_count: 900, eval_count: 20 }),
      (b) => ({ message: { role: 'assistant', content: `Son las ${String(((b.messages as { role: string; content: string }[]).find((m) => m.role === 'tool')?.content ?? '').length > 0 ? 'que marca tu reloj' : '?')}.` }, done_reason: 'stop', prompt_eval_count: 950, eval_count: 12 }),
    ]);
    const j = await setup();
    j.ai.budget.updateSettings({ localUrl: o.url, localModel: 'qwen3:8b' });
    j.permissions.grant(USER, { kind: 'agent', id: 'jarvis' }, 'system.time.read');
    const app = await buildServer(j, 'z'.repeat(43));
    running.push(() => app.close());
    const auth = { authorization: `Bearer ${'z'.repeat(43)}` };
    expect((await app.inject({ url: '/api/ai/local/models', headers: auth })).json()).toEqual({ models: [{ name: 'qwen3:8b', sizeGb: 5.2 }, { name: 'llama3.2:3b', sizeGb: 2 }] });
    expect((await app.inject({ method: 'POST', url: '/api/ai/test/ollama', headers: auth })).json()).toEqual({ ok: true, detail: 'IA local lista: qwen3:8b' });
    const status = (await app.inject({ url: '/api/ai/status', headers: auth })).json();
    expect(status.configured).toBe(true);
    expect(status.providers.at(-1)).toMatchObject({ id: 'ollama', configured: true, name: 'IA local (qwen3:8b)' });

    const events: { type: string; [k: string]: unknown }[] = [];
    await j.ai.engine.run({ message: '¿Qué hora es?' }, (e) => events.push(e as never));
    expect(events.find((e) => e.type === 'route')).toMatchObject({ provider: 'ollama', label: 'IA local (Ollama)' });
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({ tool: 'system.datetime', status: 'ok' });
    expect(events.filter((e) => e.type === 'text').map((e) => e.delta).join('')).toBe('Son las que marca tu reloj.');
    expect(events.filter((e) => e.type === 'usage').every((e) => e.costUsd === 0)).toBe(true);
    expect(o.seen[0]).toMatchObject({ model: 'qwen3:8b', stream: false, options: { num_ctx: 16384 } });
    expect((o.seen[0]!.tools as { function: { name: string } }[]).some((t) => t.function.name === 'system__datetime')).toBe(true);

    // Modelo sin descargar y Ollama cerrado: mensajes claros.
    j.ai.budget.updateSettings({ localModel: 'gemma3:12b' });
    expect((await app.inject({ method: 'POST', url: '/api/ai/test/ollama', headers: auth })).json()).toEqual({ ok: false, detail: 'El modelo «gemma3:12b» no está descargado. En una terminal: ollama pull gemma3:12b' });
    j.ai.budget.updateSettings({ localUrl: 'http://127.0.0.1:9' });
    expect((await app.inject({ method: 'POST', url: '/api/ai/test/ollama', headers: auth })).json()).toMatchObject({ ok: false, detail: expect.stringContaining('Ollama no está abierto') });
    expect((await app.inject({ method: 'PUT', url: '/api/ai/settings', headers: auth, payload: { localModel: 'qwen3:8b; rm -rf /' } })).statusCode).toBe(400);
  });
});
