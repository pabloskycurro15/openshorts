import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from '../config/env'

/**
 * Cliente Supabase o null si no está configurado. No se crea un cliente
 * "falso": la UI debe mostrar que falta la conexión.
 */
export const supabase: SupabaseClient | null =
  env.state === 'configured' ? createClient(env.supabaseUrl, env.supabaseAnonKey) : null
