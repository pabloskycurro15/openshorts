// Investiga UN negocio: consulta las fuentes activas, reintenta fallos temporales y construye la ficha.
import { SourceError } from './http.js'
import { normalizeUrl } from './normalize.js'
import { buildFields, buildIdentity } from './verify.js'
import { candidateEvidence } from './providers/google.js'
import { inputAddress } from './providers/osm.js'

export const AGENT_ID = 'pf-contact-researcher'
export const AGENT_VERSION = '0.1.0'

const SECTOR_LABEL = {
  food_drink: 'Restauración', accommodation: 'Alojamiento', retail_food: 'Comercio de alimentación', retail_other: 'Comercio',
  services: 'Servicios', professional: 'Servicios profesionales', health: 'Salud', leisure: 'Ocio', education: 'Educación',
}
export const sectorLabel = (s) => SECTOR_LABEL[s] ?? s

// Evidencias que ya trae el negocio al importarlo.
function inputEvidence(b, now) {
  const fromOsm = Boolean(b.osm_ref)
  const origin = b.example ? 'ejemplo-importacion' : fromOsm ? 'osm' : 'importacion'
  const provider = b.origin === 'citypulse' ? 'citypulse' : b.example ? 'ejemplo' : 'importacion'
  const sourceUrl = fromOsm ? `https://www.openstreetmap.org/${b.osm_ref}` : null
  const base = { provider, origin, official: false, sourceUrl, checkedAt: b.imported_at ?? now, note: b.origin === 'citypulse' ? 'Dato de CITYPULSE (origen OpenStreetMap)' : 'Dato importado' }
  const ev = [{ ...base, field: 'name', value: b.name }]
  if (b.city) ev.push({ ...base, field: 'city', value: b.city })
  if (b.street) ev.push({ ...base, field: 'address', value: inputAddress(b) })
  const sector = b.sector ? sectorLabel(b.sector) + (b.category ? ` (${b.category})` : '') : null
  if (sector) ev.push({ ...base, origin: `${origin}-clasificacion`, field: 'sector', value: sector, note: 'Clasificación de la fuente de importación' })
  if (b.website_hint) {
    const u = normalizeUrl(b.website_hint)
    if (u) ev.push({ ...base, field: 'website', value: u })
  }
  return ev
}

async function withRetry(fn, { retries = 2, sleep, onRetry }) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      if (!(e instanceof SourceError) || !e.retryable || attempt >= retries) throw e
      const wait = e.retryAfterMs || 2000 * 2 ** attempt
      onRetry?.(e, wait)
      await sleep(wait)
    }
  }
}

/**
 * @returns {Promise<{ ficha, itemStatus: 'completado'|'parcial'|'error', sources, logs }>}
 */
