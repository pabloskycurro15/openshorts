// Configuración desde variables de entorno (y .env si existe). Ninguna credencial tiene valor por defecto.
import path from 'node:path'

const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const url = (v) => (v || '').trim().replace(/\/+$/, '')

// Agentes de los que PF REPORTS lee resultados (<PREFIJO>_URL y <PREFIJO>_TOKEN). Solo lectura.
// analysis-agent y jarvis: solo comprobación de conexión (GET /agent) hasta conocer su API.
export const AGENT_ENV = { 'pf-project-manager': 'PM', 'pf-commerce': 'COMMERCE', 'pf-finance': 'FINANCE', 'pf-quality': 'QUALITY', 'analysis-agent': 'ANALYSIS', jarvis: 'JARVIS' }

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8799, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    timezone: env.TIMEZONE || 'Europe/Madrid',
    // Días a partir de los cuales un resultado se marca como desactualizado en los informes.
    staleDays: int(env.STALE_DAYS, 7, 1, 365),
    // 0 = sincronización solo a petición (botón o POST /v1/sync).
    syncMinutes: int(env.SYNC_MINUTES, 0, 0, 24 * 60),
    // PDF: navegador compatible (Chromium/Chrome) en modo headless. Vacío = se busca en el PATH.
    pdfBrowser: (env.PDF_BROWSER || '').trim(),
    pdfTimeoutMs: int(env.PDF_TIMEOUT_S, 60, 5, 600) * 1000,
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}
