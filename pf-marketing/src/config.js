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

// Agentes con los que PF MARKETING trabaja (<PREFIJO>_URL y <PREFIJO>_TOKEN).
// Llamadas directas en v0.1: PF QUALITY (revisión de textos), PF PROJECT MANAGER (proyecto de la campaña),
// PF COMMERCE (importar un cliente desde una oportunidad) y JARVIS (avisos, suposición).
// PF DESIGN y el agente de Investigación aún no existen: se les dejan solicitudes que reparte JARVIS.
export const AGENT_ENV = {
  'pf-quality': 'QUALITY', 'pf-project-manager': 'PM', 'pf-commerce': 'COMMERCE', 'pf-design': 'DESIGN', 'research-agent': 'RESEARCH_AGENT', jarvis: 'JARVIS',
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8796, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    modelsFile: env.MODELS_FILE ? path.resolve(env.MODELS_FILE) : path.resolve('modelos.json'),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    // Lectura de la web pública de un competidor (solo la URL indicada, respetando robots.txt).
    allowWebFetch: bool(env.ALLOW_WEB_FETCH, true),
    fetchTimeoutMs: int(env.FETCH_TIMEOUT_S, 15, 2, 60) * 1000,
    maxPageKb: int(env.MAX_PAGE_KB, 800, 50, 5000),
    syncSeconds: int(env.SYNC_SECONDS, 30, 5, 3600),
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
    models: {
      // Por defecto, plantillas: los modelos solo se usan si se activan y hay presupuesto.
      useModels: bool(env.USE_MODELS, false),
      primary: env.MKT_MODEL_PRIMARY || '',
      fallback: env.MKT_MODEL_FALLBACK || '',
      budgetDailyUsd: num(env.MODEL_BUDGET_DAILY_USD, 0, 0, 10000),
      budgetMonthlyUsd: num(env.MODEL_BUDGET_MONTHLY_USD, 0, 0, 100000),
      budgetTaskUsd: num(env.MODEL_BUDGET_TASK_USD, 0.05, 0, 100),
      maxCallsTask: int(env.MODEL_MAX_CALLS_TASK, 3, 0, 20),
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
