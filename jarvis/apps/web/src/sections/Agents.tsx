import { useState, type FormEvent } from 'react';
import { KeyRound, Network, Search } from 'lucide-react';
import { PERMISSION_LEVELS, PERMISSION_LEVEL_LABEL, type AgentInfo, type HouseAgent, type PermissionLevel } from '@jarvis/shared';
import { Badge, Button, Empty, ErrorNote, Panel } from '../components/ui';
import { HouseMap } from '../components/HouseMap';
import { PfAgents } from '../components/PfAgents';
import { core, formatUsd } from '../lib/api';
import { agentIcon, DIVISION_LABEL, isLive, PRESENCE_TONE } from '../lib/agents';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { inputCls } from './hogar/common';
import { openHomeTab } from './Hogar';

const TIER: Record<string, string> = { simple: 'Modelo económico', medium: 'Modelo intermedio', complex: 'Modelo más capaz' };
const S: Record<string, [string, 'accent' | 'ok' | 'danger' | 'muted' | 'warn']> = { pending: ['En cola', 'muted'], running: ['Trabajando', 'accent'], waiting_approval: ['Espera permiso', 'warn'], done: ['Hecha', 'ok'], failed: ['Fallida', 'danger'], cancelled: ['Cancelada', 'muted'] };

function Detail({ a, live, onChanged, navigate }: { a: AgentInfo; live?: HouseAgent; onChanged: () => void; navigate: (id: string) => void }) {
  const Icon = agentIcon(a.id);
  const { data: history } = useCoreData(() => core.agentHistory(a.id), [a.id]);
  const [err, setErr] = useState<string | null>(null);
  const working = !!live && isLive(live.presence);
  const toggle = async () => { try { await core.setAgentEnabled(a.id, !a.enabled); setErr(null); onChanged(); } catch (e) { setErr((e as Error).message); } };
  return (
    <Panel>
      <div className="flex flex-wrap items-start gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${working ? 'border-accent bg-accent/20' : 'border-navy-600 bg-navy-900'}`}><Icon size={20} className="text-accent" aria-hidden /></span>
        <div className="min-w-[12rem] flex-1">
          <h2 className="text-lg text-ink">{a.name}</h2>
          <p className="text-sm text-muted">{a.description}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={!a.enabled || live?.needsSetup ? 'muted' : PRESENCE_TONE[a.presence]}>{!a.enabled ? 'Pausado' : live?.needsSetup ? 'Por configurar' : live?.label ?? 'Disponible'}</Badge>
            <Badge>{DIVISION_LABEL[a.division]}</Badge><Badge>{TIER[a.tier]}</Badge><Badge tone={a.levelCapped ? 'accent' : 'muted'}>{PERMISSION_LEVEL_LABEL[a.level]}</Badge>{a.availableNote && <Badge tone="warn">{a.availableNote}</Badge>}
          </div>
          {live?.activity && <p className="mt-2 text-sm text-ink">{live.activity}</p>}
          {live?.needsSetup && <p className="mt-2 text-sm text-warn">{live.needsSetup}</p>}
        </div>
        <div className="flex gap-2">
          {a.division === 'home' && <Button onClick={() => { openHomeTab(a.id); navigate('hogar'); }}>Abrir su área</Button>}
          <Button tone={a.enabled ? 'danger' : 'accent'} onClick={() => void toggle()}>{a.enabled ? 'Pausar' : 'Activar'}</Button>
        </div>
      </div>
      {err && <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>}
      <dl className="mt-4 grid grid-cols-4 gap-2 border-y border-navy-700 py-3 text-center">
        {([['Tareas', a.stats.subtasks], ['Hechas', a.stats.done], ['Fallos', a.stats.failed], ['Coste', formatUsd(a.stats.costUsd)]] as const).map(([k, v]) => <div key={k} className="flex flex-col-reverse"><dt className="text-xs text-muted">{k}</dt><dd className="text-base text-ink">{v}</dd></div>)}
      </dl>
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <section><h3 className="mb-2 text-xs text-muted">Últimos trabajos</h3>
          {history?.length ? <ul className="space-y-2">{history.slice(0, 8).map((h) => <li key={h.subtaskId} className="text-sm"><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{h.title}</span><Badge tone={S[h.status]?.[1] ?? 'muted'}>{S[h.status]?.[0] ?? h.status}</Badge></div><div className="text-xs text-dim">{h.taskTitle}{h.finishedAt && ` · ${timeAgo(h.finishedAt)}`}</div></li>)}</ul> : <Empty>Todavía no ha trabajado.</Empty>}
          {!!history?.length && <div className="mt-2"><Button tone="ghost" onClick={() => navigate('tareas')}>Ver resultados en Tareas</Button></div>}
        </section>
        <section><h3 className="mb-2 text-xs text-muted">Herramientas</h3>
          <div className="flex flex-wrap gap-1">{a.tools.map((t) => <span key={t} className="rounded bg-navy-800 px-1.5 py-0.5 font-mono text-[11px] text-muted">{t}</span>)}</div>
          <h3 className="mt-4 mb-2 flex items-center gap-1 text-xs text-muted"><KeyRound size={12} aria-hidden /> Permisos permanentes</h3>
          {a.grants.length ? <p className="font-mono text-[11px] break-words text-muted">{a.grants.join(', ')}</p> : <p className="text-sm text-muted">Ninguno: cuando necesita uno, te lo pide.</p>}
        </section>
      </div>
      <Config a={a} onSaved={onChanged} />
    </Panel>
  );
}

