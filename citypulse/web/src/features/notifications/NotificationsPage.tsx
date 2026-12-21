import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Loaded } from '../../data/geo'
import { listNotifications, markNotificationsRead, type NotificationKind, type NotificationRow } from '../../data/reports'
import { useLoad } from '../../data/useLoad'
import { relativeTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'

export interface NotificationsApi {
  list: (unreadOnly: boolean) => Promise<Loaded<NotificationRow[]>>
  markRead: (ids: string[] | null) => Promise<string | null>
}
const defaultApi: NotificationsApi = {
  list: (u) => listNotifications(supabase, u),
  markRead: (ids) => markNotificationsRead(supabase, ids),
}

const KIND_META: Record<NotificationKind, { label: string; tone: string }> = {
  data_updated: { label: 'Datos actualizados', tone: 'text-emerald-300 border-emerald-400/40' },
  relevant_change: { label: 'Cambio relevante', tone: 'text-pulse-400 border-pulse-500/50' },
  new_opportunity: { label: 'Nueva oportunidad', tone: 'text-sky-300 border-sky-400/40' },
  connection_problem: { label: 'Fuente sin datos recientes', tone: 'text-amber-200 border-amber-400/50' },
  update_error: { label: 'Error de actualización', tone: 'text-red-300 border-red-400/50' },
}

/** Sólo enlaces internos: un aviso nunca lleva a un dominio externo. */
const internal = (link: string | null) => (link && /^\/(?!\/)/.test(link) ? link : null)

export function NotificationsPage({ api = defaultApi }: { api?: NotificationsApi }) {
  const [unreadOnly, setUnreadOnly] = useState(true)
  const { result, reload } = useLoad(useCallback(() => api.list(unreadOnly), [api, unreadOnly]))
  const [error, setError] = useState<string | null>(null)

  const mark = async (ids: string[] | null) => {
    setError(null)
    const e = await api.markRead(ids)
    if (e) setError(e); else reload()
  }
  const unread = result.state === 'ready' ? result.data.filter((n) => !n.read_at).length : 0

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink-100">Notificaciones</h1>
          <p className="text-sm text-ink-500">Avisos agrupados: un mismo evento repetido suma ocurrencias en lugar de duplicarse.</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Filtro" className="flex rounded-full border border-ink-700 p-0.5 text-xs">
            {([['No leídos', true], ['Todos', false]] as const).map(([label, v]) => (
              <button key={label} type="button" role="radio" aria-checked={unreadOnly === v} onClick={() => setUnreadOnly(v)}
                className={`rounded-full px-3 py-1 ${unreadOnly === v ? 'bg-pulse-500/15 text-pulse-400' : 'text-ink-300'}`}>{label}</button>
            ))}
          </div>
          <button type="button" disabled={unread === 0} onClick={() => void mark(null)}
            className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 hover:border-pulse-500 hover:text-pulse-400 disabled:opacity-40">
            Marcar todo como leído
          </button>
        </div>
      </header>

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <Panel>
        {result.state === 'loading' && <Skeleton className="h-32" />}
        {result.state === 'unconfigured' && <EmptyState title="Supabase no está configurado" />}
        {result.state === 'error' && <EmptyState title="No se pudieron cargar los avisos">{result.message}</EmptyState>}
        {result.state === 'ready' && (result.data.length === 0 ? (
          <EmptyState title={unreadOnly ? 'No hay avisos sin leer' : 'Todavía no hay avisos'}>
            Se generan al terminar cada ingesta o cálculo del radar y en el escaneo diario de cambios relevantes (≥10 % frente al periodo anterior) y de fuentes sin datos recientes.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-ink-800">
            {result.data.map((n) => {
              const meta = KIND_META[n.kind]
              const link = internal(n.link)
              return (
                <li key={n.id} className={`flex gap-3 py-3 ${n.read_at ? 'opacity-60' : ''}`}>
                  <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? 'bg-ink-700' : 'bg-pulse-500 shadow-glow'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] ${meta.tone}`}>{meta.label}</span>
                      <span className="text-xs text-ink-500">{relativeTime(n.last_seen_at)}{n.occurrences > 1 && ` · ${n.occurrences} veces`}</span>
                    </div>
                    <p className="mt-1 text-sm text-ink-100">{link ? <Link to={link} className="hover:text-pulse-400">{n.title}</Link> : n.title}</p>
                    {n.body && <p className="mt-0.5 break-words text-xs text-ink-500">{n.body}</p>}
                  </div>
                  {!n.read_at && (
                    <button type="button" onClick={() => void mark([n.id])} className="shrink-0 self-start text-xs text-ink-500 hover:text-pulse-400"
                      aria-label={`Marcar como leído: ${n.title}`}>Leído</button>
                  )}
                </li>
              )
            })}
          </ul>
        ))}
      </Panel>
    </div>
  )
}
