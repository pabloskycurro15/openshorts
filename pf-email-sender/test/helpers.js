import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Agent } from '../src/agent.js'
import { loadConfig } from '../src/config.js'
import { openDb } from '../src/db.js'
import { createProvider } from '../src/providers.js'
import { writerHash } from '../src/secure.js'

export const PASS = { usuario: 'clave-del-usuario-1', adulto: 'clave-del-adulto-2' }

export function makeAgent({ env = {}, provider, fetchImpl, dir } = {}) {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pfes-'))
  const config = loadConfig({ DATA_DIR: dataDir, ...env })
  const db = openDb(config.dataDir)
  const agent = new Agent({ db, config, provider: provider ?? createProvider(config, { fetchImpl }) })
  return { agent, db, config, dataDir }
}

export function setupApprovers(agent) {
  agent.setApprover('usuario', 'Pablo', PASS.usuario)
  agent.setApprover('adulto', 'Adulto Responsable', PASS.adulto)
}

// Un borrador tal como lo exporta PF EMAIL WRITER (aprobado, con hash correcto). Datos de prueba.
export function writerDraft({ recipient = 'cliente@empresa-prueba.example', subject = 'Publi: Página web · Empresa Prueba', body = 'Hola, equipo de Empresa Prueba:\n\nOs escribo…\n\nSi no queréis recibir más correos, responded BAJA.', version = 1, draftId = 'draft_prueba_1', example = false, approval } = {}) {
  const hash = writerHash({ recipient, subject, body })
  return {
    draftId, businessId: 'negocio:prueba', businessName: 'Empresa Prueba', status: 'aprobado', example, recipient, subject, body, version, hash,
    approval: approval ?? { version, hash, approvedBy: 'Pablo', approvedAt: '2026-12-21T10:00:00.000Z', acknowledged: true, revokedAt: null, valid: true },
    readyToSend: !example,
  }
}

export function consentFor(agent, email = 'cliente@empresa-prueba.example') {
  return agent.recordConsent({ email, type: 'solicitud_expresa', evidence: 'Pidió información por el formulario de la web', obtainedAt: '2026-12-01T10:00:00.000Z', passphrase: PASS.usuario })
}

// Deja un envío real-de-prueba listo para aprobar: aprobadores, permiso y cuenta autorizada.
export function ready(agent, draft = writerDraft()) {
  setupApprovers(agent)
  consentFor(agent, draft.recipient)
  agent.authorizeAccount(PASS)
  return agent.prepare(draft, 'test').send
}

export function approveBoth(agent, id) {
  let s = agent.getSend(id)
  s = agent.approve(id, { role: 'usuario', passphrase: PASS.usuario, sendHash: s.sendHash })
  return agent.approve(id, { role: 'adulto', passphrase: PASS.adulto, sendHash: s.sendHash })
}

export function fakeFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null })
    const r = await handler(url, init, calls.length)
    if (r instanceof Error) throw r
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  fn.calls = calls
  return fn
}
