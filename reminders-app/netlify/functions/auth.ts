/**
 * Cuentas de usuario.
 *   POST   /api/v1/auth/register  { name, number } -> { token, account }
 *   POST   /api/v1/auth/login     { name, number } -> { token, account }
 *   GET    /api/v1/auth/me                         -> { account }
 *   POST   /api/v1/auth/logout                     -> { ok }
 *   DELETE /api/v1/auth/account                    -> borra la cuenta y todos sus datos
 */
import type { Config } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { handleAuth } from '../lib/authRoutes';

export default async (req: Request) => handleAuth(getDatabase().pool, req);

export const config: Config = {
  path: ['/api/v1/auth/register', '/api/v1/auth/login', '/api/v1/auth/me', '/api/v1/auth/logout', '/api/v1/auth/account'],
};
