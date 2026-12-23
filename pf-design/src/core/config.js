// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Configuración desde variables de entorno (y .env si existe). Ninguna credencial tiene valor por defecto.
import fs from 'node:fs'
import path from 'node:path'

export const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const num = (v, def) => {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : def
}
export const baseUrl = (v) => (v || '').trim().replace(/\/+$/, '')

export function readJsonFile(file) {
  if (!file || !fs.existsSync(file)) return null
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`${file} no es un JSON válido`)
  }
}

export function loadConfig(def, env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, def.port, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    timezone: env.TIMEZONE || 'Europe/Madrid',
    agencyName: env.AGENCY_NAME || 'PF Digital',
    integrations: Object.fromEntries(Object.entries(def.integrations).map(([id, i]) => [id, { url: baseUrl(env[`${i.env}_URL`]), token: env[`${i.env}_TOKEN`] || '' }])),
    modelsFile: env.MODELS_FILE || './modelos.json',
    models: {
      useModels: env.USE_MODELS === '1',
      budgetDailyUsd: num(env.MODEL_BUDGET_DAILY_USD, 0),
      budgetMonthlyUsd: num(env.MODEL_BUDGET_MONTHLY_USD, 0),
      budgetTaskUsd: num(env.MODEL_BUDGET_TASK_USD, 0.1),
      maxCallsTask: int(env.MODEL_MAX_CALLS_TASK, 2, 0, 10),
      timeoutMs: int(env.MODEL_TIMEOUT_S, 60, 5, 600) * 1000,
      ollamaUrl: baseUrl(env.OLLAMA_URL),
      keys: { anthropic: env.ANTHROPIC_API_KEY || '', openai: env.OPENAI_API_KEY || '', gemini: env.GEMINI_API_KEY || '' },
    },
    ...(def.config?.(env) ?? {}),
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}
