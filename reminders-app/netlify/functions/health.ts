import type { Config } from '@netlify/functions';
import { json } from '../lib/http';

/** Estado del backend: qué partes están configuradas (sin revelar secretos). */
export default async () =>
  json({
    ok: true,
    gemini: Boolean(process.env.GEMINI_API_KEY),
    push: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    pushScheduler: (process.env.PUSH_CRON_SECRET ?? '').length >= 32,
    database: 'supabase',
  });

export const config: Config = { path: '/api/health' };
