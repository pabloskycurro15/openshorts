import { type ReportKind, type ReportRequest, Sector } from '@citypulse/domain'

/** Construye la petición a partir del formulario; devuelve un mensaje si falta algo. */
export function buildRequest(kind: ReportKind, f: { city: string; cities: string[]; sector: string; opportunityId: string; runId: string }): ReportRequest | string {
  switch (kind) {
    case 'territorial': return f.city ? { kind, city: f.city } : 'Elige un municipio'
    case 'comparison': return f.cities.length >= 2 && f.cities.length <= 6 ? { kind, cities: f.cities } : 'Elige entre 2 y 6 municipios'
    case 'sector': {
      const s = Sector.safeParse(f.sector)
      if (!s.success) return 'Elige un sector'
      return f.cities.length >= 1 && f.cities.length <= 6 ? { kind, sector: s.data, cities: f.cities } : 'Elige entre 1 y 6 municipios'
    }
    case 'opportunity': return f.opportunityId ? { kind, opportunityId: f.opportunityId } : 'Elige una oportunidad'
    case 'research': return f.runId ? { kind, runId: f.runId } : 'Elige una consulta del asistente'
  }
}
