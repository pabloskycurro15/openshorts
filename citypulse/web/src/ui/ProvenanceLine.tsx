import { formatDate } from '../lib/format'

/** Línea de procedencia: fuente, fecha de obtención y de actualización en origen. */
export function ProvenanceLine({ sourceName, retrievedAt, sourceUpdatedAt }: {
  sourceName: string
  retrievedAt: string
  sourceUpdatedAt?: string | null
}) {
  return (
    <p className="text-[11px] leading-snug text-ink-500">
      Fuente: <span className="text-ink-300">{sourceName}</span> · obtenido {formatDate(retrievedAt)}
      {sourceUpdatedAt ? <> · actualizado en origen {formatDate(sourceUpdatedAt)}</> : null}
    </p>
  )
}
