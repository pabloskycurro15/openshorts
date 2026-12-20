import type { SectorRow } from '@citypulse/domain'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TooltipBox } from '../../charts/ChartTooltip'
import { CHART } from '../../charts/theme'
import { cityColor } from '../../lib/labels'
import { formatMetric } from './format'

/**
 * Barras horizontales agrupadas: un sector por fila, una barra por municipio (color de la ciudad,
 * leyenda arriba). Los valores que faltan NO se dibujan como 0: quedan fuera y se citan aparte.
 */
export function SectorCompareChart({ rows, cities, mode }: {
  rows: SectorRow[]
  cities: { id: string; name: string }[]
  mode: 'count' | 'adjusted'
}) {
  const decimals = mode === 'count' ? 0 : 1
  const data = rows.map((r) => {
    const row: Record<string, string | number | null> = { label: r.label }
    for (const c of cities) {
      const v = r.values[c.id]?.[mode]
      row[c.id] = v?.status === 'ok' ? v.value : null
    }
    return row
  })
  return (
    <div style={{ height: rows.length * (cities.length * 12 + 14) + 40 }} role="img"
      aria-label={`Gráfico de sectores (${mode === 'count' ? 'recuento en OSM' : 'por 1.000 residentes, ajustado'}); la tabla de abajo tiene los valores`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barCategoryGap={6} barGap={2}>
          <CartesianGrid horizontal={false} stroke={CHART.grid} />
          <XAxis type="number" tick={{ fill: CHART.text, fontSize: CHART.font }} tickLine={false} axisLine={{ stroke: CHART.axis }}
            tickFormatter={(v: number) => formatMetric(v, '', decimals)} />
          <YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} tick={{ fill: CHART.text, fontSize: CHART.font }} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <TooltipBox title={String(label)}>
                {payload.map((p) => (
                  <p key={String(p.dataKey)} className="flex items-center gap-2 text-ink-300">
                    <span aria-hidden className="inline-block size-2 rounded-full" style={{ backgroundColor: cityColor(String(p.dataKey)) }} />
                    {cities.find((c) => c.id === p.dataKey)?.name}: <span className="text-ink-100">{p.value === null ? 'sin datos' : formatMetric(Number(p.value), '', decimals)}</span>
                  </p>
                ))}
              </TooltipBox>
            ) : null} />
          <Legend verticalAlign="top" align="left" iconType="circle" iconSize={8} wrapperStyle={{ paddingBottom: 12 }}
            formatter={(v: string) => <span style={{ color: CHART.text, fontSize: CHART.font }}>{cities.find((c) => c.id === v)?.name ?? v}</span>} />
          {cities.map((c) => (
            <Bar key={c.id} dataKey={c.id} fill={cityColor(c.id)} radius={[0, 4, 4, 0]} barSize={10} animationDuration={700} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
