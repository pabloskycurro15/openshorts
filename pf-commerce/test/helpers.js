import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-autorizador-1'
export const DEMO = JSON.parse(fs.readFileSync(new URL('../fixtures/negocios-demo.json', import.meta.url))).fichas

export function makeAgent({ env = {}, fetchImpl, modelAdapters, pricing = null, dir } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfc-'))
  const config = loadConfig({ DATA_DIR: dataDir, SERVICES_FILE: path.join(dataDir, 'no-existe.json'), MODELS_FILE: path.join(dataDir, 'no-existe-modelos.json'), RESEARCH_POLL_MS: '10', ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, modelAdapters, pricing, sleep: async () => {} })
  return { agent, db, config, dataDir }
}

export async function runTask(agent, args) {
  const t = agent.createTask({ requestedBy: 'test', ...args })
  await agent.idle()
  return agent.getTask(t.id)
}

export function fakeFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
    const r = await handler(url, init, calls.length)
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  fn.calls = calls
  return fn
}
