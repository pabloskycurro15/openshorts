// Consola del servidor: configurar a la persona que autoriza gastos, publicaciones y acciones externas, y cierra proyectos.
//   npm run autorizador
// Solo aquí, nunca por la API: así JARVIS u otro agente con el token no pueden decidir por una persona.
import readline from 'node:readline'
import { Writable } from 'node:stream'
import { Agent, TaskError } from './agent.js'
import { loadConfig, loadDotEnv } from './config.js'
import { openDb } from './db.js'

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
  const agent = new Agent({ db, config, models: null, integrations: null })
  console.log('Configurar la persona que autoriza gastos, publicaciones y acciones externas en PF PROJECT MANAGER (mínimo 10 caracteres de clave).')
  const name = await ask('Nombre: ')
  const p1 = await ask('Clave (no se muestra): ', { hidden: true })
  const p2 = await ask('Repite la clave: ', { hidden: true })
  if (p1 !== p2) {
    console.error('Las claves no coinciden. No se ha guardado.')
    process.exitCode = 1
  } else {
    try {
      agent.setAuthorizer(name, p1)
      console.log(`✓ Responsable guardado: ${name}`)
    } catch (e) {
      if (!(e instanceof TaskError)) throw e
      console.error(`✗ ${e.message}`)
      process.exitCode = 1
    }
  }
  db.close()
  rl?.close()
}

if (process.argv[2] === 'autorizador') main()
else console.log('Uso: npm run autorizador')
