import type { Page, Route } from '@playwright/test'

/**
 * Supabase FALSO para E2E. Reproduce lo justo de PostgREST y Functions para que la app real
 * (supabase-js incluido) funcione sin red. La app no usa inicio de sesión: todo va con la
 * clave pública `anon`, como en producción.
 */
export const FAKE_URL = 'https://e2e.supabase.test'
export interface FakeOptions {
  /** Respuestas de RPC por nombre; las ausentes devuelven un error PostgREST (la UI debe mostrarlo, no romperse). */
  rpc?: Record<string, unknown>
  /** Filas por tabla (GET /rest/v1/<tabla>). Las ausentes devuelven []. */
  tables?: Record<string, unknown[]>
}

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
    if (path.startsWith('/auth/v1/')) return json(route, 404, { msg: 'La app no debe llamar a Auth' })

    if (path.startsWith('/functions/v1/')) return json(route, 503, { error: 'No disponible en E2E' })

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.slice('/rest/v1/rpc/'.length)
      if (opts.rpc && fn in opts.rpc) return json(route, 200, opts.rpc[fn])
      return json(route, 404, { code: 'PGRST202', message: `Función ${fn} sin datos en E2E` })
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice('/rest/v1/'.length)
      const rows: unknown[] = opts.tables?.[table] ?? []
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return json(route, 200, [])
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
