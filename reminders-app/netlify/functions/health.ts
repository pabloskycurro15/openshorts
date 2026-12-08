import type { Config } from '@netlify/functions';
import { json } from '../lib/http';

/** Estado del backend: qué partes están configuradas (sin revelar secretos). */
export default async () =>
  json({
    ok: true,
    gemini: Boolean(process.env.GEMINI_API_KEY && (process.env.PROXY_ACCESS_TOKEN ?? '').length >= 24),
    database: Boolean(process.env.NETLIFY_DB_URL),
  });

export const config: Config = { path: '/api/health' };
