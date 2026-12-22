import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-responsable-1'

export function makeAgent({ env = {}, fetchImpl, modelAdapters, dir, now } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfcs-'))
  const config = loadConfig({ DATA_DIR: dataDir, MODELS_FILE: path.join(dataDir, 'no-existe-modelos.json'), ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, modelAdapters, sleep: async () => {}, now })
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

// Reloj fijo (lunes 11 de enero de 2027, 10:00 UTC) que se puede adelantar en horas.
export function clock(iso = '2027-01-11T10:00:00.000Z') {
  let t = Date.parse(iso)
  const now = () => new Date(t).toISOString()
  now.add = (hours) => (t += hours * 3_600_000)
  return now
}

// Dos clientes con su proyecto y documentación autorizada propia (para probar la separación).
export function twoClients(agent) {
  agent.setAuthorizer('Ana', PASS)
  const a = agent.createClient({ name: 'Panadería Alba', contactName: 'Rosa' }, 'test')
  const b = agent.createClient({ name: 'Taller Bravo' }, 'test')
  const pa = agent.createProject({ clientId: a.id, name: 'Web Alba', responsibleType: 'agente', responsible: 'pf-project-manager' }, 'test')
  const pb = agent.createProject({ clientId: b.id, name: 'Web Bravo', responsibleType: 'persona', responsible: 'Responsable de cuenta' }, 'test')
  const da = agent.createDoc({ projectId: pa.id, title: 'Formulario de pedidos', body: 'Los pedidos del formulario llegan al panel en la sección Pedidos. Si un pedido no aparece, revisa el filtro de estado del panel.' }, 'test')
  const db = agent.createDoc({ projectId: pb.id, title: 'Formulario de citas del taller', body: 'Las citas del formulario llegan al panel en la sección Citas. Si una cita no aparece, revisa el filtro del taller Bravo.' }, 'test')
  agent.authorizeDoc(da.id, { passphrase: PASS })
  agent.authorizeDoc(db.id, { passphrase: PASS })
  return { a, b, pa, pb, da, db }
}
