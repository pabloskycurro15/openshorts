import { REPORT_KIND_LABEL, type ReportKind, type ReportRequest, SECTOR_LABEL, Sector } from '@citypulse/domain'
import { buildRequest } from './request'
import { useCallback, useState } from 'react'
import type { Loaded } from '../../data/geo'
import {
  type CreatedReport, createReport, listReports, loadReportOptions, type ReportOptions, reportDownloadUrl, type StoredReport,
} from '../../data/reports'
import { useLoad } from '../../data/useLoad'
import { relativeTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'

export interface ReportsApi {
  list: () => Promise<Loaded<StoredReport[]>>
  options: () => Promise<Loaded<ReportOptions>>
  create: (r: ReportRequest) => Promise<CreatedReport>
  downloadUrl: (id: string) => Promise<string>
}
const defaultApi: ReportsApi = {
  list: () => listReports(supabase),
  options: () => loadReportOptions(supabase),
  create: (r) => createReport(supabase, r),
  downloadUrl: (id) => reportDownloadUrl(supabase, id),
}

const KINDS: ReportKind[] = ['territorial', 'comparison', 'sector', 'opportunity', 'research']
const KIND_HELP: Record<ReportKind, string> = {
  territorial: 'Indicadores vigentes, evolución de la población, oferta registrada por sector y oportunidades del municipio.',
  comparison: 'Los mismos indicadores y sectores, lado a lado, para 2–6 municipios.',
  sector: 'Establecimientos registrados de un sector y oportunidades relacionadas en los municipios elegidos.',
  opportunity: 'La ficha completa de una oportunidad del radar: necesidad, evidencias, riesgos y puntuaciones.',
  research: 'Una respuesta del asistente con sus hallazgos por agente y las fuentes verificadas.',
}
const SECTORS = Sector.options.filter((s) => s !== 'unclassified' && s !== 'other')

const field = 'w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 focus:border-pulse-500 focus:outline-none'

function NewReport({ options, api, onCreated }: { options: ReportOptions; api: ReportsApi; onCreated: (r: CreatedReport) => void }) {
  const [kind, setKind] = useState<ReportKind>('territorial')
  const [city, setCity] = useState(options.cities[0]?.id ?? '')
  const [cities, setCities] = useState<string[]>(options.cities.map((c) => c.id).slice(0, 6))
  const [sector, setSector] = useState<string>('food_drink')
  const [opportunityId, setOpportunityId] = useState('')
  const [runId, setRunId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cityName = (id: string) => options.cities.find((c) => c.id === id)?.name ?? id

  const submit = async () => {
    const req = buildRequest(kind, { city, cities, sector, opportunityId, runId })
    if (typeof req === 'string') { setError(req); return }
    setBusy(true); setError(null)
    try { onCreated(await api.create(req)) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  return (
    <Panel title="Nuevo informe">
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Tipo de informe" className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setError(null) }}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${kind === k ? 'border-pulse-500 bg-pulse-500/15 text-pulse-400' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}>
              {REPORT_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-500">{KIND_HELP[kind]}</p>

        {kind === 'territorial' && (
          <label className="block text-xs text-ink-300">Municipio
            <select className={`${field} mt-1`} value={city} onChange={(e) => setCity(e.target.value)}>
              {options.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {(kind === 'comparison' || kind === 'sector') && (
          <fieldset>
            <legend className="mb-1 text-xs text-ink-300">Municipios</legend>
            <div className="flex flex-wrap gap-2">
              {options.cities.map((c) => (
                <label key={c.id} className="flex items-center gap-1.5 rounded-lg border border-ink-700 px-2 py-1 text-xs text-ink-300">
                  <input type="checkbox" className="accent-pulse-500" checked={cities.includes(c.id)}
                    onChange={(e) => setCities((xs) => (e.target.checked ? [...xs, c.id] : xs.filter((x) => x !== c.id)))} />
                  {cityName(c.id)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {kind === 'sector' && (
          <label className="block text-xs text-ink-300">Sector
            <select className={`${field} mt-1`} value={sector} onChange={(e) => setSector(e.target.value)}>
              {SECTORS.map((s) => <option key={s} value={s}>{SECTOR_LABEL[s]}</option>)}
            </select>
          </label>
        )}
        {kind === 'opportunity' && (options.opportunities.length ? (
          <label className="block text-xs text-ink-300">Oportunidad
            <select className={`${field} mt-1`} value={opportunityId} onChange={(e) => setOpportunityId(e.target.value)}>
              <option value="">— Elegir —</option>
              {options.opportunities.map((o) => <option key={o.id} value={o.id}>{o.name} · {cityName(o.city_id)}</option>)}
            </select>
          </label>
        ) : <EmptyState compact title="No hay oportunidades abiertas">El radar todavía no ha detectado ninguna, o todas están descartadas o archivadas.</EmptyState>)}
        {kind === 'research' && (options.runs.length ? (
          <label className="block text-xs text-ink-300">Consulta del asistente
            <select className={`${field} mt-1`} value={runId} onChange={(e) => setRunId(e.target.value)}>
              <option value="">— Elegir —</option>
              {options.runs.map((r) => <option key={r.id} value={r.id}>{r.question.slice(0, 90)} · {relativeTime(r.started_at)}</option>)}
            </select>
          </label>
        ) : <EmptyState compact title="Sin consultas completadas">Haz una pregunta en el asistente IA para poder convertirla en informe.</EmptyState>)}

        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => void submit()} disabled={busy}
            className="rounded-lg bg-pulse-500 px-4 py-2 text-sm font-medium text-ink-950 transition-colors hover:bg-pulse-400 disabled:opacity-50">
            {busy ? 'Generando PDF…' : 'Generar PDF'}
          </button>
          <p className="text-[11px] text-ink-500">Sólo datos almacenados con su fuente. Sin IA en la redacción (salvo el informe de investigación, que reproduce una respuesta ya verificada).</p>
        </div>
      </div>
    </Panel>
  )
}

export function ReportsPage({ api = defaultApi }: { api?: ReportsApi }) {
  const list = useLoad(useCallback(() => api.list(), [api]))
  const options = useLoad(useCallback(() => api.options(), [api]))
  const [created, setCreated] = useState<CreatedReport | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const download = async (id: string) => {
    setDownloadError(null)
    // La ventana se abre en el gesto del usuario (si no, Safari la bloquea) y luego recibe la URL firmada.
    const w = typeof window.open === 'function' ? window.open('about:blank', '_blank') : null
    try {
      const url = await api.downloadUrl(id)
      if (w) { w.opener = null; w.location.href = url } else window.location.assign(url)
    } catch (e) {
      w?.close()
      setDownloadError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
      <header>
        <h1 className="text-xl font-semibold text-ink-100">Informes</h1>
        <p className="text-sm text-ink-500">PDF con tablas, gráficos, naturaleza de cada dato (hecho, estimación, hipótesis), fuentes citadas y fecha de los datos.</p>
      </header>

      {options.result.state === 'loading' && <Skeleton className="h-40" />}
      {options.result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado" />}
      {options.result.state === 'error' && <EmptyState title="No se pudieron cargar las opciones">{options.result.message}</EmptyState>}
      {options.result.state === 'ready' && (
        <NewReport options={options.result.data} api={api} onCreated={(r) => { setCreated(r); list.reload() }} />
      )}

      {created && (
        <div role="status" className="rounded-xl border border-pulse-500/40 bg-pulse-500/10 px-4 py-3 text-sm text-ink-100">
          «{created.title}» generado: {created.sources} fuente{created.sources === 1 ? '' : 's'} citada{created.sources === 1 ? '' : 's'}
          {created.unresolved > 0 && `, ${created.unresolved} referencia${created.unresolved === 1 ? '' : 's'} no resuelta${created.unresolved === 1 ? '' : 's'} (omitidas)`}.
          <button type="button" onClick={() => void download(created.id)} className="ml-2 font-medium text-pulse-400 underline">Descargar</button>
        </div>
      )}

      <Panel title="Generados">
        {downloadError && <p role="alert" className="mb-3 text-xs text-red-300">{downloadError}</p>}
        {list.result.state === 'loading' && <Skeleton className="h-24" />}
        {list.result.state === 'error' && <EmptyState title="No se pudo cargar la lista">{list.result.message}</EmptyState>}
        {list.result.state === 'ready' && (list.result.data.length === 0 ? (
          <EmptyState title="Todavía no hay informes">Genera el primero con el formulario de arriba.</EmptyState>
        ) : (
          <ul className="divide-y divide-ink-800">
            {list.result.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink-100">{r.title}</p>
                  <p className="text-xs text-ink-500">
                    {REPORT_KIND_LABEL[r.kind]} · {r.sources_cited.length} fuentes · datos hasta {r.data_as_of.slice(0, 10)} · {relativeTime(r.created_at)}
                  </p>
                </div>
                <button type="button" onClick={() => void download(r.id)} className="shrink-0 rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-pulse-500 hover:text-pulse-400">
                  Descargar PDF
                </button>
              </li>
            ))}
          </ul>
        ))}
      </Panel>
    </div>
  )
}
