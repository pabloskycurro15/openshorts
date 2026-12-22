// Configuración desde variables de entorno (y .env si existe). Ninguna credencial tiene valor por defecto.
import path from 'node:path'
import { parseRate } from './money.js'

const int = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const url = (v) => (v || '').trim().replace(/\/+$/, '')

// Adaptadores con otros agentes (<PREFIJO>_URL y <PREFIJO>_TOKEN). Solo lectura salvo el aviso a JARVIS.
export const AGENT_ENV = { 'pf-project-manager': 'PM', 'pf-commerce': 'COMMERCE', jarvis: 'JARVIS' }

// MODEL_USAGE_SOURCES="pf-marketing=http://127.0.0.1:8796,pf-quality=http://127.0.0.1:8794"
export function parseUsageSources(v, token = '') {
  return String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((pair) => {
    const i = pair.indexOf('=')
    const id = i > 0 ? pair.slice(0, i).trim() : ''
    const u = i > 0 ? url(pair.slice(i + 1)) : ''
    if (!/^[a-z0-9-]{2,40}$/.test(id) || !/^https?:\/\/[^\s]+$/.test(u)) throw new Error(`MODEL_USAGE_SOURCES no válido: «${pair}» (usa id=url separados por comas)`)
    return { id, url: u, token }
  })
}

export function loadConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1'
  return {
    port: int(env.PORT, 8797, 1, 65535),
    host,
    loopback: ['127.0.0.1', 'localhost', '::1'].includes(host),
    agentToken: env.AGENT_TOKEN || '',
    dataDir: path.resolve(env.DATA_DIR || './data'),
    apiRateLimit: int(env.API_RATE_LIMIT, 240, 10, 100000),
    retries: int(env.MAX_RETRIES, 2, 0, 5),
    // Tipo de cambio USD→EUR que fija una persona (los costes de modelos vienen en USD). Sin él, no se convierten.
    usdEurRate4: parseRate(env.USD_EUR_RATE),
    usdEurRateText: env.USD_EUR_RATE || '',
    integrations: Object.fromEntries(Object.entries(AGENT_ENV).map(([id, p]) => [id, { url: url(env[`${p}_URL`]), token: env[`${p}_TOKEN`] || '' }])),
    usageSources: parseUsageSources(env.MODEL_USAGE_SOURCES, env.USAGE_SOURCES_TOKEN || ''),
    // Sincronización automática de consumos de modelos (0 = solo manual).
    usageSyncMinutes: int(env.USAGE_SYNC_MINUTES, 0, 0, 1440),
  }
}

export function loadDotEnv(file = '.env') {
  try {
    process.loadEnvFile(file)
  } catch {
    // sin .env: se usan las variables del entorno
  }
}
