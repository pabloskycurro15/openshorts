/**
 * Notificaciones push de la web instalada (PWA).
 *   GET    /api/v1/push/key        -> { publicKey }        (clave pública VAPID)
 *   POST   /api/v1/push/subscribe  { endpoint, keys }      (guardar suscripción del navegador)
 *   DELETE /api/v1/push/subscribe  { endpoint }
 *   PUT    /api/v1/push/schedule   { items: [{ id, fireAt, title, body }] }
 * La app calcula sus próximos avisos y los sube; la función programada
 * push-send.ts los envía a su hora aunque la app esté cerrada.
 */
import type { Config } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { accountFromRequest } from '../lib/auth';
import { json, readJson } from '../lib/http';
import { markDirty } from '../lib/nextFire';

const MAX_ITEMS = 200;

export default async (req: Request) => {
  const route = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop();
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? '';
  if (route === 'key') return publicKey ? json({ publicKey }) : json({ error: 'not_configured' }, 503);

  const pool = getDatabase().pool;
  const account = await accountFromRequest(pool, req);
  if (!account) return json({ error: 'unauthorized' }, 401);

  let body: any;
  try {
    body = await readJson(req, 256 * 1024);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  if (route === 'subscribe') {
    const endpoint = typeof body?.endpoint === 'string' && /^https:\/\//.test(body.endpoint) && body.endpoint.length < 1000 ? body.endpoint : null;
    if (!endpoint) return json({ error: 'bad_request' }, 400);
    if (req.method === 'DELETE') {
      await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND account_id = $2', [endpoint, account.id]);
      return json({ ok: true });
    }
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;
    if (req.method !== 'POST' || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return json({ error: 'bad_request' }, 400);
    await pool.query(
      `INSERT INTO push_subscriptions (endpoint, account_id, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET account_id = EXCLUDED.account_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [endpoint, account.id, p256dh, auth],
    );
    return json({ ok: true });
  }

  if (route === 'schedule' && req.method === 'PUT') {
    const raw = Array.isArray(body?.items) ? body.items : null;
    if (!raw || raw.length > MAX_ITEMS) return json({ error: 'bad_request' }, 400);
    const items = raw
      .filter((it: any) => typeof it?.id === 'string' && it.id.length <= 200 && typeof it.title === 'string' && typeof it.body === 'string' && !Number.isNaN(Date.parse(it.fireAt)))
      .map((it: any) => [it.id, new Date(it.fireAt).toISOString(), it.title.slice(0, 200), it.body.slice(0, 500)]);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Se sustituye lo pendiente; lo ya enviado se conserva para no repetirlo.
      await client.query(`DELETE FROM push_schedule WHERE account_id = $1 AND (sent_at IS NULL OR fire_at < NOW() - INTERVAL '2 days')`, [account.id]);
      for (const [id, fireAt, title, text] of items) {
        await client.query(
          `INSERT INTO push_schedule (account_id, notif_id, fire_at, title, body) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (account_id, notif_id) DO NOTHING`,
          [account.id, id, fireAt, title, text],
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      console.error('push schedule failed', e instanceof Error ? e.message : e);
      return json({ error: 'server_error' }, 500);
    } finally {
      client.release();
    }
    // Aviso a la función de cada minuto de que hay cambios (después de guardar).
    // Si no se puede, se responde error para que la app lo reintente: así
    // ningún aviso nuevo se queda sin enviar.
    const marked = await markDirty(getStore({ name: 'push-state', consistency: 'strong' }));
    if (!marked) return json({ error: 'server_error' }, 503);
    return json({ ok: true, count: items.length });
  }

  return json({ error: 'not_found' }, 404);
};

export const config: Config = { path: ['/api/v1/push/key', '/api/v1/push/subscribe', '/api/v1/push/schedule'] };
