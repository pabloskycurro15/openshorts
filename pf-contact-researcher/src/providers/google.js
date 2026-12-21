// Google Places API (New), Text Search. DE PAGO: solo se usa con clave y con un límite mensual
// de llamadas mayor que 0 (GOOGLE_PLACES_MONTHLY_LIMIT). Cada llamada se cuenta ANTES de hacerla.
// Las condiciones de Google limitan cuánto tiempo se pueden guardar sus datos: las fichas que
// usan esta fuente caducan a los 30 días como máximo (ver README).
import { SourceError } from '../http.js'
import { NAME_MATCH, addressMatches, distanceMeters, nameSimilarity, norm, normalizePhone, normalizeUrl } from '../normalize.js'
import { inputAddress } from './osm.js'

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText'
const FIELDS = 'places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.businessStatus'
export const GOOGLE_RETENTION_DAYS = 30

export const googleProvider = {
  id: 'google',
  label: 'Google Places',
  kind: 'de pago',
  status(config) {
    const g = config.sources.google
    if (!g.key) return { enabled: false, reason: 'Sin clave (GOOGLE_PLACES_API_KEY)' }
    if (!g.monthlyLimit) return { enabled: false, reason: 'Límite mensual 0: no autorizado gasto (GOOGLE_PLACES_MONTHLY_LIMIT)' }
    return { enabled: true, monthlyLimit: g.monthlyLimit }
  },
  applies: (b) => !b.example,

  async run(b, ctx) {
    const g = ctx.config.sources.google
    ctx.budget.reserve('google', g.monthlyLimit) // lanza budget_exceeded si no queda presupuesto
    await ctx.http.limiter.wait('google', 250)
    const body = {
      textQuery: [b.name, [b.street, b.number].filter(Boolean).join(' '), b.city, 'España'].filter(Boolean).join(', '),
      languageCode: 'es',
      regionCode: 'ES',
      maxResultCount: 5,
      ...(Number.isFinite(b.lat) && Number.isFinite(b.lon) ? { locationBias: { circle: { center: { latitude: b.lat, longitude: b.lon }, radius: 500 } } } : {}),
    }
    const r = await ctx.http.fetchText(ENDPOINT, {
      method: 'POST',
      body: JSON.stringify(body),
      accept: 'application/json',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': g.key, 'x-goog-fieldmask': FIELDS },
    })
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new SourceError('http', `Google Places rechazó la petición (HTTP ${r.status}): revisa la clave y que la API esté activada`, { status: r.status })
    if (r.status !== 200) throw new SourceError('http', `Google Places respondió HTTP ${r.status}`, { retryable: r.status >= 500, status: r.status })
    let places
    try {
      places = JSON.parse(r.text).places ?? []
    } catch {
      throw new SourceError('bad_response', 'Respuesta de Google Places no válida', { retryable: true })
    }
    return chooseCandidate(b, places.map(fromGoogle), { provider: 'google', origin: 'google', checkedAt: ctx.now(), retentionDays: GOOGLE_RETENTION_DAYS })
  },
}

const fromGoogle = (p) => ({
  id: p.id,
  name: p.displayName?.text ?? '',
  address: p.formattedAddress ?? '',
  lat: p.location?.latitude,
  lon: p.location?.longitude,
  phone: p.internationalPhoneNumber || p.nationalPhoneNumber || '',
  website: p.websiteUri || '',
  url: p.googleMapsUri || `https://www.google.com/maps/place/?q=place_id:${p.id}`,
  closed: p.businessStatus === 'CLOSED_PERMANENTLY',
})

// Elige el candidato que es este negocio. Con dos parecidos, decide la distancia o la dirección;
// si aun así no se distinguen, se devuelven como ambiguos (no se toma ningún dato).
export function chooseCandidate(b, candidates, base) {
  const scored = candidates.map((c) => {
    const sim = nameSimilarity(b.name, c.name, b.city)
    const dist = distanceMeters(b, c)
    const cityOk = b.city ? ` ${norm(c.address)} `.includes(` ${norm(b.city)} `) : false
    const addrOk = b.street ? addressMatches({ street: b.street, number: b.number }, c.address) : false
    const near = dist !== null ? dist <= 200 : cityOk && (addrOk || !b.street)
    return { c, sim, dist, cityOk, addrOk, ok: sim >= NAME_MATCH && near }
  })
  const ok = scored.filter((s) => s.ok)
  if (!ok.length) {
    const similar = scored.filter((s) => s.sim >= NAME_MATCH)
    return {
      evidence: [],
      identity: { verdict: 'unknown', detail: similar.length ? `Resultados con nombre parecido pero en otro lugar (${similar.map((s) => s.c.name).join(', ')})` : 'Sin resultados que coincidan' },
      note: candidates.length ? `${candidates.length} resultado(s), ninguno es este negocio` : 'Sin resultados',
    }
  }
  let pick = ok[0]
  if (ok.length > 1) {
    const byAddr = ok.filter((s) => s.addrOk)
    const sorted = [...ok].sort((x, y) => (x.dist ?? Infinity) - (y.dist ?? Infinity))
    if (byAddr.length === 1) pick = byAddr[0]
    else if (sorted[0].dist !== null && sorted[1].dist !== null && sorted[0].dist * 3 < sorted[1].dist) pick = sorted[0]
    else {
      return {
        evidence: [],
        identity: { verdict: 'ambiguous', detail: `Varios negocios parecidos sin forma de distinguirlos: ${ok.map((s) => `«${s.c.name}» (${s.c.address})`).join(' / ')}` },
        ambiguous: ok.map((s) => ({ name: s.c.name, address: s.c.address, distanceM: s.dist === null ? null : Math.round(s.dist), result: s, base })),
        note: 'Candidatos ambiguos',
      }
    }
  }
  return candidateEvidence(b, pick, base)
}

export function candidateEvidence(b, pick, base) {
  const c = pick.c
  const e = { ...base, official: false, sourceUrl: c.url }
  const evidence = [{ ...e, field: 'name', value: b.name }]
  const phone = normalizePhone(c.phone)
  if (phone) evidence.push({ ...e, field: 'phone', value: phone })
  const web = normalizeUrl(c.website)
  if (web) evidence.push({ ...e, field: 'website', value: web })
  if (c.address) evidence.push({ ...e, field: 'address', value: pick.addrOk || !b.street ? inputAddress(b) : { street: c.address, number: null, postcode: null, city: null } })
  if (pick.cityOk) evidence.push({ ...e, field: 'city', value: b.city })
  const detail = `«${c.name}», ${c.address}${pick.dist !== null ? ` (a ${Math.round(pick.dist)} m)` : ''}`
  return { evidence, identity: { verdict: 'match', detail }, note: c.closed ? 'Google lo marca como CERRADO DEFINITIVAMENTE' : undefined, closed: c.closed }
}
