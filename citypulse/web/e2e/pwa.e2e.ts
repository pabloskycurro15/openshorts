import { expect, test } from '@playwright/test'
import { installFakeSupabase } from './fake-supabase'

test.use({ serviceWorkers: 'allow' })
test.skip(({ isMobile }) => isMobile, 'una sola vez, en escritorio')

test('manifest válido y aplicación instalable según Chromium', async ({ page, context }) => {
  await installFakeSupabase(page)
  await page.goto('/')
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await page.request.get(manifestHref!)).json()
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', lang: 'es' })
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
  for (const i of manifest.icons) expect((await page.request.get(i.src)).ok(), i.src).toBe(true)

  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated')
  const cdp = await context.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors).toEqual([])
})

test('sin conexión la app abre su carcasa y no se guardan datos de Supabase en caché', async ({ page, context }) => {
  // Sin page.route: la intercepción de Playwright hace que Chromium salte el service worker.
  await page.goto('/')
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated')
  // Chromium puede tardar una carga más en poner la página bajo el service worker: se recarga hasta que la controle.
  await expect(async () => {
    await page.reload()
    expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  }).toPass({ timeout: 15_000 })

  // La red se corta con la pantalla ya cargada y guardada, no a mitad de carga.
  await expect(page.getByRole('heading', { level: 1, name: 'Nerja · Torrox' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await page.reload()
  await expect(page).toHaveTitle('CITYPULSE')
  await expect(page.getByRole('heading', { level: 1, name: 'Nerja · Torrox' })).toBeVisible()
  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(r.url)
    return urls
  })
  expect(cached.length).toBeGreaterThan(0)
  expect(cached.filter((u) => !u.startsWith('http://localhost:4173/'))).toEqual([])
  await context.setOffline(false)
})
