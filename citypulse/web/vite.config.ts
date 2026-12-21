/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

/**
 * Genera `sw.js` en el build con la lista real de archivos de entrada (JS/CSS con hash)
 * y un identificador de versión derivado de ellos: cada despliegue invalida la carcasa.
 */
function serviceWorker(): Plugin {
  return {
    name: 'citypulse-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry: string[] = []
      for (const f of Object.values(bundle)) {
        if (f.type === 'chunk' && f.isEntry) entry.push(f.fileName, ...(f.viteMetadata?.importedCss ?? []))
      }
      const precache = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon.svg', ...entry.map((f) => `/${f}`)]
      const build = createHash('sha256').update(Object.keys(bundle).sort().join('|')).digest('hex').slice(0, 12)
      const source = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8')
        .replace('__BUILD_ID__', build).replace('__PRECACHE__', JSON.stringify(precache))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  // Sólo las variables VITE_* llegan al bundle; los secretos viven en Supabase.
  envPrefix: 'VITE_',
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
