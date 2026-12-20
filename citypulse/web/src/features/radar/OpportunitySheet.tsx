import { useCallback, useState, type ReactNode } from 'react'
import { type ClaimView, fetchOpportunityDetail, type OpportunityDetail, type OpportunityStatus, SCORE_KINDS } from '../../data/radar'
import type { Loaded } from '../../data/geo'
import { useLoad } from '../../data/useLoad'
import { formatDate, formatNumber, formatPeriod } from '../../lib/format'
import { CATEGORY_LABEL, sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { NatureBadge } from '../../ui/NatureBadge'
import { Skeleton } from '../../ui/Skeleton'
import { CATEGORY_STYLE, formatInput, INPUT_LABEL, SCORE_LABEL } from './scoreLabels'
import { ScoreBar } from './scores'

const STATUS_LABEL: Record<OpportunityStatus, string> = { open: 'Abierta', dismissed: 'Descartada', archived: 'Archivada' }

function Field({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-5" aria-label={title}>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-ink-300">
        <span className="font-mono text-[10px] text-ink-500">{String(n).padStart(2, '0')}</span>{title}
      </h3>
      {children}
    </section>
  )
}

function Claims({ items, empty }: { items: ClaimView[]; empty: string }) {
  if (items.length === 0) return <p className="text-xs text-ink-500">{empty}</p>
  return (
    <ul className="space-y-2">
      {items.map((c, i) => (
        <li key={i} className="text-sm text-ink-100">
          <NatureBadge nature={c.nature} /> <span className="ml-1">{c.text}</span>
          {c.refs.length > 0 && <span className="ml-1 text-[10px] text-ink-500">({c.refs.length} {c.refs.length === 1 ? 'registro' : 'registros'})</span>}
        </li>
      ))}
    </ul>
  )
}

function Body({ d, onStatus, busy, message }: { d: OpportunityDetail; onStatus: (s: OpportunityStatus) => void; busy: boolean; message: string | null }) {
  return (
    <>
      <p className="text-xs uppercase tracking-wider text-pulse-400">{sectorLabel(d.sector)} · regla {d.ruleKey?.split(':')[0] ?? '—'}</p>
      <span className={`mt-2 inline-block rounded-full border px-2 py-0.5 text-[11px] ${CATEGORY_STYLE[d.category]}`}>{CATEGORY_LABEL[d.category]}</span>
      <p role="note" className="mt-3 rounded-lg border border-ink-700 bg-ink-950/60 px-3 py-2 text-xs text-ink-300">
        Hipótesis de estudio generada por reglas deterministas, no una recomendación de negocio. Las puntuaciones son índices ordinales 0–100, no probabilidades.
      </p>
      {d.staleSince && (
        <p role="status" className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          La regla dejó de detectarla el {formatDate(d.staleSince)} con datos más recientes. Se conserva con su histórico.
        </p>
      )}

      <Field n={1} title="Nombre"><h2 className="text-lg font-semibold text-ink-100">{d.name}</h2></Field>
      <Field n={2} title="Descripción"><p className="text-sm text-ink-100">{d.description}</p></Field>
      <Field n={3} title="Ciudad"><p className="text-sm text-ink-100">{d.cityName}</p></Field>
      <Field n={4} title="Zona">
        <p className="text-sm text-ink-300">{d.zoneId ?? 'Todo el municipio: las zonas dentro del municipio todavía no están definidas.'}</p>
      </Field>
      <Field n={5} title="Necesidad detectada"><Claims items={[d.detectedNeed]} empty="—" /></Field>
      <Field n={6} title="Evidencias"><Claims items={d.evidence} empty="Sin evidencias." /></Field>
      <Field n={7} title="Datos utilizados">
        <ul className="space-y-1.5 text-xs text-ink-300">
          {d.sources.map((s) => (
            <li key={s.ref} className="rounded-lg border border-ink-700 px-2.5 py-1.5">
              {s.kind === 'observation' ? (
                <><span className="text-ink-100">{s.indicator}: {formatNumber(s.value)} {s.unit}</span> · {formatPeriod(s.periodStart, s.periodEnd)}<br /></>
              ) : (
                <><span className="text-ink-100">Carga de {s.source}</span> · {formatDate(s.retrievedAt)}<br /></>
              )}
              <span className="text-ink-500">{s.attribution}{s.license ? ` · ${s.license}` : ''}</span>
            </li>
          ))}
          {d.dataUsed.length > d.sources.length && (
            <li className="text-ink-500">Además, {d.dataUsed.length - d.sources.length} valores derivados (medianas, sumas) calculados a partir de los anteriores.</li>
          )}
        </ul>
      </Field>
      <Field n={8} title={`Competidores en la zona · ${formatNumber(d.competitorCount)}`}>
        {d.competitors.length === 0 ? <p className="text-xs text-ink-500">OSM no recoge ninguno, lo que no prueba que no existan.</p> : (
          <ul className="max-h-40 space-y-0.5 overflow-y-auto text-xs text-ink-100">
            {d.competitors.map((c) => (
              <li key={c.id}>{c.name ?? <span className="text-ink-500">Sin nombre en OSM</span>}{c.missing && <span className="text-amber-200"> · ya no aparece en la fuente</span>}</li>
            ))}
          </ul>
        )}
      </Field>
      <Field n={9} title="Ventajas"><Claims items={d.advantages} empty="Ninguna ventaja respaldada por los datos disponibles." /></Field>
      <Field n={10} title="Riesgos"><Claims items={d.risks} empty="Sin riesgos identificados." /></Field>
      <Field n={11} title="Barreras de entrada"><Claims items={d.barriers} empty="—" /></Field>
      <Field n={12} title="Recomendaciones"><Claims items={d.recommendations} empty="—" /></Field>
      <Field n={13} title="Fecha de análisis">
        <p className="text-sm text-ink-100">{formatDate(d.analyzedAt)}</p>
        <p className="text-xs text-ink-500">Detectada por última vez {formatDate(d.lastDetectedAt)} · {d.versions} {d.versions === 1 ? 'versión anterior' : 'versiones anteriores'}</p>
      </Field>

      <section className="mt-6 space-y-4" aria-label="Puntuaciones">
        <h3 className="text-xs font-medium uppercase tracking-wider text-ink-300">Puntuaciones y su cálculo</h3>
        {SCORE_KINDS.map((k) => {
          const s = d.scores[k]
          return (
            <div key={k} className="rounded-xl border border-ink-700 p-3">
              <ScoreBar kind={k} score={s} />
              {s && (
                <details className="mt-2 text-xs text-ink-300">
                  <summary className="cursor-pointer text-ink-500">Entradas · {s.methodVersion}</summary>
                  <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
                    {s.inputs.map((i) => (
                      <div key={i.name} className="contents"><dt>{INPUT_LABEL[i.name] ?? i.name}</dt><dd className="text-right text-ink-100">{formatInput(i.name, i.value)}</dd></div>
                    ))}
                  </dl>
                  {s.missingInputs.length > 0 && (
                    <p className="mt-1 text-amber-200">
                      {s.status === 'insufficient_data' ? 'No calculable: falta ' : 'Calculada sin '}
                      {s.missingInputs.map((m) => INPUT_LABEL[m] ?? m).join(', ')}.
                    </p>
                  )}
                </details>
              )}
              {!s && <p className="mt-1 text-xs text-ink-500">{SCORE_LABEL[k]}: no calculada.</p>}
            </div>
          )
        })}
      </section>

      <section className="mt-6" aria-label="Estado">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-300">Tu decisión</h3>
        <div className="flex flex-wrap gap-2">
          {(['open', 'dismissed', 'archived'] as const).map((s) => (
            <button key={s} type="button" disabled={busy || d.status === s} aria-pressed={d.status === s} onClick={() => onStatus(s)}
              className="cp-press rounded-lg border border-ink-700 px-2.5 py-1 text-xs text-ink-100 hover:border-pulse-500 disabled:opacity-60 aria-pressed:border-pulse-500/70 aria-pressed:bg-pulse-500/10">
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        {message && <p role="alert" className="mt-2 text-xs text-red-300">{message}</p>}
      </section>
    </>
  )
}

/** Ficha completa de una oportunidad (13 campos + puntuaciones explicadas). */
export function OpportunitySheet({ id, onClose, onChanged, fetcher, setStatus }: {
  id: string
  onClose: () => void
  onChanged: () => void
  fetcher?: (id: string) => Promise<Loaded<OpportunityDetail>>
  setStatus: (id: string, s: OpportunityStatus) => Promise<string | null>
}) {
  const load = useCallback(() => (fetcher ?? ((x: string) => fetchOpportunityDetail(supabase, x)))(id), [id, fetcher])
  const { result, reload } = useLoad(load)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const onStatus = async (s: OpportunityStatus) => {
    setBusy(true); setMessage(null)
    try { setMessage(await setStatus(id, s)) } finally { setBusy(false); reload(); onChanged() }
  }
  return (
    <aside aria-label="Ficha de la oportunidad"
      className="cp-enter fixed inset-x-0 bottom-0 z-30 max-h-[85%] overflow-y-auto rounded-t-2xl border border-ink-700 bg-ink-900/95 p-5 shadow-2xl backdrop-blur md:inset-x-auto md:right-4 md:top-4 md:bottom-4 md:max-h-none md:w-[28rem] md:rounded-2xl">
      <button type="button" onClick={onClose} aria-label="Cerrar ficha"
        className="cp-press float-right ml-2 rounded-lg border border-ink-700 px-2 py-0.5 text-ink-300 hover:border-pulse-500">✕</button>
      {result.state === 'loading' && <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-6 w-48" /><Skeleton className="h-24 w-full" /></div>}
      {result.state === 'error' && <p role="alert" className="text-sm text-red-300">{result.message}</p>}
      {result.state === 'unconfigured' && <p className="text-sm text-ink-300">Supabase no está configurado.</p>}
      {result.state === 'ready' && <Body d={result.data} onStatus={onStatus} busy={busy} message={message} />}
    </aside>
  )
}
