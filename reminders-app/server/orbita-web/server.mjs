/**
 * Servidor web de Órbita (para alojamientos con Node, como Ample).
 *
 * - Sirve la web ya compilada (carpeta ./public = salida de `expo export`) como
 *   app de una sola página, con las cabeceras que necesita SQLite en el navegador.
 * - /api/v1/generate y /api/v1/extract → reenvía a la función «orbita-ai» de
 *   Supabase (allí vive la clave de Gemini). Aquí no hay ninguna clave de IA.
 * - /api/v1/push/key → clave pública de avisos (VAPID_PUBLIC_KEY).
 * - POST /api/v1/push/tick → envía los avisos que ya tocan (lo llama Supabase cada
 *   minuto con pg_cron; como mucho una vez cada 20 s).
 * - POST /internal/push-send → lo mismo, para el programador de Ample
 *   (cabecera Ample-Job-Token = AMPLE_JOB_TOKEN).
 *
 * Variables: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_CRON_SECRET,
 * y opcionales SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendNotification, setVapidDetails } from 'web-push';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 8080);
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://idkwbdiedsktfqgehowr.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_ndWxwg_dNTxomzDIK1O4LQ_OdAPVRne';
const MAX_PROXY_BODY = 6 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const BASE_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...BASE_HEADERS, ...headers });
  res.end(body);
}
const json = (res, status, data) => send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

function sameSecret(a, b) {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return b.length > 0 && timingSafeEqual(x, y);
}

async function readBody(req, max) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw new Error('too_large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

// ------------------------------------------------------------------ IA (proxy)
async function proxyAi(req, res, route) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
  let body;
  try {
    body = await readBody(req, MAX_PROXY_BODY);
  } catch {
    return json(res, 413, { error: 'too_large' });
  }
  const upstream = await fetch(`${SUPABASE_URL}/functions/v1/orbita-ai/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: req.headers.authorization || '', apikey: SUPABASE_KEY },
    body,
    signal: AbortSignal.timeout(55_000),
  }).catch(() => null);
  if (!upstream) return json(res, 502, { error: 'upstream_unreachable' });
  const text = await upstream.text();
  send(res, upstream.status, text, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}

// ------------------------------------------------------------------ Avisos push
async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!r) return { ok: false, status: 0, data: null };
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
}

/**
 * Un urgente (abre /alarm/…) se envía varias veces seguidas con la misma etiqueta:
 * es la forma de que insista, porque una web no puede elegir el sonido del aviso.
 */
const ALARM_BURST = 3;
const ALARM_BURST_GAP_MS = 6000;

let sending = false;
let lastTick = 0;
async function pushSend() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const secret = process.env.PUSH_CRON_SECRET ?? '';
  if (!publicKey || !privateKey || secret.length < 32) return { error: 'push_not_configured' };
  if (sending) return { skipped: true };
  sending = true;
  try {
    setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:avisos@orbita.invalid', publicKey, privateKey);
    const claimed = await rpc('claim_push_jobs', { p_secret: secret, p_limit: 500 });
    if (!claimed.ok) return { error: 'claim_failed', status: claimed.status };
    const jobs = Array.isArray(claimed.data) ? claimed.data : [];
    let sent = 0;
    let gone = 0;
    await Promise.all(
      jobs.map(async (job) => {
        const url = typeof job.url === 'string' && job.url.startsWith('/') ? job.url : '/';
        try {
          await sendNotification(
            { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth } },
            JSON.stringify({ title: job.title, body: job.body, tag: job.tag, url }),
            { TTL: 600, urgency: 'high', timeout: 10_000 },
          );
          sent++;
          for (let i = 1; i < ALARM_BURST && url.startsWith('/alarm/'); i++) {
            await new Promise((r) => setTimeout(r, ALARM_BURST_GAP_MS));
            await sendNotification(
              { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth } },
              JSON.stringify({ title: job.title, body: job.body, tag: job.tag, url }),
              { TTL: 60, urgency: 'high', timeout: 10_000 },
            ).catch((e) => console.error('alarm repeat failed', e?.statusCode ?? 'network'));
          }
          await rpc('push_result', { p_secret: secret, p_endpoint: job.endpoint, p_gone: false });
        } catch (e) {
          const status = e?.statusCode;
          // 404/410: suscripción caducada. 401/403: hecha con otras claves (p. ej. la web antigua): no servirá nunca.
          if (status === 404 || status === 410 || status === 401 || status === 403) {
            gone++;
            await rpc('push_result', { p_secret: secret, p_endpoint: job.endpoint, p_gone: true });
          } else console.error('push failed', status ?? 'network');
        }
      }),
    );
    if (new Date().getUTCMinutes() === 0) await rpc('push_cleanup', { p_secret: secret });
    if (jobs.length) console.log(`push: ${jobs.length} trabajos, ${sent} enviados, ${gone} dados de baja`);
    return { jobs: jobs.length, sent, gone };
  } finally {
    sending = false;
  }
}

