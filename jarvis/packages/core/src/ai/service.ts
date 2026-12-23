import type { AiProviderStatus, AiStatus, Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { SecretVault } from '../security/vault';
import type { AuditLog } from '../security/audit';
import { Budget } from './budget';
import { ConversationStore } from './conversations';
import type { ChatEngine } from './engine';
import type { AIProvider, ModelInfo } from './provider';
import { AnthropicProvider } from './anthropic';
import { OpenAIProvider } from './openai';
import { GeminiProvider } from './gemini';
import { OllamaProvider } from './ollama';
import { GOOGLE_MODELS, modelCatalog } from './pricing';
import { chainForRole, chainForTier, route, routePlan, type ModelRole, type RouteCandidate, type RouteDecision, type RoutePlan, type Tier } from './router';

/** Proveedores con clave de API. */
export type KeyProviderId = 'anthropic' | 'openai' | 'google';
/** Todos, incluida la IA local (sin clave). */
export type ProviderId = KeyProviderId | 'ollama';
export type ProviderFactory = (apiKey: string) => AIProvider;

interface ProviderDef { name: string; secret: string; pattern: RegExp; hint: string; keyUrl: string; factory: ProviderFactory }

const DEFS: Record<KeyProviderId, Omit<ProviderDef, 'factory'> & { factory: ProviderFactory }> = {
  anthropic: { name: 'Anthropic (Claude)', secret: 'ai.anthropic.apiKey', pattern: /^sk-ant-[A-Za-z0-9_-]{20,}$/, hint: 'empieza por «sk-ant-»', keyUrl: 'https://platform.claude.com/settings/keys', factory: (k) => new AnthropicProvider(k) },
  openai: { name: 'OpenAI (GPT)', secret: 'ai.openai.apiKey', pattern: /^sk-[A-Za-z0-9_-]{20,}$/, hint: 'empieza por «sk-»', keyUrl: 'https://platform.openai.com/api-keys', factory: (k) => new OpenAIProvider(k) },
  google: { name: 'Google (Gemini, gratis)', secret: 'ai.google.apiKey', pattern: /^(AIza[A-Za-z0-9_-]{30,40}|AQ\.[A-Za-z0-9_.-]{30,200})$/, hint: 'empieza por «AIza…» o «AQ.…»', keyUrl: 'https://aistudio.google.com/apikey', factory: (k) => new GeminiProvider(k) },
};
export const ANTHROPIC_KEY_SECRET = DEFS.anthropic.secret;
const COOLDOWN_MS = 10 * 60_000;

export interface PlannedCandidate { provider: AIProvider; model: ModelInfo & { provider: string } }
export interface Plan { decision: RouteDecision | null; candidates: PlannedCandidate[]; auto: boolean }

interface PlanOpts { web?: boolean; action?: boolean; noFree?: boolean }

/** Punto de entrada de la IA: claves (cifradas), proveedores, repartidor, presupuesto y conversaciones. */
export class AIService {
  readonly budget: Budget;
  readonly store: ConversationStore;
  engine!: ChatEngine;
  private cache = new Map<ProviderId, { stamp: string; provider: AIProvider }>();
  /** Para pruebas: cómo hablar con Ollama. */
  localFetch: typeof fetch | undefined;
  private cooldown = new Map<string, number>();
  private factories: Record<KeyProviderId, ProviderFactory>;

  constructor(db: Database, private vault: SecretVault, private audit: AuditLog, factories: Partial<Record<KeyProviderId, ProviderFactory>> = {}) {
    this.budget = new Budget(db);
    this.store = new ConversationStore(db);
    this.factories = { anthropic: factories.anthropic ?? DEFS.anthropic.factory, openai: factories.openai ?? DEFS.openai.factory, google: factories.google ?? DEFS.google.factory };
  }

  getProvider(id: ProviderId = 'anthropic'): AIProvider | null {
    if (id === 'ollama') {
      const s = this.budget.getSettings();
      if (!s.localModel) return null;
      const stamp = `${s.localUrl}|${s.localModel}`;
      const c = this.cache.get(id);
      if (c?.stamp === stamp) return c.provider;
      const provider = new OllamaProvider(s.localModel, s.localUrl, this.localFetch);
      this.cache.set(id, { stamp, provider });
      return provider;
    }
    const stamp = this.vault.updatedAt(DEFS[id].secret);
    if (!stamp) return null;
    const c = this.cache.get(id);
    if (c?.stamp === stamp) return c.provider;
    const key = this.vault.get(DEFS[id].secret);
    if (!key) return null;
    const provider = this.factories[id](key);
    this.cache.set(id, { stamp, provider });
    return provider;
  }

  configured(): Set<string> {
    const set = new Set<string>((Object.keys(DEFS) as KeyProviderId[]).filter((id) => this.vault.has(DEFS[id].secret)));
    if (this.budget.getSettings().localModel) set.add('ollama');
    return set;
  }

  /** Modelos descargados en Ollama (para elegir en Configuración). */
  async localModels(url?: string): Promise<{ name: string; sizeGb: number }[]> {
    return new OllamaProvider('', url ?? this.budget.getSettings().localUrl, this.localFetch).installed();
  }

  /** Un modelo falló por cupo, saldo o caída: se aparta un rato y el repartidor usa el siguiente. */
  markUnavailable(c: RouteCandidate) {
    this.cooldown.set(`${c.provider}/${c.model}`, Date.now() + COOLDOWN_MS);
  }

  private cooling = (c: RouteCandidate) => (this.cooldown.get(`${c.provider}/${c.model}`) ?? 0) > Date.now();

  private catalog() {
    return modelCatalog(this.budget.getSettings());
  }

  private toPlanned = (c: RouteCandidate): PlannedCandidate | null => {
    const provider = this.getProvider(c.provider as ProviderId);
    const model = this.catalog().find((m) => m.id === c.model && m.provider === c.provider);
    return provider && model ? { provider, model } : null;
  };

  /** Modelos que se pueden elegir ahora (con los del usuario y sin los que haya desactivado). */
  catalogue() { return this.catalog(); }

  /** Un modelo concreto, sin repartidor ni respaldos: null si falta su clave. */
  pick(modelId: string): PlannedCandidate | null {
    const c = this.lookup(modelId);
    return c && this.configured().has(c.provider) ? this.toPlanned(c) : null;
  }

  /** Busca un modelo del catálogo por id (para los papeles). */
  private lookup = (id: string): RouteCandidate | null => {
    const m = this.catalog().find((x) => x.id === id);
    return m ? { provider: m.provider, model: m.id } : null;
  };

  private inCatalog = (c: RouteCandidate) => this.catalog().some((m) => m.id === c.model && m.provider === c.provider);

  private ctx() {
    return { settings: this.budget.getSettings(), configured: this.configured(), freeModels: GOOGLE_MODELS.map((m) => m.id), coolingDown: this.cooling, lookup: this.lookup };
  }

  /** Decide qué modelo(s) responderán a un mensaje. */
  plan(message: string, o: PlanOpts = {}): Plan {
    return this.private(this.basePlan(message), o);
  }

  private basePlan(message: string): Plan {
    const settings = this.budget.getSettings();
    if (settings.model !== 'auto') {
      const m = this.catalog().find((x) => x.id === settings.model);
      const p = m ? this.toPlanned({ provider: m.provider, model: m.id }) : null;
      return { decision: null, candidates: p ? [p] : [], auto: false };
    }
    const decision = route(message, this.ctx());
    decision.chain = decision.chain.filter(this.inCatalog);
    return { decision, candidates: decision.chain.map(this.toPlanned).filter((x): x is PlannedCandidate => !!x), auto: true };
  }

  /** Datos del hogar: nunca pasan por el nivel gratuito de Google; si hay IA local, va primero. */
  private private(plan: Plan, o: PlanOpts): Plan {
    if (!o.noFree) return plan;
    const c = plan.candidates.filter((x) => x.provider.id !== 'google');
    return { ...plan, candidates: [...c.filter((x) => x.provider.id === 'ollama'), ...c.filter((x) => x.provider.id !== 'ollama')] };
  }

  /** Plan para un agente: nivel conocido; respeta un modelo fijado por el usuario. */
  planTier(tier: Tier, o: PlanOpts = {}): Plan {
    const settings = this.budget.getSettings();
    if (settings.model !== 'auto') return this.private(this.plan(''), o);
    const chain = chainForTier(tier, { ...this.ctx(), ...o }).filter(this.inCatalog);
    const candidates = chain.map(this.toPlanned).filter((x): x is PlannedCandidate => !!x);
    return this.private({ decision: { tier, reason: 'asignado por el coordinador', sensitive: !!o.noFree, action: !!o.action, web: !!o.web, chain }, candidates, auto: true }, o);
  }

  /** Plan por papel (JARVIS 2.0): Opus planifica, GPT analiza, Haiku clasifica… con respaldo. */
  planRole(role: ModelRole, o: PlanOpts = {}): Plan {
    const settings = this.budget.getSettings();
    if (settings.model !== 'auto') return this.private(this.plan(''), o);
    const chain = chainForRole(role, { ...this.ctx(), ...o }).filter(this.inCatalog);
    const tier: Tier = role === 'fast' || role === 'classifier' ? 'simple' : 'complex';
    return this.private({ decision: { tier, reason: `papel: ${role}`, sensitive: !!o.noFree, action: !!o.action, web: false, chain }, candidates: chain.map(this.toPlanned).filter((x): x is PlannedCandidate => !!x), auto: true }, o);
  }

  /** Un modelo concreto elegido por el usuario (p. ej. para un agente) con la cadena de su nivel detrás como respaldo. */
  planModel(modelId: string, tier: Tier, o: PlanOpts = {}): Plan {
    const base = this.planTier(tier, o);
    const first = this.lookup(modelId);
    const p = first && this.configured().has(first.provider) && !this.cooling(first) ? this.toPlanned(first) : null;
    if (!p) return base;
    return this.private({ ...base, candidates: [p, ...base.candidates.filter((c) => !(c.model.id === p.model.id && c.model.provider === p.model.provider))] }, o);
  }

  /** Plan de ruta completo de una petición: modelo, agente, herramientas, coste, prioridad y supervisión. */
  routePlan(message: string, enabledAgents: string[], homeActive = false): RoutePlan {
    const rp = routePlan(message, { ...this.ctx(), enabledAgents, homeActive, price: (c) => this.catalog().find((m) => m.id === c.model && m.provider === c.provider)?.price ?? null });
    rp.chain = rp.chain.filter(this.inCatalog);
    return rp;
  }

  setApiKey(by: Principal, apiKey: string, provider: KeyProviderId = 'anthropic'): void {
    if (by.kind !== 'user') throw new Error('Solo el usuario puede configurar credenciales');
    const d = DEFS[provider];
    const key = apiKey.trim();
    if (!d.pattern.test(key)) throw new Error(`No parece una clave de ${d.name} (${d.hint})`);
    this.vault.set(d.secret, key);
    this.cache.delete(provider);
    this.audit.append({ principal: by, action: 'ai.key.set', target: provider, outcome: 'success', details: { suffix: key.slice(-4) } });
  }

  deleteApiKey(by: Principal, provider: KeyProviderId = 'anthropic'): boolean {
    if (by.kind !== 'user') throw new Error('Solo el usuario puede borrar credenciales');
    const ok = this.vault.delete(DEFS[provider].secret);
    this.cache.delete(provider);
    this.audit.append({ principal: by, action: 'ai.key.delete', target: provider, outcome: 'success' });
    return ok;
  }

  async test(provider: ProviderId): Promise<{ ok: boolean; detail: string }> {
    const p = this.getProvider(provider);
    if (!p) return { ok: false, detail: provider === 'ollama' ? 'Elige primero qué modelo local usar.' : 'No hay clave configurada.' };
    return p.healthCheck(p.models[0]!.id);
  }

  status(): AiStatus {
    const b = this.budget.state();
    const providers: AiProviderStatus[] = (Object.keys(DEFS) as KeyProviderId[]).map((id) => ({
      id, name: DEFS[id].name, configured: this.vault.has(DEFS[id].secret), keyUpdatedAt: this.vault.updatedAt(DEFS[id].secret), keyUrl: DEFS[id].keyUrl,
    }));
    const local = this.budget.getSettings().localModel;
    providers.push({ id: 'ollama', name: local ? `IA local (${local})` : 'IA local (Ollama)', configured: !!local, keyUpdatedAt: null, keyUrl: 'https://ollama.com/download' });
    return {
      provider: 'multi',
      configured: providers.some((p) => p.configured),
      providers,
      keyUpdatedAt: providers[0]!.keyUpdatedAt,
      settings: this.budget.getSettings(),
      models: this.catalog(),
      spentMonthUsd: b.spent,
      budgetRatio: b.ratio,
      warn: b.warn,
      blocked: b.blocked,
      activeConversations: this.engine?.activeConversations() ?? [],
    };
  }
}