export async function researchBusiness(b, ctx) {
  const now = ctx.now()
  const logs = []
  const log = (level, message) => logs.push({ level, message })
  const sources = []
  const signals = []
  let evidence = inputEvidence(b, now)
  let discardedPersonal = 0
  let closed = false
  let usedModel = null
  let failures = 0
  let budgetLimited = false

  const active = ctx.providers.filter((p) => p.status(ctx.config).enabled && p.applies(b))
  for (const p of ctx.providers.filter((x) => x.applies(b) && !x.status(ctx.config).enabled)) {
    sources.push({ provider: p.id, label: p.label, status: 'no_configurada', note: p.status(ctx.config).reason })
  }

  for (const p of active) {
    const extra = {}
    if (p.needsCandidates) {
      extra.candidates = evidence.filter((e) => e.field === 'website').map((e) => ({ url: e.value, from: e.provider }))
      extra.knownPhones = [...new Set(evidence.filter((e) => e.field === 'phone').map((e) => e.value))]
    }
    try {
      const r = await withRetry(() => p.run(b, ctx, extra), {
        sleep: ctx.sleep,
        onRetry: (e, wait) => log('aviso', `${p.label}: ${e.message}. Reintento en ${Math.round(wait / 1000)} s`),
      })
      let ev = r.evidence ?? []
      discardedPersonal += r.discardedPersonal ?? 0
      if (r.closed) closed = true
      const signal = { origin: p.id, label: p.label, ...(r.identity ?? { verdict: 'unknown' }) }
      if (r.identity?.verdict === 'ambiguous' && r.ambiguous?.length && ctx.model.available()) {
        const pick = await ctx.model.disambiguate({ business: b, candidates: r.ambiguous })
        if (pick.choice !== null) {
          const chosen = r.ambiguous[pick.choice]
          const resolved = candidateEvidence(b, chosen.result, chosen.base)
          ev = resolved.evidence.map((e) => ({ ...e, viaModel: true }))
          signal.resolvedByModel = true
          signal.detail += ` → la IA eligió «${chosen.name}» (${pick.reason}); queda pendiente de verificar`
          usedModel = { provider: ctx.model.id, note: pick.reason }
        }
      }
      evidence = evidence.concat(ev)
      signals.push(signal)
      const st = r.skipped ? 'omitida' : ev.length ? 'ok' : r.identity?.verdict === 'ambiguous' ? 'ambiguo' : 'sin_resultados'
      sources.push({ provider: p.id, label: p.label, status: st, ...(r.note ? { note: r.note } : {}) })
    } catch (e) {
      if (e instanceof SourceError && e.code === 'budget_exceeded') {
        budgetLimited = true
        sources.push({ provider: p.id, label: p.label, status: 'sin_presupuesto', note: e.message })
        log('aviso', `${p.label}: ${e.message}`)
        continue
      }
      failures++
      const msg = e instanceof SourceError ? e.message : 'Error interno al consultar la fuente'
      sources.push({ provider: p.id, label: p.label, status: 'fallo', note: msg })
      log('error', `${p.label}: ${msg}`)
      if (!(e instanceof SourceError)) ctx.onInternalError?.(e)
    }
  }

  const identity = buildIdentity(signals)
  const fields = buildFields(evidence, { identityDoubtful: identity.status === 'contradictorio' })
  const usesGoogle = evidence.some((e) => e.retentionDays)
  const ttlDays = Math.min(ctx.config.fichaTtlDays, usesGoogle ? 30 : Infinity)
  const ficha = {
    agent: AGENT_ID,
    agentVersion: AGENT_VERSION,
    businessId: b.id,
    example: Boolean(b.example),
    input: {
      name: b.name,
      city: b.city,
      sector: b.sector,
      origin: b.origin,
      citypulseRef: b.citypulse_ref ?? null,
      osmRef: b.osm_ref ?? null,
      context: JSON.parse(b.context_json || '{}'),
    },
    researchedAt: now,
    expiresAt: new Date(Date.parse(now) + ttlDays * 86400e3).toISOString(),
    identity,
    fields,
    sources,
    discarded: { possiblePersonalEmails: discardedPersonal },
    warnings: [
      ...(closed ? ['Una fuente indica que el negocio está CERRADO DEFINITIVAMENTE'] : []),
      ...(usesGoogle ? ['Incluye datos de Google Places: la ficha caduca a los 30 días por sus condiciones de uso'] : []),
    ],
    ai: usedModel ? { used: true, ...usedModel } : { used: false },
  }
  const ran = sources.filter((s) => ['ok', 'sin_resultados', 'ambiguo'].includes(s.status)).length
  if (!ran && !failures) log('aviso', 'Ninguna fuente activa pudo buscar este negocio (sin referencia OSM ni web, y sin Google configurado)')
  const itemStatus = failures && !ran ? 'error' : failures || budgetLimited || !ran ? 'parcial' : 'completado'
  // Una ficha incompleta por un fallo o por falta de presupuesto se vuelve a investigar pronto, no se da por buena un mes.
  if (itemStatus === 'error') ficha.expiresAt = now
  else if (failures || budgetLimited) ficha.expiresAt = new Date(Math.min(Date.parse(ficha.expiresAt), Date.parse(now) + 86400e3)).toISOString()
  return { ficha, itemStatus, sources, logs }
}
