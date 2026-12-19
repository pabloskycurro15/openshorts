import { useMemo, useState } from 'react'
import { IndicatorTrend } from '../../charts/IndicatorTrend'
import { SectorBars } from '../../charts/SectorBars'
import type { CitySnapshot, DashboardResult, DashboardSnapshot } from '../../data/dashboard'
import { sourceHealth } from '../../data/sourceHealth'
import { useDashboard } from '../../data/useDashboard'
import { emptySnapshot } from './emptySnapshot'
import { formatDate, formatNumber, relativeTime } from '../../lib/format'
import { ACTIVITY_STATUS_LABEL, CATEGORY_LABEL, cityColor } from '../../lib/labels'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { QuickAction } from '../../ui/QuickAction'
import { Skeleton } from '../../ui/Skeleton'
import { StatTile } from '../../ui/StatTile'
import { StatusBadge } from '../../ui/StatusBadge'

/** Indicadores clave por ciudad y de dónde vendrán (texto para el estado vacío). */
const KEY_INDICATORS = [
  { code: 'population.total', label: 'Población', hint: 'Conector INE Padrón (anual).' },
  { code: 'employment.registered_unemployed', label: 'Paro registrado', hint: 'Conector SEPE (mensual).' },
  { code: 'employment.ss_affiliates', label: 'Afiliados S. Social', hint: 'Conector Seguridad Social (mensual).' },
  { code: 'economy.household_income_mean', label: 'Renta media por hogar', hint: 'Conector INE ADRH (anual, con desfase).' },
  { code: 'accommodation.registered_places', label: 'Plazas turísticas registradas', hint: 'Conector Registro de Turismo de Andalucía.' },
  { code: 'tourism.hotel_overnight_stays', label: 'Pernoctaciones hoteleras', hint: 'INE EOH, sólo si el municipio es punto turístico.' },
] as const

const TREND_CODES = [
  { code: 'population.total', label: 'Población', unit: 'personas' },
  { code: 'employment.registered_unemployed', label: 'Paro registrado', unit: 'personas' },
  { code: 'employment.ss_affiliates', label: 'Afiliación', unit: 'personas' },
] as const

const FREQ_LABEL: Record<string, string> = {
  continuous: 'continua', daily: 'diaria', weekly: 'semanal', monthly: 'mensual',
  quarterly: 'trimestral', annual: 'anual', irregular: 'irregular',
}

function ConnectionBanner({ result, onRetry }: { result: DashboardResult | { state: 'loading' }; onRetry: () => void }) {
  if (result.state === 'unconfigured') {
    return (
      <div role="status" className="cp-enter rounded-xl border border-pulse-500/30 bg-pulse-500/5 px-4 py-3 text-sm">
        <p className="font-medium text-pulse-400">Sin conexión a la base de datos</p>
        <p className="text-ink-300">
          Supabase todavía no está configurado (Fase 3). Se muestra la estructura del centro de control sin cifras: ningún valor es inventado.
        </p>
      </div>
    )
  }
  if (result.state === 'error') {
    return (
      <div role="alert" className="cp-enter flex items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/5 px-4 py-3 text-sm">
        <div>
          <p className="font-medium text-red-300">No se pudo cargar el centro de control</p>
          <p className="text-ink-300">{result.message}</p>
        </div>
        <button type="button" onClick={onRetry} className="cp-press rounded-lg border border-ink-700 px-3 py-1.5 text-ink-100 hover:border-pulse-500">
          Reintentar
        </button>
      </div>
    )
  }
  return null
}

