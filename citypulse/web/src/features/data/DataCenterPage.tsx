import { useCallback, useState } from 'react'
import {
  type DataCenter, type DataCenterSource, fetchDataCenter, fetchOsmCoverage, IMPLEMENTED_CONNECTORS, type IngestionRun, PUSH_SOURCES,
  type Loaded, type OsmCoverage, runIngestNow, type RunNowResult, setScheduleEnabled, setSourceEnabled,
} from '../../data/geo'
import type { Health } from '../../data/sourceHealth'
import { useLoad } from '../../data/useLoad'
import { formatDate, formatNumber, relativeTime } from '../../lib/format'
import { ACTIVITY_STATUS_LABEL, sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'
import { StatusBadge } from '../../ui/StatusBadge'

const RUN_HEALTH: Record<string, Health> = { succeeded: 'good', partial: 'warning', failed: 'critical', running: 'idle', queued: 'idle' }

export interface DataCenterApi {
  load: () => Promise<Loaded<DataCenter>>
  coverage: (cityId: string) => Promise<Loaded<OsmCoverage>>
  runNow: (source: string, city: string) => Promise<RunNowResult>
  setSource: (id: string, enabled: boolean) => Promise<string | null>
  setSchedule: (source: string, city: string, enabled: boolean) => Promise<string | null>
}

const defaultApi: DataCenterApi = {
  load: () => fetchDataCenter(supabase),
  coverage: (c) => fetchOsmCoverage(supabase, c),
  runNow: (s, c) => runIngestNow(supabase, s, c),
  setSource: (id, e) => setSourceEnabled(supabase, id, e),
  setSchedule: (s, c, e) => setScheduleEnabled(supabase, s, c, e),
}

function runSummary(r: IngestionRun): string {
  const t = (r.stats as { totals?: { establishments?: { inserted?: number; changed?: number }; observations?: { inserted?: number; revised?: number; unchanged?: number }; missing?: number } } | null)?.totals
  if (!t) return `${formatNumber(r.recordsSeen)} recibidos`
  const parts = []
  const e = t.establishments
  if (e && (e.inserted || e.changed)) parts.push(`${formatNumber(e.inserted ?? 0)} nuevos, ${formatNumber(e.changed ?? 0)} cambiados`)
  if (t.missing) parts.push(`${formatNumber(t.missing)} desaparecidos`)
  const o = t.observations
  if (o && (o.inserted || o.revised || o.unchanged)) parts.push(`obs.: ${o.inserted ?? 0} nuevas, ${o.revised ?? 0} revisadas, ${o.unchanged ?? 0} sin cambios`)
  return parts.length ? parts.join(' · ') : `${formatNumber(r.recordsSeen)} recibidos, sin cambios`
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`inline-flex items-center gap-2 text-xs ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-4 w-7 rounded-full bg-ink-700 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-3 after:rounded-full after:bg-ink-300 after:transition-transform peer-checked:bg-pulse-500 peer-checked:after:translate-x-3 peer-checked:after:bg-ink-950 peer-focus-visible:ring-2 peer-focus-visible:ring-pulse-400" />
      <span className="text-ink-300">{label}</span>
    </label>
  )
}

function SourceCard({ s, cities, api, onChanged }: { s: DataCenterSource; cities: DataCenter['cities']; api: DataCenterApi; onChanged: () => void }) {
  const implemented = (IMPLEMENTED_CONNECTORS as readonly string[]).includes(s.id)
  const pushed = (PUSH_SOURCES as readonly string[]).includes(s.id)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const cityName = (id: string | null) => cities.find((c) => c.id === id)?.name ?? id ?? '—'

  const act = async (key: string, fn: () => Promise<{ ok: boolean; text: string } | null>) => {
    setBusy(key); setMessage(null)
    try { setMessage(await fn()) } finally { setBusy(null); onChanged() }
  }
  const run = (city: string) => act(`run:${city}`, async () => {
    const r = await api.runNow(s.id, city)
    return r.ok
      ? { ok: r.status !== 'failed', text: `${cityName(city)}: ejecución ${ACTIVITY_STATUS_LABEL[r.status] ?? r.status}${r.detail ? ` — ${r.detail}` : ''}` }
      : { ok: false, text: `${cityName(city)}: ${r.message}` }
  })
  const err = (e: string | null) => (e ? { ok: false, text: e } : null)

  return (
    <Panel
      title={<span className="flex flex-col"><span>{s.name}</span><span className="text-xs font-normal text-ink-500">{s.publisher} · {s.license ?? 'licencia sin verificar'}</span></span>}
      action={<Toggle checked={s.enabled} disabled={!s.termsReviewed || busy !== null} label={s.enabled ? 'Activa' : 'Inactiva'}
        onChange={(v) => act('source', async () => err(await api.setSource(s.id, v)))} />}
    >
      {!s.termsReviewed && <p className="mb-3 text-xs text-amber-200">Condiciones de uso sin revisar: no se puede activar hasta revisarlas.</p>}
      {!implemented && <p className="mb-3 text-xs text-ink-500">Conector no implementado todavía.</p>}
      {s.termsNotes && <details className="mb-3 text-xs text-ink-300"><summary className="cursor-pointer text-ink-500">Condiciones y notas</summary><p className="mt-1 whitespace-pre-line">{s.termsNotes}</p></details>}

      <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
        <div><dt className="text-[11px] text-ink-500">Establecimientos</dt><dd className="text-sm text-ink-100">{formatNumber(s.establishments)}</dd></div>
        <div><dt className="text-[11px] text-ink-500">Desaparecidos</dt><dd className="text-sm text-ink-100">{formatNumber(s.missing)}</dd></div>
        <div><dt className="text-[11px] text-ink-500">Observaciones</dt><dd className="text-sm text-ink-100">{formatNumber(s.observations)}</dd></div>
      </dl>

      {s.schedules.length > 0 && (
        <ul className="mb-3 space-y-2">
          {s.schedules.map((x) => (
            <li key={x.cityId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-700 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-ink-100">{cityName(x.cityId)} <span className="font-mono text-[11px] text-ink-500">{x.cron} UTC</span></p>
                {x.description && <p className="text-[11px] text-ink-500">{x.description}</p>}
              </div>
              <div className="flex items-center gap-3">
                <Toggle checked={x.enabled} disabled={busy !== null} label="Programada"
                  onChange={(v) => act(`sched:${x.cityId}`, async () => err(await api.setSchedule(s.id, x.cityId, v)))} />
                {pushed || x.runner === 'github_actions' ? (
                  <span className="text-[11px] text-ink-500">Se ejecuta desde GitHub Actions</span>
                ) : implemented && (
                  <button type="button" disabled={!s.enabled || busy !== null} onClick={() => run(x.cityId)}
                    className="cp-press rounded-lg border border-ink-700 px-2.5 py-1 text-xs text-ink-100 hover:border-pulse-500 disabled:opacity-40">
                    {busy === `run:${x.cityId}` ? 'Ejecutando…' : 'Ejecutar ahora'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className={`mb-3 text-xs ${message.ok ? 'text-emerald-300' : 'text-red-300'}`}>{message.text}</p>}

      {s.runs.length === 0 ? (
        <p className="text-xs text-ink-500">Sin ejecuciones registradas.</p>
      ) : (
        <ol className="space-y-1.5" aria-label={`Últimas ejecuciones de ${s.name}`}>
          {s.runs.map((r) => (
            <li key={r.id} className="text-xs">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge health={RUN_HEALTH[r.status] ?? 'idle'} label={`${cityName(r.cityId)} · ${ACTIVITY_STATUS_LABEL[r.status] ?? r.status}`} />
                <time className="shrink-0 text-ink-500" dateTime={r.createdAt} title={formatDate(r.createdAt)}>{relativeTime(r.createdAt)}</time>
              </div>
              <p className="pl-6 text-ink-500">{r.error ?? runSummary(r)}</p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

function Coverage({ cities, api }: { cities: DataCenter['cities']; api: DataCenterApi }) {
  const [cityId, setCityId] = useState(cities[0]?.id ?? 'nerja')
  const load = useCallback(() => api.coverage(cityId), [api, cityId])
  const { result } = useLoad(load)
  return (
    <Panel title="Cobertura de OpenStreetMap por sector"
      action={<select aria-label="Ciudad de la cobertura" value={cityId} onChange={(e) => setCityId(e.target.value)}
        className="rounded-lg border border-ink-700 bg-ink-900 px-2 py-1 text-xs text-ink-100">
        {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>}>
      {result.state === 'loading' && <Skeleton className="h-24 w-full" />}
      {result.state === 'error' && <p role="alert" className="text-sm text-red-300">{result.message}</p>}
      {result.state === 'ready' && (
        <>
          {result.data.sectors.length === 0 ? (
            <EmptyState compact title="Sin datos de OpenStreetMap">
              La ingesta de OSM no se ha completado. No significa que no haya negocios: sólo que esta fuente aún no está cargada.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-ink-500"><tr><th className="py-1 font-normal">Sector</th><th className="font-normal">Elementos</th><th className="font-normal">Con nombre</th><th className="font-normal">Con horario</th><th className="font-normal">Con web</th></tr></thead>
                <tbody className="text-ink-100">
                  {result.data.sectors.map((r) => {
                    const pct = (n: number) => (r.osm ? `${Math.round((n / r.osm) * 100)} %` : '—')
                    return <tr key={r.sector} className="border-t border-ink-800"><td className="py-1">{sectorLabel(r.sector)}</td><td>{formatNumber(r.osm)}</td><td>{pct(r.withName)}</td><td>{pct(r.withOpeningHours)}</td><td>{pct(r.withWebsite)}</td></tr>
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-ink-500">OSM obtenido {formatDate(result.data.osmRetrievedAt)}. Completitud de etiquetas, no censo de negocios.</p>
            </div>
          )}
          {/* Sin OSM cargado, «0 de N» se leería como cobertura nula: no se muestra. */}
          {result.data.reference && result.data.sectors.length > 0 && (
            <p className="mt-3 text-xs text-ink-300">
              <span className="mr-1 rounded bg-ink-800 px-1.5 py-0.5 text-[10px] uppercase text-ink-300">Estimación</span>
              Alojamiento reglado del Registro de Turismo con equivalente en OSM: {formatNumber(result.data.reference.matched)} de {formatNumber(result.data.reference.official)}
              {result.data.reference.official > 0 && <> ({Math.round((result.data.reference.matched / result.data.reference.official) * 100)} %)</>}.
              <span className="block text-[11px] text-ink-500">{result.data.reference.method}</span>
            </p>
          )}
        </>
      )}
    </Panel>
  )
}

export function DataCenterPage({ api = defaultApi }: { api?: DataCenterApi }) {
  const { result, reload } = useLoad(api.load)
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold text-ink-100">Data Center</h1>
        <p className="text-sm text-ink-300">Fuentes, condiciones de uso, programación e historial de ingestas. La frecuencia de comprobación no es una promesa de frescura: manda la publicación de cada fuente.</p>
      </header>
      {result.state === 'loading' && <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>}
      {result.state === 'unconfigured' && <EmptyState title="Sin conexión a la base de datos">Configura Supabase para gestionar las fuentes.</EmptyState>}
      {result.state === 'error' && (
        <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
          <p className="text-red-300">No se pudo cargar el Data Center: {result.message}</p>
          <button type="button" onClick={reload} className="cp-press rounded-lg border border-ink-700 px-3 py-1.5 text-ink-100">Reintentar</button>
        </div>
      )}
      {result.state === 'ready' && (
        <>
          <Coverage cities={result.data.cities} api={api} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {[...result.data.sources]
              .sort((a, b) => Number(b.enabled) - Number(a.enabled) || Number(b.termsReviewed) - Number(a.termsReviewed) || a.name.localeCompare(b.name))
              .map((s) => <SourceCard key={s.id} s={s} cities={result.data.cities} api={api} onChanged={reload} />)}
          </div>
        </>
      )}
    </div>
  )
}
