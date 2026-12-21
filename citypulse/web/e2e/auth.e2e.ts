import { expect, test } from '@playwright/test'
import { installFakeSupabase } from './fake-supabase'

test.describe('acceso sin inicio de sesión', () => {
  test('cualquier ruta abre directamente, sin pedir credenciales ni llamar a Auth', async ({ page }) => {
    const calls = await installFakeSupabase(page)
    await page.goto('/radar')
    await expect(page).toHaveURL(/\/radar$/)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await expect(page.getByLabel(/contraseña/i)).toHaveCount(0)
    expect(calls.filter((c) => c.includes('/auth/v1/'))).toEqual([])
  })

  test('los enlaces antiguos a /login llevan al centro de control', async ({ page }) => {
    await installFakeSupabase(page)
    await page.goto('/login')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Nerja · Torrox' })).toBeVisible()
  })
})
