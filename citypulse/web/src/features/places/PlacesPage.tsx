import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Loaded } from '../../data/geo'
import {
  addressText, fetchProspects, placesCsv, searchAllPlaces, searchPlaces, setProspectStatus, sourceLabel, WEB_LABEL,
  type Place, type PlacesFilter, type PlacesResult, type WebStatus,
} from '../../data/places'
import { useLoad } from '../../data/useLoad'
import { SECTOR_LABEL, sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { Chip } from '../../ui/Chip'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'
import { ProspectsPanel, type ProspectsPanelApi } from './ProspectsPanel'

export interface PlacesApi {
  cities: () => Promise<Loaded<{ id: string; name: string }[]>>
  search: (f: PlacesFilter) => Promise<Loaded<PlacesResult>>
  all: (f: PlacesFilter) => Promise<Loaded<Place[]>>
  prospects: ProspectsPanelApi
}

async function listCities(c: SupabaseClient | null): Promise<Loaded<{ id: string; name: string }[]>> {
  if (!c) return { state: 'unconfigured' }
  const { data, error } = await c.from('cities').select('id,name').order('name')
  return error ? { state: 'error', message: error.message } : { state: 'ready', data: (data ?? []) as { id: string; name: string }[] }
}

const defaultApi: PlacesApi = {
  cities: () => listCities(supabase),
  search: (f) => searchPlaces(supabase, f),
  all: (f) => searchAllPlaces(supabase, f),
  prospects: { load: (q) => fetchProspects(supabase, q), mark: (ref, status) => setProspectStatus(supabase, ref, status) },
}

const PAGE = 50
const WEB_TONE: Record<WebStatus, string> = {
  listed: 'border-emerald-400/40 text-emerald-300',
  not_listed: 'border-pulse-500/50 text-pulse-400',
  not_tracked: 'border-ink-600 text-ink-400',
}

/** Enlace a la ficha original en OpenStreetMap (para verificar o corregir el dato). */
const osmUrl = (p: Place) => (p.sourceRef.startsWith('src:osm.') && p.originalId && /^(node|way|relation)\/\d+$/.test(p.originalId)
  ? `https://www.openstreetmap.org/${p.originalId}` : null)
/** Búsqueda manual en la web para verificar si el negocio tiene página (la hace la persona, no CITYPULSE). */
const verifyUrl = (p: Place, cityName: string) => `https://duckduckgo.com/?q=${encodeURIComponent(`"${p.name ?? ''}" ${cityName}`)}`

export function PlacesPage({ api = defaultApi }: { api?: PlacesApi }) {
  const cities = useLoad(useCallback(() => api.cities(), [api]))
  const [city, setCity] = useState<string | null>(null)
  const [web, setWeb] = useState<WebStatus | undefined>('not_listed')
  const [sector, setSector] = useState('')
  const [excludeChains, setExcludeChains] = useState(true)
  const [query, setQuery] = useState('')
  const [street, setStreet] = useState('')
  const [debounced, setDebounced] = useState({ query: '', street: '' })
  const [page, setPage] = useState({ key: '', offset: 0 })
  const [exporting, setExporting] = useState<string | null>(null)

  const cityList = cities.result.state === 'ready' ? cities.result.data : []
  const activeCity = city ?? cityList[0]?.id ?? null
  const cityName = cityList.find((c) => c.id === activeCity)?.name ?? activeCity ?? ''

  useEffect(() => {
    const t = setTimeout(() => setDebounced({ query, street }), 300)
    return () => clearTimeout(t)
  }, [query, street])

  const filter = useMemo((): PlacesFilter | null => (activeCity
    ? { city: activeCity, web, sector: sector || undefined, excludeChains, query: debounced.query, street: debounced.street }
    : null), [activeCity, web, sector, excludeChains, debounced])
  // La página vuelve a 0 al cambiar cualquier filtro (sin efecto: se deriva del filtro activo).
  const filterKey = JSON.stringify(filter)
  const offset = page.key === filterKey ? page.offset : 0
  const setOffset = (o: number) => setPage({ key: filterKey, offset: o })
  const { result } = useLoad(useCallback(
    (): Promise<Loaded<PlacesResult>> => (filter ? api.search({ ...filter, limit: PAGE, offset }) : Promise.resolve({ state: 'error', message: 'Sin municipios' })),
    [api, filter, offset],
  ))

  const exportCsv = async () => {
    if (!filter) return
    setExporting('Preparando…')
    const r = await api.all(filter)
    if (r.state !== 'ready') { setExporting(r.state === 'error' ? r.message : 'Supabase no está configurado'); return }
    const blob = new Blob([placesCsv(r.data, sectorLabel)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `citypulse-negocios-${filter.city}${filter.web ? `-${filter.web}` : ''}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    setExporting(null)
  }

  if (cities.result.state === 'unconfigured') return <div className="p-8"><EmptyState title="Supabase no está configurado" /></div>
  if (cities.result.state === 'error') return <div className="p-8"><EmptyState title="No se pudieron cargar los municipios">{cities.result.message}</EmptyState></div>

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
      <header>
        <h1 className="text-xl font-semibold text-ink-100">Negocios</h1>
        <p className="max-w-3xl text-sm text-ink-500">
          Locales registrados en las fuentes cargadas, con su estado de web. Es la misma búsqueda que usa JARVIS (<code>/v1/places</code>).
        </p>
      </header>

      {cityList.length > 0 && <ProspectsPanel cities={cityList} api={api.prospects} />}

      <h2 className="pt-2 text-sm font-medium tracking-wide text-ink-100">Buscar negocios</h2>
      <Panel>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Municipio">
            {cityList.map((c) => <Chip key={c.id} active={c.id === activeCity} onClick={() => setCity(c.id)}>{c.name}</Chip>)}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Estado de web">
            <Chip active={web === undefined} onClick={() => setWeb(undefined)}>Todos</Chip>
            {(Object.keys(WEB_LABEL) as WebStatus[]).map((w) => (
              <Chip key={w} active={web === w} onClick={() => setWeb(w)}>
                {WEB_LABEL[w]}{result.state === 'ready' ? ` · ${result.data.webCounts[w]}` : ''}
              </Chip>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-ink-400">Sector
              <select value={sector} onChange={(e) => setSector(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100">
                <option value="">Todos</option>
                {Object.entries(SECTOR_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-xs text-ink-400">Nombre
              <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={80} placeholder="p. ej. peluquería"
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100" />
            </label>
            <label className="text-xs text-ink-400">Calle
              <input value={street} onChange={(e) => setStreet(e.target.value)} maxLength={120} placeholder="p. ej. Pintada"
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100" />
            </label>
            <label className="flex items-end gap-2 pb-1.5 text-sm text-ink-300">
              <input type="checkbox" checked={excludeChains} onChange={(e) => setExcludeChains(e.target.checked)} className="accent-pulse-500" />
              Excluir cadenas y marcas
            </label>
          </div>
        </div>
      </Panel>

      {web === 'not_listed' && (
        <p role="note" className="rounded-xl border border-amber-400/40 bg-amber-400/5 px-4 py-3 text-xs text-amber-100">
          <strong>Sin web registrada no significa sin web.</strong> OpenStreetMap lo editan voluntarios y le faltan muchas webs.
          Antes de contactar a un negocio, compruébalo con «Verificar». CITYPULSE no guarda teléfonos ni emails.
        </p>
      )}

      <Panel
        title={result.state === 'ready' ? `${result.data.total} negocios` : 'Negocios'}
        action={
          <div className="flex items-center gap-2">
            {exporting && <span className="text-xs text-ink-400" role="status">{exporting}</span>}
            <button type="button" onClick={() => void exportCsv()} disabled={result.state !== 'ready' || result.data.total === 0 || exporting === 'Preparando…'}
              className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-pulse-500 hover:text-pulse-400 disabled:opacity-40">
              Exportar CSV
            </button>
          </div>
        }>
        {result.state === 'loading' && <Skeleton className="h-64" />}
        {result.state === 'error' && <EmptyState title="No se pudo cargar la búsqueda">{result.message}</EmptyState>}
        {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado" />}
        {result.state === 'ready' && result.data.items.length === 0 && (
          <EmptyState title="Ningún negocio registrado con estos filtros">Que no haya registros no significa que no existan negocios.</EmptyState>
        )}
        {result.state === 'ready' && result.data.items.length > 0 && (
          <>
            <ul className="divide-y divide-ink-800">
              {result.data.items.map((p) => (
                <li key={p.ref} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-100">{p.name ?? <span className="text-ink-500">Sin nombre en la fuente</span>}</p>
                    <p className="text-xs text-ink-400">
                      {sectorLabel(p.sector)}{p.category ? ` · ${p.category}` : ''}{p.isChain ? ' · cadena' : ''}
                    </p>
                    <p className="text-xs text-ink-500">
                      {addressText(p.address) || 'Sin dirección en la fuente'} · Fuente: {sourceLabel(p.sourceRef)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full border px-2 py-0.5 ${WEB_TONE[p.web.status]}`}>{WEB_LABEL[p.web.status]}</span>
                    {p.web.url && <a href={p.web.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 hover:underline">Abrir web</a>}
                    {p.web.status !== 'listed' && p.name && (
                      <a href={verifyUrl(p, cityName)} target="_blank" rel="noopener noreferrer" className="text-pulse-400 hover:underline">Verificar</a>
                    )}
                    {osmUrl(p) && <a href={osmUrl(p)!} target="_blank" rel="noopener noreferrer" className="text-ink-400 hover:underline">Ficha OSM</a>}
                  </div>
                </li>
              ))}
            </ul>
            <nav aria-label="Paginación" className="mt-4 flex items-center justify-between text-xs text-ink-400">
              <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}
                className="rounded-lg border border-ink-700 px-3 py-1.5 disabled:opacity-40">Anterior</button>
              <span>{offset + 1}–{Math.min(offset + PAGE, result.data.total)} de {result.data.total}</span>
              <button type="button" disabled={offset + PAGE >= result.data.total} onClick={() => setOffset(offset + PAGE)}
                className="rounded-lg border border-ink-700 px-3 py-1.5 disabled:opacity-40">Siguiente</button>
            </nav>
          </>
        )}
      </Panel>
    </div>
  )
}
