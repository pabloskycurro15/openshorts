/**
 * API de la Bóveda de apps (un solo propietario).
 *
 *   GET    /api/state              -> { setup, authed }
 *   POST   /api/setup   { code }   -> crea el código de acceso (solo la primera vez)
 *   POST   /api/login   { code }   -> abre sesión (cookie HttpOnly)
 *   POST   /api/logout
 *   GET    /api/items              -> { items: [{ id, ...data }] }
 *   PUT    /api/items/:id  {data}  -> guarda/actualiza
 *   DELETE /api/items/:id
 *   POST   /api/files   (cuerpo = archivo; cabeceras x-file-name, content-type) — hasta 4 MB
 *   POST   /api/files/init · PUT /api/files/:id/part/:n · POST /api/files/:id/done — hasta 64 MB por partes
 *   GET    /api/files/:id/meta · GET /api/files/:id/part/:n
 *   GET    /api/files/:id
 *   DELETE /api/files/:id
 *
 * El código se guarda como hash scrypt; tras 5 fallos se bloquea 15 minutos.
 * Enlaces y notas en Netlify DB; archivos en Netlify Blobs.
 */
import type { Config } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const MAX_FILE = 4 * 1024 * 1024; // límite real del cuerpo de una función de Netlify
const MAX_ITEM = 64 * 1024;
const PART_SIZE = 3 * 1024 * 1024; // cada petición por debajo del límite de Netlify
const MAX_BIG_FILE = 64 * 1024 * 1024;
const MAX_PARTS = Math.ceil(MAX_BIG_FILE / PART_SIZE);

interface FileMeta { contentType?: string; name?: string; size?: number }

