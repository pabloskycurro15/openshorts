// Configuración desde variables de entorno (y .env si existe). Ninguna credencial tiene valor por defecto.
import fs from 'node:fs'
import path from 'node:path'

const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const num = (v, def, min, max) => {
  const n = Number.parseFloat(v ?? '')
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const url = (v) => (v || '').trim().replace(/\/+$/, '')
export const PLANNERS = ['plantilla', 'auto', 'modelo']

// Agentes con los que PF PROJECT MANAGER puede hablar (variables <PREFIJO>_URL y <PREFIJO>_TOKEN).
// En v0.1 solo se llama de verdad a PF QUALITY (revisiones) y a JARVIS (avisos); el resto recibe sus
// tareas a través de JARVIS (GET /v1/assignments), que sigue siendo el coordinador principal.
export const AGENT_ENV = {
  'pf-design': 'DESIGN', 'research-agent': 'RESEARCH_AGENT', 'programming-agent': 'PROGRAMMING_AGENT', 'documents-agent': 'DOCUMENTS_AGENT', 'productivity-agent': 'PRODUCTIVITY_AGENT',
  'analysis-agent': 'ANALYSIS_AGENT', 'system-agent': 'SYSTEM_AGENT', 'automation-agent': 'AUTOMATION_AGENT', 'integrations-agent': 'INTEGRATIONS_AGENT',
  'pf-commerce': 'COMMERCE', 'pf-contact-researcher': 'CR', 'pf-email-writer': 'WRITER', 'pf-email-sender': 'SENDER', 'pf-quality': 'QUALITY',
  'pf-prompt': 'PF_PROMPT', citypulse: 'CITYPULSE', jarvis: 'JARVIS',
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  const planner = (env.PLANNER || 'auto').toLowerCase()
  const budget = env.PROJECT_BUDGET_MAX_EUR
  return {
    port: int(env.PORT, 8795, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    ratesFile: env.RATES_FILE ? path.resolve(env.RATES_FILE) : path.resolve('tarifas.json'),
    modelsFile: env.MODELS_FILE ? path.resolve(env.MODELS_FILE) : path.resolve('modelos.json'),
    // Calendario laboral para las estimaciones (lunes a viernes).
    hoursPerDay: num(env.WORK_HOURS_PER_DAY, 6, 1, 24),
    // Límite de reintentos de una tarea fallida antes de pedir intervención humana.
    maxAttempts: int(env.MAX_ATTEMPTS, 3, 1, 10),
    // Rondas de revisión con PF QUALITY que gestiona el proyecto (PF QUALITY tiene además su propio límite).
    maxReviewRounds: int(env.MAX_REVIEW_ROUNDS, 3, 1, 10),
    // Presupuesto máximo por proyecto si el encargo no indica otro. Vacío = sin presupuesto: cualquier gasto se bloquea.
    defaultBudgetEur: budget === undefined || budget === '' ? null : num(budget, null, 0, 10_000_000),
    maxActivePerAgent: int(env.MAX_ACTIVE_PER_AGENT, 3, 1, 100),
    staleHours: int(env.STALE_HOURS, 48, 1, 24 * 60),
    syncSeconds: int(env.SYNC_SECONDS, 20, 2, 3600),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
    models: {
      planner: PLANNERS.includes(planner) ? planner : 'auto',
      primary: env.PM_MODEL_PRIMARY || '',
      fallback: env.PM_MODEL_FALLBACK || '',
      // Por defecto no se gasta nada: con presupuesto 0 se planifica con plantillas (u Ollama local).
      budgetDailyUsd: num(env.MODEL_BUDGET_DAILY_USD, 0, 0, 10000),
      budgetMonthlyUsd: num(env.MODEL_BUDGET_MONTHLY_USD, 0, 0, 100000),
      budgetTaskUsd: num(env.MODEL_BUDGET_PROJECT_USD, 0.05, 0, 100),
      maxCallsTask: int(env.MODEL_MAX_CALLS_PROJECT, 2, 0, 20),
      keys: { anthropic: env.ANTHROPIC_API_KEY || '', openai: env.OPENAI_API_KEY || '', gemini: env.GEMINI_API_KEY || '' },
      ollamaUrl: url(env.OLLAMA_URL),
      timeoutMs: int(env.MODEL_TIMEOUT_S, 90, 5, 600) * 1000,
    },
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}

export function readJsonFile(file) {
  if (!file || !fs.existsSync(file)) return null
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
