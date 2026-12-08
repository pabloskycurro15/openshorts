/**
 * Sincronización opcional entre dispositivos (Netlify Database / Postgres).
 *
 *   POST   /api/v1/sync  { since, items[] } -> { items[], cursor, more }
 *   DELETE /api/v1/sync                      -> borra todo el espacio
 *
 * Autenticación: "Authorization: Bearer <código de sincronización>". El
 * servidor solo guarda el SHA-256 del código (espacio), nunca el código.
 * Conflictos: gana el cambio con la marca de tiempo más reciente.
 */
import type { Config } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { bearer, json, readJson, sha256 } from '../lib/http';

const MAX_BODY = 2 * 1024 * 1024;
const MAX_ITEMS = 500;
const MAX_ITEM_BYTES = 32 * 1024;
const PAGE = 1000;

interface InItem {
  id: string;
  updatedAt: string;
  deleted: boolean;
  data: unknown;
}

function validItems(raw: unknown): InItem[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null;
  const out: InItem[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') return null;
    const { id, updatedAt, deleted, data } = it as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null;
    if (typeof updatedAt !== 'string' || Number.isNaN(Date.parse(updatedAt))) return null;
    if (typeof deleted !== 'boolean') return null;
    if (!deleted && (!data || typeof data !== 'object' || JSON.stringify(data).length > MAX_ITEM_BYTES)) return null;
    out.push({ id, updatedAt, deleted, data: deleted ? null : data });
  }
  return out;
}

export default async (req: Request) => {
  const code = bearer(req);
  if (!code || code.length < 32 || code.length > 128) return json({ error: 'unauthorized' }, 401);
  const space = sha256(code);
  const db = getDatabase();

  if (req.method === 'DELETE') {
    await db.sql`DELETE FROM sync_items WHERE space_id = ${space}`;
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  let body: { since?: unknown; items?: unknown };
  try {
    body = (await readJson(req, MAX_BODY)) as typeof body;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const since = typeof body.since === 'number' && Number.isInteger(body.since) && body.since >= 0 ? body.since : 0;
  const items = validItems(body.items ?? []);
  if (!items) return json({ error: 'bad_request' }, 400);

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // Serializa por espacio: los números de secuencia se confirman en orden.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [space]);
    for (const it of items) {
      await client.query(
        `INSERT INTO sync_items (space_id, item_id, data, deleted, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, $5)
         ON CONFLICT (space_id, item_id) DO UPDATE
           SET data = EXCLUDED.data, deleted = EXCLUDED.deleted, updated_at = EXCLUDED.updated_at,
               server_seq = nextval(pg_get_serial_sequence('sync_items', 'server_seq'))
         WHERE sync_items.updated_at < EXCLUDED.updated_at`,
        [space, it.id, it.data === null ? null : JSON.stringify(it.data), it.deleted, it.updatedAt],
      );
    }
    const res = await client.query(
      `SELECT item_id, data, deleted, updated_at, server_seq FROM sync_items
       WHERE space_id = $1 AND server_seq > $2 ORDER BY server_seq LIMIT ${PAGE + 1}`,
      [space, since],
    );
    await client.query('COMMIT');
    const rows = res.rows.slice(0, PAGE) as { item_id: string; data: unknown; deleted: boolean; updated_at: Date; server_seq: string }[];
    return json({
      items: rows.map((r) => ({ id: r.item_id, data: r.data, deleted: r.deleted, updatedAt: new Date(r.updated_at).toISOString() })),
      cursor: rows.length ? Number(rows[rows.length - 1].server_seq) : since,
      more: res.rows.length > PAGE,
    });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('sync failed', e instanceof Error ? e.message : e);
    return json({ error: 'server_error' }, 500);
  } finally {
    client.release();
  }
};

export const config: Config = { path: '/api/v1/sync' };
