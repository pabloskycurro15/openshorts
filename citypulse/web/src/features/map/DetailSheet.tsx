import { useCallback } from 'react'
import { fetchEstablishmentDetail, type EstablishmentDetail } from '../../data/geo'
import { useLoad } from '../../data/useLoad'
import { formatDate } from '../../lib/format'
import { sectorLabel } from '../../lib/labels'
import { supabase } from '../../lib/supabase'
import { Skeleton } from '../../ui/Skeleton'

/** Etiquetas legibles de atributos conocidos; el resto se muestra con su clave original. */
const ATTR_LABEL: Record<string, string> = {
  object_type: 'Tipo de inscripción', group: 'Grupo', category: 'Categoría', modality: 'Modalidad',
  places: 'Plazas declaradas', units: 'Unidades de alojamiento', registration_date: 'Fecha de inscripción', rta_id: 'Id. en el registro',
  amenity: 'amenity', shop: 'shop', tourism: 'tourism', cuisine: 'Cocina', opening_hours: 'Horario (OSM)', website: 'Web',
  'addr:street': 'Calle', 'addr:housenumber': 'Número', 'addr:postcode': 'Código postal',
}

const STATUS_NOTE: Record<string, string> = {
  active: 'Inscrito en el registro oficial. Registro ≠ actividad efectiva comprobada.',
  unknown: 'Elemento cartografiado en OpenStreetMap: no confirma que el negocio siga abierto.',
}

function attrValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return formatDate(v)
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

function Body({ d }: { d: EstablishmentDetail }) {
  const attrs = Object.entries(d.attributes ?? {}).filter(([k, v]) => v !== null && v !== '' && k !== 'name')
  return (
    <>
      <p className="text-xs uppercase tracking-wider text-pulse-400">{sectorLabel(d.sector)}</p>
      <h2 className="mt-1 text-lg font-semibold text-ink-100">{d.name ?? <span className="text-ink-300">Sin nombre en la fuente</span>}</h2>
      {d.missingSince && (
        <p role="status" className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          Ya no aparece en la fuente desde {formatDate(d.missingSince)}. Puede haber cerrado o haberse dado de baja; no se elimina para conservar el histórico.
        </p>
      )}
      <p className="mt-2 text-xs text-ink-300">{STATUS_NOTE[d.status] ?? `Estado: ${d.status}`}</p>

      {attrs.length > 0 && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {attrs.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-500">{ATTR_LABEL[k] ?? k}</dt>
              <dd className="break-words text-ink-100">{attrValue(v)}</dd>
            </div>
          ))}
        </dl>
      )}

      <section className="mt-5 rounded-xl border border-ink-700 bg-ink-950/60 p-3 text-xs text-ink-300" aria-label="Procedencia">
        <p className="mb-1 font-medium text-ink-100">Procedencia</p>
        <p>
          Fuente: <span className="text-ink-100">{d.provenance.sourceName}</span>
          {d.provenance.license ? <> · licencia {d.provenance.license}</> : null}
        </p>
        <p>{d.provenance.attribution}</p>
        <p>Obtenido {formatDate(d.provenance.retrievedAt)}{d.provenance.sourceUpdatedAt ? <> · actualizado en origen {formatDate(d.provenance.sourceUpdatedAt)}</> : null}</p>
        <p>Visto por primera vez {formatDate(d.firstSeenAt)} · última vez {formatDate(d.lastSeenAt)} · {d.versions} {d.versions === 1 ? 'versión' : 'versiones'}</p>
        <p className="mt-1 font-mono text-[10px] text-ink-500">{d.originalId} · {d.lat.toFixed(5)}, {d.lon.toFixed(5)}</p>
        {d.provenance.homepage && (
          <a className="mt-1 inline-block text-pulse-400 underline-offset-2 hover:underline" href={d.provenance.homepage} target="_blank" rel="noreferrer noopener">
            Ver fuente
          </a>
        )}
      </section>
    </>
  )
}

/** Ficha de un establecimiento: panel lateral en escritorio, hoja inferior en móvil. */
export function DetailSheet({ id, onClose, fetcher }: {
  id: string
  onClose: () => void
  fetcher?: (id: string) => ReturnType<typeof fetchEstablishmentDetail>
}) {
  const load = useCallback(() => (fetcher ?? ((x: string) => fetchEstablishmentDetail(supabase, x)))(id), [id, fetcher])
  const { result } = useLoad(load)
  return (
    <aside
      aria-label="Ficha del establecimiento"
      className="cp-enter absolute inset-x-0 bottom-0 z-10 max-h-[70%] overflow-y-auto rounded-t-2xl border border-ink-700 bg-ink-900/95 p-5 shadow-2xl backdrop-blur md:inset-x-auto md:right-3 md:top-3 md:bottom-3 md:max-h-none md:w-96 md:rounded-2xl"
    >
      <button type="button" onClick={onClose} aria-label="Cerrar ficha"
        className="cp-press float-right ml-2 rounded-lg border border-ink-700 px-2 py-0.5 text-ink-300 hover:border-pulse-500">✕</button>
      {result.state === 'loading' && <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-6 w-48" /><Skeleton className="h-24 w-full" /></div>}
      {result.state === 'error' && <p role="alert" className="text-sm text-red-300">{result.message}</p>}
      {result.state === 'unconfigured' && <p className="text-sm text-ink-300">Supabase no está configurado.</p>}
      {result.state === 'ready' && <Body d={result.data} />}
    </aside>
  )
}
