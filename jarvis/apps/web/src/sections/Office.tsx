import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Building, ClipboardList, ExternalLink, Minus, Plus, Radio, Scan, Settings, X } from 'lucide-react';
import type { OfficeAgent, OfficeEvent, OfficeFound, OfficeState } from '@jarvis/shared';
import { CommandBar } from '../components/CommandBar';
import { Badge, Button, Dot, Empty, ErrorNote, Panel } from '../components/ui';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { prefersReducedMotion, useSettings } from '../lib/settings';
import { ABOUT, ANNEX, PLAN } from '../office/layout';
import type { OfficeScene } from '../office/scene';
import { inputCls } from './hogar/common';

type Tone = 'accent' | 'ok' | 'warn' | 'danger' | 'muted';
const STATE: Record<OfficeAgent['state'], [string, Tone]> = {
  missing: ['No incluido', 'danger'], unplugged: ['Sin conectar', 'warn'], off: ['En reposo', 'muted'], starting: ['Encendiéndose', 'accent'], ready: ['Libre', 'ok'],
  working: ['Trabajando', 'accent'], thinking: ['Pensando con la IA', 'accent'], error: ['Ha fallado', 'danger'],
};
const CITYPULSE_WEB = 'https://citypulse-nerja-torrox.netlify.app';
const stateOf = (a: OfficeAgent): [string, Tone] => (a.id === ANNEX && a.state === 'ready' ? ['Conectado', 'ok'] : STATE[a.state]);
const live = (a: OfficeAgent) => a.state === 'working' || a.state === 'thinking' || a.state === 'starting';
const short = (name: string) => name.replace(/^PF /, '');
const doing = (a: OfficeAgent): string | null => { const j = a.jobs.find((x) => x.thinking) ?? a.jobs[0]; return j ? j.doing : a.state === 'starting' ? 'Encendiéndose' : null; };
const local = () => ['127.0.0.1', 'localhost'].includes(window.location.hostname);
const lasted = (ms: number) => (ms < 1000 ? 'menos de 1 s' : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);
const NAMES = (s: OfficeState) => (id: string) => (id === 'jarvis' ? 'JARVIS' : id === 'persona' ? 'Tú' : s.agents.find((a) => a.id === id)?.name ?? id);
/** Lo que ha pasado, dicho como se diría hablando. */
function sentence(e: OfficeEvent, name: (id: string) => string) {
  const [a, b] = [name(e.from), name(e.to)];
  if (e.from === 'persona') return `Le has hecho un encargo a ${b}`;
  if (e.kind === 'order') return `${a} le hace un encargo a ${b}`;
  if (e.kind === 'visit') return `${a} consulta a ${b}`;
  if (e.kind === 'notice') return `${a} avisa a ${b}`;
  if (!e.ok) return `${a} no ha podido terminar`;
  return e.to === 'persona' ? `${a} ha terminado tu encargo` : `${a} entrega su trabajo a ${b}`;
}

