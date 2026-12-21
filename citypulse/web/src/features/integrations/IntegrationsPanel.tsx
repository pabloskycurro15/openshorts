import { useCallback, useState } from 'react'
import type { Loaded } from '../../data/geo'
import {
  API_SCOPES, type CreatedClient, createIntegrationClient, type IntegrationClient, listIntegrationClients, revokeIntegrationClient,
} from '../../data/integrations'
import { useLoad } from '../../data/useLoad'
import { relativeTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'

export interface IntegrationsApi {
  list: () => Promise<Loaded<{ clients: IntegrationClient[]; callsLast24h: Record<string, number> }>>
  create: (name: string, scopes: string[]) => Promise<CreatedClient>
  revoke: (id: string) => Promise<string | null>
}
const defaultApi: IntegrationsApi = {
  list: () => listIntegrationClients(supabase),
  create: (n, s) => createIntegrationClient(supabase, n, s),
  revoke: (id) => revokeIntegrationClient(supabase, id),
}

/** Claves de la API v1 (JARVIS u otras integraciones). La clave completa se ve una sola vez. */
export function IntegrationsPanel({ api = defaultApi }: { api?: IntegrationsApi }) {
  const { result, reload } = useLoad(useCallback(() => api.list(), [api]))
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(['stats:read', 'data_status:read'])
  const [created, setCreated] = useState<CreatedClient | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const create = async () => {
    if (!name.trim()) { setError('Pon un nombre (p. ej. «JARVIS»)'); return }
    if (scopes.length === 0) { setError('Marca al menos un permiso'); return }
    setBusy(true); setError(null)
    try { setCreated(await api.create(name.trim(), scopes)); setName(''); reload() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const revoke = async (c: IntegrationClient) => {
    if (!window.confirm(`¿Revocar la clave «${c.name}»? Dejará de funcionar inmediatamente.`)) return
    const e = await api.revoke(c.id)
    if (e) setError(e); else reload()
  }

  return (
    <div className="mt-3 space-y-4 rounded-2xl border border-ink-700 bg-ink-900 p-5 text-sm">
      <p className="text-xs text-ink-500">
        API de sólo lectura en <code className="text-ink-300">/functions/v1/api-v1/v1/…</code> (documento en <code className="text-ink-300">/v1/openapi.json</code>).
        Cada clave tiene permisos mínimos, límite de 60 llamadas/minuto y registro de auditoría. Nunca da acceso a la base de datos ni a claves de Supabase.
      </p>

      {created && (
        <div role="status" className="rounded-xl border border-pulse-500/50 bg-pulse-500/10 p-3">
          <p className="font-medium text-ink-100">Clave de «{created.name}»: cópiala ahora, no se volverá a mostrar.</p>
          <code className="mt-2 block break-all rounded bg-ink-950 p-2 text-xs text-pulse-400">{created.key}</code>
          <div className="mt-2 flex gap-3 text-xs">
            <button type="button" onClick={() => void navigator.clipboard?.writeText(created.key)} className="text-pulse-400 underline">Copiar</button>
            <button type="button" onClick={() => setCreated(null)} className="text-ink-500">Ya la he guardado</button>
          </div>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-1 text-xs text-ink-300">Nueva clave</legend>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del cliente (p. ej. JARVIS)" aria-label="Nombre del cliente" maxLength={80}
          className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm focus:border-pulse-500 focus:outline-none" />
        <div className="grid gap-1 sm:grid-cols-2">
          {API_SCOPES.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-xs text-ink-300">
              <input type="checkbox" className="accent-pulse-500" checked={scopes.includes(s.id)}
                onChange={(e) => setScopes((xs) => (e.target.checked ? [...xs, s.id] : xs.filter((x) => x !== s.id)))} />
              {s.label} <span className="text-ink-500">({s.id})</span>
            </label>
          ))}
        </div>
        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        <button type="button" disabled={busy} onClick={() => void create()} className="rounded-lg bg-pulse-500 px-3 py-1.5 text-xs font-medium text-ink-950 disabled:opacity-50">Crear clave</button>
      </fieldset>

      {result.state === 'unconfigured' && <EmptyState compact title="Supabase no está configurado" />}
      {result.state === 'error' && <EmptyState compact title="No se pudieron cargar las claves">{result.message}</EmptyState>}
      {result.state === 'ready' && (result.data.clients.length === 0 ? (
        <EmptyState compact title="No hay claves de integración">JARVIS todavía no tiene acceso. Crea una clave cuando su integración esté lista.</EmptyState>
      ) : (
        <ul className="divide-y divide-ink-800">
          {result.data.clients.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-ink-100">{c.name} <code className="text-xs text-ink-500">cp_{c.key_prefix}_…</code>
                  {!c.active && <span className="ml-2 rounded-full border border-red-400/40 px-2 text-[10px] text-red-300">revocada</span>}</p>
                <p className="text-xs text-ink-500">{c.scopes.join(', ')} · creada {relativeTime(c.created_at)} · {result.data.callsLast24h[c.id] ?? 0} llamadas en 24 h</p>
              </div>
              {c.active && <button type="button" onClick={() => void revoke(c)} className="text-xs text-red-300 hover:underline">Revocar</button>}
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}
