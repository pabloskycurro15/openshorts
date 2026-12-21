import {
  COMPARATOR_METRICS, compareCities, GROUP_LABEL, type MetricDef, type MetricGroup, type MetricResult, obsRef, sectorComparison,
} from '@citypulse/domain'
import { useMemo, useState } from 'react'
import { IndicatorTrend } from '../../charts/IndicatorTrend'
import { type CityComparison, fetchCityComparison } from '../../data/comparator'
import type { Loaded } from '../../data/geo'
import { useLoad } from '../../data/useLoad'
import { formatDate } from '../../lib/format'
import { NATURE_LABEL, cityColor } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { Chip } from '../../ui/Chip'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'
import { CompareMap } from './CompareMap'
import { formatMetric, NATURE_GLYPH, type ProvenanceTarget } from './format'
import { ProvenanceSheet } from './ProvenanceSheet'
import { SectorCompareChart } from './SectorCompareChart'

const defaultLoad = () => fetchCityComparison(supabase)
const GROUPS: MetricGroup[] = ['population', 'economy', 'tourism', 'business']
/** Indicadores con desfase de publicación o estacionalidad: la fecha va junto al valor. */
const DATED_METRICS = new Set(['establishments_official', 'household_income', 'registered_unemployed', 'unemployed_per_1000', 'hotel_overnight_stays'])

/** Celda con valor: siempre es un botón que abre su procedencia (también cuando falta el dato). */
function ValueButton({ result, unit, decimals, label, onOpen, showDate = false }: {
  result: MetricResult | undefined; unit: string; decimals: number; label: string; onOpen: () => void
  /** Muestra la fecha de referencia junto al valor (fuentes con desfase o estacionales). */
  showDate?: boolean
}) {
  const ok = result?.status === 'ok' ? result : null
  const text = ok ? formatMetric(ok.value, unit, decimals) : 'sin datos'
  return (
    <button type="button" onClick={onOpen}
      aria-label={`${label}: ${text}${ok ? ` (${NATURE_LABEL[ok.nature]})` : ''}. Ver procedencia`}
      className={`cp-press inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 tabular-nums transition-colors hover:bg-ink-800 ${ok ? 'text-ink-100' : 'text-ink-500'}`}>
      {text}
      {ok && <span aria-hidden title={NATURE_LABEL[ok.nature]} className={ok.nature === 'fact' ? 'text-ink-300' : 'text-pulse-400'}>{NATURE_GLYPH[ok.nature]}</span>}
      {ok?.date && showDate && <span className="text-[10px] text-ink-500">{formatDate(ok.date)}</span>}
    </button>
  )
}

