import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-responsable-1'

export function makeAgent({ env = {}, fetchImpl, modelAdapters, dir, now } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfpm-'))
  const config = loadConfig({ DATA_DIR: dataDir, RATES_FILE: path.join(dataDir, 'no-existe.json'), MODELS_FILE: path.join(dataDir, 'no-existe-modelos.json'), ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, modelAdapters, sleep: async () => {}, now })
  return { agent, db, config, dataDir }
}

export const task = (agent, projectId, key) => agent.tasksOf(projectId).find((t) => t.key === key && !t.parent_id) ?? agent.tasksOf(projectId).find((t) => t.key === key)

export async function report(agent, projectId, key, body, by = 'test') {
  return agent.reportTask(task(agent, projectId, key).id, body, by)
}

export function fakeFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
    const r = await handler(String(url), init, calls.length)
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  fn.calls = calls
  return fn
}

// Reloj fijo (lunes 4 de enero de 2027, 10:00 UTC) que se puede adelantar.
export function clock(iso = '2027-01-04T10:00:00.000Z') {
  let t = Date.parse(iso)
  const now = () => new Date(t).toISOString()
  now.add = (hours) => (t += hours * 3_600_000)
  return now
}

export const WEB = 'Desarrolla una web para una peluquería con inicio, servicios, galería y contacto. Debe tener botón de reservar. Fecha límite 26 de febrero. Presupuesto máximo 600 €.'
