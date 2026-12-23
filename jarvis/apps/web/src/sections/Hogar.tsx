import { useEffect, useState, type FormEvent } from 'react';
import { House, Send, Settings2 } from 'lucide-react';
import type { HomeSettings } from '@jarvis/shared';
import { Badge, Button, Dot, Empty, ErrorNote, Panel } from '../components/ui';
import { core } from '../lib/api';
import { agentIcon, isLive, PRESENCE_TONE } from '../lib/agents';
import { useCoreData } from '../lib/connection';
import { readStore, writeStore } from '../lib/storage';
import { HomeProvider, useAct } from './hogar/common';
import { HouseTab, KitchenTab, MaintenanceTab, ShoppingTab } from './hogar/Tabs1';
import { FamilyTab, FinanceTab, PersonalTab, PinPanel, SettingsTab, SmartTab } from './hogar/Tabs2';

const TABS = [
  { agent: 'hogar', label: 'Hogar', view: HouseTab, ask: ['Prepárame el plan de la semana en casa', 'Organiza las compras y comidas de esta semana'] },
  { agent: 'compras', label: 'Compras', view: ShoppingTab, ask: ['¿Qué falta en la despensa?', 'Haz la lista para el menú de la semana'] },
  { agent: 'cocina', label: 'Cocina', view: KitchenTab, ask: ['Prepara el menú de esta semana', 'Dame una receta con lo que hay en casa'] },
  { agent: 'mantenimiento', label: 'Mantenimiento', view: MaintenanceTab, ask: ['¿Qué mantenimiento toca este mes?'] },
  { agent: 'familia', label: 'Familia', view: FamilyTab, ask: ['Resume la agenda familiar de la semana'] },
  { agent: 'casa_inteligente', label: 'Casa inteligente', view: SmartTab, ask: ['¿Qué temperatura hay en casa?'] },
  { agent: 'finanzas_hogar', label: 'Finanzas', view: FinanceTab, ask: ['Compara los gastos de casa de este mes con el anterior'] },
  { agent: 'asistente_personal', label: 'Asistente personal', view: PersonalTab, ask: ['Hazme el resumen del día'] },
] as const;
const TAB_KEY = 'jarvis.hogar.tab';
/** Abre Hogar por la pestaña de un agente. */
export const openHomeTab = (agent: string) => writeStore(TAB_KEY, agent);

