/**
 * Proxy de Gemini en Netlify. Mismo protocolo que server/gemini-proxy.mjs:
 *   POST /api/v1/generate  { system, prompt } -> { text }
 * La clave de Gemini vive en las variables de entorno de Netlify
 * (GEMINI_API_KEY). Acceso: con la sesión de una cuenta (límite por hora) o,
 * opcionalmente, con PROXY_ACCESS_TOKEN. No se guarda ni registra el contenido.
 */
import type { Config } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { accountFromRequest } from '../lib/auth';
import { bearer, json, readJson, sameSecret } from '../lib/http';

/** Peticiones a Gemini por cuenta y hora (protege tu cuota de abusos). */
const HOURLY_LIMIT = Number(process.env.AI_HOURLY_LIMIT || 120);

const MAX_BODY = 64 * 1024;
const MAX_FIELD = 20_000;

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  if (!apiKey) return json({ error: 'not_configured', message: 'Falta GEMINI_API_KEY en las variables de Netlify' }, 503);
  const token = bearer(req);
  if (!token) return json({ error: 'unauthorized' }, 401);
  const access = process.env.PROXY_ACCESS_TOKEN ?? '';
  if (!(access.length >= 24 && sameSecret(token, access))) {
    const pool = getDatabase().pool;
    const account = await accountFromRequest(pool, req);
    if (!account) return json({ error: 'unauthorized' }, 401);
    const usage = await pool.query(
      `INSERT INTO ai_usage (account_id, window_start, count) VALUES ($1, date_trunc('hour', NOW()), 1)
       ON CONFLICT (account_id, window_start) DO UPDATE SET count = ai_usage.count + 1 RETURNING count`,
      [account.id],
    );
    if (Number(usage.rows[0]?.count) > HOURLY_LIMIT) return json({ error: 'rate_limited' }, 429);
  }

  let body: { system?: unknown; prompt?: unknown };
  try {
    body = (await readJson(req, MAX_BODY)) as typeof body;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const { system, prompt } = body;
  if (typeof system !== 'string' || typeof prompt !== 'string' || !prompt.trim() || system.length > MAX_FIELD || prompt.length > MAX_FIELD) {
    return json({ error: 'bad_request' }, 400);
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const ask = () =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(8_500),
  }).catch(() => null);
  // Gemini a veces responde "mucha demanda" (503) un instante: se reintenta una
  // vez si hay tiempo (las funciones de Netlify tienen un límite de segundos).
  const started = Date.now();
  let upstream = await ask();
  if (upstream && (upstream.status === 503 || upstream.status === 500) && Date.now() - started < 3500) {
    console.error('gemini busy, retrying', upstream.status);
    await new Promise((r) => setTimeout(r, 600));
    upstream = await ask();
  }
  if (!upstream) {
    console.error('gemini unreachable');
    return json({ error: 'upstream_unreachable' }, 502);
  }
  if (!upstream.ok) {
    // Solo el motivo que da Google (nunca la clave ni el texto del usuario).
    const err = (await upstream.json().catch(() => null)) as { error?: { status?: string; message?: string } } | null;
    console.error('gemini error', upstream.status, err?.error?.status ?? '', (err?.error?.message ?? '').slice(0, 300));
  }
  if (!upstream.ok) return json({ error: 'upstream_error', status: upstream.status }, upstream.status === 429 ? 429 : 502);

  const data = (await upstream.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
  if (!text) return json({ error: 'empty_response' }, 502);
  return json({ text });
};

export const config: Config = { path: '/api/v1/generate' };
