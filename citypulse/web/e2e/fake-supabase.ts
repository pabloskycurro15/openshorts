import type { Page, Route } from '@playwright/test'

/**
 * Supabase FALSO para E2E. Reproduce lo justo de Auth, PostgREST y Functions para que la
 * app real (supabase-js incluido) funcione sin red. Los identificadores son de PRUEBA.
 */
export const FAKE_URL = 'https://e2e.supabase.test'
export const ADMIN = { id: '11111111-1111-4111-8111-111111111111', email: 'admin@e2e.test', password: 'correcta-e2e' }
export const OTHER = { id: '22222222-2222-4222-8222-222222222222', email: 'otro@e2e.test', password: 'correcta-e2e' }

export interface FakeOptions {
  /** Respuestas de RPC por nombre; las ausentes devuelven un error PostgREST (la UI debe mostrarlo, no romperse). */
  rpc?: Record<string, unknown>
  /** Filas por tabla (GET /rest/v1/<tabla>). Las ausentes devuelven []. */
  tables?: Record<string, unknown[]>
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const fakeJwt = (u: { id: string; email: string }) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.e2e`
const userJson = (u: { id: string; email: string }) => ({
  id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
})

const json = (route: Route, status: number, body: unknown, headers: Record<string, string> = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: JSON.stringify(body) })

export async function installFakeSupabase(page: Page, opts: FakeOptions = {}) {
  const calls: string[] = []
  // Todo lo externo (teselas, fuentes…) se corta: la prueba no depende de Internet.
  await page.route((url) => !['localhost', 'e2e.supabase.test'].includes(url.hostname), (r) => r.abort())
  await page.route(`${FAKE_URL}/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    calls.push(`${req.method()} ${path}`)
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    }
    const bearer = /^Bearer (.+)$/.exec(req.headers()['authorization'] ?? '')?.[1] ?? ''
    const sub = bearer.split('.').length === 3 && bearer.endsWith('.e2e') ? JSON.parse(Buffer.from(bearer.split('.')[1]!, 'base64url').toString()).sub : null
    const user = [ADMIN, OTHER].find((u) => u.id === sub) ?? null

    if (path === '/auth/v1/token') {
      const body = req.postDataJSON() as { email?: string; password?: string }
      const u = [ADMIN, OTHER].find((x) => x.email === body.email && x.password === body.password)
      if (!u) return json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      return json(route, 200, { access_token: fakeJwt(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'e2e-refresh', user: userJson(u) })
    }
    if (path === '/auth/v1/user') return user ? json(route, 200, userJson(user)) : json(route, 401, { msg: 'invalid JWT' })
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })

    if (path.startsWith('/functions/v1/')) return json(route, 503, { error: 'No disponible en E2E' })

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.slice('/rest/v1/rpc/'.length)
      if (!user) return json(route, 401, { code: '42501', message: 'permission denied' })
      if (opts.rpc && fn in opts.rpc) return json(route, 200, opts.rpc[fn])
      return json(route, 404, { code: 'PGRST202', message: `Función ${fn} sin datos en E2E` })
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice('/rest/v1/'.length)
      // RLS simulada: sin sesión de administrador no se ve ninguna fila.
      let rows: unknown[] = []
      if (table === 'app_admins') rows = user?.id === ADMIN.id ? [{ user_id: ADMIN.id }] : []
      else if (user?.id === ADMIN.id) rows = opts.tables?.[table] ?? []
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return json(route, user?.id === ADMIN.id ? 200 : 403, [])
      const range = { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` }
      if ((req.headers()['accept'] ?? '').includes('vnd.pgrst.object')) {
        return rows.length === 1 ? json(route, 200, rows[0], range) : json(route, 406, { code: 'PGRST116', message: 'no rows' })
      }
      return json(route, 200, rows, range)
    }
    return json(route, 404, { message: 'ruta no simulada' })
  })
  return calls
}

export async function login(page: Page, who = ADMIN) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(who.email)
  await page.getByLabel('Contraseña').fill(who.password)
  await page.getByRole('button', { name: /Entrar|Iniciar/ }).click()
}
