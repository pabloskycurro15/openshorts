// Entiende encargos como «Busca 20 peluquerías de Nerja que puedan necesitar una web».
// Primero con reglas (gratis); solo si no se entiende, la tarea puede pedir ayuda a un modelo de clasificación.
import { SERVICE_IDS, serviceFromText } from './catalog.js'

const NUM_WORDS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100 }

export function parseRequest(input) {
  if (input && typeof input === 'object') return normalizeRequest(input)
  const text = String(input ?? '').trim().slice(0, 500)
  const out = { text, count: null, category: null, municipality: null, service: serviceFromText(text) }
  // Número (cifra o palabra), luego la categoría y «de|en <Municipio con mayúscula>».
  const words = text.split(/\s+/)
  const i = words.findIndex((w) => /^\d{1,3}$/.test(w) || NUM_WORDS[w.toLowerCase()])
  if (i >= 0) {
    const rest = words.slice(i + 1).join(' ')
    const m = rest.match(/^(.+?)\s+(?:de|en)\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*(?:\s+(?:(?:de\s+la|de\s+los|de\s+las|del|de|la|el)\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*)*)/u)
    if (m) {
      out.count = /^\d+$/.test(words[i]) ? Number(words[i]) : NUM_WORDS[words[i].toLowerCase()]
      out.category = m[1].replace(/^(?:negocios|empresas|locales|comercios)\s+(?:de\s+)?/i, '').trim()
      out.municipality = m[2].trim()
    }
  }
  return normalizeRequest(out)
}

export function normalizeRequest(r) {
  const count = Number.parseInt(r.count ?? 20, 10)
  const service = r.service && SERVICE_IDS.includes(r.service) ? r.service : r.service ? serviceFromText(r.service) : null
  const out = {
    text: r.text ? String(r.text).slice(0, 500) : null,
    count: Number.isFinite(count) ? Math.min(100, Math.max(1, count)) : 20,
    category: r.category ? String(r.category).trim().slice(0, 80) : null,
    municipality: r.municipality ? String(r.municipality).trim().slice(0, 80) : null,
    service,
  }
  out.complete = Boolean(out.category && out.municipality)
  return out
}
