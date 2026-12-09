/**
 * Clave pública VAPID para suscribir el navegador a avisos push:
 *   GET /api/v1/push/key -> { publicKey }
 * Las suscripciones y el plan de avisos se guardan directamente en Supabase
 * (funciones register_push y replace_push_schedule, con la sesión del usuario).
 */
import type { Config } from '@netlify/functions';
import { json } from '../lib/http';

export default async () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? '';
  return publicKey ? json({ publicKey }) : json({ error: 'not_configured' }, 503);
};

export const config: Config = { path: '/api/v1/push/key' };
