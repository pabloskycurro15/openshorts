import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { LockSecret, PasskeyLoginRequest, PasskeyRegisterRequest, type Principal } from '@jarvis/shared';
import type { Jarvis } from '../app';
import { LockError } from '../security/lock';

const USER: Principal = { kind: 'user', id: 'owner' };
export const SESSION_HEADER = 'x-jarvis-session';
export const sessionOf = (req: { headers: Record<string, unknown>; url: string; query: unknown }): string | undefined => {
  const h = req.headers[SESSION_HEADER];
  if (typeof h === 'string') return h;
  return req.url.startsWith('/api/events') ? (req.query as { session?: string }).session : undefined;
};

/** Lo único que responde con la pantalla bloqueada (nada de esto enseña datos personales). */
const OPEN = new Set(['/api/ping', '/api/health', '/api/lock/public', '/api/lock/wake', '/api/lock/unlock', '/api/lock/passkey/login', '/api/lock/passkey/login/challenge', '/api/lock/emergency']);
export const openWhileLocked = (url: string) => OPEN.has(url.split('?')[0]!);

/** Origen de la página, solo si es la que sirve este mismo núcleo (WebAuthn está atado al sitio). */
function originOf(req: FastifyRequest): string {
  const o = req.headers.origin;
  if (!o) throw new LockError('El navegador no ha dicho desde dónde pides la huella');
  const u = new URL(o);
  if (u.host !== req.headers.host) throw new LockError('Origen no permitido');
  if (/^[\d.]+$/.test(u.hostname) || u.hostname.startsWith('[')) throw new LockError('Los navegadores no permiten la huella en una dirección con números (IP). Abre JARVIS con «localhost» o con un dominio https.');
  return u.origin;
}
const host = (req: FastifyRequest) => { try { return new URL(req.headers.origin ?? `http://${req.headers.host}`).hostname; } catch { return ''; } };
const deviceOf = (req: FastifyRequest) => {
  const d = (req as FastifyRequest & { device?: { name: string } }).device;
  if (d) return d.name;
  const ua = String(req.headers['user-agent'] ?? '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Equipo';
  return /Electron/.test(ua) ? `App en ${os}` : `Navegador en ${os}`;
};

/** Bloqueo, sesiones, huella (WebAuthn), palmada y estados del sistema. */
export function registerLockRoutes(app: FastifyInstance, j: Jarvis) {
  const L = j.lock;
  const guard = async <T>(reply: { code(n: number): { send(x: unknown): unknown } }, fn: () => T | Promise<T>) => {
    try { return await fn(); } catch (err) {
      if (err instanceof LockError) return reply.code(err.code === 'wait' ? 429 : err.code === 'setup' ? 409 : 403).send({ error: err.message, code: `lock_${err.code}` });
      throw err;
    }
  };

  app.get('/api/lock/public', async (req) => L.publicStatus(sessionOf(req), host(req)));
  app.post('/api/lock/wake', async (req) => ({ awake: L.wake(z.object({ how: z.enum(['sound', 'open']) }).parse(req.body).how), state: j.state.state }));
  app.post('/api/lock/unlock', async (req, reply) => guard(reply, () => ({ session: L.unlock(z.object({ secret: LockSecret }).parse(req.body).secret, deviceOf(req)) })));
  app.post('/api/lock/passkey/login/challenge', async (req, reply) => guard(reply, () => {
    const rpId = new URL(originOf(req)).hostname;
    const ids = L.passkeyIds(rpId);
    if (!ids.length) throw new LockError('No hay huella registrada para esta dirección', 'setup');
    return { challenge: L.challenge('login'), rpId, ids };
  }));
  app.post('/api/lock/passkey/login', async (req, reply) => guard(reply, () => ({ session: L.loginPasskey(PasskeyLoginRequest.parse(req.body), originOf(req), deviceOf(req)) })));
  // Parar todo se puede sin desbloquear; reanudarlo, no.
  app.post('/api/lock/emergency', async () => { await j.emergency(USER, true); return { lockdown: true }; });

  app.get('/api/lock', async (req) => L.status(sessionOf(req), host(req)));
  app.get('/api/lock/access-log', async () => L.accessLog());
  app.put('/api/lock/settings', async (req) => L.updateSettings(USER, req.body));
  app.post('/api/lock/secret', async (req, reply) => guard(reply, () => {
    const b = z.object({ secret: LockSecret, current: LockSecret.optional() }).parse(req.body);
    const first = !L.enabled();
    L.setSecret(USER, b.secret, b.current);
    // Quien acaba de crear el PIN ya está identificado: se queda dentro.
    return first ? { session: L.unlock(b.secret, deviceOf(req)) } : { ok: true };
  }));
  app.post('/api/lock/disable', async (req, reply) => guard(reply, () => { L.disable(USER, z.object({ current: LockSecret }).parse(req.body).current); return { ok: true }; }));
  app.post('/api/lock/now', async (req) => { L.lock(sessionOf(req)); return { ok: true }; });
  app.post('/api/lock/touch', async (req) => ({ ok: L.touch(sessionOf(req)) }));
  app.delete('/api/lock/sessions/:id', async (req) => ({ revoked: L.revoke(USER, (req.params as { id: string }).id) }));
  app.post('/api/lock/passkey/register/challenge', async (req, reply) => guard(reply, () => ({ challenge: L.challenge('register'), rpId: new URL(originOf(req)).hostname, exclude: L.passkeyIds(new URL(originOf(req)).hostname) })));
  app.post('/api/lock/passkey/register', async (req, reply) => guard(reply, () => L.registerPasskey(USER, PasskeyRegisterRequest.parse(req.body), originOf(req))));
  app.delete('/api/lock/passkey/:id', async (req) => ({ deleted: L.removePasskey(USER, (req.params as { id: string }).id) }));

  app.get('/api/system/state', async () => j.state.view());
  app.post('/api/system/maintenance', async (req) => {
    const { on } = z.object({ on: z.boolean() }).parse(req.body);
    j.proactive.set(USER, on);
    j.state.dispatch(on ? 'maintenance_on' : 'maintenance_off');
    return j.state.view();
  });
}
