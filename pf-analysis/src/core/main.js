// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Arranque del servidor y consola del autorizador, comunes a los agentes.
import readline from 'node:readline'
import { Writable } from 'node:stream'
import { Integrations } from './client.js'
import { loadConfig, loadDotEnv } from './config.js'
import { openDb } from './db.js'
import { createServer } from './http.js'
import { Agent } from './kernel.js'
import { ModelRouter } from './models.js'
import { TaskError } from './util.js'
import { createHttp } from './webread.js'

export function createAgent(def, { config, db, fetchImpl, webFetch, lookup, sleep, now, adapters } = {}) {
  const integrations = new Integrations(def, config, { ...(fetchImpl ? { fetchImpl } : {}), ...(sleep ? { sleep } : {}) })
  const http = createHttp({ userAgent: `PF-${def.id}/${def.version}`, ...(webFetch ? { fetchImpl: webFetch } : {}), ...(lookup ? { lookup } : {}) })
  const models = new ModelRouter({ db, config, ...(now ? { now } : {}), adapters: adapters ?? {} })
  return new Agent({ def, db, config, integrations, models, http, ...(now ? { now } : {}) })
}

export function serve(def) {
  loadDotEnv()
  const config = loadConfig(def)
  if (!config.loopback && !config.agentToken) {
    console.error('AGENT_TOKEN es obligatorio cuando HOST no es local. Defínelo en .env.')
    process.exit(1)
  }
  const db = openDb(config.dataDir, def.folder)
  const agent = createAgent(def, { config, db })
  const server = createServer(agent)
  const resumed = agent.recover()
  setInterval(() => agent.tick(), 60_000).unref()
  server.listen(config.port, config.host, () => {
    console.log(`${def.name} escuchando en http://${config.host}:${config.port}`)
    for (const n of def.notes?.(config) ?? []) console.log(`  · ${n}`)
    if (resumed) console.log(`  · ${resumed} encargo(s) a medias: se reanudan`)
    console.log(`  · Persona responsable: ${agent.authorizer().name ?? 'SIN CONFIGURAR (npm run autorizador)'}`)
  })
  const stop = () => {
    server.close()
    db.close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

// npm run autorizador: la clave solo se configura aquí, nunca por la API.
export async function authorizerCli(def) {
  loadDotEnv()
  const config = loadConfig(def)
  const db = openDb(config.dataDir, def.folder)
  const agent = new Agent({ def, db, config })
  let muted = false
  const out = new Writable({ write: (c, e, cb) => (muted ? cb() : process.stdout.write(c, e, cb)) })
  const rl = readline.createInterface({ input: process.stdin, output: out, terminal: Boolean(process.stdin.isTTY) })
  const lines = rl[Symbol.asyncIterator]()
  const ask = async (q, hidden = false) => {
    process.stdout.write(q)
    muted = hidden
    const { value } = await lines.next()
    muted = false
    if (hidden) process.stdout.write('\n')
    return (value ?? '').trim()
  }
  console.log(`Persona que aprueba los trabajos de ${def.name} (clave de 10 caracteres o más).`)
  const name = await ask('Nombre: ')
  const p1 = await ask('Clave (no se muestra): ', true)
  const p2 = await ask('Repite la clave: ', true)
  rl.close()
  try {
    if (p1 !== p2) throw new TaskError(400, 'Las claves no coinciden')
    agent.setAuthorizer(name, p1)
    console.log(`✓ Guardado: ${name}`)
  } catch (e) {
    if (!(e instanceof TaskError)) throw e
    console.error(`✗ ${e.message}. No se ha guardado.`)
    process.exitCode = 1
  }
  db.close()
}
