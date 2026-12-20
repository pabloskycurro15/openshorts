import { useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Series } from '../data/dashboard'
import { mergeSeries, type Row } from './transform'
import { formatDate, formatNumber } from '../lib/format'
import { NATURE_LABEL, cityColor } from '../lib/labels'
import { EmptyState } from '../ui/EmptyState'
import { TooltipBox } from './ChartTooltip'
import { CHART } from './theme'

/**
 * Evolución de UN indicador en varias ciudades: un único eje (mismo indicador y unidad),
 * leyenda + etiqueta directa al final de cada línea, tooltip con naturaleza del dato y vista de tabla.
 */
export function IndicatorTrend({ series, cityNames, unit, tableToggle = true }: {
  series: Series[]; cityNames: Record<string, string>; unit: string
  /** false cuando la página ya ofrece su propia tabla (p. ej. con enlaces a cada observación). */
  tableToggle?: boolean
}) {
  const [table, setTable] = useState(false)
  const withData = series.filter((s) => s.points.length > 0)
  if (withData.length === 0) {
    return (
      <EmptyState title="Sin serie histórica">
        La evolución aparecerá cuando los conectores (Fase 4) hayan registrado observaciones de este indicador.
      </EmptyState>
    )
  }
  const rows = mergeSeries(withData)
  const cities = withData.map((s) => s.cityId)

  return (
    <div>
      {tableToggle && <div className="mb-2 flex justify-end">
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="rounded-md px-2 py-1 text-xs text-ink-300 transition-colors hover:bg-ink-800 hover:text-ink-100"
          aria-pressed={table}
        >
          {table ? 'Ver gráfico' : 'Ver tabla'}
        </button>
      </div>}
      {table && tableToggle ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="text-ink-500">
              <tr>
                <th className="py-1 pr-4 font-normal">Periodo</th>
                {cities.map((c) => <th key={c} className="py-1 pr-4 font-normal">{cityNames[c] ?? c}</th>)}
              </tr>
            </thead>
            <tbody className="text-ink-300">
              {rows.map((r) => (
                <tr key={r.periodEnd} className="border-t border-ink-800">
                  <td className="py-1 pr-4">{formatDate(r.periodEnd)}</td>
                  {cities.map((c) => (
                    <td key={c} className="py-1 pr-4">
                      {typeof r[c] === 'number' ? `${formatNumber(r[c] as number, unit)} (${NATURE_LABEL[r[`${c}__nature`] as 'fact']})` : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64" role="img" aria-label="Gráfico de evolución; use 'Ver tabla' para los valores">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 56, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis
                dataKey="periodEnd"
                tickFormatter={(v: string) => v.slice(0, 7)}
                tick={{ fill: CHART.text, fontSize: CHART.font }}
                tickLine={false}
                axisLine={{ stroke: CHART.axis }}
              />
              <YAxis
                tickFormatter={(v: number) => formatNumber(v)}
                tick={{ fill: CHART.text, fontSize: CHART.font }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                cursor={{ stroke: CHART.axis, strokeWidth: 1 }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <TooltipBox title={formatDate(String(label))}>
                      {payload.map((p) => {
                        const id = String(p.dataKey)
                        const nature = (p.payload as Row)[`${id}__nature`] as 'fact' | undefined
                        return (
                          <p key={id} className="flex items-center gap-2 text-ink-300">
                            <span aria-hidden className="inline-block size-2 rounded-full" style={{ backgroundColor: cityColor(id) }} />
                            {cityNames[id] ?? id}: <span className="text-ink-100">{formatNumber(Number(p.value), unit)}</span>
                            {nature && <span className="text-ink-500">· {NATURE_LABEL[nature]}</span>}
                          </p>
                        )
                      })}
                    </TooltipBox>
                  ) : null
                }
              />
              <Legend
                verticalAlign="top"
                align="left"
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ paddingBottom: 16 }}
                formatter={(v: string) => <span style={{ color: CHART.text, fontSize: CHART.font }}>{cityNames[v] ?? v}</span>}
              />
              {cities.map((c) => (
                <Line
                  key={c}
                  type="monotone"
                  dataKey={c}
                  stroke={cityColor(c)}
                  strokeWidth={2}
                  dot={{ r: 4, strokeWidth: 2, stroke: CHART.surface, fill: cityColor(c) }}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: CHART.surface }}
                  connectNulls
                  animationDuration={800}
                  label={(p: { x?: number | string; y?: number | string; index?: number }) =>
                    p.index === rows.length - 1 && typeof p.x === 'number' && typeof p.y === 'number' ? (
                      <text key={`${c}-end`} x={p.x + 8} y={p.y + 4} fill={CHART.text} fontSize={11}>{cityNames[c] ?? c}</text>
                    ) : (
                      <g key={`${c}-${p.index}`} />
                    )
                  }
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
