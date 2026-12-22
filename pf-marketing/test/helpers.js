import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-responsable-1'

export function makeAgent({ env = {}, fetchImpl, modelAdapters, dir, now } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfmk-'))
  const config = loadConfig({ DATA_DIR: dataDir, MODELS_FILE: path.join(dataDir, 'no-existe-modelos.json'), ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, modelAdapters, sleep: async () => {}, now })
  return { agent, db, config, dataDir }
}

// Respuestas JSON falsas (otros agentes) o de texto (webs) según lo que devuelva el handler.
export function fakeFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
    const r = await handler(String(url), init, calls.length)
    if (r instanceof Error) throw r
    if (r.text !== undefined) return new Response(r.text, { status: r.status ?? 200, headers: { 'content-type': r.type ?? 'text/html; charset=utf-8' } })
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  fn.calls = calls
  return fn
}

// Reloj fijo (lunes 4 de enero de 2027, 10:00 UTC) que se puede adelantar.
export function clock(iso = '2027-01-04T10:00:00.000Z') {
  let t = Date.parse(iso)
  const now = () => new Date(t).toISOString()
  now.add = (days) => (t += days * 86_400_000)
  return now
}

export const BRIEF = 'Peluquería de barrio en Getafe. Queremos conseguir 40 reservas nuevas durante 6 semanas. Público objetivo: mujeres de 25 a 45 años de la zona. Servicios: corte, color y mechas. Instagram y anuncios en Google Ads. Presupuesto de 300 € para publicidad.'

export async function campaign(agent, { brief = BRIEF, drafts = 4, ...rest } = {}) {
  const client = agent.createClient({ name: 'Peluquería Prueba', sector: 'peluquería', location: 'Getafe', website: 'https://prueba.example' }, 'test')
  return agent.createCampaign({ clientId: client.id, briefing: brief, drafts, ...rest }, 'test')
}