/** Instrucciones propias, modelo preferido y tope de permisos de un agente. Nunca le da permisos nuevos. */
function Config({ a, onSaved }: { a: AgentInfo; onSaved: () => void }) {
  const { data: ai } = useCoreData(() => core.aiStatus(), [], 60_000);
  const [text, setText] = useState(a.instructions);
  const [model, setModel] = useState(a.model);
  const [level, setLevel] = useState<PermissionLevel | null>(a.levelCapped ? a.level : null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const on = new Set<string>(ai?.providers.filter((p) => p.configured).map((p) => p.id));
  const models = (ai?.models ?? []).filter((m) => !ai?.settings.disabledModels.includes(m.id));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await core.configureAgent(a.id, { instructions: text, model, level }); setNote({ ok: true, text: 'Guardado. Se usa desde su próximo trabajo.' }); onSaved(); } catch (err) { setNote({ ok: false, text: (err as Error).message }); }
  };
  return (
    <details className="mt-4 border-t border-navy-700 pt-3">
      <summary className="cursor-pointer text-sm text-accent-soft">Personalizar{(a.instructions || a.model || a.levelCapped) && ' (con cambios tuyos)'}</summary>
      <form onSubmit={save} className="mt-3 space-y-3">
        <label className="block text-xs text-muted">Instrucciones añadidas<textarea rows={4} maxLength={4000} className={`mt-1 ${inputCls}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej.: Responde siempre con una tabla y termina con el siguiente paso." /></label>
        <label className="block max-w-md text-xs text-muted">Modelo preferido<select className={`mt-1 ${inputCls}`} value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="">El que toque según la tarea ({TIER[a.tier]?.toLowerCase()})</option>
          {models.map((m) => <option key={m.id} value={m.id}>{m.label}{on.has(m.provider) ? '' : ' (falta la clave)'}</option>)}
          {model && !models.some((m) => m.id === model) && <option value={model}>{model} (no disponible)</option>}
        </select></label>
        <label className="block max-w-md text-xs text-muted">Hasta dónde puede llegar<select className={`mt-1 ${inputCls}`} value={level ?? ''} onChange={(e) => setLevel(e.target.value ? Number(e.target.value) as PermissionLevel : null)}>
          <option value="">Lo que permiten sus permisos</option>{PERMISSION_LEVELS.map((l) => <option key={l} value={l}>{l}. {PERMISSION_LEVEL_LABEL[l]}</option>)}
        </select><span className="mt-1 block text-dim">Es un tope: puede quitarle permisos, nunca darle más.</span></label>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" tone="accent" disabled={text === a.instructions && model === a.model && level === (a.levelCapped ? a.level : null)}>Guardar</Button>{note && <span role="status" className={`text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</span>}</div>
      </form>
    </details>
  );
}

const TABS = [['jarvis', 'Equipo de JARVIS'], ['pf', 'Agentes PF']] as const;
export function AgentsSection({ navigate }: { navigate: (id: string) => void }) {
  const [tab, setTab] = useState<'jarvis' | 'pf'>('jarvis');
  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div role="tablist" aria-label="Equipos de agentes" className="flex gap-1.5">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-lg border px-3 py-1.5 text-sm ${tab === id ? 'border-accent bg-accent/15 text-ink' : 'border-navy-700 text-muted hover:text-ink'}`}>{label}</button>)}
      </div>
      {tab === 'pf' ? <PfAgents navigate={navigate} /> : <JarvisTeam navigate={navigate} />}
    </div>
  );
}

function JarvisTeam({ navigate }: { navigate: (id: string) => void }) {
  const { data: agents, error, refresh } = useCoreData(() => core.agents(), [], 5000);
  const { data: house } = useCoreData(() => core.house(), [], 5000);
  const [sel, setSel] = useState<string | null>(null);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!agents) return <Empty>Cargando…</Empty>;
  const cur = agents.find((a) => a.id === sel) ?? agents.find((a) => a.presence !== 'available') ?? agents[0];
  const live = house?.zones && [...house.zones.flatMap((z) => z.agents), ...house.shared].find((a) => a.id === cur?.id);
  const pick = (id: string) => { setSel(id); requestAnimationFrame(() => document.getElementById('agente')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
  return (
    <div className="space-y-4">
      <Panel title="Mapa de agentes" icon={Network}>
        <p className="mb-4 max-w-3xl text-sm text-muted">Estado real en este momento. Cada agente usa solo sus herramientas y permisos, y ninguno puede ampliárselos.</p>
        {house?.zones ? <HouseMap house={house} shared onSelect={pick} selected={cur?.id} onActivate={() => navigate('hogar')} /> : <Empty>Cargando…</Empty>}
      </Panel>
      <div id="agente">{cur ? <Detail key={cur.id} a={cur} live={live || undefined} onChanged={() => void refresh()} navigate={navigate} /> : <Empty><Search size={14} aria-hidden /> Elige un agente.</Empty>}</div>
    </div>
  );
}
