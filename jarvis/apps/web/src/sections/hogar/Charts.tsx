import { useState } from 'react';
import type { HomeFinanceSummary } from '@jarvis/shared';
import { formatEur } from '../../lib/api';
import { monthName } from './common';

/** Tope «redondo» del eje: 1, 2, 2,5 o 5 × 10ⁿ. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v)!;
}
const euros = (c: number) => `${Math.round(c / 100).toLocaleString('es-ES')} €`;

/** Gasto por mes: una sola serie, con detalle al pasar o enfocar y tabla equivalente. */
export function MonthColumns({ data, current, budget, onPick }: { data: HomeFinanceSummary['byMonth']; current: string; budget: number | null; onPick: (m: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(...data.map((x) => x.cents), budget ?? 0) / 100) * 100;
  const pct = (c: number) => `${(c / top) * 100}%`;
  const h = hover === null ? null : data[hover]!;
  return (
    <figure>
      <figcaption className="mb-3 flex min-h-5 items-baseline justify-between gap-2 text-xs text-muted"><span>Gasto por mes</span><span aria-live="polite" className="text-ink">{h ? `${monthName(h.month)}: ${formatEur(h.cents)}` : ''}</span></figcaption>
      <div className="flex gap-2">
        <div className="relative h-44 w-14 shrink-0 text-right text-[11px] text-muted tabular-nums" aria-hidden>
          {[1, 0.5, 0].map((k) => <span key={k} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - k) * 100}%` }}>{euros(top * k)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            {[0, 50, 100].map((t) => <span key={t} aria-hidden className="absolute inset-x-0 h-px bg-navy-700" style={{ top: `${t}%` }} />)}
            <div className="absolute inset-0 flex items-end">
              {data.map((x, i) => (
                <button key={x.month} type="button" onClick={() => onPick(x.month)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  aria-label={`${monthName(x.month)}: ${formatEur(x.cents)}. Ver ese mes`} aria-pressed={x.month === current} className="group flex h-full flex-1 items-end justify-center">
                  <span className={`w-full max-w-6 rounded-t bg-accent transition-opacity ${x.month === current || hover === i ? '' : 'opacity-60'}`} style={{ height: pct(x.cents), marginInline: 1 }} />
                </button>
              ))}
            </div>
            {budget !== null && <span className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-muted" style={{ bottom: pct(budget) }}><span className="absolute right-0 bottom-0.5 rounded bg-navy-900/90 px-1 text-[11px] text-muted">Presupuesto {euros(budget)}</span></span>}
          </div>
          <div className="mt-1.5 flex text-center text-[11px] text-muted" aria-hidden>{data.map((x) => <span key={x.month} className={`flex-1 ${x.month === current ? 'text-ink' : ''}`}>{monthName(x.month, true)}</span>)}</div>
        </div>
      </div>
      <details className="mt-3 text-xs text-muted"><summary className="cursor-pointer hover:text-ink">Ver en tabla</summary>
        <table className="mt-2 w-full text-left tabular-nums"><thead><tr><th className="py-1 font-normal">Mes</th><th className="py-1 text-right font-normal">Gasto</th></tr></thead><tbody>{data.map((x) => <tr key={x.month} className="border-t border-navy-700 text-ink"><td className="py-1">{monthName(x.month)}</td><td className="py-1 text-right">{formatEur(x.cents)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

/** Gasto por categoría, con su límite (marca discontinua) y la diferencia con el mes anterior en la tabla. */
export function CategoryBars({ data }: { data: HomeFinanceSummary['byCategory'] }) {
  const top = Math.max(1, ...data.map((c) => Math.max(c.cents, c.budgetCents ?? 0)));
  return (
    <figure>
      <figcaption className="mb-3 text-xs text-muted">Por categoría este mes</figcaption>
      <ul className="space-y-3">
        {data.map((c) => {
          const over = c.budgetCents !== null && c.cents > c.budgetCents;
          const tip = [`${c.category}: ${formatEur(c.cents)}`, `mes anterior ${formatEur(c.previousCents)}`, c.budgetCents !== null && `límite ${formatEur(c.budgetCents)}`].filter(Boolean).join(' · ');
          return (
            <li key={c.category} title={tip} tabIndex={0} aria-label={tip}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate text-ink">{c.category}</span><span className="shrink-0 text-ink">{formatEur(c.cents)}</span></div>
              <div className="relative h-2.5">
                <span className="absolute inset-y-0 left-0 rounded-r bg-accent" style={{ width: `${(c.cents / top) * 100}%` }} />
                {c.budgetCents !== null && <span aria-hidden className="absolute -inset-y-1 border-l-[1.5px] border-dashed border-ink" style={{ left: `calc(${(c.budgetCents / top) * 100}% - 1.5px)` }} />}
              </div>
              <div className="mt-1 text-xs text-muted">Mes anterior: {formatEur(c.previousCents)}{c.budgetCents !== null && ` · Límite: ${formatEur(c.budgetCents)}`}{over && <span className="text-danger"> · ⚠ Límite superado</span>}</div>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
