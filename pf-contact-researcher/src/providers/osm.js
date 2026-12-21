// OpenStreetMap: lee las etiquetas del mismo elemento del que salió el negocio en CITYPULSE
// (node/way/relation), así que no hay riesgo de confundirlo con otro de nombre parecido.
// API oficial de lectura; uso ligero, máximo una petición por segundo.
import { SourceError } from '../http.js'
import { NAME_MATCH, nameSimilarity, normalizeEmail, normalizePhone, normalizeUrl, socialFromTag, emailKind, addressMatches, norm } from '../normalize.js'

const API = 'https://api.openstreetmap.org/api/0.6'

export const osmProvider = {
  id: 'osm',
  label: 'OpenStreetMap',
  kind: 'gratuita',
  status: (config) => (config.sources.osm ? { enabled: true } : { enabled: false, reason: 'Desactivada (SOURCE_OSM=off)' }),
  applies: (b) => !b.example && /^(node|way|relation)\/\d+$/.test(b.osm_ref ?? ''),

  async run(b, ctx) {
    const elementUrl = `https://www.openstreetmap.org/${b.osm_ref}`
    await ctx.http.limiter.wait('osm', 1100)
    const r = await ctx.http.fetchText(`${API}/${b.osm_ref}.json`, { accept: 'application/json' })
    const checkedAt = ctx.now()
    if (r.status === 404 || r.status === 410) {
      return { evidence: [], identity: { verdict: 'unknown', detail: 'El elemento ya no existe en OpenStreetMap' }, note: 'Elemento eliminado o fusionado en OSM' }
    }
    if (r.status !== 200) throw new SourceError('http', `OpenStreetMap respondió HTTP ${r.status}`, { retryable: r.status >= 500, status: r.status })
    let tags
    try {
      tags = JSON.parse(r.text).elements?.[0]?.tags ?? {}
    } catch {
      throw new SourceError('bad_response', 'Respuesta de OpenStreetMap no válida', { retryable: true })
    }
    return parseOsmTags(b, tags, { url: elementUrl, checkedAt })
  },
}

export function parseOsmTags(b, tags, { url, checkedAt }) {
  const base = { provider: 'osm', origin: 'osm', official: false, sourceUrl: url, checkedAt }
  const evidence = []
  const multi = (...keys) => keys.flatMap((k) => String(tags[k] ?? '').split(';')).map((v) => v.trim()).filter(Boolean)
  let discardedPersonal = 0

  // Identidad: el nombre del elemento debe seguir siendo el del negocio.
  const sim = tags.name ? nameSimilarity(b.name, tags.name, b.city) : 0
  const identity = !tags.name
    ? { verdict: 'unknown', detail: 'El elemento de OSM no tiene nombre' }
    : sim >= NAME_MATCH
      ? { verdict: 'match', detail: `OSM: «${tags.name}» (mismo elemento)` }
      : { verdict: 'mismatch', detail: `El elemento de OSM se llama ahora «${tags.name}»` }
  // Si el nombre ya no coincide, se marca como otra fuente («OSM hoy» frente a lo importado) para que salga como contradicción.
  if (tags.name) evidence.push(sim >= NAME_MATCH ? { ...base, field: 'name', value: b.name } : { ...base, origin: 'osm-actual', field: 'name', value: tags.name })

  for (const p of multi('phone', 'contact:phone', 'mobile', 'contact:mobile')) {
    const e164 = normalizePhone(p)
    if (e164) evidence.push({ ...base, field: 'phone', value: e164 })
  }
  for (const m of multi('email', 'contact:email')) {
    const e = normalizeEmail(m)
    if (!e) continue
    if (emailKind(e, b.name, null) === 'personal') discardedPersonal++
    else evidence.push({ ...base, field: 'email', value: e })
  }
  for (const w of multi('website', 'contact:website', 'url')) {
    const u = normalizeUrl(w)
    if (u) evidence.push({ ...base, field: 'website', value: u })
  }
  const social = [['facebook', 'contact:facebook', 'facebook'], ['instagram', 'contact:instagram', 'instagram'], ['tiktok', 'contact:tiktok'], ['x', 'contact:twitter', 'twitter', 'contact:x'], ['youtube', 'contact:youtube'], ['linkedin', 'contact:linkedin']]
  for (const [network, ...keys] of social) {
    for (const v of multi(...keys)) {
      const s = socialFromTag(network, v)
      if (s) evidence.push({ ...base, field: 'social', value: s.url, network: s.network })
    }
  }
  const addr = { street: tags['addr:street'], number: tags['addr:housenumber'], postcode: tags['addr:postcode'], city: tags['addr:city'] }
  if (addr.street) {
    const same = addressMatches({ street: b.street, number: b.number }, `${addr.street} ${addr.number ?? ''}`)
    evidence.push({ ...base, field: 'address', value: same || !b.street ? inputAddress(b, addr) : { ...addr, city: addr.city ?? b.city } })
  }
  if (addr.city) evidence.push({ ...base, field: 'city', value: norm(addr.city) === norm(b.city) ? b.city : addr.city })
  return { evidence, identity, discardedPersonal }
}

export const inputAddress = (b, fallback = {}) => ({
  street: b.street || fallback.street || null,
  number: b.number || fallback.number || null,
  postcode: b.postcode || fallback.postcode || null,
  city: b.city || fallback.city || null,
})
