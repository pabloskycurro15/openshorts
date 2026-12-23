// Entrada de negocios: API de CITYPULSE, CSV (el que exporta CITYPULSE u otro), JSON manual y ejemplos.
// Solo se guardan los datos del negocio necesarios para investigarlo.
import { CITYPULSE_HELP, citypulseFilter, cityCodes, collectProspects } from './citypulse.js'
import crypto from 'node:crypto'
import { parseCsv } from './csv.js'
import { norm, normalizeUrl } from './normalize.js'
import { exampleBusinesses } from './providers/examples.js'

const CITY_NAME = { nerja: 'Nerja', torrox: 'Torrox' }
const cityName = (c) => CITY_NAME[c] ?? (c ? String(c).replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()) : null)
const str = (v, max = 200) => {
  const s = v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}
const num = (v, min, max) => {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}
const OSM_REF = /^(node|way|relation)\/\d+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class ImportError extends Error {}

function finish(b) {
  if (!b.name) throw new ImportError('Falta el nombre del negocio')
  if (b.website_hint && !normalizeUrl(b.website_hint)) b.website_hint = null
  if (b.osm_ref && !OSM_REF.test(b.osm_ref)) b.osm_ref = null
  if (!b.id) {
    const h = crypto.createHash('sha256').update([b.name, b.city, b.street, b.number].map(norm).join('|')).digest('hex').slice(0, 16)
    b.id = `manual:${h}`
  }
  return b
}

// Elemento de GET /v1/prospects o /v1/places de CITYPULSE.
export function fromCitypulse(item) {
  const ref = String(item.ref ?? '')
  const uuid = ref.replace(/^est:/, '')
  if (!UUID.test(uuid)) throw new ImportError('Referencia de CITYPULSE no válida')
  const isOsm = String(item.sourceRef ?? '').startsWith('src:osm')
  return finish({
    id: `citypulse:${uuid.toLowerCase()}`,
    origin: 'citypulse',
    example: 0,
    name: str(item.name),
    sector: str(item.sector, 60),
    category: str(item.category, 60),
    city: cityName(str(item.city, 60)),
    street: str(item.address?.street),
    number: str(item.address?.number, 20),
    postcode: str(item.address?.postcode, 10),
    lat: num(item.lat, -90, 90),
    lon: num(item.lon, -180, 180),
    website_hint: item.web?.status === 'listed' ? str(item.web.url, 500) : null,
    osm_ref: isOsm ? str(item.originalId, 40) : null,
    citypulse_ref: `est:${uuid.toLowerCase()}`,
    context: item.need ? { need: { code: item.need.code, label: item.need.label, nature: 'hipótesis de CITYPULSE' }, score: item.score ?? null } : {},
  })
}

// Fila de CSV: el exportado por CITYPULSE (columna «referencia») o uno propio con columnas sencillas.
export function fromCsvRow(r) {
  const pick = (...keys) => keys.map((k) => r[k]).find((v) => v !== undefined && v !== '')
  const ref = pick('referencia', 'ref')
  const original = pick('id_original', 'osm', 'osm_ref')
  const base = {
    origin: 'manual',
    example: 0,
    name: str(pick('nombre', 'name', 'negocio')),
    sector: str(pick('sector'), 60),
    category: str(pick('categoria', 'category'), 60),
    city: str(pick('municipio', 'city', 'ciudad', 'localidad'), 60),
    street: str(pick('calle', 'street', 'direccion', 'dirección', 'address')),
    number: str(pick('numero', 'número', 'number'), 20),
    postcode: str(pick('codigo_postal', 'cp', 'postcode'), 10),
    lat: num(pick('lat', 'latitud'), -90, 90),
    lon: num(pick('lon', 'lng', 'longitud'), -180, 180),
    website_hint: str(pick('web', 'website', 'url'), 500),
    osm_ref: original && OSM_REF.test(original) ? original : null,
    context: pick('necesidad_hipotesis') ? { need: { label: pick('necesidad_hipotesis'), nature: 'hipótesis de CITYPULSE' } } : {},
  }
  if (ref && /^est:/.test(ref) && UUID.test(ref.slice(4))) {
    base.id = `citypulse:${ref.slice(4).toLowerCase()}`
    base.citypulse_ref = ref.toLowerCase()
    base.origin = 'citypulse'
  }
  return finish(base)
}

export function fromManual(o) {
  return finish({
    origin: 'manual',
    example: 0,
    name: str(o.name ?? o.nombre),
    sector: str(o.sector, 60),
    category: str(o.category ?? o.categoria, 60),
    city: str(o.city ?? o.municipio, 60),
    street: str(o.street ?? o.calle ?? o.address ?? o.direccion),
    number: str(o.number ?? o.numero, 20),
    postcode: str(o.postcode ?? o.codigo_postal, 10),
    lat: num(o.lat, -90, 90),
    lon: num(o.lon, -180, 180),
    website_hint: str(o.website ?? o.web, 500),
    osm_ref: str(o.osmRef ?? o.osm_ref, 40),
    context: {},
  })
}

