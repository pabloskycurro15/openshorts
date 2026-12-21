import { useCallback } from 'react'
import type { Loaded } from '../../data/geo'
import { type IntegrationClient, listIntegrationClients } from '../../data/integrations'
import { useLoad } from '../../data/useLoad'
import { relativeTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'

export interface IntegrationsApi {
  list: () => Promise<Loaded<{ clients: IntegrationClient[]; callsLast24h: Record<string, number> }>>
}
const defaultApi: IntegrationsApi = { list: () => listIntegrationClients(supabase) }

/**
 * Claves de la API v1 (JARVIS u otras integraciones), en sólo lectura. Como la web se usa
 * sin inicio de sesión, las claves NO se crean ni se revocan desde aquí: se gestionan en
 * el servidor con `supabase/scripts/api-client.sql`.
 */
export function IntegrationsPanel({ api = defaultApi }: { api?: IntegrationsApi }) {
  const { result } = useLoad(useCallback(() => api.list(), [api]))
  return (
    <div className="mt-3 space-y-4 rounded-2xl border border-ink-700 bg-ink-900 p-5 text-sm">
      <p className="text-xs text-ink-500">
        API de sólo lectura en <code className="text-ink-300">/functions/v1/api-v1/v1/…</code> (documento en <code className="text-ink-300">/v1/openapi.json</code>).
        Cada clave tiene permisos mínimos, límite de 60 llamadas/minuto y registro de auditoría. Nunca da acceso a la base de datos ni a claves de Supabase.
        Las claves se crean y revocan en el servidor, no desde esta página.
      </p>
      {result.state === 'unconfigured' && <EmptyState compact title="Supabase no está configurado" />}
      {result.state === 'error' && <EmptyState compact title="No se pudieron cargar las claves">{result.message}</EmptyState>}
      {result.state === 'ready' && (result.data.clients.length === 0 ? (
        <EmptyState compact title="No hay claves de integración">JARVIS todavía no tiene acceso. Se creará su clave cuando su integración esté lista.</EmptyState>
      ) : (
        <ul className="divide-y divide-ink-800">
          {result.data.clients.map((c) => (
            <li key={c.id} className="py-2">
              <p className="text-ink-100">{c.name} <code className="text-xs text-ink-500">cp_{c.key_prefix}_…</code>
                {!c.active && <span className="ml-2 rounded-full border border-red-400/40 px-2 text-[10px] text-red-300">revocada</span>}</p>
              <p className="text-xs text-ink-500">{c.scopes.join(', ')} · creada {relativeTime(c.created_at)} · {result.data.callsLast24h[c.id] ?? 0} llamadas en 24 h</p>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}