/** Encarga algo al equipo doméstico; el avance y los permisos se ven en el Centro de tareas. */
function AskBar({ examples, navigate }: { examples: readonly string[]; navigate: (id: string) => void }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const send = async (goal: string) => {
    try { await core.createTask(goal, { division: 'home' }); setText(''); setNote({ ok: true, text: 'En marcha.' }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
  };
  return (
    <div className="mb-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void send(text); }} className="holo-pill flex items-center gap-2 rounded-full py-1 pr-1 pl-4">
        <label htmlFor="home-ask" className="sr-only">Encargo para Jarvis Home</label>
        <input id="home-ask" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" placeholder="Pídele algo a Jarvis Home…" className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink outline-none placeholder:text-dim" />
        <button type="submit" aria-label="Encargar" disabled={text.trim().length < 5} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40"><Send size={15} aria-hidden /></button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-2 px-1">
        {examples.map((x) => <button key={x} type="button" onClick={() => setText(x)} className="rounded-full border border-navy-600 px-3 py-1 text-xs text-muted hover:border-accent/60 hover:text-ink">{x}</button>)}
        {note && <span role="status" className={`text-xs ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text} {note.ok && <button type="button" className="underline" onClick={() => navigate('tareas')}>Ver cómo va</button>}</span>}
      </div>
    </div>
  );
}

const GRANT: Record<string, string> = { household: 'resumen', incidents: 'averías', maintenance: 'mantenimiento', pantry: 'despensa', shopping: 'compra', menu: 'menú y recetas', events: 'agenda', members: 'personas (lo que comparten)', expenses: 'gastos', home: 'tareas del hogar', '*': 'todo lo del hogar', read: 'tiempo' };
function grantText(scopes: string[]) {
  const last = (s: string) => GRANT[s.split('.').at(-1)!] ?? s;
  const w = scopes.filter((s) => s.includes('.write.')).map(last); const r = scopes.filter((s) => !s.includes('.write.')).map((s) => (s.startsWith('connector.homeassistant') ? 'dispositivos autorizados' : last(s))).filter((x) => !w.includes(x));
  return [r.length && `Ve: ${[...new Set(r)].join(', ')}`, w.length && `Ve y cambia: ${[...new Set(w)].join(', ')}`].filter(Boolean).join('. ');
}

function Activate({ pinSet, grants, reload, names }: { pinSet: boolean; grants: Record<string, string[]>; reload: () => void; names: Map<string, string> }) {
  const [err, setErr] = useState<string | null>(null);
  const go = async () => { try { await core.setHomeSettings({ active: true }); reload(); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Panel title="Activar Jarvis Home" icon={House}>
        <p className="text-sm text-ink">El módulo doméstico está listo, pero apagado. Al activarlo, los ocho agentes de casa empiezan a trabajar con el mismo núcleo que JARVIS PF y con sus datos separados.</p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted"><li className={pinSet ? 'text-ok' : ''}>{pinSet ? 'PIN de adulto creado.' : 'Crea el PIN de un adulto responsable (abajo).'}</li><li>Revisa los permisos que recibe cada agente.</li><li>Actívalo con tu PIN.</li></ol>
        <div className="mt-4"><Button tone="accent" disabled={!pinSet} onClick={() => void go()}>Activar con PIN</Button></div>
        {err && <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>}
      </Panel>
      {!pinSet && <PinPanel pinSet={false} onDone={reload} />}
      <Panel title="Permisos que se conceden">
        <ul className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">{Object.entries(grants).map(([id, s]) => <li key={id}><span className="text-ink">{names.get(id) ?? 'JARVIS (chat)'}</span><span className="block text-xs text-muted">{grantText(s)}</span></li>)}</ul>
        <p className="mt-3 text-xs text-muted">Ninguno puede comprar, pagar, mover dinero ni abrir puertas por su cuenta. Los puedes retirar en Seguridad o desactivando el módulo.</p>
      </Panel>
    </div>
  );
}

function Active({ settings, pinSet, reload, navigate }: { settings: HomeSettings; pinSet: boolean; reload: () => void; navigate: (id: string) => void }) {
  const [tab, setTab] = useState<string>(() => readStore<string>(TAB_KEY, 'hogar'));
  const [month, setMonth] = useState(() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; });
  const { data: d, error, refresh } = useCoreData(() => core.homeState(month), [month], 60_000);
  const { data: house } = useCoreData(() => core.house(), [], 5000);
  const { act, note, setNote } = useAct(refresh);
  useEffect(() => { writeStore(TAB_KEY, tab); setNote(null); }, [tab, setNote]);
  const agents = house?.zones.find((z) => z.id === 'home')?.agents;
  const cur = TABS.find((t) => t.agent === tab);
  const View = cur?.view;
  const me = agents?.find((a) => a.id === tab);
  return (
    <div className="mx-auto max-w-[1500px]">
      <div role="tablist" aria-label="Áreas del hogar" className="scroll-tabs -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map((t) => { const Icon = agentIcon(t.agent); const a = agents?.find((x) => x.id === t.agent); return (
          <button key={t.agent} type="button" role="tab" aria-selected={tab === t.agent} onClick={() => setTab(t.agent)}
            className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${tab === t.agent ? 'border-accent bg-accent/15 text-ink' : 'border-navy-700 bg-navy-900/50 text-muted hover:text-ink'}`}>
            <Icon size={15} aria-hidden className={tab === t.agent ? 'text-accent' : ''} />{t.label}{a && isLive(a.presence) && <Dot tone="accent" pulse />}
          </button>
        ); })}
        <button type="button" role="tab" aria-selected={tab === 'ajustes'} onClick={() => setTab('ajustes')} className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm ${tab === 'ajustes' ? 'border-accent bg-accent/15 text-ink' : 'border-navy-700 bg-navy-900/50 text-muted hover:text-ink'}`}><Settings2 size={15} aria-hidden />Ajustes</button>
      </div>
      {!cur ? <SettingsTab settings={settings} pinSet={pinSet} reload={reload} navigate={navigate} /> : <>
        <AskBar key={tab} examples={cur.ask} navigate={navigate} />
        {me && <p className="mb-3 flex flex-wrap items-center gap-2 px-1 text-xs text-muted"><Badge tone={me.paused || me.needsSetup ? 'muted' : PRESENCE_TONE[me.presence]}>{me.paused ? 'Pausado' : me.needsSetup ? 'Por configurar' : me.label}</Badge>{me.name}{(me.activity ?? me.needsSetup) && ` · ${me.activity ?? me.needsSetup}`}</p>}
        {note && <p role="status" className={`mb-3 rounded-lg border px-3 py-2 text-sm ${note.ok ? 'border-ok/40 text-ok' : 'border-danger/40 text-danger'}`}>{note.text}</p>}
        {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
        {d && View ? <HomeProvider value={{ d, refresh, navigate, month, setMonth, act }}><View /></HomeProvider> : !error && <Empty>Cargando…</Empty>}
      </>}
    </div>
  );
}

export function HogarSection({ navigate }: { navigate: (id: string) => void }) {
  const { data, error, refresh } = useCoreData(() => core.homeSettings());
  const { data: agents } = useCoreData(() => core.agents());
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.settings) return <Empty>Cargando…</Empty>;
  const reload = () => void refresh();
  return data.settings.active ? <Active settings={data.settings} pinSet={data.pinSet} reload={reload} navigate={navigate} />
    : <Activate pinSet={data.pinSet} grants={data.grants} reload={reload} names={new Map((agents ?? []).map((a) => [a.id, a.name]))} />;
}