export function examples() {
  return exampleBusinesses().map((e) => ({
    ...finish({ ...fromManual(e), id: `ejemplo:${e.key}` }),
    origin: 'ejemplo',
    example: 1,
  }))
}

export function parseRows(kind, payload) {
  const ok = []
  const errors = []
  let rows
  if (kind === 'csv') rows = parseCsv(payload)
  else rows = Array.isArray(payload) ? payload : []
  if (rows.length > 1000) throw new ImportError('Máximo 1000 negocios por importación')
  rows.forEach((r, i) => {
    try {
      ok.push(kind === 'csv' ? fromCsvRow(r) : kind === 'citypulse' ? fromCitypulse(r) : fromManual(r))
    } catch (e) {
      errors.push({ row: i + 1, error: e instanceof ImportError ? e.message : 'Fila no válida' })
    }
  })
  return { ok, errors }
}

// GET /v1/prospects de CITYPULSE (solo lectura; necesita una clave con places:read).
export async function fetchCitypulseProspects(config, query = {}, fetchImpl = globalThis.fetch) {
  if (!config.citypulse.url || !config.citypulse.key) throw new ImportError('Falta CITYPULSE_API_URL o CITYPULSE_API_KEY en la configuración')
  // «peluquerías» o «Nerja» se traducen a los códigos de CITYPULSE; si no se distingue ese tipo, se dice.
  const filter = query.sector ? citypulseFilter(query.sector) : null
  if (query.sector && !filter) throw new ImportError(`«${str(query.sector, 60)}»: ${CITYPULSE_HELP}`)
  const cities = query.cities ? cityCodes(query.cities) : ''
  if (query.cities && !cities) throw new ImportError('Municipio no válido')
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit ?? 20, 10) || 20))
  const offset = Math.max(0, Number.parseInt(query.offset, 10) || 0)
  if (filter?.categories) {
    const r = await collectProspects((params) => prospectsPage(config, params, fetchImpl), { cities, filter, limit, offset })
    // Solo se sabe el total de la categoría si se ha leído la lista entera.
    return { items: r.items, nextOffset: r.nextOffset, candidates: r.complete && !offset ? r.items.length : null }
  }
  const need = query.need || filter?.need
  const body = await prospectsPage(config, { limit: String(limit), ...(cities ? { cities } : {}), ...(offset ? { offset: String(offset) } : {}), ...(need ? { need: String(need) } : {}), ...(filter?.sector ? { sector: filter.sector } : {}) }, fetchImpl)
  return { items: body.items, nextOffset: body.nextOffset ?? null, candidates: body.candidates ?? null }
}

async function prospectsPage(config, params, fetchImpl) {
  let res
  try {
    res = await fetchImpl(`${config.citypulse.url}/v1/prospects?${new URLSearchParams(params)}`, {
      headers: { authorization: `Bearer ${config.citypulse.key}`, accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    })
  } catch {
    throw new ImportError('No se pudo conectar con CITYPULSE')
  }
  const json = await res.json().catch(() => null)
  const body = json?.data ?? json // la API v1 envuelve la respuesta en { data }
  if (res.status === 401) throw new ImportError('CITYPULSE rechazó la clave (401)')
  if (res.status === 403) throw new ImportError('La clave de CITYPULSE no tiene el permiso places:read (403)')
  if (res.status === 429) throw new ImportError('Límite de llamadas de CITYPULSE alcanzado (429): espera un minuto')
  if (res.status !== 200 && params.cities) {
    const missing = await citiesNotLoaded(config, params.cities, fetchImpl)
    if (missing) throw new ImportError(missing)
  }
  if (res.status !== 200 || !Array.isArray(body?.items)) throw new ImportError(`CITYPULSE respondió HTTP ${res.status}`)
  return body
}

// Si CITYPULSE falla con un municipio que no tiene cargado, se dice eso: no es un fallo ni significa que no haya negocios.
async function citiesNotLoaded(config, cities, fetchImpl) {
  try {
    const res = await fetchImpl(`${config.citypulse.url}/v1/cities`, { headers: { authorization: `Bearer ${config.citypulse.key}`, accept: 'application/json' }, signal: AbortSignal.timeout(10000) })
    const known = (await res.json())?.data
    if (res.status !== 200 || !Array.isArray(known) || !known.length) return null
    const ids = known.map((c) => c.id)
    const missing = cities.split(',').filter((c) => !ids.includes(c))
    return missing.length ? `CITYPULSE todavía no tiene datos de: ${missing.join(', ')}. Municipios disponibles: ${ids.join(', ')}` : null
  } catch { return null } // clave sin ese permiso o sin conexión: queda el error original
}
