// Entradas: fichas de PF CONTACT RESEARCHER (por su API o pegadas), datos manuales y ejemplos ficticios.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { InputError, parseBusinesses } from './business.js'

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/fichas.json')

export function exampleFichas() {
  return JSON.parse(fs.readFileSync(FIXTURES, 'utf8')).fichas
}

// Lee las fichas del Contact Researcher: las de una tarea concreta o todas.
export async function fetchFromContactResearcher(config, { taskId } = {}, fetchImpl = globalThis.fetch) {
  const { url, token } = config.contactResearcher
  if (!url) throw new InputError('PF CONTACT RESEARCHER no está configurado (CONTACT_RESEARCHER_URL)')
  if (taskId && !/^task_[\w-]+$/.test(taskId)) throw new InputError('taskId no válido')
  const target = taskId ? `${url}/v1/tasks/${taskId}/results` : `${url}/v1/fichas`
  let res
  try {
    res = await fetchImpl(target, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } })
  } catch {
    throw new InputError('No se pudo conectar con PF CONTACT RESEARCHER')
  }
  if (res.status === 401) throw new InputError('PF CONTACT RESEARCHER rechazó el token (CONTACT_RESEARCHER_TOKEN)')
  if (res.status !== 200) throw new InputError(`PF CONTACT RESEARCHER respondió HTTP ${res.status}`)
  const data = await res.json().catch(() => null)
  const fichas = data?.fichas ?? data?.items
  if (!Array.isArray(fichas)) throw new InputError('Respuesta inesperada de PF CONTACT RESEARCHER')
  return fichas
}

export function parseInput(list) {
  return parseBusinesses(list)
}
