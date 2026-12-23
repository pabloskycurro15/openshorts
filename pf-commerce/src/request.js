// Entiende encargos como «Busca 20 peluquerías de Nerja que puedan necesitar una web».
// Primero con reglas (gratis); solo si no se entiende, la tarea puede pedir ayuda a un modelo de clasificación.
import { SERVICE_IDS, serviceFromText } from './catalog.js'

const NUM_WORDS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, cien: 100 }

// «… de|en Nerja», «… en Torre del Mar».
const PLACE = /^(.+?)\s+(?:de|en)\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*(?:\s+(?:(?:de\s+la|de\s+los|de\s+las|del|de|la|el)\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*)*)/u
// Escrito en minúsculas (WhatsApp): solo con «en» («20 bares en nerja»); con «de» no se distingue de «talleres de coches».
const PLACE_LOWER = /^(.+?)\s+en\s+([\p{L}][\p{L}'\s-]*?)(?=\s+(?:que|con|para|sin|y|donde|cuy[oa]s?|cerca|sobre|a)\s|\s*[.,;:!?]|\s*$)/iu

export function parseRequest(input) {
  if (input && typeof input === 'object') return normalizeRequest(input)
  const text = String(input ?? '').trim().slice(0, 500)
  const out = { text, count: null, category: null, municipality: null, service: serviceFromText(text) }
  // Número (cifra o palabra), luego la categoría y «de|en <Municipio con mayúscula>».
  // Se prueban antes las cifras, luego «diez», «veinte»… y al final «un/una» («necesito una web para 20 bares de Nerja» son 20).
  const words = text.split(/\s+/)
  const at = (test) => words.flatMap((w, i) => (test(w.toLowerCase()) ? [{ count: /^\d+$/.test(w) ? Number(w) : NUM_WORDS[w.toLowerCase()], rest: words.slice(i + 1).join(' ') }] : []))
  const ONE = ['un', 'una', 'uno']
  const isWord = (w) => Object.hasOwn(NUM_WORDS, w)
  const candidates = [...at((w) => /^\d{1,3}$/.test(w)), ...at((w) => isWord(w) && !ONE.includes(w)), ...at((w) => ONE.includes(w))]
  // Sin número («busca peluquerías en Nerja»): se usa la cantidad por defecto.
  const verb = text.match(/\b(?:busca|buscar|búscame|buscame|encuentra|encuéntrame|encuentrame|dame|localiza|investiga|lista)\s+(?:(?:los|las|unos|unas|algunos|algunas)\s+)?(.+)$/iu)
  if (verb) candidates.push({ count: null, rest: verb[1] })
  for (const re of [PLACE, PLACE_LOWER]) {
    const hit = out.municipality ? null : candidates.map((c) => ({ ...c, m: c.rest.match(re) })).find((c) => c.m)
    if (!hit) continue
    out.count = hit.count
    out.category = hit.m[1].replace(/^(?:negocios|empresas|locales|comercios)\s+(?:de\s+)?/i, '').trim()
    out.municipality = hit.m[2].trim().replace(/(^|[\s-])(?!(?:de|del|la|las|los|el)\s)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase())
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
