/**
 * Proxy de Gemini en Netlify. Mismo protocolo que server/gemini-proxy.mjs:
 *   POST /api/v1/generate  { system, prompt } -> { text }
 * La clave de Gemini vive en las variables de entorno de Netlify
 * (GEMINI_API_KEY); la app solo conoce la URL y un token propio
 * (PROXY_ACCESS_TOKEN). No se guarda ni registra el contenido.
 */
import type { Config } from '@netlify/functions';
import { bearer, json, readJson, sameSecret } from '../lib/http';

const MAX_BODY = 64 * 1024;
const MAX_FIELD = 20_000;

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  const access = process.env.PROXY_ACCESS_TOKEN ?? '';
  if (!apiKey || access.length < 24) return json({ error: 'not_configured', message: 'Faltan GEMINI_API_KEY o PROXY_ACCESS_TOKEN en Netlify' }, 503);
  const token = bearer(req);
  if (!token || !sameSecret(token, access)) return json({ error: 'unauthorized' }, 401);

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

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!upstream) return json({ error: 'upstream_unreachable' }, 502);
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
