import type { IndicatorValue } from '../data/dashboard'
import { formatNumber, formatPeriod } from '../lib/format'
import { NatureBadge } from './NatureBadge'
import { ProvenanceLine } from './ProvenanceLine'
import { Sparkline } from '../charts/Sparkline'

/**
 * Tarjeta de indicador. Por tipo, sólo acepta un `IndicatorValue` completo
 * (valor + naturaleza + procedencia) o null: no hay forma de pasarle una cifra suelta.
 */
export function StatTile({ label, indicator, trend, emptyHint }: {
  label: string
  indicator: IndicatorValue | null
  trend?: { periodEnd: string; value: number }[]
  emptyHint: string
}) {
  return (
    <div className="cp-lift flex min-h-36 flex-col rounded-xl border border-ink-800 bg-ink-950/60 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-ink-300">{label}</p>
        {indicator && <NatureBadge nature={indicator.nature} />}
      </div>
      {indicator ? (
        <>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-3xl font-semibold text-ink-100">
            {formatNumber(indicator.value, indicator.unit)}
            {indicator.unit !== 'EUR' && <span className="text-xs font-normal text-ink-500">{indicator.unit}</span>}
          </p>
          <p className="text-[11px] text-ink-500">Periodo: {formatPeriod(indicator.periodStart, indicator.periodEnd)}</p>
          {indicator.method && <p className="text-[11px] text-ink-500">Método: {indicator.method}</p>}
          {trend && trend.length > 1 && <Sparkline points={trend} label={`Evolución de ${label}`} />}
          <div className="mt-auto pt-2">
            <ProvenanceLine
              sourceName={indicator.provenance.sourceName}
              retrievedAt={indicator.provenance.retrievedAt}
              sourceUpdatedAt={indicator.provenance.sourceUpdatedAt}
            />
          </div>
        </>
      ) : (
        <div className="mt-2 flex flex-1 flex-col justify-center">
          <p className="text-2xl font-semibold text-ink-700" aria-hidden>—</p>
          <p className="mt-1 text-xs text-ink-500">Sin datos. {emptyHint}</p>
        </div>
      )}
    </div>
  )
}
