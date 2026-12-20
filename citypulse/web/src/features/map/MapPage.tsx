import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { fetchMapFeatures, type Loaded, type MapFeatures } from '../../data/geo'
import { useLoad } from '../../data/useLoad'
import { formatDate, formatNumber } from '../../lib/format'
import { cityColor, sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'
import { Skeleton } from '../../ui/Skeleton'
import { DetailSheet } from './DetailSheet'
import { filterFeatures, sectorCounts, sourceColor } from './filters'

// MapLibre (~800 kB) sólo se descarga al abrir el mapa.
const MapView = lazy(() => import('./MapView'))

const CITIES = [{ id: 'nerja', name: 'Nerja' }, { id: 'torrox', name: 'Torrox' }] as const

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: ReactNode; color?: string }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`cp-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors ${
        active ? 'border-pulse-500/70 bg-pulse-500/10 text-ink-100' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}>
      {color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  )
}

export function MapPage({ fetcher }: { fetcher?: (cityId: string) => Promise<Loaded<MapFeatures>> } = {}) {
  const [cityId, setCityId] = useState<string>('nerja')
  const load = useCallback(
    () => (fetcher ? fetcher(cityId) : fetchMapFeatures(supabase, cityId)),
    [cityId, fetcher],
  )
  const { result, reload } = useLoad(load)

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink-100">City Map</h1>
          <p className="text-sm text-ink-300">Establecimientos con su fuente. Un hueco en el mapa es falta de datos, no falta de negocios.</p>
        </div>
        <div role="tablist" aria-label="Ciudad" className="flex gap-1 rounded-xl border border-ink-700 p-1">
          {CITIES.map((c) => (
            <button key={c.id} role="tab" type="button" aria-selected={cityId === c.id} onClick={() => setCityId(c.id)}
              className={`cp-press rounded-lg px-3 py-1 text-sm ${cityId === c.id ? 'bg-ink-800 text-ink-100' : 'text-ink-300'}`}>
              <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: cityColor(c.id) }} />{c.name}
            </button>
          ))}
        </div>
      </header>

      {result.state === 'loading' && <Skeleton className="h-[60vh] w-full rounded-2xl" />}
      {result.state === 'unconfigured' && (
        <EmptyState title="Sin conexión a la base de datos">Configura Supabase para ver el mapa. No se muestran puntos de ejemplo.</EmptyState>
      )}
      {result.state === 'error' && (
        <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
          <p className="text-red-300">No se pudo cargar el mapa: {result.message}</p>
          <button type="button" onClick={reload} className="cp-press rounded-lg border border-ink-700 px-3 py-1.5 text-ink-100">Reintentar</button>
        </div>
      )}
      {result.state === 'ready' && <CityMap key={result.data.cityId} data={result.data} />}
    </div>
  )
}

function CityMap({ data }: { data: MapFeatures }) {
  const all = data.establishments.features
  const [sources, setSources] = useState<Set<string>>(() => new Set(data.sources.map((s) => s.id)))
  const [sectors, setSectors] = useState<Set<string>>(new Set())
  const [showMissing, setShowMissing] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  const points = useMemo(() => filterFeatures(all, { sources, sectors, showMissing }), [all, sources, sectors, showMissing])
  const bySector = useMemo(() => sectorCounts(all, { sources, showMissing }), [all, sources, showMissing])
  const missingCount = useMemo(() => all.filter((f) => f.properties.missing).length, [all])
  // La atribución del mapa base (OpenFreeMap / OpenMapTiles / OSM) la aporta el propio estilo.
  const attribution = useMemo(() => [...data.sources.map((s) => `${s.name}: ${s.attribution}${s.license ? ` (${s.license})` : ''}`)], [data.sources])

  const toggle = (set: Set<string>, v: string) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }

  return (
    <>
      <section aria-label="Capas y filtros" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-500">Fuentes</span>
          {data.sources.length === 0 && <span className="text-xs text-ink-300">ninguna con establecimientos todavía</span>}
          {data.sources.map((s) => (
            <Chip key={s.id} active={sources.has(s.id)} color={sourceColor(s.id)} onClick={() => setSources((x) => toggle(x, s.id))}>
              {s.name} · {formatNumber(s.count)}
            </Chip>
          ))}
          {missingCount > 0 && (
            <Chip active={showMissing} onClick={() => setShowMissing((v) => !v)}>Desaparecidos de la fuente · {formatNumber(missingCount)}</Chip>
          )}
        </div>
        {bySector.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <span className="self-center text-xs text-ink-500">Sectores</span>
            <Chip active={sectors.size === 0} onClick={() => setSectors(new Set())}>Todos</Chip>
            {bySector.map((s) => (
              <Chip key={s.sector} active={sectors.has(s.sector)} onClick={() => setSectors((x) => toggle(x, s.sector))}>
                {sectorLabel(s.sector)} · {formatNumber(s.count)}
              </Chip>
            ))}
          </div>
        )}
      </section>

      <div className="relative h-[62vh] min-h-80 overflow-hidden rounded-2xl border border-ink-700 bg-ink-950">
        <Suspense fallback={<Skeleton className="h-full w-full" />}>
          <MapView data={data} points={points} attribution={attribution} selectedId={selected} onSelect={setSelected} />
        </Suspense>
        {selected && <DetailSheet id={selected} onClose={() => setSelected(null)} />}
      </div>

      <footer className="flex flex-col gap-1 text-xs text-ink-500">
        <p aria-live="polite">
          {formatNumber(points.length)} de {formatNumber(all.length)} puntos visibles
          {!data.boundary && ' · límite municipal aún no cargado (se obtiene de OpenStreetMap)'}
        </p>
        {data.sources.map((s) => (
          <p key={s.id}>{s.name}: obtenido {formatDate(s.retrievedAt)} · {s.attribution}{s.license ? ` · ${s.license}` : ''}</p>
        ))}
        <p>
          Las viviendas de uso turístico no se dibujan como puntos (suelen ser domicilios particulares): sólo se usan agregadas por municipio.
        </p>
      </footer>
    </>
  )
}
