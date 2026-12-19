import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { EstablishmentSummary } from '../data/dashboard'
import { formatNumber } from '../lib/format'
import { EmptyState } from '../ui/EmptyState'
import { ProvenanceLine } from '../ui/ProvenanceLine'
import { TooltipBox } from './ChartTooltip'
import { CHART } from './theme'
import { topSectors } from './transform'

/**
 * Distribución sectorial de los registros de UNA fuente en UNA ciudad.
 * Una sola serie ⇒ un solo color (el de la ciudad), sin leyenda.
 */
export function SectorBars({ summary, color }: { summary: EstablishmentSummary | undefined; color: string }) {
  if (!summary || summary.total === 0) {
    return (
      <EmptyState title="Sin registros de establecimientos" compact>
        Se cargarán desde OpenStreetMap en la Fase 4. La ausencia de registros no significa ausencia de negocios.
      </EmptyState>
    )
  }
  const data = topSectors(summary.bySector)
  return (
    <figure>
      <div style={{ height: data.length * 30 + 8 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barCategoryGap={2}>
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="label"
              width={150}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART.text, fontSize: CHART.font }}
            />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <TooltipBox title={String(payload[0].payload.label)}>
                    <p className="text-ink-300">{formatNumber(Number(payload[0].value))} registros en {summary.sourceName}</p>
                  </TooltipBox>
                ) : null
              }
            />
            <Bar
              dataKey="count"
              radius={[0, 4, 4, 0]}
              barSize={18}
              isAnimationActive
              animationDuration={700}
              label={{ position: 'right', fill: CHART.text, fontSize: 11, formatter: (v: unknown) => formatNumber(Number(v)) }}
            >
              {data.map((d) => <Cell key={d.label} fill={color} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2">
        <p className="text-[11px] text-ink-500">
          {formatNumber(summary.total)} registros activos. Muestra de la fuente, no censo de negocios.
        </p>
        <ProvenanceLine sourceName={summary.sourceName} retrievedAt={summary.retrievedAt} />
      </figcaption>
    </figure>
  )
}
