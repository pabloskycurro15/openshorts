import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts'
import { CHART } from './theme'

/** Sparkline: tendencia en tono atenuado, último punto en el acento. Sin ejes (lo da el contexto de la tarjeta). */
export function Sparkline({ points, label }: { points: { periodEnd: string; value: number }[]; label: string }) {
  const last = points.length - 1
  return (
    <div className="mt-2 h-8" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
          {/* Escala ajustada al rango: la forma importa, no el cero (sin eje visible). */}
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line
            type="monotone"
            dataKey="value"
            stroke={CHART.deemphasis}
            strokeWidth={2}
            isAnimationActive={false}
            dot={(p: { cx?: number; cy?: number; index?: number }) =>
              p.index === last && p.cx != null && p.cy != null ? (
                <circle key="last" cx={p.cx} cy={p.cy} r={3} fill={CHART.accent} stroke={CHART.surface} strokeWidth={2} />
              ) : (
                <g key={`d${p.index}`} />
              )
            }
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
