// Copia el núcleo a los agentes que lo usan (cada uno es una carpeta independiente, con su propio Docker).
//   node sync.mjs          copia
//   node sync.mjs --check  falla si alguna copia es distinta
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const AGENTS = ['pf-research', 'pf-analysis', 'pf-design', 'pf-dev']
const MARK = 'Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».'
const check = process.argv.includes('--check')
let bad = 0
// Otros agentes solo usan una pieza: PF MARKETING, la lectura segura de páginas públicas; CONTACT RESEARCHER, la de HTML y la búsqueda en CITYPULSE.
const EXTRA = { 'pf-marketing': [['src', 'src', 'webread.js']], 'pf-contact-researcher': [['src', 'src', 'html.js'], ['src', 'src', 'citypulse.js']] }
for (const a of [...AGENTS, ...Object.keys(EXTRA)]) {
  const root = path.join(here, '..', a)
  if (!fs.existsSync(root)) continue
  for (const [from, to, only] of EXTRA[a] ?? [['src', 'src/core'], ['public', 'public'], ['test', 'test']]) {
    for (const f of fs.readdirSync(path.join(here, from))) {
      if (only && f !== only) continue
      if (f.endsWith('.test.js')) continue // las pruebas del núcleo solo se pasan en pf-core
      const raw = fs.readFileSync(path.join(here, from, f), 'utf8').replaceAll(from === 'test' ? "'../src/" : '\0', "'../src/core/")
      const out = f.endsWith('.js') ? `// ${MARK}\n${raw}` : f.endsWith('.css') ? `/* ${MARK} */\n${raw}` : raw
      const dest = path.join(root, to, f)
      const same = fs.existsSync(dest) && fs.readFileSync(dest, 'utf8') === out
      if (same) continue
      if (check) {
        console.error(`Distinto: ${a}/${to}/${f}`)
        bad++
      } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, out)
      }
    }
  }
}
if (bad) process.exit(1)
console.log(check ? 'Todas las copias coinciden' : 'Núcleo copiado')
