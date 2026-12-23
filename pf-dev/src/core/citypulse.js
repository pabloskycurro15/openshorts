// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Buscar negocios en CITYPULSE con palabras normales («peluquerías», «Vélez-Málaga»).
// GET /v1/prospects pide códigos: el municipio (velez-malaga) y la necesidad o el sector. Sus sectores son amplios
// (una peluquería y una lavandería comparten sector), así que se pide por necesidad y se filtra por la categoría.
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export const cityCodes = (s) => fold(s).split(',').map((c) => c.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join(',')

const SECTORS = ['food_drink', 'accommodation', 'retail_food', 'retail_other', 'health', 'education', 'personal_services', 'professional', 'leisure_culture', 'sport', 'transport', 'public_services', 'finance', 'automotive', 'other', 'unclassified']
// [texto, necesidad, categorías]. Sin categorías: valen todas las de esa necesidad. Lo concreto va antes que lo general.
const KINDS = [
  [/peluquer|barber/, 'citas', ['hairdresser']], [/estetic|belleza|manicura/, 'citas', ['beauty']], [/masaj/, 'citas', ['massage']], [/tatua/, 'citas', ['tattoo']],
  [/dentist|dental|odontolog/, 'citas', ['dentist']], [/fisio/, 'citas', ['physiotherapist']], [/veterinari/, 'citas', ['veterinary']], [/optica/, 'citas', ['optician']], [/clinica|medic/, 'citas', ['clinic', 'doctors', 'dentist', 'physiotherapist']],
  [/gimnasi|fitness|deportivo|crossfit|pilates|yoga/, 'socios', ['fitness_centre', 'sports_centre']],
  [/restaurant/, 'restauracion', ['restaurant']], [/cafeter|\bcafes?\b/, 'restauracion', ['cafe']], [/\bbar(es)?\b/, 'restauracion', ['bar']], [/\bpubs?\b/, 'restauracion', ['pub']], [/comida rapida/, 'pedidos', ['fast_food']], [/helader/, 'pedidos', ['ice_cream']], [/panader|pasteler/, 'pedidos', ['bakery']],
  [/hotel/, 'alojamiento', ['hotel']], [/hostal|pension/, 'alojamiento', ['guest_house', 'hostel']], [/apartament/, 'alojamiento', ['apartment']], [/camping/, 'alojamiento', ['camp_site']], [/alojamiento/, 'alojamiento', null],
  [/inmobiliari/, 'servicios', ['estate_agent']], [/abogad/, 'servicios', ['lawyer']], [/asesori|gestori|contable/, 'servicios', ['accountant']], [/seguros/, 'servicios', ['insurance']], [/viajes/, 'servicios', ['travel_agency']],
  [/alquiler de (coche|vehiculo)/, 'servicios', ['car_rental']], [/taller|mecanic/, 'servicios', ['car_repair']], [/lavander|tintorer/, 'servicios', ['laundry']],
  [/ropa|\bmoda\b|boutique/, 'comercio', ['clothes']], [/regalo/, 'comercio', ['gift']], [/joyer/, 'comercio', ['jewelry']], [/zapat|calzado/, 'comercio', ['shoes']], [/florist|flores/, 'comercio', ['florist']], [/librer/, 'comercio', ['books']], [/perfumer/, 'comercio', ['perfumery']],
  [/biciclet/, 'comercio', ['bicycle']], [/decoracion/, 'comercio', ['interior_decoration']], [/vivero|jardiner/, 'comercio', ['garden_centre']], [/carnicer/, 'comercio', ['butcher']], [/fruter|verduler/, 'comercio', ['greengrocer']], [/gourmet/, 'comercio', ['deli']],
  [/restauracion|hosteler/, 'restauracion', null], [/tienda|comercio/, 'comercio', null],
]

// → { sector } si ya es un código, { need, categories } si se reconoce el tipo de negocio, o null.
export function citypulseFilter(kind) {
  const f = fold(kind).trim()
  if (SECTORS.includes(f)) return { sector: f, categories: null }
  const hit = KINDS.find(([re]) => re.test(f))
  return hit ? { need: hit[1], categories: hit[2] } : null
}
export const CITYPULSE_HELP = 'CITYPULSE no distingue ese tipo de negocio. Prueba con peluquería, restaurante, bar, cafetería, panadería, hotel, gimnasio, clínica, taller, inmobiliaria, tienda de ropa… o con un código de sector'

// Lee páginas hasta reunir `limit` negocios de la categoría pedida. page(params) devuelve { items, nextOffset }.
export async function collectProspects(page, { cities, filter, limit, offset = 0, maxPages = 10 }) {
  const items = []
  let from = offset
  for (let n = 0; n < maxPages; n++) {
    const params = { limit: '100', ...(cities ? { cities } : {}), offset: String(from), ...(filter.need ? { need: filter.need } : {}), ...(filter.sector ? { sector: filter.sector } : {}) }
    const body = await page(params)
    for (const [i, it] of body.items.entries()) {
      if (filter.categories && !filter.categories.includes(it?.category)) continue
      items.push(it)
      if (items.length >= limit) {
        const more = i + 1 < body.items.length || Number.isInteger(body.nextOffset)
        return { items, nextOffset: more ? from + i + 1 : null, complete: !more }
      }
    }
    if (!Number.isInteger(body.nextOffset) || body.nextOffset <= from) return { items, nextOffset: null, complete: true }
    from = body.nextOffset
  }
  return { items, nextOffset: from, complete: false }
}
