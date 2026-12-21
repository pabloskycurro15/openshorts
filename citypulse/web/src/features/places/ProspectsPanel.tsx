import { useCallback, useState } from 'react'
import type { Loaded } from '../../data/geo'
import { addressText, type ProspectsResult, prospectsCsv, WEB_LABEL } from '../../data/places'
import { useLoad } from '../../data/useLoad'
import { sectorLabel } from '../../lib/labels'
import { Chip } from '../../ui/Chip'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'

const NATURE: Record<string, string> = { fact: 'hecho', unknown: 'sin verificar', hypothesis: 'hipótesis' }

function download(text: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Top de prospectos digitales (digital-v1): la lista de «20 locales a los que podría interesar una web, app o automatización». */
export function ProspectsPanel({ cities, load }: {
  cities: { id: string; name: string }[]
  load: (cities: string[] | null, limit: number) => Promise<Loaded<ProspectsResult>>
}) {
  const [selected, setSelected] = useState<string[] | null>(null)
  const [limit, setLimit] = useState(20)
  const [open, setOpen] = useState<string | null>(null)
  const { result } = useLoad(useCallback(() => load(selected, limit), [load, selected, limit]))
  const cityName = (id: string) => cities.find((c) => c.id === id)?.name ?? id

  return (
    <Panel
      title="Prospectos digitales"
      action={
        <button type="button" disabled={result.state !== 'ready' || result.data.items.length === 0}
          onClick={() => result.state === 'ready' && download(prospectsCsv(result.data.items, cityName, sectorLabel), `citypulse-prospectos-${limit}.csv`)}
          className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-pulse-500 hover:text-pulse-400 disabled:opacity-40">
          Exportar CSV
        </button>
      }>
      <p className="mb-3 max-w-3xl text-xs text-ink-400">
        Negocios independientes a los que <strong>podría</strong> interesar una web, una app o una automatización, ordenados por reglas fijas
        (método digital-v1). La necesidad es una hipótesis según su tipo de negocio, no algo que el negocio haya pedido. Mismo listado que <code>/v1/prospects</code> para JARVIS.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip active={selected === null} onClick={() => setSelected(null)}>Todos los municipios</Chip>
        {cities.map((c) => <Chip key={c.id} active={selected?.length === 1 && selected[0] === c.id} onClick={() => setSelected([c.id])}>{c.name}</Chip>)}
        <label className="ml-auto text-xs text-ink-400">Cuántos{' '}
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="rounded-lg border border-ink-700 bg-ink-900 px-2 py-1 text-sm text-ink-100">
            {[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {result.state === 'loading' && <Skeleton className="h-48" />}
      {result.state === 'error' && <EmptyState title="No se pudo calcular el listado">{result.message}</EmptyState>}
      {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado" />}
      {result.state === 'ready' && result.data.items.length === 0 && <EmptyState title="Sin candidatos con estos filtros" />}
      {result.state === 'ready' && result.data.items.length > 0 && (
        <>
          <ol className="divide-y divide-ink-800">
            {result.data.items.map((p, i) => (
              <li key={p.ref} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-100"><span className="mr-2 text-ink-500">{i + 1}.</span>{p.name}</p>
                    <p className="text-xs text-ink-400">{cityName(p.city)} · {sectorLabel(p.sector)} · {p.category}{addressText(p.address) ? ` · ${addressText(p.address)}` : ''}</p>
                    <p className="mt-1 text-sm text-pulse-400">{p.need.label} <span className="text-xs text-ink-500">(hipótesis)</span></p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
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
                  </ul>
                )}
              </li>
            ))}
          </ol>
          <ul className="mt-3 space-y-1 text-xs text-ink-500">
            <li>{result.data.candidates} candidatos evaluados · {result.data.method.selection}</li>
            {result.data.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </>
      )}
    </Panel>
  )
}
