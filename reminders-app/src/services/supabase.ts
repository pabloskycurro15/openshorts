/**
 * Cliente de Supabase (cuentas, copia de recordatorios y avisos).
 *
 * La URL y la clave publicable NO son secretas: acaban dentro de la app y la
 * seguridad la dan las políticas RLS de la base de datos (cada cuenta solo ve
 * lo suyo). La sesión se guarda en el almacén seguro del dispositivo.
 * Nunca se usa aquí la clave service_role.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SecretStore } from '../data/secrets';

// Acceso directo a process.env.EXPO_PUBLIC_*: Expo solo inyecta las variables escritas así.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://idkwbdiedsktfqgehowr.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_ndWxwg_dNTxomzDIK1O4LQ_OdAPVRne';

let client: SupabaseClient | null = null;

export function getSupabase(secrets: SecretStore): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        // Una sola clave guardada: la sesión de Supabase (tokens de acceso y renovación).
        storage: {
          getItem: () => secrets.get('supabase_session'),
          setItem: (_k: string, v: string) => secrets.set('supabase_session', v),
          removeItem: () => secrets.remove('supabase_session'),
        },
        storageKey: 'orbita-auth',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/** ¿El error de Supabase es de sesión (caducada o inválida)? */
export function isAuthError(e: { code?: string; status?: number; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.status === 401 || e.status === 403 || e.code === '42501' || e.code === 'PGRST301' || e.code === 'PGRST303' || /jwt|sesión/i.test(e.message ?? '');
}
