import { useEffect, useState } from 'react'
import { env, envDetail } from '../config/env'
import { type AssistantStatus, fetchAssistantStatus } from '../data/assistant'
import type { Loaded } from '../data/geo'
import { fetchSystemStatus, type SystemStatusResult } from '../data/systemStatus'
import { IntegrationsPanel } from '../features/integrations/IntegrationsPanel'
import { dbRows } from './systemStatusRows'
import { supabase } from '../lib/supabase'
import { MODULES } from '../modules/registry'

function Row({ label, ok, detail }: { label: string; ok: boolean | null; detail: string }) {
  const dot = ok === null ? 'bg-ink-500' : ok ? 'bg-emerald-400' : 'bg-pulse-500'
  const state = ok === null ? 'No verificado' : ok ? 'Correcto' : 'Requiere atención'
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${dot}`} aria-hidden />
      <div>
        <p className="font-medium">{label} <span className="ml-2 text-xs text-ink-300">{state}</span></p>
        <p className="text-sm text-ink-300">{detail}</p>
      </div>
    </li>
  )
}

// Referencia estable: una función nueva en cada render relanzaría el efecto sin fin.
const defaultLoad = () => fetchSystemStatus(supabase)
const defaultLoadAi = () => fetchAssistantStatus(supabase)

export function SystemStatus({ load = defaultLoad, loadAi = defaultLoadAi }: { load?: () => Promise<SystemStatusResult>; loadAi?: () => Promise<Loaded<AssistantStatus>> }) {
  const [db, setDb] = useState<SystemStatusResult | null>(null)
  const [ai, setAi] = useState<Loaded<AssistantStatus> | null>(null)
  useEffect(() => {
    let cancelled = false
    loadAi().then((r) => { if (!cancelled) setAi(r) }, (e: unknown) => { if (!cancelled) setAi({ state: 'error', message: String(e) }) })
    return () => { cancelled = true }
  }, [loadAi])
  useEffect(() => {
    let cancelled = false
    load().then((r) => { if (!cancelled) setDb(r) }, (e: unknown) => { if (!cancelled) setDb({ state: 'error', message: String(e) }) })
    return () => { cancelled = true }
  }, [load])

  return (
    <section className="mx-auto max-w-3xl p-6 md:p-10">
      <h1 className="text-2xl font-semibold md:text-3xl">Configuración y estado</h1>
      <p className="mt-2 text-ink-300">Estado real de las conexiones. Nada se marca como correcto sin comprobarlo.</p>
      <ul className="mt-6 divide-y divide-ink-800 rounded-2xl border border-ink-700 bg-ink-900 px-5">
        <Row label="Configuración de Supabase (frontend)" ok={env.state === 'configured'} detail={envDetail(env)} />
        {dbRows(db).map((r) => <Row key={r.label} {...r} />)}
        <Row label="IA (Claude)" ok={ai === null ? null : ai.state === 'ready' ? ai.data.configured : false}
          detail={ai === null ? 'Comprobando…' : ai.state === 'ready'
            ? (ai.data.configured ? `Clave configurada en Supabase · modelo ${ai.data.model}` : 'Falta el secreto ANTHROPIC_API_KEY en Supabase → Edge Functions → Secrets')
            : ai.state === 'unconfigured' ? 'Sin conexión a Supabase' : `No se pudo comprobar: ${ai.message}`} />
      </ul>
      <h2 className="mt-10 text-lg font-semibold">Integraciones (API v1)</h2>
      <IntegrationsPanel />
      <h2 className="mt-10 text-lg font-semibold">Módulos</h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {MODULES.map((m) => (
          <li key={m.id} className="rounded-xl border border-ink-800 bg-ink-900 px-4 py-3 text-sm">
            <span className="font-medium">{m.label}</span>
            <span className="float-right text-ink-300">Fase {m.phase} · {m.status === 'done' ? 'listo' : m.status === 'in_progress' ? 'en curso' : 'pendiente'}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
