import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { callRpc, type Loaded } from './geo'

/**
 * Búsqueda de negocios registrados (RPC `establishments_search`, la misma que usa la
 * API v1 /v1/places para JARVIS). Estado de web:
 *  - listed: la fuente registra una web (hecho).
 *  - not_listed: la fuente no la tiene anotada; NO prueba que no exista.
 *  - not_tracked: la fuente no registra webs.
 */
export const WebStatus = z.enum(['listed', 'not_listed', 'not_tracked'])
export type WebStatus = z.infer<typeof WebStatus>

export const Place = z.object({
  ref: z.string(),
  name: z.string().nullable(),
  sector: z.string(),
  category: z.string().nullable(),
  status: z.string(),
  web: z.object({ status: WebStatus, nature: z.enum(['fact', 'unknown']), url: z.string().optional() }),
  isChain: z.boolean(),
  address: z.object({ street: z.string().optional(), number: z.string().optional(), postcode: z.string().optional() }),
  hasOpeningHours: z.boolean(),
  checkedInSource: z.string().nullable(),
  lon: z.number(),
  lat: z.number(),
  sourceRef: z.string(),
  originalId: z.string().nullable(),
  lastSeenAt: z.string(),
})
export type Place = z.infer<typeof Place>

export const PlacesResult = z.object({
  city: z.string(),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
  webCounts: z.object({ listed: z.number(), not_listed: z.number(), not_tracked: z.number() }),
  notes: z.array(z.string()),
  items: z.array(Place),
})
export type PlacesResult = z.infer<typeof PlacesResult>

export interface PlacesFilter {
  city: string
  sector?: string
  web?: WebStatus
  query?: string
  street?: string
  excludeChains?: boolean
  limit?: number
  offset?: number
}

export function placesArgs(f: PlacesFilter): Record<string, unknown> {
  const args: Record<string, unknown> = { p_city: f.city }
  if (f.sector) args.p_sector = f.sector
  if (f.web) args.p_web = f.web
  if (f.query?.trim()) args.p_query = f.query.trim()
  if (f.street?.trim()) args.p_street = f.street.trim()
  if (f.excludeChains) args.p_chains = 'exclude'
  if (f.limit !== undefined) args.p_limit = f.limit
  if (f.offset !== undefined) args.p_offset = f.offset
  return args
}

export const searchPlaces = (c: SupabaseClient | null, f: PlacesFilter): Promise<Loaded<PlacesResult>> =>
  callRpc(c, 'establishments_search', placesArgs(f), PlacesResult)

/** Todas las páginas (máx. 500 por llamada) para exportar; tope de seguridad de 5000 filas. */
export async function searchAllPlaces(c: SupabaseClient | null, f: PlacesFilter): Promise<Loaded<Place[]>> {
  const all: Place[] = []
  for (let offset = 0; offset < 5000; offset += 500) {
    const r = await searchPlaces(c, { ...f, limit: 500, offset })
    if (r.state !== 'ready') return r
    all.push(...r.data.items)
    if (all.length >= r.data.total || r.data.items.length === 0) break
  }
  return { state: 'ready', data: all }
}

export const WEB_LABEL: Record<WebStatus, string> = {
  listed: 'Web registrada',
  not_listed: 'Sin web registrada',
  not_tracked: 'La fuente no registra webs',
}

const SOURCE_LABEL: Record<string, string> = {
  'src:osm.geofabrik': 'OpenStreetMap',
  'src:osm.overpass': 'OpenStreetMap',
  'src:junta.rta': 'Registro de Turismo de Andalucía',
}
export const sourceLabel = (ref: string) => SOURCE_LABEL[ref] ?? ref.replace(/^src:/, '')

export const addressText = (a: Place['address']) =>
  [a.street && [a.street, a.number].filter(Boolean).join(', '), a.postcode].filter(Boolean).join(' · ')

/** CSV (separador «;», compatible con Excel en español). Neutraliza fórmulas (=,+,-,@). */
export function placesCsv(items: Place[], sectorName: (s: string) => string): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const head = ['nombre', 'sector', 'categoria', 'estado_web', 'web', 'cadena', 'calle', 'numero', 'codigo_postal', 'horario_registrado',
    'revisado_en_fuente', 'lat', 'lon', 'fuente', 'id_original', 'visto_por_ultima_vez', 'referencia']
  const rows = items.map((p) => [p.name, sectorName(p.sector), p.category, WEB_LABEL[p.web.status], p.web.url, p.isChain ? 'sí' : 'no',
    p.address.street, p.address.number, p.address.postcode, p.hasOpeningHours ? 'sí' : 'no', p.checkedInSource, p.lat, p.lon,
    sourceLabel(p.sourceRef), p.originalId, p.lastSeenAt, p.ref])
  return '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}
