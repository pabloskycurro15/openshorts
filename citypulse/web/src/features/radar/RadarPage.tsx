import { useCallback, useMemo, useState } from 'react'
import type { Loaded } from '../../data/geo'
import {
  fetchOpportunityDetail, fetchRadarOverview, type OpportunityDetail, type OpportunityStatus, type OpportunitySummary,
  type RadarOverview, type RadarRunResult, runRadarNow, SCORE_KINDS, setOpportunityStatus,
} from '../../data/radar'
import { useLoad } from '../../data/useLoad'
import { formatDate, relativeTime } from '../../lib/format'
import { ACTIVITY_STATUS_LABEL, CATEGORY_LABEL, cityColor, sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { Chip } from '../../ui/Chip'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'
import { OpportunitySheet } from './OpportunitySheet'
import { filterOpportunities, type RadarFilters } from './filter'
import { CATEGORY_STYLE } from './scoreLabels'
import { ScoreBar } from './scores'

export interface RadarApi {
  load: () => Promise<Loaded<RadarOverview>>
  detail: (id: string) => Promise<Loaded<OpportunityDetail>>
  runNow: () => Promise<RadarRunResult>
  setStatus: (id: string, s: OpportunityStatus) => Promise<string | null>
}
const defaultApi: RadarApi = {
  load: () => fetchRadarOverview(supabase),
  detail: (id) => fetchOpportunityDetail(supabase, id),
  runNow: () => runRadarNow(supabase),
  setStatus: (id, s) => setOpportunityStatus(supabase, id, s),
}

const CATEGORIES = ['high', 'medium', 'low', 'insufficient_evidence'] as const
const STATUSES: { id: RadarFilters['status']; label: string }[] = [
  { id: 'open', label: 'Abiertas' }, { id: 'dismissed', label: 'Descartadas' }, { id: 'archived', label: 'Archivadas' }, { id: 'all', label: 'Todas' },
]

function OpportunityCard({ o, cityName, onOpen }: { o: OpportunitySummary; cityName: string; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen}
        className="cp-press w-full rounded-2xl border border-ink-700/80 bg-ink-900/80 p-4 text-left transition-colors hover:border-pulse-500/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] text-ink-500">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: cityColor(o.cityId) }} />
              {cityName} · {sectorLabel(o.sector)}
            </p>
            <p className="mt-1 text-sm font-medium text-ink-100">{o.name}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${CATEGORY_STYLE[o.category]}`}>{CATEGORY_LABEL[o.category]}</span>
        </div>
        {o.staleSince && <p className="mt-1 text-[11px] text-amber-200">Ya no detectada desde {formatDate(o.staleSince)}</p>}
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {SCORE_KINDS.map((k) => <ScoreBar key={k} kind={k} score={o.scores[k]} compact />)}
        </div>
      </button>
    </li>
  )
}

export function RadarPage({ api = defaultApi }: { api?: RadarApi }) {
  const { result, reload } = useLoad(api.load)
  const [city, setCity] = useState<string | null>(null)
  const [categories, setCategories] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<RadarFilters['status']>('open')
  const [showStale, setShowStale] = useState(false)
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get('o'))
  const [running, setRunning] = useState(false)
  const [runMessage, setRunMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const data = result.state === 'ready' ? result.data : null
  const list = useMemo(() => (data ? filterOpportunities(data.opportunities, { city, categories, status, showStale }) : []), [data, city, categories, status, showStale])
  const cityName = useCallback((id: string) => data?.cities.find((c) => c.id === id)?.name ?? id, [data])

  const runNow = async () => {
    setRunning(true); setRunMessage(null)
    try {
      const r = await api.runNow()
      setRunMessage(r.ok ? { ok: true, text: `Radar recalculado: ${r.detail}` } : { ok: false, text: r.message })
    } finally { setRunning(false); reload() }
  }
  const toggleCategory = (c: string) => setCategories((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n })

  return (
    <div className="space-y-4">
      <header className="cp-enter">
        <h1 className="text-xl font-semibold text-ink-100">Opportunity Radar</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-300">
          Hipótesis de estudio generadas por reglas deterministas a partir de los datos almacenados. Las puntuaciones son índices ordinales 0–100,
          no probabilidades. Sin evidencia suficiente no se asigna potencial alto, medio ni bajo.
        </p>
      </header>

      {result.state === 'loading' && <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>}
      {result.state === 'error' && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/5 p-3 text-sm text-red-300">{result.message}</p>}
      {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado">Configura las variables de entorno para ver el radar.</EmptyState>}

      {data && (
        <>
          <Panel title="Último cálculo" action={
            <button type="button" onClick={runNow} disabled={running}
              className="cp-press rounded-lg border border-ink-700 px-2.5 py-1 text-xs text-ink-100 hover:border-pulse-500 disabled:opacity-40">
              {running ? 'Calculando…' : 'Recalcular ahora'}
            </button>}>
            {data.lastRun ? (
              <div className="text-xs text-ink-300">
                <p>
                  <span className="text-ink-100">{ACTIVITY_STATUS_LABEL[data.lastRun.status] ?? data.lastRun.status}</span>
                  {' · '}<time dateTime={data.lastRun.startedAt} title={formatDate(data.lastRun.startedAt)}>{relativeTime(data.lastRun.startedAt)}</time>
                  {' · '}{data.lastRun.trigger === 'cron' ? 'programado (martes 05:37 UTC)' : 'manual'}
                  {data.lastRun.rulesetVersion ? <> · {data.lastRun.rulesetVersion}</> : null}
                </p>
                {data.lastRun.error && <p className="mt-1 text-red-300">{data.lastRun.error}</p>}
                {data.lastRun.stats && (
                  <p className="mt-1">{data.lastRun.stats.evaluated ?? 0} combinaciones municipio–sector evaluadas · {data.lastRun.stats.candidates ?? 0} oportunidades detectadas</p>
                )}
                {(data.lastRun.stats?.skipped?.length ?? 0) > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-ink-500">{data.lastRun.stats!.skipped!.length} sin evaluar por falta de datos</summary>
                    <ul className="mt-1 space-y-0.5">
                      {data.lastRun.stats!.skipped!.map((s) => <li key={`${s.cityId}:${s.sector}`}>{cityName(s.cityId)} · {sectorLabel(s.sector)}: {s.reason}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            ) : <p className="text-xs text-ink-500">El radar no se ha calculado todavía.</p>}
            {runMessage && <p role="status" className={`mt-2 text-xs ${runMessage.ok ? 'text-emerald-300' : 'text-red-300'}`}>{runMessage.text}</p>}
          </Panel>

          <div className="cp-enter flex flex-wrap gap-2" role="group" aria-label="Filtros">
            <Chip active={city === null} onClick={() => setCity(null)}>Todas las ciudades</Chip>
            {data.cities.map((c) => <Chip key={c.id} active={city === c.id} color={cityColor(c.id)} onClick={() => setCity(c.id)}>{c.name}</Chip>)}
            <span aria-hidden className="mx-1 w-px bg-ink-700" />
            {CATEGORIES.map((c) => <Chip key={c} active={categories.has(c)} onClick={() => toggleCategory(c)}>{CATEGORY_LABEL[c]}</Chip>)}
            <span aria-hidden className="mx-1 w-px bg-ink-700" />
            {STATUSES.map((s) => <Chip key={s.id} active={status === s.id} onClick={() => setStatus(s.id)}>{s.label}</Chip>)}
            <Chip active={showStale} onClick={() => setShowStale((v) => !v)}>Ya no detectadas</Chip>
          </div>

          {list.length === 0 ? (
            <EmptyState title={data.opportunities.length === 0 ? 'Ninguna oportunidad detectada' : 'Ninguna oportunidad con estos filtros'}>
              {data.opportunities.length === 0
                ? 'Las reglas no han encontrado diferencias claras con los municipios de referencia, o faltan datos para evaluarlas (ver «Último cálculo»). Que no haya candidatos no significa que no haya oportunidades.'
                : 'Cambia los filtros para ver el resto.'}
            </EmptyState>
          ) : (
            <ul className="space-y-3" aria-label="Oportunidades">
              {list.map((o) => <OpportunityCard key={o.id} o={o} cityName={cityName(o.cityId)} onOpen={() => setSelected(o.id)} />)}
            </ul>
          )}
        </>
      )}

      {selected && <OpportunitySheet id={selected} onClose={() => setSelected(null)} onChanged={reload} fetcher={api.detail} setStatus={api.setStatus} />}
    </div>
  )
}
