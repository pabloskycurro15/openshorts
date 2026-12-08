import { accountFromRequest, cleanName, cleanNumber, createSession, hashNumber, LOCK_MINUTES, MAX_ATTEMPTS, nameKey, syncSpace, verifyNumber, type Queryable } from './auth';
import { bearer, json, readJson, sha256 } from './http';

interface Pool extends Queryable {
  connect(): Promise<Queryable & { release(): void }>;
}

async function credentials(req: Request) {
  let body: { name?: unknown; number?: unknown };
  try {
    body = (await readJson(req, 4096)) as typeof body;
  } catch {
    return null;
  }
  const name = cleanName(body?.name);
  const number = cleanNumber(body?.number);
  return { name, number };
}

export async function handleAuth(db: Pool, req: Request): Promise<Response> {
  const route = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop();
  try {
    if (route === 'register' && req.method === 'POST') {
      const c = await credentials(req);
      if (!c?.name) return json({ error: 'invalid_name', message: 'El nombre debe tener entre 2 y 30 letras o números.' }, 400);
      if (!c.number) return json({ error: 'invalid_number', message: 'El número debe tener entre 6 y 15 cifras.' }, 400);
      const { hash, salt } = await hashNumber(c.number);
      const res = await db.query(
        `INSERT INTO accounts (name, name_key, pin_hash, pin_salt, last_login_at) VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (name_key) DO NOTHING RETURNING id, name`,
        [c.name, nameKey(c.name), hash, salt],
      );
      if (!res.rows[0]) return json({ error: 'name_taken', message: 'Ese nombre ya está registrado. Elige otro o entra con tu número.' }, 409);
      const account = { id: String(res.rows[0].id), name: String(res.rows[0].name) };
      return json({ token: await createSession(db, account.id), account }, 201);
    }

    if (route === 'login' && req.method === 'POST') {
      const c = await credentials(req);
      const invalid = json({ error: 'invalid_credentials', message: 'Nombre o número incorrectos.' }, 401);
      if (!c?.name || !c.number) return invalid;
      const res = await db.query('SELECT id, name, pin_hash, pin_salt, failed_attempts, locked_until FROM accounts WHERE name_key = $1', [nameKey(c.name)]);
      const row = res.rows[0];
      if (!row) return invalid;
      if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
        return json({ error: 'locked', message: `Demasiados intentos. Prueba de nuevo en ${LOCK_MINUTES} minutos.` }, 429);
      }
      if (!(await verifyNumber(c.number, row.pin_salt, row.pin_hash))) {
        const attempts = Number(row.failed_attempts) + 1;
        await db.query(
          attempts >= MAX_ATTEMPTS
            ? `UPDATE accounts SET failed_attempts = 0, locked_until = NOW() + INTERVAL '${LOCK_MINUTES} minutes' WHERE id = $1`
            : 'UPDATE accounts SET failed_attempts = failed_attempts + 1 WHERE id = $1',
          [row.id],
        );
        return invalid;
      }
      await db.query('UPDATE accounts SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1', [row.id]);
      const account = { id: String(row.id), name: String(row.name) };
      return json({ token: await createSession(db, account.id), account });
    }

    const account = await accountFromRequest(db, req);
    if (!account) return json({ error: 'unauthorized' }, 401);

    if (route === 'me' && req.method === 'GET') return json({ account });

    if (route === 'logout' && req.method === 'POST') {
      await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(bearer(req) ?? '')]);
      return json({ ok: true });
    }

    if (route === 'account' && req.method === 'DELETE') {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM sync_items WHERE space_id = $1', [syncSpace(account.id)]);
        await client.query('DELETE FROM accounts WHERE id = $1', [account.id]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
      return json({ ok: true });
    }

    return json({ error: 'not_found' }, 404);
  } catch (e) {
    console.error('auth failed', e instanceof Error ? e.message : e);
    return json({ error: 'server_error' }, 500);
  }
}
