// Fuentes de EJEMPLO (ficticias) para probar el flujo sin conexión ni claves.
// Solo se aplican a negocios de ejemplo; leen archivos de fixtures/examples, nunca la red.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RateLimiter } from '../http.js'
import { chooseCandidate } from './google.js'
import { createWebsiteProvider } from './website.js'
import { nameSimilarity } from '../normalize.js'

export const EXAMPLES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/examples')
const read = (f) => fs.readFileSync(path.join(EXAMPLES_DIR, f), 'utf8')

export const exampleBusinesses = () => JSON.parse(read('businesses.json'))

export const exampleDirectoryProvider = {
  id: 'ejemplo-directorio',
  label: 'Directorio de ejemplo (FICTICIO)',
  kind: 'ejemplo',
  status: () => ({ enabled: true }),
  applies: (b) => b.example,
  async run(b, ctx) {
    const entries = JSON.parse(read('directory.json'))
    const found = entries.filter((e) => nameSimilarity(b.name, e.name, b.city) >= 0.5)
    const candidates = found.map((e) => ({ ...e, url: `https://directorio.example/${e.id}` }))
    return chooseCandidate(b, candidates, { provider: 'ejemplo-directorio', origin: 'ejemplo-directorio', checkedAt: ctx.now() })
  },
}

// Servidor web falso: cada dominio .example es una carpeta de fixtures/examples/sites.
export function exampleHttp() {
  return {
    limiter: new RateLimiter(() => 0, async () => {}),
    robotsAllows: async () => true,
    async fetchText(url) {
      const u = new URL(url)
      const dir = path.join(EXAMPLES_DIR, 'sites', path.basename(u.hostname))
      if (!fs.existsSync(dir)) return { status: 503, url, contentType: 'text/html', text: 'Servicio no disponible (ejemplo de fallo)' }
      const name = u.pathname === '/' || u.pathname === '' ? 'index' : path.basename(u.pathname)
      const file = path.join(dir, `${name}.html`)
      if (!fs.existsSync(file)) return { status: 404, url, contentType: 'text/html', text: '' }
      return { status: 200, url, contentType: 'text/html; charset=utf-8', text: fs.readFileSync(file, 'utf8') }
    },
  }
}

export function createExampleWebsiteProvider() {
  const http = exampleHttp()
  return createWebsiteProvider({
    id: 'ejemplo-web',
    label: 'Web de ejemplo (FICTICIA)',
    origin: 'ejemplo-web',
    kind: 'ejemplo',
    enabled: () => true,
    applies: (b) => b.example,
    httpFor: () => http,
  })
}
