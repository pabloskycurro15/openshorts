// Entradas: borradores aprobados de PF EMAIL WRITER (por su API o en JSON) y ejemplos ficticios.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TaskError } from './agent.js'

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures')
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'))

export const exampleDrafts = () => read('borradores-ficticios.json').items
export const exampleConsents = () => read('permisos-ficticios.json').permisos

// Solo pide los APROBADOS. El Writer no se modifica: se usa su exportación.
export async function fetchApprovedFromWriter(config, fetchImpl = globalThis.fetch) {
  const { url, token } = config.writer
  if (!url) throw new TaskError(400, 'PF EMAIL WRITER no está configurado (WRITER_URL)')
  let res
  try {
    res = await fetchImpl(`${url}/v1/drafts/export?status=aprobado`, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } })
  } catch {
    throw new TaskError(502, 'No se pudo conectar con PF EMAIL WRITER')
  }
  if (res.status === 401) throw new TaskError(502, 'PF EMAIL WRITER rechazó el token (WRITER_TOKEN)')
  if (res.status !== 200) throw new TaskError(502, `PF EMAIL WRITER respondió HTTP ${res.status}`)
  const data = await res.json().catch(() => null)
  if (data?.agent !== 'pf-email-writer' || !Array.isArray(data.items)) throw new TaskError(502, 'Respuesta inesperada de PF EMAIL WRITER')
  return data.items.map((d) => ({ ...d, agent: 'pf-email-writer' }))
}
