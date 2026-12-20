import { z } from 'zod'

/**
 * Configuración pública del frontend. Todo lo que tenga prefijo VITE_ termina
 * dentro del JavaScript servido al navegador, así que aquí sólo puede haber
 * valores públicos (URL de Supabase y clave anónima/publishable, protegida por RLS).
 */
const PublicEnv = z.object({
  VITE_SUPABASE_URL: z.url().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(20).optional(),
})

/** Nombres que delatan un secreto mal colocado en el frontend. */
const SECRET_PATTERN = /(SERVICE_ROLE|SECRET|ANTHROPIC|CLAUDE|OPENAI|PRIVATE|PASSWORD)/i

export type EnvStatus =
  | { state: 'configured'; supabaseUrl: string; supabaseAnonKey: string }
  | { state: 'missing'; missing: string[] }
  | { state: 'invalid'; errors: string[] }

export function readEnv(raw: Record<string, unknown>): EnvStatus {
  const leaked = Object.keys(raw).filter((k) => k.startsWith('VITE_') && SECRET_PATTERN.test(k))
  if (leaked.length > 0) {
    return { state: 'invalid', errors: leaked.map((k) => `${k} parece un secreto y no debe exponerse en el frontend`) }
  }
  const parsed = PublicEnv.safeParse(raw)
  if (!parsed.success) {
    return { state: 'invalid', errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
  }
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = parsed.data
  const missing = [!url && 'VITE_SUPABASE_URL', !key && 'VITE_SUPABASE_ANON_KEY'].filter((x): x is string => Boolean(x))
  if (missing.length > 0 || !url || !key) return { state: 'missing', missing }
  return { state: 'configured', supabaseUrl: url, supabaseAnonKey: key }
}

export const env: EnvStatus = readEnv(import.meta.env)

/** Descripción legible del estado de configuración. */
export function envDetail(e: EnvStatus): string {
  if (e.state === 'configured') return `Configurado: ${new URL(e.supabaseUrl).host}`
  if (e.state === 'missing') return `Faltan variables: ${e.missing.join(', ')}`
  return e.errors.join(' · ')
}

/**
 * Estilo del mapa base (público). Por defecto OpenFreeMap "dark": gratuito, sin clave,
 * datos © OpenStreetMap. Se puede sustituir por otro estilo MapLibre con VITE_MAP_STYLE_URL.
 */
export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'

export function readMapStyleUrl(raw: Record<string, unknown>): string {
  const v = raw.VITE_MAP_STYLE_URL
  return typeof v === 'string' && z.url({ protocol: /^https$/ }).safeParse(v).success ? v : DEFAULT_MAP_STYLE_URL
}

export const mapStyleUrl = readMapStyleUrl(import.meta.env)
