import type { CityComparison } from '../../data/comparator'
import { formatPeriod } from '../../lib/format'

export type Resolved =
  | { kind: 'observation'; ref: string; id: string; indicator: string; unit: string; value: number; period: string; nature: 'fact' | 'estimate' | 'hypothesis'; method: string | null; sourceId: string; retrievedAt: string | null }
  | { kind: 'run'; ref: string; id: string; sourceId: string; finishedAt: string | null; dataAt: string | null }
  | { kind: 'unknown'; ref: string }

/** Resuelve `indicator_observations:<id>` / `ingestion_runs:<id>` contra los datos ya cargados. */
export function resolveRef(ref: string, data: CityComparison): Resolved {
  const [table, id = ''] = ref.split(':')
  if (table === 'indicator_observations') {
    for (const c of data.cities) {
      const l = c.latest.find((o) => o.id === id)
      const p = l ?? c.population.find((o) => o.id === id)
      if (!p) continue
      const code = l?.code ?? 'population.total'
      const def = data.definitions.find((d) => d.code === code)
      return {
        kind: 'observation', ref, id, indicator: def?.name ?? code, unit: def?.unit ?? '', value: p.value,
        period: formatPeriod(p.periodStart, p.periodEnd), nature: p.nature, method: l?.method ?? null, sourceId: p.sourceId,
        retrievedAt: l?.retrievedAt ?? null,
      }
    }
  }
  if (table === 'ingestion_runs') {
    const r = data.runs.find((x) => x.id === id)
    if (r) return { kind: 'run', ref, id, sourceId: r.sourceId, finishedAt: r.finishedAt, dataAt: r.dataAt }
  }
  return { kind: 'unknown', ref }
}

