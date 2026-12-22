import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-responsable-1'

export function makeAgent({ env = {}, fetchImpl, dir, now } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pffin-'))
  const config = loadConfig({ DATA_DIR: dataDir, ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, sleep: async () => {}, now })
  return { agent, db, config, dataDir }
}

export function fakeFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null })
    const r = await handler(String(url), init, calls.length)
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  fn.calls = calls
  return fn
}

// Reloj fijo (15 de enero de 2027) que se puede adelantar.
export function clock(iso = '2027-01-15T10:00:00.000Z') {
  let t = Date.parse(iso)
  const now = () => new Date(t).toISOString()
  now.add = (days) => (t += days * 86_400_000)
  return now
}
