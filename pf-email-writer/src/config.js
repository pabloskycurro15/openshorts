// Configuración desde variables de entorno (y .env si existe). Sin valores secretos por defecto.
import path from 'node:path'

const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8791, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    agencyFile: path.resolve(env.AGENCY_FILE || './agencia.json'),
    contactResearcher: { url: (env.CONTACT_RESEARCHER_URL || '').replace(/\/+$/, ''), token: env.CONTACT_RESEARCHER_TOKEN || '' },
    model: { endpoint: env.MODEL_ENDPOINT || '', token: env.MODEL_TOKEN || '' },
    concurrency: int(env.CONCURRENCY, 2, 1, 8),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    env,
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}
