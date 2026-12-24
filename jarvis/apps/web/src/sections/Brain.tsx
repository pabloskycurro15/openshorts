import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BrainCircuit, Briefcase, CalendarClock, CircleHelp, Coins, Download, Eraser, FolderKanban, Heart, Lock, Network, Pencil, Plus, Search, ShieldCheck, Sparkles, Target, Trash2, Upload, User, Users, X, type LucideIcon } from 'lucide-react';
import {
  BRAIN_LIFECYCLE_LABEL, BRAIN_MODULE_LABEL, BRAIN_MODULES, ROUTINE_LABEL,
  type BrainDetail, type BrainInput, type BrainItem, type BrainLifecycle, type BrainMap, type BrainModule, type BrainOverview, type PlanView, type RoutineId,
} from '@jarvis/shared';
import { Badge, Button, Empty, ErrorNote, Meter, Panel, Stat } from '../components/ui';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { inputCls } from './hogar/common';

type Tab = 'todo' | 'personal' | 'business' | 'project' | 'client' | 'finance' | 'goal' | 'recuerdos' | 'timeline' | 'preference' | 'mapa' | 'pendiente';
const TABS: [Tab, string, LucideIcon][] = [
  ['todo', 'Resumen', BrainCircuit], ['personal', 'Mi perfil', User], ['business', 'Mi empresa', Briefcase], ['project', 'Mis proyectos', FolderKanban], ['client', 'Mis clientes', Users], ['finance', 'Mis finanzas', Coins],
  ['goal', 'Mis objetivos', Target], ['recuerdos', 'Mis recuerdos', Sparkles], ['timeline', 'Mi cronología', CalendarClock], ['preference', 'Mis preferencias', Heart], ['mapa', 'Mapa de conocimientos', Network], ['pendiente', 'Información pendiente', CircleHelp],
];
const eur = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const ICON = Object.fromEntries(TABS.map(([id, , I]) => [id, I])) as Record<string, LucideIcon>;
const iconOf = (m: BrainModule) => ICON[m] ?? Sparkles;

