import { AGENT_LABEL } from '@citypulse/domain'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Loaded } from '../../data/geo'
import {
  type AgentIdView, type AnswerView, askAssistant, type AssistantStatus, type AssistantStreamEvent, type ConversationSummary,
  fetchAssistantStatus, listConversations, loadConversation, refLink, splitCitations, type StoredMessage, toAnswer,
} from '../../data/assistant'
import { useLoad } from '../../data/useLoad'
import { relativeTime } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { EmptyState } from '../../ui/EmptyState'
import { Panel } from '../../ui/Panel'
import { Skeleton } from '../../ui/Skeleton'

export interface AssistantApi {
  status: () => Promise<Loaded<AssistantStatus>>
  conversations: () => Promise<Loaded<ConversationSummary[]>>
  messages: (id: string) => Promise<Loaded<StoredMessage[]>>
  ask: (input: { question: string; conversationId: string | null }, onEvent: (e: AssistantStreamEvent) => void, signal: AbortSignal) => Promise<void>
}
const defaultApi: AssistantApi = {
  status: () => fetchAssistantStatus(supabase),
  conversations: () => listConversations(supabase),
  messages: (id) => loadConversation(supabase, id),
  ask: (input, onEvent, signal) => askAssistant(supabase, input, onEvent, signal),
}

type ChatItem = { key: string; role: 'user'; text: string } | { key: string; role: 'assistant'; answer: AnswerView }
type AgentProgress = { agent: AgentIdView; status: 'running' | 'ok' | 'partial' | 'failed'; findings?: number; tools: number; detail?: string }

const AGENT_STATUS: Record<AgentProgress['status'], string> = { running: 'trabajando…', ok: 'listo', partial: 'parcial', failed: 'falló' }

const EXAMPLES = [
  '¿Cómo ha evolucionado el paro registrado en Nerja y Torrox en el último año?',
  '¿Qué sectores tienen menos oferta registrada por habitante en Torrox?',
  'Resume las oportunidades abiertas del radar y su nivel de evidencia.',
]

/** Texto con citas: cada grupo `[ref, …]` se convierte en números que enlazan a la lista de fuentes. */
function CitedLine({ line, index }: { line: string; index: Map<string, number> }) {
  return (
    <>
      {splitCitations(line).map((p, i) => {
        if (p.kind === 'text') return <Fragment key={i}>{renderInline(p.text)}</Fragment>
        if (p.kind === 'unverified') return <span key={i} className="mx-0.5 rounded border border-dashed border-amber-400/60 px-1 text-[10px] text-amber-200" title="Referencia eliminada: no existía en la base de datos">cita no verificada</span>
        return (
          <sup key={i} className="ml-0.5 whitespace-nowrap">
            {p.refs.map((r) => {
              const n = index.get(r)
              return <a key={r} href={`#ref-${n ?? r}`} className="mx-px rounded bg-pulse-500/15 px-1 text-[10px] font-medium text-pulse-400 hover:bg-pulse-500/25">{n ?? '?'}</a>
            })}
          </sup>
        )
      })}
    </>
  )
}

