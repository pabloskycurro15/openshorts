// Consola del servidor. Los aprobadores SOLO se configuran aquí, nunca por la API:
// así JARVIS u otro agente con el token de la API no pueden crearse un aprobador.
//   npm run aprobadores
import readline from 'node:readline'
import { Writable } from 'node:stream'
import { Agent, ROLES, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { openDb } from './db.js'
import { createProvider } from './providers.js'

// Una sola interfaz de lectura (sirve con teclado y con entrada por tubería). Las claves no se muestran.
let muted = false
let rl = null
const lines = []
const waiting = []
function ask(question, { hidden = false } = {}) {
  if (!rl) {
    const out = new Writable({ write: (chunk, enc, cb) => (muted ? cb() : process.stdout.write(chunk, enc, cb)) })
    rl = readline.createInterface({ input: process.stdin, output: out, terminal: Boolean(process.stdin.isTTY) })
    rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)))
    rl.on('close', () => waiting.splice(0).forEach((w) => w('')))
  }
  process.stdout.write(question)
  muted = hidden
  return new Promise((resolve) => {
    const done = (a) => {
      muted = false
      if (hidden) process.stdout.write('\n')
      resolve(a.trim())
    }
    lines.length ? done(lines.shift()) : waiting.push(done)
  })
}

async function main() {
  loadDotEnv()
  const config = loadConfig()
  const db = openDb(config.dataDir)
  const agent = new Agent({ db, config, provider: createProvider(config) })
  console.log('Configurar aprobadores de PF EMAIL SENDER. Cada persona escribe SU PROPIA clave (mínimo 10 caracteres).')
  console.log('Cambiar un aprobador anula sus aprobaciones de envíos pendientes.\n')
  for (const [role, label] of Object.entries(ROLES)) {
    const cur = agent.approvers().find((a) => a.role === role)
    const go = cur.configured ? (await ask(`${label}: ya configurado (${cur.name}). ¿Cambiar? (s/N) `)).toLowerCase() === 's' : true
    if (!go) continue
    const name = await ask(`${label} · nombre: `)
    const p1 = await ask(`${label} · clave (no se muestra): `, { hidden: true })
    const p2 = await ask(`${label} · repite la clave: `, { hidden: true })
    if (p1 !== p2) {
      console.error('Las claves no coinciden. No se ha guardado.')
      process.exitCode = 1
      continue
    }
    try {
      agent.setApprover(role, name, p1)
      console.log(`✓ ${label} guardado.\n`)
    } catch (e) {
      if (!(e instanceof TaskError)) throw e
      console.error(`✗ ${e.message}\n`)
      process.exitCode = 1
    }
  }
  db.close()
  rl?.close()
}

if (process.argv[2] === 'aprobadores') main()
else console.log('Uso: npm run aprobadores')