function CityPanel({ city, snapshot, delay }: { city: CitySnapshot; snapshot: DashboardSnapshot; delay: number }) {
  const byCode = new Map(city.indicators.map((i) => [i.code, i]))
  const trendFor = (code: string) => snapshot.series.find((s) => s.cityId === city.id && s.indicatorCode === code)?.points
  const osm = city.establishments.find((e) => e.sourceId === 'osm.overpass') ?? city.establishments[0]
  const cats = Object.entries(city.opportunities.byCategory)
  return (
    <Panel
      delay={delay}
      title={
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: cityColor(city.id) }} />
          {city.name}
          <span className="text-xs font-normal text-ink-500">INE {city.ineCode}</span>
        </span>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
        {KEY_INDICATORS.map((k) => (
          <StatTile key={k.code} label={k.label} indicator={byCode.get(k.code) ?? null} trend={trendFor(k.code)} emptyHint={k.hint} />
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_220px]">
        <div>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-ink-500">Distribución sectorial</h3>
          <SectorBars summary={osm} color={cityColor(city.id)} />
        </div>
        <div>
          <h3 className="mb-2 text-xs uppercase tracking-wider text-ink-500">Oportunidades abiertas</h3>
          {city.opportunities.open === 0 ? (
            <EmptyState title="Ninguna detectada" compact>El Opportunity Radar se activa en la Fase 5.</EmptyState>
          ) : (
            <div>
              <p className="text-3xl font-semibold">{formatNumber(city.opportunities.open)}</p>
              <ul className="mt-2 space-y-1 text-xs text-ink-300">
                {cats.map(([k, n]) => <li key={k} className="flex justify-between"><span>{CATEGORY_LABEL[k] ?? k}</span><span>{n}</span></li>)}
              </ul>
              <p className="mt-2 text-[11px] text-ink-500">Hipótesis de estudio, no negocios garantizados.</p>
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}

export function DashboardView({ result, onRetry }: { result: DashboardResult | { state: 'loading' }; onRetry: () => void }) {
  const [trendCode, setTrendCode] = useState<string>(TREND_CODES[0].code)
  const snapshot = result.state === 'ready' ? result.data : emptySnapshot()
  const cityNames = useMemo(() => Object.fromEntries(snapshot.cities.map((c) => [c.id, c.name])), [snapshot])
  const trend = TREND_CODES.find((t) => t.code === trendCode) ?? TREND_CODES[0]
  // Referencia temporal = hora del servidor al generar la instantánea (render puro).
  const now = new Date(snapshot.generatedAt)

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-8">
      <header className="cp-enter flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-pulse-400">Centro de control</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Nerja · Torrox</h1>
        </div>
        <p className="text-xs text-ink-500">
          {result.state === 'ready' ? <>Datos consultados {relativeTime(snapshot.generatedAt, now)}</> : result.state === 'loading' ? 'Cargando…' : 'Sin datos conectados'}
          {result.state === 'ready' && snapshot.unreadNotifications > 0 && (
            <span className="ml-3 rounded-full bg-pulse-500/15 px-2 py-0.5 text-pulse-400">{snapshot.unreadNotifications} avisos sin leer</span>
          )}
        </p>
      </header>

      <ConnectionBanner result={result} onRetry={onRetry} />

      <nav aria-label="Accesos rápidos" className="grid gap-3 sm:grid-cols-3">
        <QuickAction to="/mapa" icon="⌖" title="City Map" subtitle="Negocios, servicios y capas" />
        <QuickAction to="/radar" icon="◎" title="Opportunity Radar" subtitle="Oportunidades y evidencias" />
        <QuickAction to="/asistente" icon="✦" title="Asistente IA" subtitle="Pregunta sobre los datos" />
      </nav>

      {result.state === 'loading' ? (
        <div className="grid gap-5 xl:grid-cols-2" aria-busy="true">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {snapshot.cities.map((c, i) => <CityPanel key={c.id} city={c} snapshot={snapshot} delay={80 * (i + 1)} />)}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          delay={240}
          title="Evolución de indicadores"
          action={
            <div role="tablist" aria-label="Indicador" className="flex gap-1 rounded-lg bg-ink-950 p-1">
              {TREND_CODES.map((t) => (
                <button
                  key={t.code}
                  role="tab"
                  type="button"
                  aria-selected={t.code === trendCode}
                  onClick={() => setTrendCode(t.code)}
                  className={`cp-press rounded-md px-2.5 py-1 text-xs transition-colors ${t.code === trendCode ? 'bg-ink-800 text-pulse-400' : 'text-ink-300 hover:text-ink-100'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        >
          <IndicatorTrend
            series={snapshot.series.filter((s) => s.indicatorCode === trend.code)}
            cityNames={cityNames}
            unit={trend.unit}
          />
        </Panel>

        <Panel delay={300} title="Estado de los datos">
          {snapshot.sources.length === 0 ? (
            <EmptyState title="Catálogo no disponible" compact>El estado de cada fuente se mostrará al conectar la base de datos.</EmptyState>
          ) : (
            <ul className="space-y-3">
              {snapshot.sources.map((s) => {
                const h = sourceHealth(s, now)
                return (
                  <li key={s.id} className="min-w-0">
                    <p className="truncate text-sm text-ink-100">{s.name}</p>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge health={h.health} label={h.label} />
                      <span className="shrink-0 text-[11px] text-ink-500">
                        {FREQ_LABEL[s.updateFrequency]}{s.lastRun?.finishedAt ? ` · ${formatDate(s.lastRun.finishedAt)}` : ''}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel delay={360} title="Actividad reciente">
        {snapshot.activity.length === 0 ? (
          <EmptyState title="Sin actividad registrada" compact>Aquí aparecerán ingestas, avisos y nuevas oportunidades.</EmptyState>
        ) : (
          <ol className="divide-y divide-ink-800">
            {snapshot.activity.map((a) => (
              <li key={`${a.kind}-${a.id}`} className="flex items-center gap-3 py-2 text-sm">
                <span aria-hidden className="w-5 text-center text-ink-500">{a.kind === 'ingestion' ? '⇣' : a.kind === 'opportunity' ? '◎' : '◔'}</span>
                <span className="min-w-0 flex-1 truncate text-ink-100">{a.title}</span>
                <span className="hidden text-xs text-ink-500 sm:inline">{ACTIVITY_STATUS_LABEL[a.status] ?? a.status}</span>
                <time dateTime={a.at} className="shrink-0 text-xs text-ink-500">{relativeTime(a.at, now)}</time>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  )
}

export function DashboardPage() {
  const { result, reload } = useDashboard()
  return <DashboardView result={result} onRetry={reload} />
}
