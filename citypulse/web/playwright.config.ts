import { defineConfig, devices } from '@playwright/test'

/**
 * Pruebas E2E sobre el build de producción (`vite preview`), con un Supabase FALSO
 * interceptado en la red (e2e/fake-supabase.ts): nunca tocan el proyecto real.
 * Ejecutar: `npm run e2e` (desde la raíz) — usa el Chromium preinstalado.
 */
const PORT = 4173
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', serviceWorkers: 'block' },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: 'https://e2e.supabase.test', VITE_SUPABASE_ANON_KEY: 'e2e-anon-key-not-a-real-key-000000' },
  },
})
