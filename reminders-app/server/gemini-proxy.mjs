#!/usr/bin/env node
/**
 * Proxy mínimo para Gemini (sin dependencias, Node 18+).
 *
 * Mantiene la clave de Gemini en el servidor: la app solo conoce la URL del
 * proxy y un token de acceso propio (PROXY_ACCESS_TOKEN), que el usuario
 * introduce en Ajustes > IA y se guarda en el almacenamiento seguro del móvil.
 *
 * Endpoints:
 *   GET  /health        -> { ok: true, model }
 *   POST /v1/generate   -> body { system: string, prompt: string } -> { text: string }
 *
 * Variables de entorno (ver server/.env.example):
 *   GEMINI_API_KEY        (obligatoria)
 *   PROXY_ACCESS_TOKEN    (obligatoria, mínimo 24 caracteres)
 *   GEMINI_MODEL          (opcional, por defecto gemini-3.5-flash-lite)
 *   PORT                  (opcional, por defecto 8787)
 *   HOST                  (opcional, por defecto 0.0.0.0)
 *   RATE_LIMIT_PER_MINUTE (opcional, por defecto 30 peticiones/minuto por IP)
 *
 * El proxy NO guarda ni registra el contenido de las peticiones.
 * Despliégalo detrás de HTTPS (reverse proxy, PaaS, etc.).
 */
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const API_KEY = process.env.GEMINI_API_KEY ?? '';
const ACCESS_TOKEN = process.env.PROXY_ACCESS_TOKEN ?? '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE || 30);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_FIELD_CHARS = 20_000;
const UPSTREAM_TIMEOUT_MS = 25_000;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;

if (!API_KEY) {
  console.error('Falta GEMINI_API_KEY. Copia server/.env.example y configúrala.');
  process.exit(1);
}
if (ACCESS_TOKEN.length < 24) {
  console.error('PROXY_ACCESS_TOKEN debe tener al menos 24 caracteres (genera uno con: openssl rand -hex 32).');
  process.exit(1);
}

// --- Límite de peticiones por IP (ventana fija de 60 s, en memoria) ---
const buckets = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b || now - b.start > 60_000) {
    buckets.set(ip, { start: now, count: 1 });
    return false;
  }
  b.count += 1;
  return b.count > RATE_LIMIT;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, b] of buckets) if (now - b.start > 60_000) buckets.delete(ip);
}, 60_000).unref();

function authorized(req) {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  const given = Buffer.from(match[1]);
  const expected = Buffer.from(ACCESS_TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function generate(system, prompt) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(GEMINI_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    const raw = await upstream.text();
    if (!upstream.ok) {
      // No se reenvía el cuerpo de Google (puede incluir detalles de la cuenta).
      console.warn(`Gemini respondió ${upstream.status}`);
      const status = upstream.status === 429 ? 429 : 502;
      return { status, body: { error: upstream.status === 429 ? 'rate_limited' : 'upstream_error', upstreamStatus: upstream.status } };
    }
    const data = JSON.parse(raw);
    if (data?.promptFeedback?.blockReason) return { status: 422, body: { error: 'blocked', reason: data.promptFeedback.blockReason } };
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('') : '';
    if (!text) return { status: 502, body: { error: 'empty_response' } };
    return { status: 200, body: { text } };
  } catch (e) {
    return { status: e?.name === 'AbortError' ? 504 : 502, body: { error: e?.name === 'AbortError' ? 'timeout' : 'upstream_unreachable' } };
  } finally {
    clearTimeout(timer);
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const ip = req.socket.remoteAddress ?? 'unknown';

  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, model: MODEL });
  if (url.pathname !== '/v1/generate') return send(res, 404, { error: 'not_found' });
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });
  if (rateLimited(ip)) return send(res, 429, { error: 'rate_limited' });

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch (e) {
    return send(res, e?.status ?? 400, { error: e?.status === 413 ? 'body_too_large' : 'invalid_json' });
  }
  const { system, prompt } = payload ?? {};
  if (typeof system !== 'string' || typeof prompt !== 'string' || !prompt.trim()) {
    return send(res, 400, { error: 'invalid_body', expected: '{ system: string, prompt: string }' });
  }
  if (system.length > MAX_FIELD_CHARS || prompt.length > MAX_FIELD_CHARS) return send(res, 413, { error: 'body_too_large' });

  const result = await generate(system, prompt);
  send(res, result.status, result.body);
});

server.listen(PORT, HOST, () => {
  console.log(`Proxy de Gemini escuchando en http://${HOST}:${PORT} (modelo ${MODEL})`);
});
