import type { Principal } from '@jarvis/shared';
import { createJarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import type { AIProvider, TurnRequest, TurnResult } from '../src/ai/provider';
import { ANTHROPIC_MODELS } from '../src/ai/pricing';
import { tmpDir } from './helpers';

export const USER: Principal = { kind: 'user', id: 'owner' };
export const agent = (id: string): Principal => ({ kind: 'agent', id });
export const PIN = '4827';
type Reply = Partial<TurnResult>;

/** Proveedor de pruebas que responde según la petición (sirve para agentes en paralelo). */
export class FnProvider implements AIProvider {
  readonly displayName = 'Test';
  calls: TurnRequest[] = [];
  constructor(private fn: (req: TurnRequest) => Reply | Promise<Reply>, readonly id = 'test', readonly models: AIProvider['models'] = ANTHROPIC_MODELS) {}
  async runTurn(req: TurnRequest): Promise<TurnResult> {
    this.calls.push({ ...req, messages: structuredClone(req.messages) });
    const r = await this.fn(req);
    return { message: r.message ?? { role: 'assistant', content: [] }, stopReason: r.stopReason ?? 'end_turn', usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, servedModel: req.model };
  }
  async healthCheck() { return { ok: true, detail: 'ok' }; }
}

/** JARVIS de pruebas; con `active`, Jarvis Home activado con PIN. */
export async function jarvis(fn: (req: TurnRequest) => Reply | Promise<Reply> = () => ({}), o: { active?: boolean; fetch?: typeof fetch; dbFile?: string } = {}) {
  const provider = new FnProvider(fn);
  const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: o.dbFile ?? ':memory:', providerFactory: () => provider, embedder: null, fetch: o.fetch });
  await j.start();
  j.ai.setApiKey(USER, 'sk-ant-api03-PRUEBA-0000000000000000');
  j.tasks.retryMs = 1;
  if (o.active !== false && !j.home.pinSet()) {
    j.home.setPin(USER, PIN);
    j.home.configure(USER, { active: true });
  }
  const call = async (p: Principal, tool: string, args: unknown = {}) => {
    const r = await j.tools.invoke(p, tool, args);
    if (r.status !== 'ok') throw new Error(`${tool}: ${JSON.stringify(r)}`);
    return r.output as never;
  };
  return { j, provider, call };
}
