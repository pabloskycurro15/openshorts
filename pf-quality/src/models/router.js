// Elige el modelo para cada tipo de trabajo, controla el gasto y usa alternativas si uno falla.
// Reglas: nunca se llama a un modelo de pago sin presupuesto configurado; si el precio de un modelo
// no se conoce, no se usa (no se puede controlar el gasto); todo consumo queda registrado.
import { readJsonFile } from '../config.js'
import { ModelError, callAnthropic, callGemini, callOllama, callOpenAI } from './adapters.js'

// Precios en USD por millón de tokens (entrada/salida). Los de Claude son los publicados por Anthropic;
// compruébalos antes de fijar presupuestos. GPT y Gemini quedan sin precio: hay que configurarlos.
export const DEFAULT_MODELS = [
  { id: 'claude-opus', provider: 'anthropic', model: 'claude-opus-5-5', label: 'Claude Opus', inputPerM: 4, outputPerM: 20 },
  { id: 'claude-sonnet', provider: 'anthropic', model: 'claude-sonnet-5-5', label: 'Claude Sonnet', inputPerM: 2, outputPerM: 10 },
  { id: 'claude-haiku', provider: 'anthropic', model: 'claude-haiku-5-5', label: 'Claude Haiku', inputPerM: 0.1, outputPerM: 0.5 },
  { id: 'gpt', provider: 'openai', model: null, label: 'GPT', inputPerM: null, outputPerM: null },
  { id: 'gemini-flash', provider: 'gemini', model: null, label: 'Gemini Flash', inputPerM: null, outputPerM: null },
  { id: 'ollama', provider: 'ollama', model: null, label: 'Ollama (local)', inputPerM: 0, outputPerM: 0 },
]
// Orden de preferencia por tipo de trabajo (el primero disponible y dentro de presupuesto).
export const DEFAULT_ROLES = {
  revision_compleja: ['claude-opus', 'claude-sonnet', 'gpt', 'ollama'],
  revision_general: ['claude-sonnet', 'gpt', 'gemini-flash', 'ollama'],
  comprobacion_sencilla: ['ollama', 'claude-haiku', 'gemini-flash'],
  segunda_opinion: ['gpt', 'claude-sonnet', 'gemini-flash'],
  economica: ['ollama', 'gemini-flash', 'claude-haiku'],
}
export const ROLE_LABEL = { revision_compleja: 'Revisiones complejas', revision_general: 'Revisiones generales', comprobacion_sencilla: 'Comprobaciones sencillas', segunda_opinion: 'Segunda opinión', economica: 'Tareas económicas' }

export class ModelRouter {
  constructor({ db, config, now = () => new Date().toISOString(), adapters = {} }) {
    Object.assign(this, { db, config, now })
    const file = readJsonFile(config.modelsFile) ?? {}
    const byId = new Map(DEFAULT_MODELS.map((m) => [m.id, { ...m }]))
    for (const m of file.models ?? []) byId.set(m.id, { ...(byId.get(m.id) ?? {}), ...m })
    this.models = [...byId.values()]
    this.roles = { ...DEFAULT_ROLES, ...(file.roles ?? {}) }
    // Modelo principal y alternativo (QUALITY_MODEL_PRIMARY / QUALITY_MODEL_FALLBACK) encabezan las revisiones.
    const { primary, fallback } = config.models
    const head = [primary, fallback].filter((id) => id && byId.has(id))
    if (head.length) for (const r of ['revision_compleja', 'revision_general']) this.roles[r] = [...head, ...this.roles[r].filter((id) => !head.includes(id))]
    this.adapters = { anthropic: callAnthropic, openai: callOpenAI, gemini: callGemini, ollama: callOllama, ...adapters }
  }

  model(id) {
    return this.models.find((m) => m.id === id)
  }

  availability(m) {
    const k = this.config.models.keys
    if (!m.model) return { ok: false, why: 'sin nombre de modelo configurado (modelos.json)' }
    if (m.provider === 'anthropic' && !k.anthropic) return { ok: false, why: 'falta ANTHROPIC_API_KEY' }
    if (m.provider === 'openai' && !k.openai) return { ok: false, why: 'falta OPENAI_API_KEY' }
    if (m.provider === 'gemini' && !k.gemini) return { ok: false, why: 'falta GEMINI_API_KEY' }
    if (m.provider === 'ollama' && !this.config.models.ollamaUrl) return { ok: false, why: 'falta OLLAMA_URL' }
    if (m.inputPerM === null || m.inputPerM === undefined || m.outputPerM === null || m.outputPerM === undefined) return { ok: false, why: 'precio desconocido: configúralo en modelos.json para poder controlar el gasto' }
    return { ok: true, why: null }
  }

  spent(sinceIso) {
    return this.db.prepare('select coalesce(sum(cost_usd), 0) s from model_usage where at >= ?').get(sinceIso).s
  }

