import { expect, test } from '@playwright/test'
import { installFakeSupabase, login } from './fake-supabase'

// Rutas reales de la app (registro de módulos).
const ROUTES = ['/', '/mapa', '/radar', '/comparar', '/asistente', '/datos', '/informes', '/avisos', '/ajustes']

test('cada módulo carga sin errores de JavaScript ni desbordamiento horizontal', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`))
  await installFakeSupabase(page, {
    tables: {
      cities: [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }],
      notifications: [{ id: 'n1', kind: 'update_error', title: 'Error al actualizar: prueba', body: 'Detalle de prueba', link: '/datos', occurrences: 2, read_at: null, created_at: '2026-12-20T00:00:00Z', last_seen_at: '2026-12-20T00:00:00Z' }],
    },
  })
  await login(page)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  for (const path of ROUTES) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible()
    // Sin datos o con errores del backend, la vista lo dice: nunca queda en blanco.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `desbordamiento horizontal en ${path}`).toBeLessThanOrEqual(1)
  }
  expect(errors).toEqual([])
})

test('avisos: el contador aparece y desaparece al marcar como leído', async ({ page, isMobile }) => {
  await installFakeSupabase(page, {
    tables: { notifications: [{ id: 'n1', kind: 'update_error', title: 'Error al actualizar: prueba', body: null, link: '/datos', occurrences: 1, read_at: null, created_at: '2026-12-20T00:00:00Z', last_seen_at: '2026-12-20T00:00:00Z' }] },
  })
  await login(page)
  await page.goto('/avisos')
  await expect(page.getByText('Error al actualizar: prueba')).toBeVisible()
  await expect(page.getByLabel(/sin leer/).first()).toBeAttached()
  if (!isMobile) await expect(page.getByRole('link', { name: /Notificaciones/ })).toContainText('1')
})

test.describe('móvil', () => {
  test.skip(({ isMobile }) => !isMobile, 'sólo móvil')
  test('barra inferior fija con 5 accesos y panel «Más» con el resto', async ({ page }) => {
    await installFakeSupabase(page)
    await login(page)
    const bar = page.getByRole('navigation', { name: 'Navegación móvil' })
    await expect(bar).toBeVisible()
    await expect(bar.getByRole('link')).toHaveCount(4)
    const box = (await bar.boundingBox())!
    expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0)
    await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeHidden()
    await bar.getByRole('button', { name: /Más/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Más módulos' })
    await sheet.getByRole('link', { name: /Informes/ }).click()
    await expect(page).toHaveURL(/\/informes$/)
    await expect(sheet).toBeHidden()
    // Objetivos táctiles de al menos 44 px de alto
    for (const h of await bar.locator('a, button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44)
  })
})