// ------------------------------------------------------------------ Estáticos
async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  // Algunos alojamientos descartan las carpetas «node_modules» al subir: los
  // recursos de Expo se empaquetan en assets/_nm y se sirven en su ruta original.
  const mapped = pathname.startsWith('/assets/node_modules/') ? '/assets/_nm/' + pathname.slice('/assets/node_modules/'.length) : pathname;
  const safe = normalize(decodeURIComponent(mapped)).replace(/^(\.\.[/\\])+/, '');
  let file = join(ROOT, safe);
  if (!file.startsWith(ROOT)) return send(res, 400, 'Bad request');
  let st = await stat(file).catch(() => null);
  if (st?.isDirectory()) {
    file = join(file, 'index.html');
    st = await stat(file).catch(() => null);
  }
  // App de una sola página: lo que no es un archivo sirve index.html.
  if (!st) {
    if (extname(safe)) return send(res, 404, 'Not found');
    file = join(ROOT, 'index.html');
  }
  const ext = extname(file);
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream' };
  if (pathname.startsWith('/_expo/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  else if (pathname === '/sw.js') Object.assign(headers, { 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' });
  else if (ext === '.html' || !ext) headers['Cache-Control'] = 'no-cache';
  const data = await readFile(file);
  send(res, 200, req.method === 'HEAD' ? undefined : data, headers);
}

createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/api/health') return json(res, 200, { ok: true });
    if (pathname === '/api/v1/generate') return await proxyAi(req, res, 'generate');
    if (pathname === '/api/v1/extract') return await proxyAi(req, res, 'extract');
    if (pathname === '/api/v1/push/key') {
      const k = process.env.VAPID_PUBLIC_KEY;
      return k ? json(res, 200, { publicKey: k }) : json(res, 503, { error: 'not_configured' });
    }
    // Disparador público (Supabase lo llama cada minuto). Solo envía los avisos que ya
    // tocan, así que no necesita secreto; se limita a una ejecución cada 20 s.
    if (pathname === '/api/v1/push/tick') {
      if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
      const now = Date.now();
      if (now - lastTick < 20_000) return json(res, 200, { skipped: true });
      lastTick = now;
      return json(res, 200, await pushSend());
    }
    if (pathname === '/internal/push-send') {
      if (req.method !== 'POST' || !sameSecret(req.headers['ample-job-token'] ?? '', process.env.AMPLE_JOB_TOKEN ?? '')) return json(res, 404, { error: 'not_found' });
      return json(res, 200, await pushSend());
    }
    if (pathname.startsWith('/api/')) return json(res, 404, { error: 'not_found' });
    return await serveStatic(req, res, pathname);
  } catch (e) {
    console.error('request failed', e?.message);
    if (!res.headersSent) json(res, 500, { error: 'server_error' });
  }
}).listen(PORT, '0.0.0.0', () => console.log(`Órbita en el puerto ${PORT}`));