/** Mi cerebro: lo que JARVIS sabe de ti y de tu empresa, con su origen, su historial y cómo borrarlo. */
export function BrainSection({ navigate }: { navigate: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('todo');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { data: o, error, refresh } = useCoreData(() => core.brain(), [], 60_000);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!o) return <Empty>Cargando…</Empty>;
  const searching = q.trim().length > 1;
  const count = (t: Tab) => (t === 'pendiente' ? o.pending : t === 'recuerdos' ? o.total : (o.byModule as Record<string, number>)[t]);
  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="brain-hero panel overflow-hidden p-4 sm:p-6">
        <div className="relative z-10 flex flex-wrap items-center gap-4">
          <span className="brain-orb shrink-0"><BrainCircuit size={30} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base tracking-[0.1em] text-ink uppercase sm:text-xl">Mi cerebro</h2>
            <p className="text-sm text-muted">{o.total ? `${o.total} recuerdos${o.lastChange ? `, el último ${timeAgo(o.lastChange)}` : ''}` : 'Todavía vacío: importa tu archivo o cuéntame algo.'}</p>
          </div>
          <Button tone="accent" onClick={() => setAdding(true)}><Plus size={15} aria-hidden /> Añadir</Button>
        </div>
        <label className="relative z-10 mt-4 flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-950/80 px-3 focus-within:border-accent">
          <Search size={17} className="text-accent" aria-hidden /><span className="sr-only">Buscar en mi cerebro</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca en todo: un proyecto, un cliente, un precio…" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-ink outline-none placeholder:text-dim" />
          {q && <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ('')} className="text-dim hover:text-ink"><X size={16} /></button>}
        </label>
      </div>

      <div role="tablist" aria-label="Apartados" className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-wrap">
        {TABS.map(([id, label, Icon]) => {
          const on = tab === id && !searching; const n = count(id);
          return <button key={id} type="button" role="tab" aria-selected={on} onClick={() => { setTab(id); setQ(''); }} className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition ${on ? 'border-accent bg-accent/15 text-ink shadow-[0_0_18px_-4px_var(--accent)]' : 'border-navy-700 bg-navy-900/50 text-muted hover:text-ink'}`}><Icon size={14} aria-hidden className={on ? 'text-accent' : 'brain-blue'} />{label}{!!n && <span className={`text-xs ${id === 'pendiente' ? 'text-warn' : 'text-dim'}`}>{n}</span>}</button>;
        })}
      </div>

      {searching ? <Items key={`q:${q}`} q={q} onOpen={setOpen} /> : tab === 'todo' ? <Summary o={o} go={setTab} navigate={navigate} onOpen={setOpen} refresh={refresh} />
        : tab === 'mapa' ? <KnowledgeMap onOpen={setOpen} />
          : tab === 'pendiente' ? <Pending o={o} onOpen={setOpen} />
            : <div className="space-y-4">{tab === 'finance' && <Finance />}{tab === 'project' && <Plans />}<Items key={tab} module={tab === 'recuerdos' ? undefined : tab} onOpen={setOpen} /></div>}

      {open && <DetailPanel key={open} id={open} onOpen={setOpen} onClose={() => setOpen(null)} />}
      {adding && <Dialog title="Guardar un recuerdo" onClose={() => setAdding(false)}><ItemForm initial={{ module: BRAIN_MODULES.includes(tab as BrainModule) ? tab as BrainModule : 'conversation' }} onCancel={() => setAdding(false)} onSave={async (i) => { const r = await core.brainAdd(i as BrainInput); if (r.result === 'duplicate') throw new Error('Eso ya lo tenías guardado.'); setAdding(false); }} /></Dialog>}
    </div>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Cerrar" tabIndex={-1} className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative h-full w-full max-w-lg overflow-y-auto border-l border-accent/40 bg-navy-900 p-5 shadow-[0_0_60px_-10px_var(--accent)]">
        <div className="mb-4 flex items-start justify-between gap-3"><h2 className="text-lg text-ink">{title}</h2><button type="button" aria-label="Cerrar" onClick={onClose} className="text-muted hover:text-ink"><X size={20} /></button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Card({ i, onOpen }: { i: BrainItem; onOpen: (id: string) => void }) {
  const Icon = iconOf(i.module);
  return (
    <button type="button" onClick={() => onOpen(i.id)} className={`brain-card flex h-full w-full flex-col p-4 text-left ${i.lifecycle === 'historic' ? 'opacity-60' : ''}`}>
      <span className="flex items-start gap-2.5"><span className="brain-chip"><Icon size={15} aria-hidden /></span><span className="min-w-0 flex-1 text-sm font-semibold break-words text-ink">{i.title}</span>{i.privacy === 'private' && <Lock size={13} className="mt-0.5 shrink-0 text-dim" aria-label="Privado" />}</span>
      {i.content.toLowerCase() !== i.title.toLowerCase() && <span className="mt-2 line-clamp-3 text-sm text-muted">{i.content}</span>}
      {i.question && <span className="mt-2 text-sm text-warn">{i.question}</span>}
      <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-xs text-dim">
        {i.lifecycle !== 'active' && <Badge tone={i.lifecycle === 'pending' ? 'warn' : 'muted'}>{BRAIN_LIFECYCLE_LABEL[i.lifecycle]}</Badge>}
        {i.subcategory && <Badge tone={i.subcategory === 'terminado' ? 'ok' : i.subcategory === 'en desarrollo' ? 'accent' : 'muted'}>{i.subcategory}</Badge>}
        <span className="ml-auto">{day(i.updatedAt)}</span>
      </span>
    </button>
  );
}
const Grid = ({ items, onOpen }: { items: BrainItem[]; onOpen: (id: string) => void }) => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((i) => <Card key={i.id} i={i} onOpen={onOpen} />)}</div>;

function Items({ module, q, onOpen }: { module?: BrainModule; q?: string; onOpen: (id: string) => void }) {
  const [life, setLife] = useState<BrainLifecycle | 'all' | ''>('');
  const [cat, setCat] = useState<BrainModule | ''>('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const free = !module;
  const { data, error } = useCoreData(async () => {
    const query = { module: module ?? (cat || undefined), lifecycle: life || undefined, from, to };
    if (!q) return core.brainItems(query);
    // Coincidencia exacta y parecida (por significado) en una sola lista.
    const [exact, near] = await Promise.all([core.brainItems({ ...query, q }), !cat && !life && !from && !to ? core.brainSearch(q) : []]);
    return [...exact, ...near.filter((n) => !exact.some((e) => e.id === n.id))];
  }, [module, q, life, cat, from, to]);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 text-xs text-muted">
        {free && <label>Categoría<select value={cat} onChange={(e) => setCat(e.target.value as BrainModule | '')} className={`mt-1 ${inputCls}`}><option value="">Todas</option>{BRAIN_MODULES.map((m) => <option key={m} value={m}>{BRAIN_MODULE_LABEL[m]}</option>)}</select></label>}
        <label>Estado<select value={life} onChange={(e) => setLife(e.target.value as typeof life)} className={`mt-1 ${inputCls}`}><option value="">Vigentes</option><option value="active">Solo confirmados</option><option value="historic">Histórico</option><option value="pending">Por aclarar</option><option value="all">Todo</option></select></label>
        <label className="max-sm:flex-1">Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`mt-1 ${inputCls}`} /></label>
        <label className="max-sm:flex-1">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`mt-1 ${inputCls}`} /></label>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {data?.length ? <Grid items={data} onOpen={onOpen} /> : data && <Empty>{q ? `No tengo nada guardado sobre «${q}».` : 'Nada guardado aquí con esos filtros.'}</Empty>}
    </section>
  );
}

const EXAMPLES = ['Recuerda que ahora cobro 200 € por una web', 'He terminado el proyecto de…', '¿Qué te dije sobre… hace dos semanas?', '¿Qué decisiones he tomado este mes?', '¿Qué sabes sobre mí?'];
function Summary({ o, go, navigate, onOpen, refresh }: { o: BrainOverview; go: (t: Tab) => void; navigate: (id: string) => void; onOpen: (id: string) => void; refresh: () => Promise<void> }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
        {TABS.filter(([id]) => (BRAIN_MODULES as readonly string[]).includes(id) && id !== 'timeline').map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => go(id)} className="brain-card p-3 text-left"><Icon size={18} className="brain-blue" aria-hidden /><span className="mt-2 block text-2xl text-ink">{o.byModule[id as BrainModule]}</span><span className="block text-xs text-muted">{label}</span></button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Para completar" icon={CircleHelp}>
          {o.conflicts.length > 0 && <p className="mb-2 text-sm text-warn">{o.conflicts.length} dato(s) con versiones distintas. <button type="button" className="underline" onClick={() => go('pendiente')}>Revisar</button></p>}
          {o.suggestions.length ? <ul className="space-y-2 text-sm text-muted">{o.suggestions.map((s) => <li key={s} className="flex gap-2"><Sparkles size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden />{s}</li>)}</ul> : <Empty>Todo en orden.</Empty>}
        </Panel>
        <Panel title="Díselo con tus palabras" icon={Sparkles}>
          <p className="mb-2 text-sm text-muted">En la conversación, por voz o por Telegram. Si algo cambia un dato anterior, te pregunta antes.</p>
          <ul className="space-y-1.5 text-sm text-ink">{EXAMPLES.map((e) => <li key={e}>«{e}»</li>)}</ul>
          <div className="mt-3"><Button onClick={() => navigate('conversacion')}>Abrir conversación</Button></div>
        </Panel>
        <Reports />
        <Data o={o} refresh={refresh} />
      </div>
      <Recent onOpen={onOpen} />
    </div>
  );
}

function Recent({ onOpen }: { onOpen: (id: string) => void }) {
  const { data } = useCoreData(() => core.brainItems({ limit: 6 }));
  return data?.length ? <section><h3 className="mb-2 text-sm text-muted">Lo último</h3><Grid items={data} onOpen={onOpen} /></section> : null;
}

function Reports() {
  const [text, setText] = useState<string | null>(null);
  const [cur, setCur] = useState<RoutineId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (id: RoutineId, send = false) => { setCur(id); setErr(null); try { const r = await core.routine(id, send); setText(send ? `Enviado como aviso.\n\n${r.text}` : r.text); } catch (e) { setErr((e as Error).message); } };
  return (
    <Panel title="Informes" icon={CalendarClock}>
      <div className="flex flex-wrap gap-2">{(['buenos_dias', 'pf_digital', 'noche', 'semanal'] as RoutineId[]).map((id) => <Button key={id} tone={cur === id ? 'accent' : 'default'} onClick={() => void run(id)}>{ROUTINE_LABEL[id]}</Button>)}</div>
      {err && <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>}
      {text ? <><pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-navy-700 bg-navy-950/60 p-3 font-sans text-sm whitespace-pre-wrap text-ink">{text}</pre>{cur && <div className="mt-2"><Button tone="ghost" onClick={() => void run(cur, true)}>Enviármelo como aviso</Button></div>}</> : <p className="mt-3 text-sm text-muted">Con lo que hay guardado, sin gastar IA. Para recibirlos solos, actívalos en Automatizaciones.</p>}
    </Panel>
  );
}

function Data({ o, refresh }: { o: BrainOverview; refresh: () => Promise<void> }) {
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [log, setLog] = useState(false);
  const { data: access } = useCoreData(() => (log ? core.brainAccess() : Promise.resolve([])), [log]);
  const run = async (fn: () => Promise<string>) => { try { setNote({ ok: true, text: await fn() }); await refresh(); } catch (e) { setNote({ ok: false, text: (e as Error).message }); } };
  const load = (f: File) => run(async () => {
    let json: unknown;
    try { json = JSON.parse(await f.text()); } catch { throw new Error('Ese archivo no es una copia de Mi cerebro'); }
    const r = await core.brainImport(json);
    return `${r.added} nuevos, ${r.updated} actualizados, ${r.skipped} que ya estaban${r.pending ? `. ${r.pending} por aclarar` : ''}.`;
  });
  const save = () => run(async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(await core.brainExport(), null, 2)], { type: 'application/json' }));
    a.download = `mi-cerebro-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return 'Descargado. Guárdalo en un sitio seguro: no va cifrado.';
  });
  const clear = () => { if (window.prompt(`Vas a borrar los ${o.total + o.historic} recuerdos de Mi cerebro. No se puede deshacer.\n\nEscribe BORRAR para confirmarlo.`) === 'BORRAR') void run(async () => `${(await core.brainClear()).deleted} recuerdos borrados.`); };
  return (
    <Panel title="Mis datos" icon={ShieldCheck}>
      <p className="text-sm text-muted">Todo se guarda en tu equipo. Lo marcado como privado ({o.private}) no se manda a ninguna IA sin preguntarte cada vez, y ninguna IA puede cambiar ni borrar lo que tú has guardado.</p>
      <input ref={file} type="file" accept="application/json,.json" className="hidden" aria-label="Archivo de Mi cerebro" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
      <div className="mt-3 flex flex-wrap gap-2"><Button tone={o.total ? 'default' : 'accent'} onClick={() => file.current?.click()}><Upload size={14} aria-hidden /> Importar</Button><Button onClick={() => void save()}><Download size={14} aria-hidden /> Exportar</Button><Button onClick={() => setLog((v) => !v)}>Quién lo ha leído</Button><Button tone="danger" onClick={clear}><Eraser size={14} aria-hidden /> Borrar todo</Button></div>
      {note && <p role="status" className={`mt-3 text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
      {log && (access?.length ? <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs text-muted">{access.map((a) => <li key={a.id}>{timeAgo(a.ts)} · {a.by} · {a.action}{a.count > 1 ? ` (${a.count})` : ''}{a.detail && ` · ${a.detail}`}</li>)}</ul> : <p className="mt-3 text-sm text-muted">Nadie todavía.</p>)}
    </Panel>
  );
}

function Pending({ o, onOpen }: { o: BrainOverview; onOpen: (id: string) => void }) {
  const { data } = useCoreData(() => core.brainItems({ lifecycle: 'pending' }));
  return (
    <div className="space-y-4">
      {o.conflicts.map((c) => (
        <Panel key={c.slot} title={`Versiones distintas: ${c.items[0]!.title}`} icon={CircleHelp}>
          <ul className="space-y-2">{c.items.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 flex-1 text-ink">{i.content}<span className="block text-xs text-dim">{BRAIN_LIFECYCLE_LABEL[i.lifecycle]} · {day(i.updatedAt)} · {i.source}</span></span>{i.lifecycle === 'pending' && <><Button tone="accent" onClick={() => void core.brainEdit(i.id, { lifecycle: 'active' })}>Usar esta</Button><Button tone="ghost" onClick={() => void core.brainDelete(i.id)}>Descartar</Button></>}</li>)}</ul>
        </Panel>))}
      {data?.length ? <Grid items={data} onOpen={onOpen} /> : data && !o.conflicts.length && <Empty>No hay nada por aclarar.</Empty>}
    </div>
  );
}

function ItemForm({ initial, onSave, onCancel }: { initial: Partial<BrainItem>; onSave: (i: Record<string, unknown>) => Promise<unknown>; onCancel: () => void }) {
  const [v, setV] = useState({ module: initial.module ?? 'conversation', title: initial.title ?? '', content: initial.content ?? '', subcategory: initial.subcategory ?? '', entity: initial.entity ?? '', importance: initial.importance ?? 3, confidence: initial.confidence ?? 1, lifecycle: initial.lifecycle ?? 'active', question: initial.question ?? '', privacy: initial.privacy ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { privacy, ...rest } = v;
    try { await onSave({ ...rest, content: v.content || v.title, entity: v.entity || null, question: v.lifecycle === 'pending' ? v.question || null : null, ...(privacy ? { privacy } : {}) }); } catch (x) { setErr((x as Error).message); }
  };
  const l = 'block text-xs text-muted'; const f = `mt-1 ${inputCls}`;
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={l}>Título<input required maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} className={f} /></label>
      <label className={l}>Contenido<textarea rows={4} maxLength={20000} value={v.content} onChange={(e) => set({ content: e.target.value })} className={f} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className={l}>Categoría<select value={v.module} onChange={(e) => set({ module: e.target.value as BrainModule })} className={f}>{BRAIN_MODULES.map((m) => <option key={m} value={m}>{BRAIN_MODULE_LABEL[m]}</option>)}</select></label>
        <label className={l}>Subcategoría<input maxLength={60} value={v.subcategory} onChange={(e) => set({ subcategory: e.target.value })} className={f} placeholder={v.module === 'project' ? 'en desarrollo, terminado…' : ''} /></label>
        <label className={l}>Proyecto o persona<input maxLength={120} value={v.entity} onChange={(e) => set({ entity: e.target.value })} className={f} /></label>
        <label className={l}>Estado<select value={v.lifecycle} onChange={(e) => set({ lifecycle: e.target.value as BrainLifecycle })} className={f}>{(['active', 'pending', 'historic'] as const).map((s) => <option key={s} value={s}>{BRAIN_LIFECYCLE_LABEL[s]}</option>)}</select></label>
        <label className={l}>Importancia<select value={v.importance} onChange={(e) => set({ importance: Number(e.target.value) })} className={f}>{['Muy baja', 'Baja', 'Normal', 'Alta', 'Máxima'].map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></label>
        <label className={l}>Privacidad<select value={v.privacy} onChange={(e) => set({ privacy: e.target.value as 'normal' | 'private' })} className={f}>{!initial.privacy && <option value="">Según la categoría</option>}<option value="normal">Normal</option><option value="private">Privado</option></select></label>
      </div>
      {v.lifecycle === 'pending' && <label className={l}>¿Qué falta por aclarar?<input maxLength={300} value={v.question} onChange={(e) => set({ question: e.target.value })} className={f} /></label>}
      {err && <ErrorNote>{err}</ErrorNote>}
      <div className="flex gap-2"><Button type="submit" tone="accent">Guardar</Button><Button tone="ghost" onClick={onCancel}>Cancelar</Button></div>
    </form>
  );
}

function DetailPanel({ id, onOpen, onClose }: { id: string; onOpen: (id: string) => void; onClose: () => void }) {
  const { data, error } = useCoreData<BrainDetail>(() => core.brainItem(id), [id]);
  const [edit, setEdit] = useState(false);
  if (error) return <Dialog title="Recuerdo" onClose={onClose}><ErrorNote>{error}</ErrorNote></Dialog>;
  if (!data) return <Dialog title="Recuerdo" onClose={onClose}><Empty>Cargando…</Empty></Dialog>;
  const i = data.item;
  return (
    <Dialog title={i.title} onClose={onClose}>
      {edit ? <ItemForm initial={i} onCancel={() => setEdit(false)} onSave={async (p) => { await core.brainEdit(id, p); setEdit(false); }} /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5"><Badge tone="accent">{BRAIN_MODULE_LABEL[i.module]}</Badge>{i.subcategory && <Badge>{i.subcategory}</Badge>}<Badge tone={i.lifecycle === 'active' ? 'ok' : i.lifecycle === 'pending' ? 'warn' : 'muted'}>{BRAIN_LIFECYCLE_LABEL[i.lifecycle]}</Badge>{i.privacy === 'private' && <Badge>Privado</Badge>}</div>
          <p className="text-base whitespace-pre-line text-ink">{i.content}</p>
          {i.question && <div className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm text-warn">{i.question}<div className="mt-2 flex gap-2"><Button tone="accent" onClick={() => void core.brainEdit(id, { lifecycle: 'active' })}>Es correcto así</Button><Button onClick={() => setEdit(true)}>Corregir</Button></div></div>}
          <dl className="grid grid-cols-2 gap-3 text-sm">{([['Guardado', day(i.createdAt)], ['Actualizado', day(i.updatedAt)], ['Origen', i.source], ['Relacionado con', i.entity ?? 'Nada en concreto'], ['Importancia', `${i.importance} de 5`], ['Confianza', `${Math.round(i.confidence * 100)} %`]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd className="break-words text-ink">{v}</dd></div>)}</dl>
          <div className="flex gap-2"><Button tone="accent" onClick={() => setEdit(true)}><Pencil size={14} aria-hidden /> Editar</Button><Button tone="danger" onClick={() => { if (window.confirm(`¿Borrar «${i.title}» y su historial? No se puede deshacer.`)) void core.brainDelete(id).then(onClose); }}><Trash2 size={14} aria-hidden /> Borrar</Button></div>
          {data.related.length > 0 && <section><h3 className="mb-2 text-sm text-muted">Relacionado</h3><ul className="space-y-1.5">{data.related.map((r) => <li key={r.item.id + r.relation}><button type="button" onClick={() => onOpen(r.item.id)} className="w-full rounded-lg border border-navy-700 px-3 py-2 text-left text-sm hover:border-accent"><span className="text-xs text-dim">{r.relation}</span><span className="block text-ink">{r.item.title}</span></button></li>)}</ul></section>}
          <section><h3 className="mb-2 text-sm text-muted">Historial de cambios</h3><ul className="space-y-2 border-l border-navy-600 pl-3 text-sm">{data.history.map((h) => <li key={h.id}><span className="text-ink">{h.action}</span> <span className="text-xs text-dim">{day(h.ts)} · {h.by}</span>{h.note && <span className="block text-xs text-muted">{h.note}</span>}{h.before?.content && h.before.content !== i.content && <span className="block text-xs text-muted">Antes: {h.before.content}</span>}</li>)}</ul></section>
        </div>)}
    </Dialog>
  );
}

function Finance() {
  const { data, refresh } = useCoreData(() => core.finance());
  const [v, setV] = useState({ kind: 'income', amount: '', concept: '', category: '', recurring: '' });
  const [err, setErr] = useState<string | null>(null);
  if (!data) return null;
  const s = data.summary;
  const max = Math.max(1, ...s.months.flatMap((m) => [m.income, m.expense]));
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); setErr(null); await refresh(); } catch (e) { setErr((e as Error).message); } };
  const add = (e: FormEvent) => { e.preventDefault(); void act(async () => { await core.financeAdd({ kind: v.kind as 'income' | 'expense', amount: Number(v.amount.replace(',', '.')), concept: v.concept, category: v.category, recurring: (v.recurring || null) as 'monthly' | 'yearly' | null }); setV({ ...v, amount: '', concept: '' }); }); };
  const budget = (c: string, now: number | null) => { const t = window.prompt(`Presupuesto mensual para «${c}» en euros (vacío = sin límite)`, now ? String(now) : ''); if (t !== null) void act(() => core.financeBudget(c, t.trim() ? Number(t.replace(',', '.')) : null)); };
  return (
    <Panel title="Cuentas de la empresa" icon={Coins}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4"><Stat label="Ingresos del mes" value={eur(s.income)} /><Stat label="Gastos del mes" value={eur(s.expense)} /><Stat label="Balance" value={<span className={s.balance < 0 ? 'text-danger' : 'text-ok'}>{eur(s.balance)}</span>} /><Stat label="Fijos al mes" value={eur(s.recurringMonthly)} /></div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 flex gap-4 text-xs text-muted">Últimos meses <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-[#3b82f6]" />Ingresos</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-[#e8650a]" />Gastos</span></h3>
          {s.entries ? <div className="flex h-32 items-end gap-3 border-b border-navy-600">{s.months.map((m) => <div key={m.month} className="flex h-full flex-1 flex-col justify-end" title={`${m.month}: ingresos ${eur(m.income)}, gastos ${eur(m.expense)}`}><div className="flex h-full items-end justify-center gap-0.5"><i className="w-1/3 max-w-5 rounded-t bg-[#3b82f6]" style={{ height: `${(m.income / max) * 100}%` }} /><i className="w-1/3 max-w-5 rounded-t bg-[#e8650a]" style={{ height: `${(m.expense / max) * 100}%` }} /></div></div>)}</div> : <Empty>Sin movimientos apuntados.</Empty>}
          {s.entries > 0 && <div className="mt-1 flex gap-3 text-center text-[11px] text-dim">{s.months.map((m) => <span key={m.month} className="flex-1">{new Date(`${m.month}-15`).toLocaleDateString('es-ES', { month: 'short' })}</span>)}</div>}
          {s.byCategory.length > 0 && <ul className="mt-4 space-y-2">{s.byCategory.map((c) => <li key={c.category}><button type="button" onClick={() => budget(c.category, c.budget)} className="flex w-full justify-between text-sm hover:text-accent"><span className="text-muted">{c.category}</span><span className={c.budget && c.amount > c.budget ? 'text-danger' : 'text-ink'}>{eur(c.amount)}{c.budget ? ` de ${eur(c.budget)}` : ''}</span></button>{c.budget ? <Meter label={c.category} value={c.amount / c.budget} tone={c.amount > c.budget ? 'danger' : 'accent'} /> : null}</li>)}</ul>}
        </div>
        <div>
          <form onSubmit={add} className="grid grid-cols-2 gap-2">
            <select aria-label="Tipo" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} className={inputCls}><option value="income">Ingreso</option><option value="expense">Gasto</option></select>
            <input aria-label="Importe" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" title="Un importe, por ejemplo 120,50" placeholder="Importe (€)" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} className={inputCls} />
            <input aria-label="Concepto" required maxLength={160} placeholder="Concepto" value={v.concept} onChange={(e) => setV({ ...v, concept: e.target.value })} className={`col-span-2 ${inputCls}`} />
            <input aria-label="Categoría" maxLength={60} placeholder="Categoría" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={inputCls} />
            <select aria-label="Se repite" value={v.recurring} onChange={(e) => setV({ ...v, recurring: e.target.value })} className={inputCls}><option value="">Una vez</option><option value="monthly">Cada mes</option><option value="yearly">Cada año</option></select>
            <div className="col-span-2"><Button type="submit" tone="accent">Apuntar</Button></div>
          </form>
          {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
          <ul className="mt-3 max-h-52 divide-y divide-navy-700 overflow-y-auto">{data.entries.slice(0, 50).map((e) => <li key={e.id} className="flex items-center gap-2 py-1.5 text-sm"><span className="min-w-0 flex-1 truncate">{e.concept}<span className="ml-2 text-xs text-dim">{day(e.date)}</span></span><span className={e.kind === 'income' ? 'text-ok' : 'text-ink'}>{e.kind === 'income' ? '+' : '−'}{eur(e.amount)}</span><button type="button" aria-label={`Borrar ${e.concept}`} className="text-dim hover:text-danger" onClick={() => { if (window.confirm(`¿Borrar «${e.concept}»?`)) void act(() => core.financeDelete(e.id)); }}><Trash2 size={14} /></button></li>)}</ul>
        </div>
      </div>
      <p className="mt-3 text-xs text-dim">Solo cuenta lo que apuntas tú. JARVIS no hace pagos ni ve tu banco.</p>
    </Panel>
  );
}

function Plans() {
  const { data, refresh } = useCoreData(() => core.plans());
  const [err, setErr] = useState<string | null>(null);
  if (!data?.length) return null;
  const act = (fn: Promise<unknown>) => void fn.then(() => { setErr(null); return refresh(); }).catch((e: Error) => setErr(e.message));
  const one = (p: PlanView) => (
    <details key={p.id} className="rounded-lg border border-navy-700 p-3" open={p.status === 'active' && data.length < 3}>
      <summary className="cursor-pointer text-sm text-ink">{p.title} <span className="text-xs text-dim">{Math.round(p.progress * 100)} %</span></summary>
      <div className="mt-2"><Meter label={p.title} value={p.progress} /></div>
      <ul className="mt-3 space-y-1.5">{p.steps.map((s) => <li key={s.id}><label className={`flex items-start gap-2 text-sm ${s.status === 'done' ? 'text-dim line-through' : s.blocked ? 'text-dim' : 'text-ink'}`}><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={s.status === 'done'} disabled={s.blocked && s.status !== 'done'} onChange={(e) => act(core.planStep(p.id, s.index, e.target.checked ? 'done' : 'pending'))} /><span>{s.title}{s.blocked && s.status !== 'done' && <span className="text-xs"> (espera al paso {s.dependsOn.join(', ')})</span>}{s.dueDate && <span className="text-xs text-dim"> · {day(s.dueDate)}</span>}</span></label></li>)}</ul>
      <div className="mt-2"><Button tone="ghost" onClick={() => { if (window.confirm(`¿Borrar el plan «${p.title}»?`)) act(core.planDelete(p.id)); }}>Borrar plan</Button></div>
    </details>);
  return <Panel title="Planes" icon={Target}><div className="space-y-2">{data.map(one)}</div>{err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}</Panel>;
}

/** Tú en el centro, las categorías alrededor y cada recuerdo en su rama. Las líneas claras unen lo relacionado. */
function layout(m: BrainMap) {
  const at = new Map<string, { x: number; y: number; a: number }>([['me', { x: 0, y: 0, a: 0 }]]);
  const mods = m.nodes.filter((n) => n.kind === 'module');
  const kids = new Map(mods.map((n) => [n.id, m.nodes.filter((x) => x.kind !== 'module' && x.kind !== 'me' && x.module === n.module)]));
  const total = [...kids.values()].reduce((a, k) => a + k.length + 4, 0);
  let turn = -Math.PI / 2;
  for (const n of mods) {
    const k = kids.get(n.id)!; const span = ((k.length + 4) / total) * Math.PI * 2; const mid = turn + span / 2;
    at.set(n.id, { x: Math.cos(mid) * 170, y: Math.sin(mid) * 170, a: mid });
    k.forEach((c, i) => { const a = turn + (span * (i + 2.5)) / (k.length + 4); const r = 300 + (i % 3) * 62; at.set(c.id, { x: Math.cos(a) * r, y: Math.sin(a) * r, a }); });
    turn += span;
  }
  return at;
}
function KnowledgeMap({ onOpen }: { onOpen: (id: string) => void }) {
  const { data } = useCoreData(() => core.brainMap());
  const [hover, setHover] = useState<string | null>(null);
  const at = useMemo(() => (data ? layout(data) : new Map<string, { x: number; y: number; a: number }>()), [data]);
  if (!data) return <Empty>Cargando…</Empty>;
  if (data.nodes.length < 2) return <Empty>El mapa aparecerá cuando haya recuerdos guardados.</Empty>;
  const near = new Set(hover ? data.edges.flatMap((e) => (e.from === hover ? [e.to] : e.to === hover ? [e.from] : [])) : []);
  const cur = data.nodes.find((n) => n.id === hover);
  return (
    <Panel title="Mapa de conocimientos" icon={Network}>
      <p className="text-sm text-muted">{cur ? <span className="text-ink">{cur.kind === 'module' ? BRAIN_MODULE_LABEL[cur.module!] : cur.label}</span> : 'Pasa por encima de un punto para ver qué es y con qué se relaciona. Tócalo para abrirlo.'}</p>
      <div className="overflow-auto" ref={(el) => { if (el && !el.dataset.centered) { el.dataset.centered = '1'; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; } }}><svg viewBox="-600 -480 1200 960" className="mx-auto block w-full max-w-[1100px] min-w-[640px]" role="group" aria-label="Mapa de conocimientos">
        <defs><radialGradient id="glow"><stop offset="0" stopColor="var(--accent)" stopOpacity=".5" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></radialGradient></defs>
        <circle r="190" fill="url(#glow)" className="brain-breathe" />
        {data.edges.map((e, i) => { const a = at.get(e.from); const b = at.get(e.to); if (!a || !b) return null; const on = hover && (e.from === hover || e.to === hover); return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? 'var(--accent)' : e.relation ? 'var(--brain-blue)' : 'var(--color-navy-600)'} strokeWidth={on ? 2.5 : e.relation ? 1.6 : 1} opacity={hover && !on ? 0.25 : 0.8} />; })}
        {data.nodes.map((n) => {
          const p = at.get(n.id); if (!p) return null;
          const item = n.kind === 'entity' || n.kind === 'item'; const r = n.kind === 'me' ? 34 : n.kind === 'module' ? 21 : 6 + n.weight * 1.6;
          const label = n.kind === 'module' ? BRAIN_MODULE_LABEL[n.module!] : n.label;
          const lit = !hover || hover === n.id || near.has(n.id); const right = Math.cos(p.a) >= 0;
          return (
            <g key={n.id} transform={`translate(${p.x} ${p.y})`} opacity={lit ? 1 : 0.3} className={item ? 'cursor-pointer outline-none' : ''} role={item ? 'button' : undefined} tabIndex={item ? 0 : undefined} aria-label={item ? label : undefined}
              onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(n.id)} onBlur={() => setHover(null)} onClick={() => item && onOpen(n.id)} onKeyDown={(e) => { if (item && e.key === 'Enter') onOpen(n.id); }}>
              {item && <circle r={Math.max(14, r)} fill="transparent" />}
              <circle r={r} fill={n.kind === 'me' ? 'var(--accent)' : n.kind === 'module' ? 'var(--color-navy-900)' : n.kind === 'entity' ? 'var(--accent)' : 'var(--brain-blue)'} stroke={n.kind === 'module' ? 'var(--brain-blue)' : 'none'} strokeWidth="2.5" />
              {n.kind === 'me' && <text textAnchor="middle" dy="5" fontSize="16" fontWeight="700" fill="var(--color-on-accent)">Tú</text>}
              {n.kind === 'module' && <text textAnchor="middle" dy="-29" fontSize="14" fontWeight="600" className="map-label">{label}</text>}
              {(n.kind === 'entity' || hover === n.id) && item && <text textAnchor={right ? 'start' : 'end'} x={right ? r + 6 : -r - 6} dy="4" fontSize="13" className="map-label">{label.length > 26 ? `${label.slice(0, 25)}…` : label}</text>}
            </g>);
        })}
      </svg></div>
    </Panel>
  );
}
