import type { OpportunityStatus, OpportunitySummary } from '../../data/radar'

export interface RadarFilters { city: string | null; categories: Set<string>; status: OpportunityStatus | 'all'; showStale: boolean }

export function filterOpportunities(list: readonly OpportunitySummary[], f: RadarFilters): OpportunitySummary[] {
  return list
    .filter((o) => (f.city === null || o.cityId === f.city)
      && (f.categories.size === 0 || f.categories.has(o.category))
      && (f.status === 'all' || o.status === f.status)
      && (f.showStale || o.staleSince === null))
    .sort((a, b) => (b.scores.potential?.value ?? -1) - (a.scores.potential?.value ?? -1) || a.name.localeCompare(b.name, 'es'))
}
