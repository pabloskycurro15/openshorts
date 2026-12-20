import type { CityComparison } from '../../data/comparator'
import { formatDate, formatNumber } from '../../lib/format'
import { NatureBadge } from '../../ui/NatureBadge'
import { formatMetric, missingLabel, type ProvenanceTarget } from './format'
import { resolveRef } from './resolveRef'

function SourceLine({ sourceId, data }: { sourceId: string; data: CityComparison }) {
  const s = data.sources.find((x) => x.id === sourceId)
  if (!s) return <p className="text-[11px] text-ink-500">Fuente: {sourceId}</p>
  return (
    <p className="text-[11px] leading-snug text-ink-500">
      Fuente: <a href={s.homepage} target="_blank" rel="noreferrer" className="text-ink-300 underline decoration-ink-700 hover:text-pulse-400">{s.name}</a>
      {' '}({s.publisher}) · Licencia {s.license} · {s.attribution}
    </p>
  )
}

export function ProvenanceSheet({ target, data, onClose }: { target: ProvenanceTarget; data: CityComparison; onClose: () => void }) {
  const r = target.result
  return (
    <aside aria-label="Procedencia del valor"
      className="cp-enter fixed inset-x-0 bottom-0 z-30 max-h-[85%] overflow-y-auto rounded-t-2xl border border-ink-700 bg-ink-900/95 p-5 shadow-2xl backdrop-blur md:inset-x-auto md:right-4 md:top-4 md:bottom-4 md:max-h-none md:w-[26rem] md:rounded-2xl">
      <button type="button" onClick={onClose} aria-label="Cerrar procedencia"
        className="cp-press float-right ml-2 rounded-lg border border-ink-700 px-2 py-0.5 text-ink-300 hover:border-pulse-500">✕</button>
      <p className="text-xs uppercase tracking-wider text-pulse-400">{target.cityName}</p>
      <h2 className="mt-1 text-base font-semibold text-ink-100">{target.title}</h2>
      {target.description && <p className="mt-1 text-xs text-ink-300">{target.description}</p>}

      {r.status === 'missing' ? (
        <div className="mt-4 rounded-lg border border-dashed border-ink-700 p-3 text-sm text-ink-300">
          <p className="font-medium">Sin datos</p>
          <p className="mt-1 text-xs text-ink-500">Falta: {r.missing.map(missingLabel).join(', ')}. No se rellena con estimaciones ni con ceros.</p>
        </div>
      ) : (
        <>
          <p className="mt-4 flex items-center gap-2">
            <span className="text-2xl font-semibold tabular-nums text-ink-100">{formatMetric(r.value, target.unit, target.decimals)}</span>
            <span className="text-sm text-ink-300">{target.unit !== '%' ? target.unit : ''}</span>
            <NatureBadge nature={r.nature} />
          </p>
          {r.formula && <p className="mt-2 rounded-lg bg-ink-950/60 px-3 py-2 font-mono text-[11px] text-ink-300">{r.formula}</p>}
          <h3 className="mt-5 text-xs font-medium uppercase tracking-wider text-ink-300">
            {r.refs.length === 1 ? 'Registro de origen' : `Registros de origen (${r.refs.length})`}
          </h3>
          <ul className="mt-2 space-y-3">
            {r.refs.map((ref) => {
              const x = resolveRef(ref, data)
              return (
                <li key={ref} className="rounded-lg border border-ink-700/80 p-3 text-xs">
                  {x.kind === 'observation' && (
                    <>
                      <p className="tabular-nums text-ink-100">{x.indicator}: {formatNumber(x.value)} {x.unit}</p>
                      <p className="mt-0.5 text-ink-500">Periodo {x.period} · <NatureBadge nature={x.nature} />{x.method ? <> · {x.method}</> : null}</p>
                      {x.retrievedAt && <p className="text-ink-500">Obtenido {formatDate(x.retrievedAt)}</p>}
                      <SourceLine sourceId={x.sourceId} data={data} />
                    </>
                  )}
                  {x.kind === 'run' && (
                    <>
                      <p className="text-ink-100">Ejecución de ingesta</p>
                      <p className="mt-0.5 text-ink-500">
                        Terminada {formatDate(x.finishedAt)}{x.dataAt && x.dataAt !== x.finishedAt ? <> · datos a {formatDate(x.dataAt)}</> : null}
                      </p>
                      <SourceLine sourceId={x.sourceId} data={data} />
                    </>
                  )}
                  {x.kind === 'unknown' && <p className="text-amber-200">Referencia no resuelta en los datos cargados.</p>}
                  <p className="mt-1 font-mono text-[10px] text-ink-500 break-all">{ref}</p>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </aside>
  )
}
