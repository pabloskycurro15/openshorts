// Configuración desde variables de entorno (y .env si existe). Sin valores secretos por defecto.
import path from 'node:path'

const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  const provider = (env.EMAIL_PROVIDER || 'simulacion').toLowerCase()
  return {
    port: int(env.PORT, 8792, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    provider,
    senderFrom: (env.SENDER_FROM || '').trim(),
    replyTo: (env.SENDER_REPLY_TO || '').trim(),
    resendKey: env.RESEND_API_KEY || '',
    maxPerDay: int(env.MAX_SENDS_PER_DAY, 20, 1, 1000),
    writer: { url: (env.WRITER_URL || '').replace(/\/+$/, ''), token: env.WRITER_TOKEN || '' },
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}