/** La casa de la empresa: una sala por agente PF y otra para CityPulse, con lo que está haciendo de verdad en cada momento. */
export function OfficeSection({ navigate }: { navigate: (id: string) => void }) {
  const { data, error, refresh } = useCoreData(() => core.office(), [], 900);
  const { data: ai } = useCoreData(() => core.aiStatus());
  const [selected, setSelected] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState({ text: '', live: false });
  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Empty>Abriendo la casa…</Empty>;
  if (!data.on) return <Panel title="Casa de la empresa" icon={Building}><p className="mb-3 text-sm text-muted">La casa está cerrada porque los agentes PF están apagados. Se encienden en Conectores → Agentes PF.</p><Button tone="accent" onClick={() => navigate('conectores')}>Ir a Conectores</Button></Panel>;
  const working = data.agents.filter(live);
  const agent = data.agents.find((a) => a.id === selected);
  return (
    <div className="mx-auto max-w-[1700px] space-y-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="font-display text-lg tracking-[0.12em]">Casa de la empresa</h1>
        <p className="text-sm text-muted" role="status">
          {data.core.lockdown ? 'Modo emergencia: nadie trabaja' : working.length ? `${working.length === 1 ? 'Trabaja' : 'Trabajan'} ahora: ${working.map((a) => short(a.name)).join(', ')}` : 'Nadie tiene trabajo ahora mismo. Toca una sala para encargarle algo.'}
        </p>
      </header>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Stage state={data} selected={selected} onSelect={setSelected} />
          <div className="flex flex-col items-center gap-2">
            {ai?.configured ? (
              <>
                {subtitle.text && <p aria-live="polite" className="max-h-40 w-full max-w-2xl overflow-y-auto text-sm whitespace-pre-wrap text-muted">{subtitle.text}{subtitle.live && ' …'}</p>}
                <CommandBar onSubtitle={(text, isLive) => { setSubtitle({ text, live: isLive }); }} />
              </>
            ) : <p className="text-center text-sm text-muted">Puedes encargar trabajo desde cada sala. Para pedírselo hablando a JARVIS, pon antes una clave de IA. <button type="button" className="text-accent underline" onClick={() => { navigate('configuracion'); }}>Ir a Configuración</button></p>}
          </div>
        </div>
        <aside className="min-w-0 space-y-4">
          {selected === 'jarvis' ? <JarvisCard state={data} onClose={() => { setSelected(null); }} />
            : agent ? <AgentCard key={agent.id} a={agent} name={NAMES(data)} onClose={() => { setSelected(null); }} onDone={refresh} navigate={navigate} /> : null}
          <Feed state={data} onSelect={setSelected} />
        </aside>
      </div>
      <Panel title="Quién hay en la casa" icon={ClipboardList}>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {data.agents.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => { setSelected(a.id); document.getElementById('casa')?.scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }} aria-pressed={selected === a.id}
                className={`flex h-full w-full items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${selected === a.id ? 'border-accent bg-accent/10' : 'border-navy-700 hover:border-accent/50'}`}>
                <span className="mt-1.5"><Dot tone={stateOf(a)[1]} pulse={live(a)} /></span>
                <span className="min-w-0"><span className="block text-sm font-medium">{a.name}</span><span className="block text-xs text-muted">{ABOUT[a.id]}</span><span className={`mt-0.5 block text-xs ${live(a) ? 'text-accent' : 'text-dim'}`}>{doing(a) ?? stateOf(a)[0]}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

/** La vista en 3D. Se carga aparte (es lo más pesado de JARVIS) y, si el equipo no puede con ella, queda la lista. */
function Stage({ state, selected, onSelect }: { state: OfficeState; selected: string | null; onSelect: (id: string | null) => void }) {
  const { appearance, light } = useSettings();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<OfficeScene | null>(null);
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [narrow, setNarrow] = useState(() => window.innerWidth < 640);
  const latest = useRef({ state, selected });
  latest.current = { state, selected };
  const motion = prefersReducedMotion() ? 0 : appearance.motion;

  useEffect(() => {
    const on = () => { setNarrow(window.innerWidth < 640); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); };
  }, []);

  const place = useCallback((at: Record<string, { x: number; y: number; w: number; show: boolean }>) => {
    for (const [id, p] of Object.entries(at)) {
      const el = labels.current.get(id);
      if (!el) continue;
      el.style.visibility = p.show ? 'visible' : 'hidden';
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -70%)`;
      el.style.maxWidth = `${Math.max(56, p.w).toFixed(0)}px`;
      el.style.fontSize = `${Math.min(13, Math.max(7.5, p.w / 13)).toFixed(1)}px`;
    }
  }, []);

  useEffect(() => {
    let gone = false;
    setStatus('loading');
    // Los rótulos pintados necesitan la letra cargada.
    const font = document.fonts?.load('800 40px Orbitron').catch(() => undefined);
    void Promise.all([import('../office/scene'), font]).then(([{ OfficeScene: Scene }]) => {
      if (gone || !host.current) return;
      const s = new Scene(host.current, { light, motion, onSelect, onLabels: place });
      scene.current = s;
      if (latest.current.selected) s.focus(latest.current.selected);
      s.update(latest.current.state);
      setStatus('ready');
    }).catch(() => { if (!gone) setStatus('failed'); });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [light, motion, narrow, onSelect, place]);

  useEffect(() => { scene.current?.update(state); }, [state]);
  useEffect(() => { scene.current?.focus(selected); }, [selected]);

  const byId = useMemo(() => new Map(state.agents.map((a) => [a.id, a])), [state]);
  if (status === 'failed') return <div id="casa"><Empty>Este equipo no puede mostrar la casa en 3D (le falta WebGL). La lista de abajo enseña lo mismo.</Empty></div>;
  const tool = 'flex h-9 w-9 items-center justify-center rounded-lg border border-navy-600 bg-navy-900/85 text-muted hover:border-accent/60 hover:text-accent';
  return (
    <div id="casa" ref={host} className="relative aspect-[16/9.4] max-h-[76vh] min-h-[380px] w-full overflow-hidden rounded-2xl border border-navy-700 bg-linear-to-b from-navy-900/70 to-navy-950/90 max-sm:aspect-auto max-sm:h-[62vh] max-sm:max-h-none">
      {status === 'loading' && <p className="absolute inset-0 grid place-items-center text-sm text-muted">Construyendo la casa…</p>}
      {PLAN.map((id) => {
        const a = byId.get(id);
        const active = a ? live(a) : state.core.state === 'executing';
        const text = a ? doing(a) : null;
        const edge = a?.state === 'error' ? 'border-danger/80' : active ? 'border-accent shadow-[0_0_14px_-2px_var(--accent)]' : 'border-navy-600/70';
        return (
          <button key={id} type="button" ref={(el) => { if (el) labels.current.set(id, el); else labels.current.delete(id); }} onClick={() => { onSelect(id); }} style={{ visibility: 'hidden' }}
            aria-label={a ? `Sala de ${a.name}: ${text ?? stateOf(a)[0]}` : 'Núcleo de JARVIS'}
            className={`absolute top-0 left-0 w-max rounded-md border bg-navy-950/85 px-[0.6em] py-[0.3em] text-center leading-tight ${edge} ${selected === id ? 'ring-1 ring-accent' : ''}`}>
            <span className={`block font-display font-semibold tracking-wide ${a ? 'text-ink' : 'text-accent'}`}>{a ? short(a.name) : 'JARVIS'}</span>
            {text ? <span className="block text-[0.95em] text-accent-soft">{text}</span> : selected === id && ABOUT[id] && <span className="block text-[0.9em] text-muted max-sm:hidden">{ABOUT[id]}</span>}
          </button>
        );
      })}
      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <button type="button" className={tool} aria-label="Acercar" onClick={() => scene.current?.zoom(0.75)}><Plus size={16} aria-hidden /></button>
        <button type="button" className={tool} aria-label="Alejar" onClick={() => scene.current?.zoom(1.33)}><Minus size={16} aria-hidden /></button>
        <button type="button" className={tool} aria-label="Ver toda la casa" title="Ver toda la casa" onClick={() => { if (selected) onSelect(null); else scene.current?.focus(null); }}><Scan size={16} aria-hidden /></button>
      </div>
    </div>
  );
}

function AgentCard({ a, name, onClose, onDone, navigate }: { a: OfficeAgent; name: (id: string) => string; onClose: () => void; onDone: () => Promise<void>; navigate: (id: string) => void }) {
  const [label, tone] = stateOf(a);
  const city = a.id === ANNEX;
  const [note, setNote] = useState<string | null>(null);
  const open = async () => {
    setNote(null);
    try { const r = await core.connectorAction('pf', 'open', { agent: a.id }); window.open(String(r.url), '_blank', 'noopener'); } catch (e) { setNote((e as Error).message); }
  };
  return (
    <Panel title={a.name} actions={<button type="button" onClick={onClose} aria-label="Cerrar ficha" className="text-muted hover:text-ink"><X size={16} aria-hidden /></button>}>
      <div className="space-y-3 text-sm">
        <Badge tone={tone}>{label}</Badge>
        <p className="font-medium">{ABOUT[a.id]}</p>
        <p className="text-muted">{a.role}</p>
        {a.jobs.map((j) => (
          <div key={`${j.since}${j.doing}`} className="rounded-lg border border-accent/50 bg-accent/10 p-3">
            <p className="font-medium">{j.doing}</p>
            {j.about && <p className="mt-0.5 break-words">{j.about}</p>}
            {j.detail && <p className="mt-0.5 text-xs text-muted">{j.detail}</p>}
            {!j.thinking && <p className="mt-1 text-xs text-muted">{j.from === 'persona' ? 'Se lo has encargado tú' : `Se lo ha encargado ${name(j.from)}`}</p>}
          </div>
        ))}
        {a.error && !a.jobs.length && <ErrorNote>{a.error}</ErrorNote>}
        {a.last?.ok && !a.jobs.length && <p className="text-xs text-muted">Lo último: {a.last.about ?? a.last.doing} · {timeAgo(a.last.at)} · tardó {lasted(a.last.ms)}</p>}
        <p className="text-xs text-muted">{city ? 'Funciona en Internet: JARVIS y tus agentes le preguntan con tu clave.' : `Trabaja con ${a.model ?? 'reglas y plantillas, sin IA'}.`}</p>
        {a.missing.length > 0 && <p className="text-xs text-warn">Le falta: {a.missing.join(' · ')}. <button type="button" className="underline" onClick={() => { navigate(city ? 'conectores' : 'agentes'); }}>Ponerlo en {city ? 'Conectores' : 'Agentes'}</button></p>}
        {a.order ? <OrderForm a={a} onDone={onDone} /> : city ? null : <p className="rounded-lg border border-navy-700 p-3 text-xs text-muted">Desde aquí no se le encarga nada: solo envía correos que ya habéis aprobado tú y el adulto responsable, en su panel.</p>}
        {city ? <Button onClick={() => window.open(CITYPULSE_WEB, '_blank', 'noopener')}><ExternalLink size={14} aria-hidden /> Abrir su web</Button>
          : <Button onClick={() => void open()} disabled={!local()} title={local() ? undefined : 'Solo desde el equipo donde está JARVIS'}><ExternalLink size={14} aria-hidden /> Abrir su panel</Button>}
        {note && <ErrorNote>{note}</ErrorNote>}
      </div>
    </Panel>
  );
}

function OrderForm({ a, onDone }: { a: OfficeAgent; onDone: () => Promise<void> }) {
  const o = a.order!;
  const [v, setV] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [found, setFound] = useState<OfficeFound[]>([]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFound([]);
    setSending(true);
    setNote(null);
    try {
      const r = await core.officeOrder(a.id, v);
      setFound(r.found ?? []);
      setNote({ ok: true, text: r.note ? r.note : /^(pendiente|en_curso|en_cola|investigando|trabajando)/.test(r.status ?? '') ? 'Sigue con ello. Lo verás en su sala.' : 'Hecho. El resultado está en su panel.' });
      if (!r.note) setV({});
    } catch (err) { setNote({ ok: false, text: (err as Error).message }); }
    setSending(false);
    await onDone();
  };
  const blocked = o.fields.some((f) => f.options && !f.options.length);
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-2.5 border-t border-navy-700 pt-3">
      <h3 className="font-medium">{o.label}</h3>
      {o.note && <p className="text-xs text-muted">{o.note}</p>}
      {blocked ? <p className="text-xs text-warn">Primero rellena los datos de tu agencia en Agentes → Agentes PF.</p> : (
        <>
          {o.fields.map((f) => {
            const common = { id: `enc-${f.key}`, value: v[f.key] ?? '', required: !!f.required, disabled: sending, className: inputCls };
            const set = (value: string) => { setV((p) => ({ ...p, [f.key]: value })); };
            return (
              <div key={f.key}>
                <label htmlFor={common.id} className="mb-1 block text-xs text-muted">{f.label}{f.required ? '' : ' (opcional)'}</label>
                {f.options ? <select {...common} onChange={(e) => { set(e.target.value); }}><option value="">Elige…</option>{f.options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
                  : f.long ? <textarea {...common} rows={3} placeholder={f.placeholder} onChange={(e) => { set(e.target.value); }} />
                    : <input {...common} placeholder={f.placeholder} autoComplete="off" onChange={(e) => { set(e.target.value); }} />}
              </div>
            );
          })}
          <Button type="submit" tone="accent" disabled={sending}>{sending ? 'Está con ello…' : 'Encargar'}</Button>
        </>
      )}
      {note && (note.ok ? <p role="status" className="text-xs text-ok">{note.text}</p> : <ErrorNote>{note.text}</ErrorNote>)}
      {found.length > 0 && <ol className="max-h-72 space-y-2 overflow-y-auto" aria-label="Negocios encontrados" tabIndex={0}>{found.map((f, i) => <li key={`${i}-${f.name}`} className="rounded-lg border border-navy-700 p-2"><p className="font-medium break-words">{f.name}</p><p className="text-xs text-muted">{f.detail}</p></li>)}</ol>}
    </form>
  );
}

function JarvisCard({ state, onClose }: { state: OfficeState; onClose: () => void }) {
  const given = state.agents.flatMap((a) => a.jobs.filter((j) => j.from === 'jarvis' && !j.thinking).map((j) => ({ a, j })));
  return (
    <Panel title="JARVIS" icon={Settings} actions={<button type="button" onClick={onClose} aria-label="Cerrar ficha" className="text-muted hover:text-ink"><X size={16} aria-hidden /></button>}>
      <div className="space-y-2 text-sm text-muted">
        <p>Recibe lo que le pides y lo reparte entre las salas.</p>
        {state.core.lockdown && <Badge tone="danger">Modo emergencia</Badge>}
        <p>{state.core.activeTasks ? `${state.core.activeTasks} ${state.core.activeTasks === 1 ? 'tarea en marcha' : 'tareas en marcha'}` : 'Sin tareas en marcha'}{state.core.pendingApprovals ? ` · ${state.core.pendingApprovals} ${state.core.pendingApprovals === 1 ? 'permiso espera' : 'permisos esperan'} tu respuesta` : ''}</p>
        {given.map(({ a, j }) => <p key={a.id + j.since} className="text-ink">{a.name}: {j.doing.toLowerCase()}</p>)}
        {state.helpers.map((h) => <p key={h.name} className="text-ink">Ayudante {h.name}: {h.activity ?? 'trabajando'}</p>)}
      </div>
    </Panel>
  );
}

function Feed({ state, onSelect }: { state: OfficeState; onSelect: (id: string) => void }) {
  const name = NAMES(state);
  const items = state.events.slice(-12).reverse();
  return (
    <Panel title="Lo que está pasando" icon={Radio}>
      {!items.length ? <p className="text-sm text-muted">Todavía no ha habido movimiento desde que abriste JARVIS.</p> : (
        <ol className="space-y-2.5">
          {items.map((e) => (
            <li key={e.seq} className="flex gap-2 text-sm">
              <span className="mt-1.5"><Dot tone={!e.ok ? 'danger' : e.kind === 'order' ? 'accent' : e.kind === 'result' ? 'ok' : e.kind === 'notice' ? 'warn' : 'muted'} /></span>
              <div className="min-w-0">
                <button type="button" onClick={() => { onSelect(e.kind === 'order' || e.kind === 'visit' ? (e.to === 'persona' ? e.from : e.to) : e.from); }} className="text-left hover:text-accent">
                  {sentence(e, name)}
                </button>
                <p className="text-xs break-words text-muted">{e.text} · {timeAgo(e.at)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