function fileResponse(data: ReadableStream | null, meta: FileMeta): Response {
  const type = meta.contentType || 'application/octet-stream';
  // Solo se muestran en el navegador tipos seguros; el resto se descarga.
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf|video\/(mp4|webm)|audio\/(mpeg|wav)|text\/plain)$/.test(type);
  return new Response(data, {
    headers: {
      'Content-Type': inline ? type : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(meta.name || 'archivo')}`,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      ...(meta.size ? { 'Content-Length': String(meta.size) } : {}),
    },
  });
}
const COOKIE = 'bv';

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function scrypt(secret: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(secret, salt, 32, { N: 16384, r: 8, p: 1 }, (err: Error | null, key: Buffer) => (err ? reject(err) : resolve(key))),
  );
}

function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.trim();
  return c.length >= 4 && c.length <= 64 ? c : null;
}

function cookieToken(req: Request): string | null {
  const m = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)bv=([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : null;
}

const files = () => getStore({ name: 'boveda-files', consistency: 'strong' });

export default async (req: Request) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '').split('/');
  const [route, id] = parts;
  const pool = getDatabase().pool;
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  const setCookie = (token: string) => `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${secure}`;

  async function newSession(): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await pool.query('INSERT INTO vault_sessions (token_hash) VALUES ($1)', [sha256(token)]);
    return token;
  }
  async function authed(): Promise<boolean> {
    const token = cookieToken(req);
    if (!token) return false;
    const r = await pool.query('UPDATE vault_sessions SET last_seen = NOW() WHERE token_hash = $1 RETURNING 1', [sha256(token)]);
    return (r.rowCount ?? 0) > 0;
  }
  async function body(): Promise<any> {
    try {
      return await req.json();
    } catch {
      return null;
    }
  }

  if (route === 'state' && req.method === 'GET') {
    const owner = await pool.query('SELECT 1 FROM vault_owner WHERE id = 1');
    return json({ setup: (owner.rowCount ?? 0) > 0, authed: await authed() });
  }

  if (route === 'setup' && req.method === 'POST') {
    const code = cleanCode((await body())?.code);
    if (!code) return json({ error: 'bad_code' }, 400);
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(code, salt)).toString('hex');
    const r = await pool.query('INSERT INTO vault_owner (id, code_hash, code_salt) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [hash, salt]);
    if ((r.rowCount ?? 0) === 0) return json({ error: 'already_setup' }, 409);
    return json({ ok: true }, 200, { 'Set-Cookie': setCookie(await newSession()) });
  }

  if (route === 'login' && req.method === 'POST') {
    const code = cleanCode((await body())?.code);
    const owner = await pool.query('SELECT code_hash, code_salt, failed_attempts, locked_until FROM vault_owner WHERE id = 1');
    const o = owner.rows[0];
    if (!o) return json({ error: 'not_setup' }, 409);
    if (o.locked_until && new Date(o.locked_until).getTime() > Date.now()) return json({ error: 'locked' }, 429);
    const ok = !!code && timingSafeEqual(await scrypt(code, o.code_salt), Buffer.from(o.code_hash, 'hex'));
    if (!ok) {
      await pool.query(
        `UPDATE vault_owner SET failed_attempts = CASE WHEN failed_attempts + 1 >= $1 THEN 0 ELSE failed_attempts + 1 END,
           locked_until = CASE WHEN failed_attempts + 1 >= $1 THEN NOW() + ($2 || ' minutes')::interval ELSE locked_until END
         WHERE id = 1`,
        [MAX_ATTEMPTS, String(LOCK_MINUTES)],
      );
      return json({ error: 'wrong_code' }, 401);
    }
    await pool.query('UPDATE vault_owner SET failed_attempts = 0, locked_until = NULL WHERE id = 1');
    return json({ ok: true }, 200, { 'Set-Cookie': setCookie(await newSession()) });
  }

  if (route === 'logout' && req.method === 'POST') {
    const token = cookieToken(req);
    if (token) await pool.query('DELETE FROM vault_sessions WHERE token_hash = $1', [sha256(token)]);
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}` });
  }

  // A partir de aquí, todo requiere sesión.
  if (!(await authed())) return json({ error: 'unauthorized' }, 401);
  const validId = typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);

  if (route === 'items') {
    if (req.method === 'GET' && !id) {
      const r = await pool.query('SELECT id, data FROM vault_items ORDER BY updated_at DESC');
      return json({ items: r.rows.map((row: { id: string; data: Record<string, unknown> }) => ({ ...row.data, id: row.id })) });
    }
    if (!validId) return json({ error: 'bad_id' }, 400);
    if (req.method === 'PUT') {
      const data = (await body())?.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) return json({ error: 'bad_request' }, 400);
      const text = JSON.stringify(data);
      if (text.length > MAX_ITEM) return json({ error: 'too_large' }, 413);
      await pool.query(
        `INSERT INTO vault_items (id, data, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [id, text],
      );
      return json({ ok: true });
    }
    if (req.method === 'DELETE') {
      await pool.query('DELETE FROM vault_items WHERE id = $1', [id]);
      return json({ ok: true });
    }
  }

  if (route === 'files') {
    const store = files();
    const sub = parts[2];
    const n = parts[3] !== undefined ? Number(parts[3]) : NaN;
    const validPart = Number.isInteger(n) && n >= 0 && n < MAX_PARTS;

    // Archivo pequeño en una sola petición (también los guardados antes).
    if (req.method === 'POST' && !id) {
      const buf = await req.arrayBuffer();
      if (buf.byteLength === 0) return json({ error: 'empty' }, 400);
      if (buf.byteLength > MAX_FILE) return json({ error: 'too_large' }, 413);
      const fileId = 'f' + randomBytes(12).toString('base64url');
      const contentType = (req.headers.get('content-type') || 'application/octet-stream').slice(0, 120);
      const name = decodeURIComponent(req.headers.get('x-file-name') || 'archivo').slice(0, 200);
      await store.set(fileId, buf, { metadata: { contentType, name, size: buf.byteLength } });
      return json({ id: fileId, sizeBytes: buf.byteLength, contentType });
    }
    // Archivo grande por partes: init -> part/N (x veces) -> done.
    if (req.method === 'POST' && id === 'init') {
      return json({ id: 'f' + randomBytes(12).toString('base64url'), partSize: PART_SIZE, maxSize: MAX_BIG_FILE });
    }
    if (!validId) return json({ error: 'bad_id' }, 400);
    if (sub === 'part' && req.method === 'PUT') {
      if (!validPart) return json({ error: 'bad_part' }, 400);
      const buf = await req.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > MAX_FILE) return json({ error: 'too_large' }, 413);
      await store.set(`${id}/p${n}`, buf);
      return json({ ok: true });
    }
    if (sub === 'done' && req.method === 'POST') {
      const info = await body();
      const count = Number(info?.parts);
      const size = Number(info?.size);
      if (!Number.isInteger(count) || count < 1 || count > MAX_PARTS || !(size > 0) || size > MAX_BIG_FILE) return json({ error: 'bad_request' }, 400);
      for (let i = 0; i < count; i++) {
        if (!(await store.getMetadata(`${id}/p${i}`))) return json({ error: 'missing_part', part: i }, 409);
      }
      const meta = {
        name: String(info?.name || 'archivo').slice(0, 200),
        contentType: String(info?.contentType || 'application/octet-stream').slice(0, 120),
        size,
        parts: count,
      };
      await store.setJSON(`${id}/meta`, meta);
      return json({ id, sizeBytes: size, contentType: meta.contentType });
    }
    if (req.method === 'GET') {
      // Formato antiguo (una sola pieza)
      if (!sub) {
        const entry = await store.getWithMetadata(id, { type: 'stream' });
        if (entry) return fileResponse(entry.data, entry.metadata as FileMeta);
      }
      const meta = (await store.get(`${id}/meta`, { type: 'json' })) as (FileMeta & { parts: number }) | null;
      if (sub === 'meta') {
        if (meta) return json(meta);
        const legacy = await store.getMetadata(id);
        return legacy ? json({ ...(legacy.metadata as FileMeta), parts: 0 }) : json({ error: 'not_found' }, 404);
      }
      if (!meta) return json({ error: 'not_found' }, 404);
      if (sub === 'part') {
        if (!validPart || n >= meta.parts) return json({ error: 'bad_part' }, 400);
        const part = await store.get(`${id}/p${n}`, { type: 'stream' });
        if (!part) return json({ error: 'not_found' }, 404);
        return new Response(part, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=86400' } });
      }
      // Archivo completo: se envían las partes seguidas (útil para imágenes y archivos medianos).
      let i = 0;
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (i >= meta.parts) return controller.close();
          const buf = await store.get(`${id}/p${i++}`, { type: 'arrayBuffer' });
          if (!buf) return controller.error(new Error('missing part'));
          controller.enqueue(new Uint8Array(buf));
        },
      });
      return fileResponse(stream, meta);
    }
    if (req.method === 'DELETE') {
      await store.delete(id);
      const { blobs } = await store.list({ prefix: `${id}/` });
      await Promise.all(blobs.map((bl) => store.delete(bl.key)));
      return json({ ok: true });
    }
  }

  return json({ error: 'not_found' }, 404);
};

export const config: Config = { path: '/api/*' };
