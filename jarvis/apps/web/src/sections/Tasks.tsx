import { useState, type FormEvent } from 'react';
import { Bot, CircleStop, ListChecks, Play, RotateCcw, Trash2 } from 'lucide-react';
import type { TaskEvaluation, SubtaskStatus, TaskPriority, TaskView } from '@jarvis/shared';
import { Badge, Button, Empty, ErrorNote, Panel } from '../components/ui';
import { QueuePanel } from '../components/QueuePanel';
import { Markdown } from '../components/Markdown';
import { core, formatUsd } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { modelShortName } from '../components/ModelSwitch';
import { DIVISION_LABEL, PRIORITY_LABEL, STATUS_LABEL } from '../lib/agents';
import { inputCls, useAct } from './hogar/common';
import { TaskItems } from './hogar/Tasks';

const S_LABEL: Record<SubtaskStatus, [string, 'accent' | 'ok' | 'danger' | 'muted' | 'warn']> = {
  pending: ['En cola', 'muted'], running: ['Trabajando', 'accent'], waiting_approval: ['Espera tu permiso', 'warn'], done: ['Hecha', 'ok'], failed: ['Fallida', 'danger'], cancelled: ['Cancelada', 'muted'],
};

function TaskDetail({ t }: { t: TaskView }) {
  const live = !['done', 'failed', 'cancelled'].includes(t.status);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-base text-ink">{t.title}</h3>
        <Badge tone={STATUS_LABEL[t.status][1]}>{STATUS_LABEL[t.status][0]}</Badge>
        {t.division !== 'general' && <Badge>{DIVISION_LABEL[t.division]}</Badge>}
        {t.priority !== 'normal' && <Badge tone={t.priority === 'high' ? 'warn' : 'muted'}>Prioridad {PRIORITY_LABEL[t.priority].toLowerCase()}</Badge>}
        <span className="font-mono text-xs text-dim">{formatUsd(t.costUsd)}</span>
      </div>
      <p className="mt-1 text-sm text-muted">{t.goal}</p>
      <div className="mt-3 flex gap-2">
        {live && <Button tone="danger" onClick={() => void core.cancelTask(t.id)}><CircleStop size={14} aria-hidden /> Detener</Button>}
        {t.resumable && <Button tone="accent" onClick={() => { setErr(null); core.resumeTask(t.id).catch((e: Error) => setErr(e.message)); }}><RotateCcw size={14} aria-hidden /> Continuar</Button>}
        {!live && <Button tone="ghost" onClick={async () => { if (window.confirm('¿Borrar esta tarea del historial?')) await core.deleteTask(t.id); }}><Trash2 size={14} aria-hidden /> Borrar</Button>}
      </div>
      {err && <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>}
      {t.resumable && <p className="mt-2 text-xs text-muted">Al continuar, lo que ya está hecho no se repite.</p>}
      {t.status === 'planning' && <p className="mt-4 animate-pulse text-sm text-accent-soft">El coordinador está repartiendo el trabajo…</p>}
      <ol className="mt-4 space-y-3">
        {t.subtasks.map((s) => (
          <li key={s.id} className={`relative rounded-lg border p-3 ${s.status === 'running' || s.status === 'waiting_approval' ? 'border-accent/60 bg-accent/5' : 'border-navy-700 bg-navy-900/50'}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono text-xs text-dim">{s.index + 1}</span>
              <Bot size={14} className="text-accent" aria-hidden />
              <span className="text-ink">{s.title}</span>
              <Badge>{s.agentId}</Badge>
              <Badge tone={S_LABEL[s.status][1]}>{S_LABEL[s.status][0]}</Badge>
              {s.revisions > 0 && <Badge tone="warn">Corregida</Badge>}
              {s.status === 'pending' && s.dependsOn.length > 0 && <span className="text-[11px] text-dim">espera a {s.dependsOn.map((x) => x + 1).join(' y ')}</span>}
              {s.model && <span className="font-mono text-[10px] text-accent-soft">⟐ {modelShortName(s.model)}</span>}
              <span className="ml-auto font-mono text-[10px] text-dim">{s.costUsd > 0 ? formatUsd(s.costUsd) : ''}</span>
            </div>
            {s.log.length > 0 && (
              <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-muted">
                {s.log.slice(-6).map((l, i) => (
                  <li key={i} className={l.kind === 'error' ? 'text-danger' : l.kind === 'warning' ? 'text-warn' : l.kind === 'approval' ? 'text-warn' : ''}>
                    · {l.text}
                    {l.approvalId && s.status === 'waiting_approval' && (
                      <span className="ml-2 inline-flex gap-1">
                        <button type="button" className="rounded bg-accent px-1.5 text-on-accent" onClick={() => void core.decideById(l.approvalId!, 'approved')}>Aprobar</button>
                        <button type="button" className="rounded border border-accent/60 px-1.5 text-accent" onClick={() => void core.decideById(l.approvalId!, 'approved_always')}>Siempre</button>
                        <button type="button" className="rounded border border-danger/60 px-1.5 text-danger" onClick={() => void core.resolveApproval(l.approvalId!, 'denied')}>Denegar</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {s.result && <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-accent-soft">Resultado</summary><div className="mt-1"><Markdown text={s.result} /></div></details>}
            {s.error && <p className="mt-1 text-xs text-danger">{s.error}</p>}
          </li>
        ))}
      </ol>
      {t.evaluation && <Evaluation e={t.evaluation} />}
      {t.review && <p className="mt-3 text-xs text-muted">Supervisor: {t.review}</p>}
      {t.result && (
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent/5 p-3">
          <div className="mb-1 text-xs tracking-wider text-accent uppercase">Resultado final</div>
          <Markdown text={t.result} />
        </div>
      )}
      {t.error && t.status !== 'done' && <div className="mt-3"><ErrorNote>{t.error}</ErrorNote></div>}
    </div>
  );
}

export function TasksSection() {
  const { data: tasks, error } = useCoreData(() => core.tasks(), [], 4000);
  const [sel, setSel] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [division, setDivision] = useState<'' | 'pf' | 'home' | 'both'>('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [view, setView] = useState<'goals' | 'items'>('goals');
  const { data: home } = useCoreData(() => core.homeSettings(), [], 60_000);
  const homeOn = !!home?.settings?.active;
  const current = tasks?.find((t) => t.id === sel) ?? tasks?.[0];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const t = await core.createTask(goal, { priority, ...(division ? { division } : {}) });
      setGoal('');
      setSel(t.id);
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : String(e2)); }
  };

  const switcher = (
    <div role="tablist" aria-label="Tipo de tareas" className="mx-auto mb-4 flex max-w-6xl gap-2">
      {([['goals', 'Objetivos del equipo'], ['items', 'Pendientes']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-xl border px-3 py-2 text-sm ${view === k ? 'border-accent bg-accent/15 text-ink' : 'border-navy-700 bg-navy-900/50 text-muted hover:text-ink'}`}>{l}</button>)}
    </div>
  );
  if (view === 'items') return <>{switcher}<Board homeOn={homeOn} /></>;

  return (
    <>{switcher}
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-4 lg:grid-cols-[340px_1fr]">
      <div className="space-y-4">
        <QueuePanel />
        <Panel title="Nuevo objetivo" icon={Play}>
          <form onSubmit={submit} className="space-y-2">
            <label htmlFor="goal" className="sr-only">Objetivo para el equipo de agentes</label>
            <textarea id="goal" rows={4} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ej.: Revisa el proyecto de la carpeta Web Marina, resume qué falta y prepara una lista de tareas en un documento."
              className="w-full rounded-lg border border-navy-600 bg-navy-900 px-3 py-2 text-sm outline-none focus:border-accent" />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">Para<select value={division} onChange={(e) => setDivision(e.target.value as typeof division)} className={`mt-1 ${inputCls}`}>
                <option value="">Automático</option><option value="pf">JARVIS PF</option>{homeOn && <><option value="home">JARVIS HOME</option><option value="both">Los dos</option></>}
              </select></label>
              <label className="text-xs text-muted">Prioridad<select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className={`mt-1 ${inputCls}`}>{(['high', 'normal', 'low'] as const).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select></label>
            </div>
            <Button type="submit" tone="accent" disabled={goal.trim().length < 5}>Encargar al equipo</Button>
            <p className="text-[11px] text-dim">El coordinador lo divide en subtareas y cada agente trabaja con sus propias herramientas y permisos. Consume créditos según la complejidad.</p>
          </form>
          {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
        </Panel>
        <Panel title="Tareas" icon={ListChecks}>
          {error && <ErrorNote>{error}</ErrorNote>}
          {tasks?.length ? (
            <ul className="space-y-1.5">
              {tasks.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSel(t.id)} className={`w-full rounded-lg px-3 py-2 text-left ${current?.id === t.id ? 'bg-accent/12' : 'hover:bg-navy-800'}`}>
                    <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm">{t.title}</span><Badge tone={STATUS_LABEL[t.status][1]}>{STATUS_LABEL[t.status][0]}</Badge></div>
                    <div className="text-[11px] text-dim">{timeAgo(t.createdAt)} · {t.subtasks.length} subtareas · {formatUsd(t.costUsd)}</div>
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Aún no hay tareas.</Empty>}
          <AutoRetry />
        </Panel>
      </div>
      <Panel>{current ? <TaskDetail t={current} /> : <Empty>Encarga un objetivo al equipo de agentes para verlo trabajar aquí.</Empty>}</Panel>
    </div>
    </>
  );
}

/** Lo que JARVIS ha comprobado al terminar, con los datos reales de la tarea. */
function Evaluation({ e }: { e: TaskEvaluation }) {
  return (
    <details className="mt-3 rounded-lg border border-navy-700 p-3 text-sm">
      <summary className="cursor-pointer text-muted">Autoevaluación: <span className={e.score >= 80 ? 'text-ok' : e.score >= 50 ? 'text-warn' : 'text-danger'}>{e.score} de 100</span></summary>
      <ul className="mt-2 space-y-1">{e.checks.map((c) => <li key={c.id} className="flex gap-2"><span aria-hidden className={c.ok === null ? 'text-dim' : c.ok ? 'text-ok' : 'text-danger'}>{c.ok === null ? '–' : c.ok ? '✓' : '✗'}</span><span><span className="text-ink">{c.label}</span><span className="block text-xs text-muted">{c.detail}</span></span></li>)}</ul>
    </details>
  );
}

function AutoRetry() {
  const { data, refresh } = useCoreData(() => core.recovery(), [], 60_000);
  if (!data) return null;
  return <label className="mt-3 flex items-start gap-2 border-t border-navy-700 pt-3 text-xs text-muted"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={data.auto} onChange={(e) => void core.setRecovery(e.target.checked).then(refresh)} /><span>Reintentar solo si falla por un corte pasajero (dos veces como mucho; vuelve a gastar IA en lo que faltaba).</span></label>;
}

/** Pendientes sueltos de las dos divisiones, apuntados por ti o por cualquier agente. */
function Board({ homeOn }: { homeOn: boolean }) {
  const { data, refresh } = useCoreData(() => core.board({ kind: 'item' }));
  const { data: agents } = useCoreData(() => core.agents());
  const { act, note } = useAct(refresh);
  if (!data) return <Empty>Cargando…</Empty>;
  const t = new Date();
  const today = new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const of = (d: 'pf' | 'home'): [string, string][] => [['coordinador', 'Coordinador'], ...(agents ?? []).filter((a) => a.division === d && a.main).map((a) => [a.id, a.name] as [string, string])];
  return (
    <div className="mx-auto max-w-6xl">
      {note && <p role="status" className={`mb-3 text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
      <div className={`grid grid-cols-1 items-start gap-4 ${homeOn ? 'lg:grid-cols-2' : ''}`}>
        <TaskItems title="JARVIS PF" division="pf" tasks={data} only={(x) => x.division === 'pf' || x.division === 'general'} today={today} agents={of('pf')} act={act} />
        {homeOn && <TaskItems title="JARVIS HOME" division="home" tasks={data} only={(x) => x.division === 'home' || x.division === 'both'} today={today} agents={of('home')} act={act} />}
      </div>
    </div>
  );
}
