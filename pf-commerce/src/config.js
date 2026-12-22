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

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8793, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    agencyName: (env.AGENCY_NAME || 'PF Digital').slice(0, 80),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    // Catálogo y precios orientativos (archivo propio; sin archivo no hay presupuestos).
    servicesFile: env.SERVICES_FILE ? path.resolve(env.SERVICES_FILE) : path.resolve('servicios.json'),
    modelsFile: env.MODELS_FILE ? path.resolve(env.MODELS_FILE) : path.resolve('modelos.json'),
    // Fuente de investigación: contact-researcher | demo | ninguna (las fichas también pueden llegar en el encargo).
    research: (env.RESEARCH_SOURCE || '').toLowerCase() || (env.CR_URL ? 'contact-researcher' : 'ninguna'),
    researchTimeoutMs: int(env.RESEARCH_TIMEOUT_MIN, 30, 1, 240) * 60_000,
    researchPollMs: int(env.RESEARCH_POLL_MS, 3000, 10, 60_000),
    retries: int(env.MAX_RETRIES, 3, 0, 5),
    proposalsTop: int(env.PROPOSALS_TOP, 5, 0, 50),
    integrations: {
      contactResearcher: { url: url(env.CR_URL), token: env.CR_TOKEN || '' },
      writer: { url: url(env.WRITER_URL), token: env.WRITER_TOKEN || '' },
      prompt: { url: url(env.PF_PROMPT_URL), token: env.PF_PROMPT_TOKEN || '' },
      research: { url: url(env.RESEARCH_AGENT_URL), token: env.RESEARCH_AGENT_TOKEN || '' },
      analysis: { url: url(env.ANALYSIS_AGENT_URL), token: env.ANALYSIS_AGENT_TOKEN || '' },
      automation: { url: url(env.AUTOMATION_AGENT_URL), token: env.AUTOMATION_AGENT_TOKEN || '' },
      jarvis: { url: url(env.JARVIS_URL), token: env.JARVIS_TOKEN || '' },
      quality: { url: url(env.QUALITY_URL), token: env.QUALITY_TOKEN || '' },
      projectManager: { url: url(env.PM_URL), token: env.PM_TOKEN || '' },
    },
    // PF PROPOSALS: consulta periódica de las revisiones de PF QUALITY (0 = solo con el botón «Consultar revisión»).
    qualitySyncSeconds: int(env.QUALITY_SYNC_SECONDS, 60, 0, 3600),
    pdfBrowser: (env.PDF_BROWSER || '').trim(),
    pdfTimeoutMs: int(env.PDF_TIMEOUT_S, 60, 5, 600) * 1000,
    models: {
      // Por defecto no se gasta nada: con presupuesto 0 solo se usan modelos gratuitos/locales (Ollama) o reglas.
      budgetDailyUsd: num(env.MODEL_BUDGET_DAILY_USD, 0, 0, 10000),
      budgetMonthlyUsd: num(env.MODEL_BUDGET_MONTHLY_USD, 0, 0, 100000),
      useForProposals: /^(1|true|si|sí)$/i.test(env.MODELS_FOR_PROPOSALS || ''),
      keys: { anthropic: env.ANTHROPIC_API_KEY || '', openai: env.OPENAI_API_KEY || '', gemini: env.GEMINI_API_KEY || '' },
      ollamaUrl: url(env.OLLAMA_URL),
      timeoutMs: int(env.MODEL_TIMEOUT_S, 60, 5, 600) * 1000,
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
