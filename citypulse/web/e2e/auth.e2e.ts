import { expect, test } from '@playwright/test'
import { ADMIN, installFakeSupabase, login, OTHER } from './fake-supabase'

test.describe('acceso', () => {
  test('sin sesión, cualquier ruta lleva al login', async ({ page }) => {
    await installFakeSupabase(page)
    await page.goto('/radar')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
  })

  test('credenciales incorrectas: mensaje genérico, sin entrar', async ({ page }) => {
    await installFakeSupabase(page)
    await login(page, { ...ADMIN, password: 'mala' })
    await expect(page.getByText('Credenciales incorrectas')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('un usuario que no es administrador no ve la aplicación', async ({ page }) => {
    await installFakeSupabase(page)
    await login(page, OTHER)
    await expect(page.getByRole('alert')).toContainText('no es administradora')
    await expect(page.getByRole('navigation', { name: /Navegación/ })).toHaveCount(0)
  })

  test('el administrador entra, ve los módulos y puede salir', async ({ page, isMobile }) => {
    await installFakeSupabase(page)
    await login(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Nerja · Torrox' })).toBeVisible()
    if (isMobile) {
      await page.getByRole('navigation', { name: 'Navegación móvil' }).getByRole('button', { name: /Más/ }).click()
      await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    } else {
      await page.getByRole('button', { name: 'Salir' }).click()
    }
    await expect(page).toHaveURL(/\/login$/)
  })
})
