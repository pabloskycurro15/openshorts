import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createAgent } from '../src/server.js'

export const PASS = 'clave-del-responsable-1'

export function makeAgent({ env = {}, fetchImpl, modelAdapters, dir } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfq-'))
  const config = loadConfig({ DATA_DIR: dataDir, CRITERIA_FILE: path.join(dataDir, 'no-existe.json'), MODELS_FILE: path.join(dataDir, 'no-existe-modelos.json'), ...env })
  const db = openDb(config.dataDir)
  const agent = createAgent({ config, db, fetchImpl, modelAdapters, sleep: async () => {} })
  return { agent, db, config, dataDir }
}

export async function review(agent, body) {
  const r = agent.submit({ depth: 'basica', ...body }, 'test')
  await agent.idle()
  return agent.getReview(r.id)
}

export const issue = (rev, re) => rev.review.issues.find((i) => re.test(i.description))
export const check = (rev, id) => rev.review.checks.find((c) => c.id === id)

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
