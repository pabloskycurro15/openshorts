import { describe, expect, it } from 'vitest';
import { chainForRole, routePlan, type RouteCandidate } from '../src/ai/router';
import { DEFAULT_AI_SETTINGS } from '../src/ai/budget';
import { ALL_MODELS, GOOGLE_MODELS, modelCatalog } from '../src/ai/pricing';
import { DedupGuard } from '../src/kernel/dedup';
import { createJarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { tmpDir } from './helpers';

const all = new Set(['anthropic', 'openai', 'google']);
const free = GOOGLE_MODELS.map((m) => m.id);
const lookup = (id: string): RouteCandidate | null => {
  const m = ALL_MODELS.find((x) => x.id === id);
  return m ? { provider: m.provider, model: m.id } : null;
};
const price = (c: RouteCandidate) => ALL_MODELS.find((m) => m.id === c.model && m.provider === c.provider)?.price ?? null;
const ctx = (configured = all, settings = DEFAULT_AI_SETTINGS) => ({ settings, configured, freeModels: free, coolingDown: () => false, lookup });
const AGENTS = ['investigador', 'analista', 'programador', 'documental', 'automatizacion', 'citypulse', 'pf_business', 'boveda', 'orbita'];
const plan = (msg: string, configured = all) => routePlan(msg, { ...ctx(configured), enabledAgents: AGENTS, price });

describe('Router 2.0: papeles de los modelos', () => {
  it('Opus planifica, GPT analiza, Haiku clasifica, Flash-Lite procesa rápido', () => {
    expect(chainForRole('planner', ctx())[0]!.model).toBe('claude-opus-5-5');
    expect(chainForRole('analyst', ctx())[0]!.model).toBe('gpt-6.1-terra');
    expect(chainForRole('classifier', ctx())[0]!.model).toBe('claude-haiku-5-5');
    expect(chainForRole('fast', ctx())[0]!.model).toBe('gemini-3.5-flash-lite');
  });

  it('si falta el proveedor del papel, usa el respaldo de su nivel', () => {
    const onlyGoogle = chainForRole('analyst', ctx(new Set(['google'])));
    expect(onlyGoogle.length).toBeGreaterThan(0);
    expect(onlyGoogle.every((c) => c.provider === 'google')).toBe(true);
  });

  it('el usuario puede cambiar el modelo de un papel', () => {
    const settings = { ...DEFAULT_AI_SETTINGS, roles: { ...DEFAULT_AI_SETTINGS.roles, analyst: 'claude-sonnet-5-5' } };
    expect(chainForRole('analyst', ctx(all, settings))[0]!.model).toBe('claude-sonnet-5-5');
  });

  it('no repite modelos en la cadena', () => {
    const chain = chainForRole('planner', ctx()).map((c) => `${c.provider}/${c.model}`);
    expect(new Set(chain).size).toBe(chain.length);
  });
});

describe('Router 2.0: plan de ruta', () => {
  it('investigación urbana → agente CityPulse', () => {
    const p = plan('Investiga oportunidades de negocio en Nerja');
    expect(p.agent).toBe('citypulse');
    expect(p.tools).toContain('citypulse.*');
  });

  it('tarea combinada → varios agentes, Opus planifica y hay supervisión', () => {
    const p = plan('Investiga oportunidades en Torrox, analiza los resultados y luego organiza los clientes de PF Business');
    expect(p.team.length).toBeGreaterThan(1);
    expect(p.role).toBe('planner');
    expect(p.chain[0]!.model).toBe('claude-opus-5-5');
    expect(p.supervision).toBe(true);
  });

  it('análisis → GPT como modelo principal', () => {
    const p = plan('Analiza la viabilidad de una segunda línea de servicios');
    expect(p.role).toBe('analyst');
    expect(p.chain[0]!.model).toBe('gpt-6.1-terra');
  });

  it('saludo → modelo rápido y gratis, sin agente ni supervisión, coste 0', () => {
    const p = plan('Hola JARVIS');
    expect(p.agent).toBeNull();
    expect(p.supervision).toBe(false);
    expect(p.estimatedCostUsd).toBe(0);
  });

  it('prioridad y coste estimado', () => {
    expect(plan('Recuérdame urgente llamar al gestor').priority).toBe('high');
    expect(plan('cuando puedas, resume esto').priority).toBe('low');
    expect(plan('Planifica la estrategia del trimestre paso a paso').estimatedCostUsd).toBeGreaterThan(0);
  });

  it('no sugiere agentes desactivados', () => {
    const p = routePlan('Investiga oportunidades en Nerja', { ...ctx(), enabledAgents: ['analista'], price });
    expect(p.agent).not.toBe('citypulse');
  });

  it('lo sensible nunca va a Gemini gratis', () => {
    const p = plan('Analiza mi cuenta bancaria y mi nómina');
    expect(p.sensitive).toBe(true);
    expect(p.chain.some((c) => c.provider === 'google')).toBe(false);
  });
});

describe('Router 2.0: catálogo editable', () => {
  it('añadir y retirar modelos', () => {
    const cat = modelCatalog({ customModels: [{ id: 'claude-sonnet-6', provider: 'anthropic', label: 'Sonnet 6', input: 2, output: 10 }], disabledModels: ['gpt-6.1-terra'] });
    expect(cat.some((m) => m.id === 'claude-sonnet-6' && m.custom)).toBe(true);
    expect(cat.some((m) => m.id === 'gpt-6.1-terra')).toBe(false);
  });

  it('un modelo retirado no se usa aunque haya clave', async () => {
    const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:' });
    j.ai.setApiKey({ kind: 'user', id: 'owner' }, 'sk-test-0123456789abcdefghijk', 'openai');
    expect(j.ai.planRole('analyst').candidates[0]?.model.id).toBe('gpt-6.1-terra');
    j.ai.budget.updateSettings({ disabledModels: ['gpt-6.1-terra'] });
    expect(j.ai.planRole('analyst').candidates.some((c) => c.model.id === 'gpt-6.1-terra')).toBe(false);
    expect(j.ai.status().models.some((m) => m.id === 'gpt-6.1-terra')).toBe(false);
    await j.stop().catch(() => undefined);
  });
});

describe('Protección contra duplicados', () => {
  it('comparte la ejecución en curso y reutiliza el resultado reciente', async () => {
    const g = new DedupGuard<number>(60_000);
    let calls = 0;
    const k = DedupGuard.key('auto', 'Investiga  oportunidades');
    const slow = () => new Promise<number>((r) => setTimeout(() => r(++calls), 20));
    const [a, b] = await Promise.all([g.run(k, slow), g.run(k, slow)]);
    expect(calls).toBe(1);
    expect(b.reused || a.reused).toBe(true);
    expect((await g.run(DedupGuard.key('auto', 'investiga oportunidades'), slow)).reused).toBe(true);
    expect(calls).toBe(1);
  });

  it('caduca tras el tiempo indicado y no comparte errores', async () => {
    const g = new DedupGuard<number>(1);
    await g.run('k', async () => 1);
    await new Promise((r) => setTimeout(r, 5));
    expect((await g.run('k', async () => 2)).value).toBe(2);
    await expect(g.run('e', async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(g.has('e')).toBe(false);
  });
});
