import { useCallback, useState } from 'react'
import type { Loaded } from '../../data/geo'
import {
  addressText, NEED_LABEL, NEEDS, type Prospect, type ProspectsQuery, type ProspectsResult, prospectsCsv,
  TRACK_LABEL, TRACK_STATUSES, type TrackStatus, WEB_LABEL,
} from '../../data/places'
import { useLoad } from '../../data/useLoad'
import { sectorLabel } from '../../lib/labels'
import { Chip } from '../../ui/Chip'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'

const NATURE: Record<string, string> = { fact: 'hecho', unknown: 'sin verificar', hypothesis: 'hipótesis' }
const TRACK_TONE: Record<TrackStatus, string> = {
  contacted: 'border-sky-400/50 text-sky-300',
  discarded: 'border-ink-600 text-ink-400',
  client: 'border-emerald-400/50 text-emerald-300',
  has_website: 'border-amber-400/50 text-amber-200',
}

function download(text: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export interface ProspectsPanelApi {
  load: (q: ProspectsQuery) => Promise<Loaded<ProspectsResult>>
  mark: (ref: string, status: TrackStatus | 'none') => Promise<string | null>
}

/**
 * Prospectos digitales (digital-v2): la lista de «locales a los que podría interesar una web, app o
 * automatización», con páginas estables («Ver más»), filtro por necesidad y seguimiento comercial.
 */
export function ProspectsPanel({ cities, api }: { cities: { id: string; name: string }[]; api: ProspectsPanelApi }) {
  const [selected, setSelected] = useState<string[] | null>(null)
  const [need, setNeed] = useState<string | null>(null)
  const [includeMarked, setIncludeMarked] = useState(false)
  const [pages, setPages] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const PAGE = 20

  // «Ver más» amplía la misma consulta (orden estable), hasta 100 por la cota de la función.
  // `version` cambia tras marcar un local y fuerza la recarga.
  const query = useCallback(() => {
    void version
    return api.load({ cities: selected, limit: Math.min(PAGE * pages, 100), offset: 0, needs: need ? [need] : null, includeMarked })
  }, [api, selected, need, includeMarked, pages, version])
  const { result } = useLoad(query)
  const cityName = (id: string) => cities.find((c) => c.id === id)?.name ?? id
  const reset = (f: () => void) => { f(); setPages(1) }

  const mark = async (p: Prospect, status: TrackStatus | 'none') => {
    setMessage(null)
    const err = await api.mark(p.ref, status)
    if (err) { setMessage(err); return }
    setMessage(status === 'none' ? `«${p.name}»: marca quitada` : `«${p.name}» marcado como ${TRACK_LABEL[status].toLowerCase()}${includeMarked ? '' : ' y retirado de la lista'}`)
    setVersion((v) => v + 1)
  }

  return (
    <Panel
      title="Prospectos digitales"
      action={
        <button type="button" disabled={result.state !== 'ready' || result.data.items.length === 0}
          onClick={() => result.state === 'ready' && download(prospectsCsv(result.data.items, cityName, sectorLabel), 'citypulse-prospectos.csv')}
          className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-pulse-500 hover:text-pulse-400 disabled:opacity-40">
          Exportar CSV
        </button>
      }>
      <p className="mb-3 max-w-3xl text-xs text-ink-400">
        Negocios independientes a los que <strong>podría</strong> interesar una web, una app o una automatización, ordenados por reglas fijas
        (método digital-v2). La necesidad es una hipótesis según su tipo de negocio. Los locales que marques dejan de salir. Mismo listado que <code>/v1/prospects</code> para JARVIS.
      </p>
      <div className="mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Municipio del listado">
        <Chip active={selected === null} onClick={() => reset(() => setSelected(null))}>Todos los municipios</Chip>
        {cities.map((c) => (
          <Chip key={c.id} active={selected?.length === 1 && selected[0] === c.id} onClick={() => reset(() => setSelected([c.id]))}>{c.name}</Chip>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Necesidad">
        <Chip active={need === null} onClick={() => reset(() => setNeed(null))}>Todas las necesidades</Chip>
        {NEEDS.map((n) => <Chip key={n} active={need === n} onClick={() => reset(() => setNeed(n))}>{NEED_LABEL[n]}</Chip>)}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink-300">
          <input type="checkbox" checked={includeMarked} onChange={(e) => reset(() => setIncludeMarked(e.target.checked))} className="accent-pulse-500" />
          Mostrar marcados
        </label>
      </div>
      {message && <p role="status" className="mb-3 rounded-lg border border-ink-700 px-3 py-2 text-xs text-ink-200">{message}</p>}
      {result.state === 'loading' && <Skeleton className="h-48" />}
      {result.state === 'error' && <EmptyState title="No se pudo calcular el listado">{result.message}</EmptyState>}
      {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado" />}
      {result.state === 'ready' && result.data.items.length === 0 && <EmptyState title="Sin candidatos con estos filtros" />}
      {result.state === 'ready' && result.data.items.length > 0 && (
        <>
          <ol className="divide-y divide-ink-800">
            {result.data.items.map((p) => (
              <li key={p.ref} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-100"><span className="mr-2 text-ink-500">{p.position}.</span>{p.name}</p>
                    <p className="text-xs text-ink-400">{cityName(p.city)} · {sectorLabel(p.sector)} · {p.category}{addressText(p.address) ? ` · ${addressText(p.address)}` : ''}</p>
                    <p className="mt-1 text-sm text-pulse-400">{p.need.label} <span className="text-xs text-ink-500">(hipótesis)</span></p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {p.tracking && <span className={`rounded-full border px-2 py-0.5 ${TRACK_TONE[p.tracking.status]}`}>{TRACK_LABEL[p.tracking.status]}</span>}
                    <span className="rounded-full border border-ink-600 px-2 py-0.5 text-ink-300">{WEB_LABEL[p.web.status]}</span>
                    <button type="button" aria-expanded={open === p.ref} onClick={() => setOpen(open === p.ref ? null : p.ref)}
                      className="rounded-full border border-pulse-500/50 px-2 py-0.5 font-semibold text-pulse-400">
                      {p.score} pts
                    </button>
                  </div>
                </div>
                {open === p.ref && (
                  <ul className="mt-2 space-y-1 rounded-lg bg-ink-950/60 p-3 text-xs text-ink-300">
                    {p.scoreBreakdown.map((r) => <li key={r.rule}>+{r.points} · {r.evidence} <span className="text-ink-500">({NATURE[r.nature]})</span></li>)}
                    {p.tracking && <li className="text-ink-500">Marcado por {p.tracking.setBy === 'app' ? 'la app' : p.tracking.setBy.replace(/^api:/, '')} el {new Date(p.tracking.at).toLocaleString('es-ES')}</li>}
                  </ul>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Seguimiento de ${p.name}`}>
                  {TRACK_STATUSES.map((s) => (
                    <button key={s} type="button" aria-pressed={p.tracking?.status === s} onClick={() => void mark(p, s)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] ${p.tracking?.status === s ? TRACK_TONE[s] : 'border-ink-700 text-ink-400 hover:border-ink-500'}`}>
                      {TRACK_LABEL[s]}
                    </button>
                  ))}
                  {p.tracking && (
                    <button type="button" onClick={() => void mark(p, 'none')} className="rounded-md px-2 py-0.5 text-[11px] text-ink-500 hover:text-ink-300">Quitar marca</button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
            <span>{result.data.items.length} de {result.data.candidates} candidatos · {result.data.marked} marcados en total</span>
            {result.data.nextOffset !== null && PAGE * pages < 100 && (
              <button type="button" onClick={() => setPages((n) => n + 1)}
                className="rounded-lg border border-ink-700 px-3 py-1.5 text-ink-300 hover:border-pulse-500 hover:text-pulse-400">
                Ver {PAGE} más
              </button>
            )}
          </div>
          <ul className="mt-3 space-y-1 text-xs text-ink-500">
            {result.data.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </>
      )}
    </Panel>
  )
}
