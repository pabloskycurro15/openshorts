import { EXPECTED_SCHEMA_VERSION, type SystemStatusResult } from '../data/systemStatus'
import { formatDate, formatNumber } from '../lib/format'

export function dbRows(r: SystemStatusResult | null): { label: string; ok: boolean | null; detail: string }[] {
  if (r === null) return [{ label: 'Base de datos', ok: null, detail: 'Comprobando…' }]
  if (r.state === 'unconfigured') return [{ label: 'Base de datos', ok: null, detail: 'Sin configurar: no hay a qué conectarse.' }]
  if (r.state === 'error') return [{ label: 'Base de datos', ok: false, detail: r.message }]
  const d = r.data
  if (!d.isAdmin) return [{ label: 'Base de datos', ok: false, detail: 'Conectada, pero esta cuenta no es administradora.' }]
  const schemaOk = d.schemaVersion === EXPECTED_SCHEMA_VERSION
  return [
    { label: 'Base de datos', ok: true, detail: `PostgreSQL ${d.postgres} · PostGIS ${d.postgis ?? 'no instalado'} · ${r.latencyMs} ms` },
    { label: 'Esquema', ok: schemaOk, detail: schemaOk ? `Versión ${d.schemaVersion}` : `Versión ${d.schemaVersion}; el frontend espera ${EXPECTED_SCHEMA_VERSION}` },
    {
      label: 'Datos almacenados', ok: null,
      detail: `${d.counts.cities} ciudades · ${d.counts.sources} fuentes (${d.counts.sourcesEnabled} activas) · ${formatNumber(d.counts.establishments)} establecimientos · ${formatNumber(d.counts.indicatorObservations)} observaciones · ${d.counts.opportunities} oportunidades · última ingesta: ${formatDate(d.lastIngestionAt)}`,
    },
  ]
}