/** Negrita `**x**` sin HTML: el texto del modelo nunca se inserta como marcado. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((s, i) => (s.startsWith('**') && s.endsWith('**') ? <strong key={i} className="font-semibold text-ink-100">{s.slice(2, -2)}</strong> : s))
}

/** Markdown mínimo (títulos, listas, párrafos) renderizado como React, sin `innerHTML`. */
export function AnswerText({ answer, streaming = false }: { answer: AnswerView; streaming?: boolean }) {
  const index = useMemo(() => new Map(answer.refs.map((r, i) => [r.ref, i + 1])), [answer.refs])
  const lines = answer.text.split('\n')
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-ink-300">
      {lines.map((raw, i) => {
        const line = raw.trimEnd()
        if (!line.trim()) return null
        const h = /^(#{1,4})\s+(.*)$/.exec(line)
        if (h) return <p key={i} className="pt-2 text-sm font-semibold text-ink-100"><CitedLine line={h[2]!} index={index} /></p>
        const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line)
        if (li) return <p key={i} className="flex gap-2 pl-1"><span aria-hidden className="text-pulse-400">•</span><span><CitedLine line={li[1]!} index={index} /></span></p>
        return <p key={i}><CitedLine line={line} index={index} /></p>
      })}
      {streaming && <span aria-hidden className="inline-block h-4 w-1.5 animate-pulse bg-pulse-400 align-middle" />}
      {!streaming && answer.refs.length > 0 && (
        <ol className="mt-3 space-y-1 border-t border-ink-700/70 pt-3 text-[11px] text-ink-500" aria-label="Fuentes citadas">
          {answer.refs.map((r, i) => {
            const link = refLink(r.ref)
            return (
              <li key={r.ref} id={`ref-${i + 1}`} className="flex gap-2">
                <span className="w-5 shrink-0 text-right text-pulse-400">{i + 1}.</span>
                <span className="min-w-0">
                  {link ? <Link to={link} className="text-ink-300 underline decoration-ink-700 underline-offset-2 hover:text-ink-100">{r.label}</Link> : <span className="text-ink-300">{r.label}</span>}
                  <span className="ml-1 font-mono text-[10px] text-ink-500">{r.ref}</span>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {!streaming && answer.removedRefs.length > 0 && (
        <p className="text-[11px] text-amber-200">Se eliminaron {answer.removedRefs.length} referencia(s) que no existían o no se habían consultado.</p>
      )}
    </div>
  )
}

function toItems(messages: StoredMessage[]): ChatItem[] {
  return messages.map((m) => (m.role === 'user'
    ? { key: `m${m.id}`, role: 'user' as const, text: typeof m.content.text === 'string' ? m.content.text : '' }
    : { key: `m${m.id}`, role: 'assistant' as const, answer: toAnswer(m.content) }))
}

export function AssistantPage({ api = defaultApi }: { api?: AssistantApi }) {
  const status = useLoad(api.status).result
  const convLoader = useCallback(() => api.conversations(), [api])
  const { result: convs, reload: reloadConvs } = useLoad(convLoader)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [items, setItems] = useState<ChatItem[]>([])
  const [loadingConv, setLoadingConv] = useState(false)
  const [question, setQuestion] = useState('')
  const [running, setRunning] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [agents, setAgents] = useState<Map<string, AgentProgress>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [lastUsage, setLastUsage] = useState<{ input: number; output: number } | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => { bottomRef.current?.scrollIntoView?.({ block: 'end' }) }, [items, streamText])

  const openConversation = async (id: string | null) => {
    if (running) return
    setConversationId(id); setError(null); setItems([]); setLastUsage(null)
    if (!id) return
    setLoadingConv(true)
    const r = await api.messages(id)
    setLoadingConv(false)
    if (r.state === 'ready') setItems(toItems(r.data))
    else setError(r.state === 'error' ? r.message : 'Supabase no está configurado')
  }

  const configured = status.state === 'ready' && status.data.configured

  const send = async (text?: string) => {
    const q = (text ?? question).trim()
    if (!q || running) return
    setQuestion(''); setError(null); setStreamText(''); setAgents(new Map()); setRunning(true); setLastUsage(null)
    setItems((prev) => [...prev, { key: `u${Date.now()}`, role: 'user', text: q }])
    const ctrl = new AbortController()
    abortRef.current = ctrl
    let gotFinal = false
    const onEvent = (e: AssistantStreamEvent) => {
      switch (e.type) {
        case 'run': setConversationId(e.conversationId); break
        case 'plan': setAgents(new Map(e.tasks.map((t) => [t.taskId, { agent: t.agent, status: 'running', tools: 0 }]))); break
        case 'agent': setAgents((m) => { const n = new Map(m); const prev = n.get(e.taskId); n.set(e.taskId, { agent: e.agent, status: e.status, findings: e.findings, detail: e.detail, tools: prev?.tools ?? 0 }); return n }); break
        case 'tool': setAgents((m) => { const n = new Map(m); for (const [k, v] of n) if (v.agent === e.agent) n.set(k, { ...v, tools: v.tools + 1 }); return n }); break
        case 'text': setStreamText((t) => t + e.delta); break
        case 'final':
          gotFinal = true
          setLastUsage({ input: e.usage.inputTokens + e.usage.cacheReadTokens + e.usage.cacheWriteTokens, output: e.usage.outputTokens })
          setItems((prev) => [...prev, { key: `a${Date.now()}`, role: 'assistant', answer: e.answer ?? { text: `No se pudo generar la respuesta: ${e.error ?? 'error desconocido'}`, refs: [], removedRefs: [], failed: true } }])
          setStreamText('')
          break
        case 'error': gotFinal = true; setError(e.message); setStreamText(''); break
      }
    }
    try {
      await api.ask({ question: q, conversationId }, onEvent, ctrl.signal)
      if (!gotFinal) setError('La conexión terminó antes de recibir la respuesta completa (límite de tiempo de la función o red). La ejecución queda registrada en el historial.')
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunning(false); setStreamText(''); abortRef.current = null
      reloadConvs()
    }
  }

  const convList = convs.state === 'ready' ? convs.data : []

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-8">
    <header>
      <h1 className="text-xl font-semibold text-ink-100">Asistente IA</h1>
      <p className="text-sm text-ink-500">Respuestas con citas comprobadas en la base de datos. Distingue hechos, estimaciones e hipótesis.</p>
    </header>
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <Panel title="Conversaciones" className="h-fit" action={
        <button type="button" onClick={() => void openConversation(null)} disabled={running}
          className="cp-press rounded-full border border-pulse-500/60 px-3 py-1 text-xs text-pulse-400 disabled:opacity-40">Nueva</button>}>
        {convs.state === 'loading' && <Skeleton className="h-16" />}
        {convs.state === 'error' && <p className="text-xs text-red-300">{convs.message}</p>}
        {convs.state === 'ready' && convList.length === 0 && <p className="text-xs text-ink-500">Aún no hay conversaciones.</p>}
        <ul className="flex gap-2 overflow-x-auto lg:block lg:space-y-1 lg:overflow-visible">
          {convList.map((c) => (
            <li key={c.id} className="shrink-0 lg:shrink">
              <button type="button" onClick={() => void openConversation(c.id)} aria-current={c.id === conversationId}
                className={`cp-press w-56 rounded-xl border px-3 py-2 text-left text-xs lg:w-full ${c.id === conversationId ? 'border-pulse-500/60 bg-pulse-500/10 text-ink-100' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}>
                <span className="line-clamp-2">{c.title ?? 'Sin título'}</span>
                <span className="mt-0.5 block text-[10px] text-ink-500">{relativeTime(c.updated_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="space-y-4">
        <Panel title="Asistente IA" action={status.state === 'ready' ? <span className="font-mono text-[11px] text-ink-500">{status.data.model}</span> : null}>
          {status.state === 'loading' && <Skeleton className="h-6" />}
          {status.state === 'unconfigured' && <EmptyState title="Supabase no está configurado">Configura la conexión para usar el asistente.</EmptyState>}
          {status.state === 'error' && <EmptyState title="No se pudo consultar el asistente">{status.message}</EmptyState>}
          {status.state === 'ready' && !status.data.configured && (
            <EmptyState title="Falta la clave de la API de Anthropic">
              Añádela como secreto <code className="text-ink-300">ANTHROPIC_API_KEY</code> de las Edge Functions en Supabase (Project Settings → Edge Functions → Secrets).
              La clave nunca se guarda en el navegador. El historial sigue disponible.
            </EmptyState>
          )}
          <p className="mt-2 text-[11px] text-ink-500">
            Un orquestador reparte la pregunta entre seis agentes que sólo leen datos almacenados. Cada cita se comprueba contra la base de datos antes de mostrarse;
            las puntuaciones del radar no las calcula la IA.
          </p>
        </Panel>

        <section aria-label="Conversación" className="space-y-3">
          {loadingConv && <Skeleton className="h-24" />}
          {!loadingConv && items.length === 0 && !running && (
            <div className="grid gap-2 sm:grid-cols-3">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" disabled={!configured} onClick={() => void send(ex)}
                  className="cp-press rounded-2xl border border-ink-700 bg-ink-900/60 p-3 text-left text-xs text-ink-300 hover:border-pulse-500/60 disabled:opacity-40">{ex}</button>
              ))}
            </div>
          )}
          {items.map((it) => it.role === 'user'
            ? <div key={it.key} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-pulse-500/15 px-4 py-2 text-sm text-ink-100">{it.text}</div>
            : (
              <div key={it.key} className={`rounded-2xl rounded-bl-sm border px-4 py-3 ${it.answer.failed ? 'border-red-500/40 bg-red-500/5' : 'border-ink-700/80 bg-ink-900/80'}`}>
                <AnswerText answer={it.answer} />
              </div>
            ))}
          {running && (
            <div className="rounded-2xl rounded-bl-sm border border-ink-700/80 bg-ink-900/80 px-4 py-3" aria-live="polite">
              {agents.size === 0 && <p className="text-xs text-ink-500">Planificando…</p>}
              {agents.size > 0 && (
                <ul className="mb-2 flex flex-wrap gap-2">
                  {[...agents.entries()].map(([k, a]) => (
                    <li key={k} className={`rounded-full border px-2.5 py-0.5 text-[11px] ${a.status === 'failed' ? 'border-red-500/50 text-red-300' : a.status === 'running' ? 'border-pulse-500/50 text-pulse-400' : 'border-ink-500 text-ink-300'}`}>
                      {AGENT_LABEL[a.agent]} · {AGENT_STATUS[a.status]}{a.tools ? ` · ${a.tools} consulta(s)` : ''}{a.findings !== undefined ? ` · ${a.findings} hallazgo(s)` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {streamText && <AnswerText answer={{ text: streamText, refs: [], removedRefs: [] }} streaming />}
              {streamText && <p className="mt-2 text-[10px] text-ink-500">Borrador en curso: las citas se verifican al terminar.</p>}
            </div>
          )}
          {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-xs text-red-200">{error}</p>}
          {lastUsage && <p className="text-right text-[10px] text-ink-500">Uso: {lastUsage.input.toLocaleString('es-ES')} tokens de entrada · {lastUsage.output.toLocaleString('es-ES')} de salida</p>}
          <div ref={bottomRef} />
        </section>

        <form className="sticky bottom-20 flex gap-2 rounded-2xl border border-ink-700 bg-ink-950/95 p-2 backdrop-blur lg:bottom-4"
          onSubmit={(e) => { e.preventDefault(); void send() }}>
          <label htmlFor="cp-question" className="sr-only">Pregunta</label>
          <textarea id="cp-question" rows={2} maxLength={2000} value={question} disabled={!configured || running}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send() } }}
            placeholder={configured ? 'Pregunta sobre Nerja, Torrox, sectores, turismo… (Ctrl+Intro para enviar)' : 'El asistente no está disponible'}
            className="min-h-11 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-ink-100 placeholder:text-ink-500 focus:outline-none" />
          {running
            ? <button type="button" onClick={() => abortRef.current?.abort()} className="cp-press self-end rounded-xl border border-ink-500 px-4 py-2 text-sm text-ink-300">Detener</button>
            : <button type="submit" disabled={!configured || !question.trim()} className="cp-press self-end rounded-xl bg-pulse-500 px-4 py-2 text-sm font-medium text-ink-950 disabled:opacity-40">Enviar</button>}
        </form>
      </div>
    </div>
    </div>
  )
}