  budget() {
    const now = this.now()
    const day = `${now.slice(0, 10)}T00:00:00.000Z`
    const month = `${now.slice(0, 7)}-01T00:00:00.000Z`
    const { budgetDailyUsd: d, budgetMonthlyUsd: mo } = this.config.models
    const sd = this.spent(day)
    const sm = this.spent(month)
    return { dailyLimit: d, monthlyLimit: mo, spentToday: sd, spentMonth: sm, remaining: Math.max(0, Math.min(d - sd, mo - sm)) }
  }

  estimate(m, prompt, system, maxTokens) {
    const inTok = Math.ceil((prompt.length + system.length) / 3.5)
    return (inTok * m.inputPerM + maxTokens * m.outputPerM) / 1e6
  }

  // Gasto y llamadas ya hechos para una tarea (revisión).
  taskUsage(taskId) {
    if (!taskId) return { calls: 0, cost: 0 }
    const r = this.db.prepare('select count(*) calls, coalesce(sum(cost_usd), 0) cost from model_usage where task_id = ?').get(taskId)
    return { calls: r.calls, cost: r.cost }
  }

  // Devuelve { text, modelId } o { text: null, tried: [...] } si no hay modelo utilizable (se usan reglas).
  async run({ role, system, prompt, maxTokens = 1200, taskId = null }) {
    const chain = this.roles[role] ?? []
    const tried = []
    const { budgetTaskUsd, maxCallsTask } = this.config.models
    for (const id of chain) {
      const m = this.model(id)
      if (!m) continue
      const used = this.taskUsage(taskId)
      if (taskId && used.calls >= maxCallsTask) {
        tried.push({ id, skipped: `límite de ${maxCallsTask} llamada(s) por revisión alcanzado` })
        break
      }
      const av = this.availability(m)
      if (!av.ok) {
        tried.push({ id, skipped: av.why })
        continue
      }
      const cost = this.estimate(m, prompt, system, maxTokens)
      if (cost > 0 && cost > this.budget().remaining) {
        tried.push({ id, skipped: `fuera de presupuesto (estimado ${cost.toFixed(4)} USD)` })
        continue
      }
      if (cost > 0 && taskId && used.cost + cost > budgetTaskUsd) {
        tried.push({ id, skipped: `supera el presupuesto por revisión (${budgetTaskUsd} USD)` })
        continue
      }
      try {
        const r = await this.adapters[m.provider]({
          apiKey: this.config.models.keys[m.provider], baseUrl: this.config.models.ollamaUrl, model: m.model, system, prompt, maxTokens, timeoutMs: this.config.models.timeoutMs,
        })
        const real = r.inputTokens !== null && r.outputTokens !== null ? (r.inputTokens * m.inputPerM + r.outputTokens * m.outputPerM) / 1e6 : cost
        this.record(m, role, taskId, true, r.inputTokens, r.outputTokens, real, null)
        if (!r.text?.trim()) {
          tried.push({ id, error: 'respuesta vacía' })
          continue
        }
        return { text: r.text, modelId: m.id, model: m.model, tried }
      } catch (e) {
        const msg = e instanceof ModelError ? e.message : 'error inesperado'
        this.record(m, role, taskId, false, null, null, 0, msg)
        tried.push({ id, error: msg })
      }
    }
    return { text: null, modelId: null, tried }
  }

  record(m, role, taskId, ok, inT, outT, cost, detail) {
    this.db.prepare('insert into model_usage (at, model_id, provider, role, task_id, ok, input_tokens, output_tokens, cost_usd, detail) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(this.now(), m.id, m.provider, role, taskId, ok ? 1 : 0, inT, outT, cost, detail)
  }

  status() {
    return {
      budget: { ...this.budget(), perTaskUsd: this.config.models.budgetTaskUsd, maxCallsPerTask: this.config.models.maxCallsTask, depth: this.config.models.depth },
      models: this.models.map((m) => ({ id: m.id, label: m.label, provider: m.provider, model: m.model, inputPerM: m.inputPerM, outputPerM: m.outputPerM, ...(({ ok, why }) => ({ available: ok, reason: why }))(this.availability(m)) })),
      roles: Object.entries(this.roles).map(([role, chain]) => ({ role, label: ROLE_LABEL[role] ?? role, chain })),
      usage: this.db.prepare('select model_id, role, count(*) calls, sum(ok) ok, coalesce(sum(input_tokens),0) input_tokens, coalesce(sum(output_tokens),0) output_tokens, coalesce(sum(cost_usd),0) cost_usd from model_usage group by model_id, role order by cost_usd desc').all(),
      note: 'Una suscripción a una aplicación (Claude, ChatGPT, Gemini) no incluye acceso a su API: cada proveedor necesita su propia clave de API.',
    }
  }
}
