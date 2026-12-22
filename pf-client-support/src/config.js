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
const bool = (v, def) => (v === undefined || v === '' ? def : ['1', 'true', 'si', 'sí', 'yes'].includes(String(v).toLowerCase()))

// Agentes con los que trabaja PF CLIENT SUPPORT (<PREFIJO>_URL y <PREFIJO>_TOKEN).
export const AGENT_ENV = { 'pf-project-manager': 'PM', 'pf-quality': 'QUALITY', 'pf-email-writer': 'WRITER', jarvis: 'JARVIS' }

// Objetivos INTERNOS de primera respuesta (horas) por prioridad. Vacíos = sin objetivo. Nunca se comunican al cliente.
const targets = (env) => Object.fromEntries(['urgente', 'alta', 'media', 'baja'].map((p) => [p, env[`TARGET_HOURS_${p.toUpperCase()}`] ? int(env[`TARGET_HOURS_${p.toUpperCase()}`], null, 1, 24 * 60) : null]))

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8798, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    modelsFile: env.MODELS_FILE ? path.resolve(env.MODELS_FILE) : path.resolve('modelos.json'),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    syncSeconds: int(env.SYNC_SECONDS, 30, 5, 3600),
    signature: (env.SIGNATURE || 'Equipo de PF Digital').slice(0, 120),
    targets: targets(env),
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
    models: {
      // Por defecto, plantillas: los modelos solo se usan si se activan y hay presupuesto.
      useModels: bool(env.USE_MODELS, false),
      primary: env.CS_MODEL_PRIMARY || '',
      fallback: env.CS_MODEL_FALLBACK || '',
      budgetDailyUsd: num(env.MODEL_BUDGET_DAILY_USD, 0, 0, 10000),
      budgetMonthlyUsd: num(env.MODEL_BUDGET_MONTHLY_USD, 0, 0, 100000),
      budgetTaskUsd: num(env.MODEL_BUDGET_TASK_USD, 0.03, 0, 100),
      maxCallsTask: int(env.MODEL_MAX_CALLS_TASK, 2, 0, 20),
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
