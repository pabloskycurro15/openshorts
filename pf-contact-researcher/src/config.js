// Configuración desde variables de entorno (y .env si existe). Sin valores secretos por defecto.
import path from 'node:path'

const on = (v, def) => (v === undefined || v === '' ? def : /^(1|on|true|yes|si|sí)$/i.test(v))
const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8790, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    citypulse: { url: (env.CITYPULSE_API_URL || '').replace(/\/+$/, ''), key: env.CITYPULSE_API_KEY || '' },
    sources: {
      osm: on(env.SOURCE_OSM, true),
      website: on(env.SOURCE_WEBSITE, true),
      google: { key: env.GOOGLE_PLACES_API_KEY || '', monthlyLimit: int(env.GOOGLE_PLACES_MONTHLY_LIMIT, 0, 0, 1_000_000) },
    },
    fichaTtlDays: int(env.FICHA_TTL_DAYS, 90, 1, 3650),
    concurrency: int(env.CONCURRENCY, 2, 1, 8),
    retention: {
      expiredFichaDays: int(env.RETENTION_EXPIRED_FICHA_DAYS, 30, 0, 3650), // borra fichas caducadas hace más de N días
      logDays: int(env.RETENTION_LOG_DAYS, 90, 1, 3650),
      taskDays: int(env.RETENTION_TASK_DAYS, 180, 1, 3650), // tareas terminadas
      businessDays: int(env.RETENTION_BUSINESS_DAYS, 180, 1, 3650), // negocios importados sin ficha ni tarea
    },
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000), // peticiones por minuto y cliente
    userAgent: env.USER_AGENT || 'PF-Contact-Researcher/0.1',
    model: { endpoint: env.MODEL_ENDPOINT || '', token: env.MODEL_TOKEN || '' },
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    /* sin .env: se usan las variables del sistema */
  }
}