export function ComparePage({ load = defaultLoad }: { load?: () => Promise<Loaded<CityComparison>> }) {
  const { result } = useLoad(load)
  const data = result.state === 'ready' ? result.data : null
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [target, setTarget] = useState<ProvenanceTarget | null>(null)
  const [sectorMode, setSectorMode] = useState<'count' | 'adjusted'>('count')
  const [mapMetric, setMapMetric] = useState('density')

  const selected = useMemo(() => {
    if (!data) return []
    const ids = picked ?? new Set(data.cities.slice(0, 4).map((c) => c.id))
    return data.cities.filter((c) => ids.has(c.id))
  }, [data, picked])
  const rows = useMemo(() => compareCities(selected), [selected])
  const sectors = useMemo(() => sectorComparison(selected), [selected])
  const nameOf = (id: string) => data?.cities.find((c) => c.id === id)?.name ?? id

  const toggle = (id: string) => {
    if (!data) return
    const cur = new Set(selected.map((c) => c.id))
    if (cur.has(id)) { if (cur.size <= 2) return; cur.delete(id) } else cur.add(id)
    setPicked(cur)
  }
  const open = (m: Pick<MetricDef, 'label' | 'unit' | 'decimals'> & { description?: string | null }, cityId: string, r: MetricResult) =>
    setTarget({ title: m.label, unit: m.unit, decimals: m.decimals, description: m.description ?? null, cityName: nameOf(cityId), result: r })

  const mapDef = COMPARATOR_METRICS.find((m) => m.id === mapMetric) ?? COMPARATOR_METRICS[0]!
  const mapRow = rows.find((r) => r.metric.id === mapDef.id)
  const years = useMemo(() => [...new Set(selected.flatMap((c) => c.population.map((p) => p.periodStart)))].sort().reverse(), [selected])
  const series = selected.map((c) => ({
    cityId: c.id, indicatorCode: 'population.total',
    points: c.population.map((p) => ({ periodEnd: p.periodEnd, value: p.value, nature: p.nature, sourceId: p.sourceId })),
  }))
  const cityNames = Object.fromEntries(selected.map((c) => [c.id, c.name]))
  const missingSectors = sectors.flatMap((s) => selected.filter((c) => s.values[c.id]?.[sectorMode].status === 'missing').map((c) => c.name))
  const pending = data?.definitions.filter((d) => !d.hasData) ?? []

  return (
    <div className="space-y-4">
      <header className="cp-enter">
        <h1 className="text-xl font-semibold text-ink-100">City Comparator</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-300">
          Comparación de municipios con los datos almacenados. Cada valor se puede pulsar para ver su observación, su fuente y, si es un cálculo, la fórmula.
          <span className="ml-1 text-ink-500"><span aria-hidden>●</span> hecho · <span aria-hidden className="text-pulse-400">◐</span> estimación</span>
        </p>
      </header>

      {result.state === 'loading' && <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-64 w-full" /></div>}
      {result.state === 'error' && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/5 p-3 text-sm text-red-300">{result.message}</p>}
      {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado">Configura las variables de entorno para comparar municipios.</EmptyState>}

      {data && data.cities.length < 2 && (
        <EmptyState title="Hace falta más de un municipio">Da de alta otro municipio y programa sus fuentes para poder comparar.</EmptyState>
      )}

      {data && data.cities.length >= 2 && (
        <>
          <div className="cp-enter flex flex-wrap items-center gap-2" role="group" aria-label="Municipios comparados">
            {data.cities.map((c) => (
              <Chip key={c.id} active={selected.some((s) => s.id === c.id)} color={cityColor(c.id)} onClick={() => toggle(c.id)}>{c.name}</Chip>
            ))}
            <span className="text-[11px] text-ink-500">Mínimo dos municipios.</span>
          </div>

          <Panel title="Indicadores">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-ink-500">
                    <th className="py-2 pr-4 font-normal">Indicador</th>
                    {selected.map((c) => (
                      <th key={c.id} className="py-2 pr-2 font-normal">
                        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: cityColor(c.id) }} />{c.name}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                {GROUPS.map((g) => (
                  <tbody key={g}>
                    <tr><th colSpan={selected.length + 1} className="pt-4 pb-1 text-left text-[11px] font-medium uppercase tracking-wider text-pulse-400">{GROUP_LABEL[g]}</th></tr>
                    {rows.filter((r) => r.metric.group === g).map((r) => (
                      <tr key={r.metric.id} className="border-t border-ink-800">
                        <th scope="row" className="py-1.5 pr-3 font-normal text-ink-300" title={r.metric.description}>
                          {r.metric.label}{r.metric.unit !== '%' && <span className="ml-1 text-[11px] text-ink-500">({r.metric.unit})</span>}
                        </th>
                        {selected.map((c) => (
                          <td key={c.id} className="py-1 pr-2">
                            <ValueButton result={r.values[c.id]} unit={r.metric.unit} decimals={r.metric.decimals}
                              label={`${c.name}, ${r.metric.label}`} onOpen={() => open(r.metric, c.id, r.values[c.id]!)}
                              showDate={DATED_METRICS.has(r.metric.id)} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
            {pending.length > 0 && (
              <p className="mt-3 text-[11px] text-ink-500">
                Sin fuente conectada todavía (no se muestran en vez de inventarlos): {pending.map((d) => d.name).join(', ')}. Estado de los conectores en el Data Center.
              </p>
            )}
          </Panel>

          <Panel title="Mapa">
            <label className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-300">
              Indicador
              <select value={mapDef.id} onChange={(e) => setMapMetric(e.target.value)}
                className="min-w-0 max-w-full rounded-lg border border-ink-700 bg-ink-950 px-2 py-1 text-xs text-ink-100">
                {COMPARATOR_METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <CompareMap cities={selected} metric={mapDef} values={mapRow?.values ?? {}}
              onSelect={(id) => mapRow && open(mapDef, id, mapRow.values[id]!)} />
          </Panel>

          <Panel title="Evolución de la población (INE, a 1 de enero)">
            <IndicatorTrend series={series} cityNames={cityNames} unit="personas" tableToggle={false} />
            <details className="mt-3">
              <summary className="cursor-pointer text-xs text-ink-300">Valores y fuentes por año</summary>
              <div className="mt-2 max-h-72 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-ink-900 text-ink-500">
                    <tr><th className="py-1 pr-4 font-normal">Año</th>{selected.map((c) => <th key={c.id} className="py-1 pr-2 font-normal">{c.name}</th>)}</tr>
                  </thead>
                  <tbody>
                    {years.map((y) => (
                      <tr key={y} className="border-t border-ink-800">
                        <td className="py-0.5 pr-4 text-ink-300">{y.slice(0, 4)}</td>
                        {selected.map((c) => {
                          const p = c.population.find((x) => x.periodStart === y)
                          const r: MetricResult = p
                            ? { status: 'ok', value: p.value, nature: p.nature, refs: [obsRef(p.id)], formula: null, date: p.periodEnd }
                            : { status: 'missing', missing: [`population.total ${y.slice(0, 4)}`] }
                          const m = { label: `Población a ${formatDate(y)}`, unit: 'personas', decimals: 0, description: 'Cifra oficial del Padrón (INE).' }
                          return <td key={c.id} className="py-0.5 pr-2"><ValueButton result={r} unit="personas" decimals={0} label={`${c.name}, ${m.label}`} onOpen={() => open(m, c.id, r)} /></td>
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </Panel>

          <Panel title="Actividad por sector (OpenStreetMap)">
            <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Medida">
              <Chip active={sectorMode === 'count'} onClick={() => setSectorMode('count')}>Recuento en OSM</Chip>
              <Chip active={sectorMode === 'adjusted'} onClick={() => setSectorMode('adjusted')}>Por 1.000 hab. (ajustado)</Chip>
            </div>
            <p className="mb-3 text-[11px] text-ink-500">
              {sectorMode === 'count'
                ? 'Elementos presentes en OpenStreetMap: hecho sobre OSM, no censo de negocios. Que un sector tenga pocos elementos puede deberse a que no está mapeado.'
                : 'Estimación: elementos OSM divididos por la cobertura estimada de OSM y por la población. Sirve para comparar, no para contar negocios.'}
            </p>
            <SectorCompareChart rows={sectors} cities={selected} mode={sectorMode} />
            {missingSectors.length > 0 && <p className="mt-2 text-[11px] text-amber-200">Sin datos suficientes para: {[...new Set(missingSectors)].join(', ')}.</p>}
            <details className="mt-3">
              <summary className="cursor-pointer text-xs text-ink-300">Valores y fuentes por sector</summary>
              <table className="mt-2 w-full text-left text-xs">
                <thead className="text-ink-500">
                  <tr><th className="py-1 pr-4 font-normal">Sector</th>{selected.map((c) => <th key={c.id} className="py-1 pr-2 font-normal">{c.name}</th>)}</tr>
                </thead>
                <tbody>
                  {sectors.map((s) => (
                    <tr key={s.sector} className="border-t border-ink-800">
                      <td className="py-0.5 pr-4 text-ink-300">{s.label}</td>
                      {selected.map((c) => {
                        const r = s.values[c.id]![sectorMode]
                        const m = sectorMode === 'count'
                          ? { label: `${s.label}: elementos en OSM`, unit: 'elementos', decimals: 0, description: 'Recuento de elementos activos de OpenStreetMap en el municipio.' }
                          : { label: `${s.label}: elementos por 1.000 residentes (ajustado)`, unit: 'elementos', decimals: 1, description: 'Estimación ajustada por la cobertura de OSM.' }
                        return <td key={c.id} className="py-0.5 pr-2"><ValueButton result={r} unit={m.unit} decimals={m.decimals} label={`${c.name}, ${m.label}`} onOpen={() => open(m, c.id, r)} /></td>
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Panel>
          <p className="text-[11px] text-ink-500">Datos generados {formatDate(data.generatedAt)} · método comparator-v1 (docs/08-comparador.md).</p>
        </>
      )}

      {target && data && <ProvenanceSheet target={target} data={data} onClose={() => setTarget(null)} />}
    </div>
  )
}
