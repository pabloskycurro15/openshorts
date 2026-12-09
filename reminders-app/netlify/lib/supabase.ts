/**
 * Llamadas a Supabase desde las funciones de Netlify, SIN la clave service_role:
 * - con la sesión del usuario (su token) → la base aplica RLS y sabe quién es;
 * - con el secreto del programador de avisos → funciones que comprueban su huella.
 * La URL y la clave publicable no son secretas.
 */
export const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://idkwbdiedsktfqgehowr.supabase.co').replace(/\/+$/, '');
export const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_ndWxwg_dNTxomzDIK1O4LQ_OdAPVRne';

export interface RpcResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

/** Llama a una función de la base (POST /rest/v1/rpc/<fn>). */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, userToken?: string, timeoutMs = 8000): Promise<RpcResult<T>> {
  const headers: Record<string, string> = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (userToken) headers.Authorization = `Bearer ${userToken}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: null };
  const data = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, data };
}
