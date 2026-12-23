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
export const DEPTHS = ['basica', 'estandar', 'profunda']

// Agentes de PF Digital / JARVIS con los que PF QUALITY puede hablar (variables <PREFIJO>_URL y <PREFIJO>_TOKEN).
export const AGENT_ENV = {
  'pf-design': 'DESIGN', 'research-agent': 'RESEARCH_AGENT', 'programming-agent': 'PROGRAMMING_AGENT', 'documents-agent': 'DOCUMENTS_AGENT', 'productivity-agent': 'PRODUCTIVITY_AGENT',
  'analysis-agent': 'ANALYSIS_AGENT', 'system-agent': 'SYSTEM_AGENT', 'automation-agent': 'AUTOMATION_AGENT', 'integrations-agent': 'INTEGRATIONS_AGENT',
  'pf-commerce': 'COMMERCE', 'pf-contact-researcher': 'CR', 'pf-email-writer': 'WRITER', 'pf-prompt': 'PF_PROMPT', jarvis: 'JARVIS',
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  const depth = (env.REVIEW_DEPTH || 'estandar').toLowerCase()
  return {
    port: int(env.PORT, 8794, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    criteriaFile: env.CRITERIA_FILE ? path.resolve(env.CRITERIA_FILE) : path.resolve('criterios.json'),
    modelsFile: env.MODELS_FILE ? path.resolve(env.MODELS_FILE) : path.resolve('modelos.json'),
    // Circuito de corrección: rondas máximas por trabajo antes de pedir intervención humana.
    maxRounds: int(env.MAX_ROUNDS, 3, 1, 10),
    approveMin: int(env.APPROVE_MIN_SCORE, 70, 0, 100),
    minCoverage: int(env.MIN_COVERAGE, 50, 0, 100),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    maxResultBytes: int(env.MAX_RESULT_KB, 2000, 10, 20000) * 1024,
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
    models: {
      depth: DEPTHS.includes(depth) ? depth : 'estandar',
      primary: env.QUALITY_MODEL_PRIMARY || '',
      fallback: env.QUALITY_MODEL_FALLBACK || '',
      // Por defecto no se gasta nada: con presupuesto 0 solo se usan comprobaciones automáticas u Ollama local.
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
