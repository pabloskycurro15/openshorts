import type { MetricDef, MetricResult } from '@citypulse/domain'
import type { ComparisonCity } from '../../data/comparator'
import { CHART } from '../../charts/theme'
import { formatMetric } from './format'
import { centroid, project } from './mapProjection'

/** Escala secuencial de un solo tono (rejilla → acento): más intenso = valor más alto. */
function mix(t: number): string {
  const a = [0x2a, 0x30, 0x38], b = [0xff, 0x7a, 0x1a]
  return `rgb(${a.map((x, i) => Math.round(x + (b[i]! - x) * t)).join(',')})`
}

/**
 * Mapa coroplético de los municipios seleccionados para UNA métrica. Cada municipio se puede
 * pulsar para ver la procedencia del valor; el valor va también rotulado (nunca sólo color).
 */
export function CompareMap({ cities, metric, values, onSelect }: {
  cities: ComparisonCity[]
  metric: MetricDef
  values: Record<string, MetricResult>
  onSelect: (cityId: string) => void
}) {
  const withShape = cities.filter((c) => c.boundary)
  const proj = project(withShape.map((c) => c.boundary!))
  const nums = withShape.map((c) => values[c.id]).flatMap((v) => (v?.status === 'ok' ? [v.value] : []))
  const [lo, hi] = [Math.min(...nums), Math.max(...nums)]
  const t = (v: number) => (hi > lo ? 0.25 + (0.75 * (v - lo)) / (hi - lo) : 0.6)
  const noShape = cities.filter((c) => !c.boundary)

  return (
    <figure>
      {proj ? (
        <svg viewBox={`0 0 ${proj.width} ${proj.height}`} className="mx-auto h-auto max-h-80 w-full" role="group" aria-label={`Mapa: ${metric.label}`}>
          {withShape.map((c) => {
            const v = values[c.id]
            const okV = v?.status === 'ok' ? v : null
            const [cx, cy] = proj.point(...centroid(c.boundary!))
            const label = okV ? formatMetric(okV.value, metric.unit, metric.decimals) : 'sin datos'
            return (
              <g key={c.id} role="button" tabIndex={0} aria-label={`${c.name}: ${label}`} className="cursor-pointer outline-none [&:focus-visible>path]:stroke-pulse-400"
                onClick={() => onSelect(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(c.id) } }}>
                <title>{`${c.name}: ${label}`}</title>
                <path d={proj.path(c.boundary!)} fill={okV ? mix(t(okV.value)) : 'transparent'} fillRule="evenodd"
                  stroke={CHART.surface} strokeWidth={2} strokeDasharray={okV ? undefined : '4 3'} className={okV ? '' : 'stroke-ink-500'} />
                <text x={cx} y={cy - 8} textAnchor="middle" fill={CHART.textStrong} fontSize={16} fontWeight={600} paintOrder="stroke" stroke={CHART.surface} strokeWidth={3}>{c.name}</text>
                <text x={cx} y={cy + 12} textAnchor="middle" fill={CHART.textStrong} fontSize={16} paintOrder="stroke" stroke={CHART.surface} strokeWidth={3}>{label}</text>
              </g>
            )
          })}
        </svg>
      ) : (
        <p className="text-xs text-ink-500">Ninguno de los municipios seleccionados tiene límite cargado todavía.</p>
      )}
      <figcaption className="mt-2 space-y-1 text-[11px] text-ink-500">
        {nums.length > 1 && hi > lo && (
          <p className="flex items-center gap-2">
            <span>{formatMetric(lo, metric.unit, metric.decimals)}</span>
            <span aria-hidden className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${mix(0.25)}, ${mix(1)})` }} />
            <span>{formatMetric(hi, metric.unit, metric.decimals)} {metric.unit !== '%' ? metric.unit : ''}</span>
          </p>
        )}
        {noShape.length > 0 && <p>Sin límite cargado: {noShape.map((c) => c.name).join(', ')}.</p>}
        <p>Límites municipales © colaboradores de OpenStreetMap (ODbL), simplificados para la vista. Pulsa un municipio para ver la procedencia.</p>
      </figcaption>
    </figure>
  )
}
