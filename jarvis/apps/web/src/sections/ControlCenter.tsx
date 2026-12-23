import { CalendarClock, House, ListChecks, Network, Radio } from 'lucide-react';
import { Badge, Button, Empty, Meter, Panel } from '../components/ui';
import { HouseMap } from '../components/HouseMap';
import { core, formatEur } from '../lib/api';
import { DIVISION_LABEL, STATE_TONE } from '../lib/agents';
import { useCoreData } from '../lib/connection';
import { actionLabel, isScreenRead, timeAgo } from '../lib/labels';
import { openHomeTab } from './Hogar';
import { day, MEALS } from './hogar/common';
import { WeatherCard } from './hogar/Tabs2';

type Nav = (id: string) => void;

/** Resumen de la casa: solo cifras guardadas; lo que no hay, se dice. */
function HomeSummary({ navigate }: { navigate: Nav }) {
  const { data: d } = useCoreData(() => core.homeState(), [], 60_000);
  const go = (agent: string) => { openHomeTab(agent); navigate('hogar'); };
  if (!d) return <Panel title="Resumen doméstico" icon={House}><p className="text-sm text-muted">Cargando…</p></Panel>;
  const o = d.overview;
  const row = (label: string, value: string, agent: string, alert = false) => (
    <li><button type="button" onClick={() => go(agent)} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-navy-800"><span className="shrink-0 text-muted">{label}</span><span className={`min-w-0 truncate ${alert ? 'text-danger' : 'text-ink'}`}>{value}</span></button></li>
  );
  const f = o.finance;
  return (
    <Panel title="Resumen doméstico" icon={House} actions={<Button tone="ghost" onClick={() => navigate('hogar')}>Abrir Hogar</Button>}>
      <ul className="space-y-0.5">
        {row('Tareas de casa', o.tasks.pending ? `${o.tasks.pending} ${o.tasks.pending === 1 ? 'pendiente' : 'pendientes'}${o.tasks.overdue ? `, ${o.tasks.overdue} con retraso` : ''}` : 'Al día', 'hogar', o.tasks.overdue > 0)}
        {row('Averías', o.incidents.open ? `${o.incidents.open} ${o.incidents.open === 1 ? 'abierta' : 'abiertas'}` : 'Ninguna', 'mantenimiento', o.incidents.high > 0)}
        {row('Menú de hoy', o.menuToday.map((m) => `${MEALS.find(([k]) => k === m.meal)![1]}: ${m.title}`).join(' · ') || 'Sin planificar', 'cocina')}
        {row('Compra', o.shopping.pending ? `${o.shopping.pending} ${o.shopping.pending === 1 ? 'producto' : 'productos'}` : 'Lista vacía', 'compras')}
        {row('Despensa', o.pantry.expiring.length ? `Caduca pronto: ${o.pantry.expiring.map((x) => x.name).join(', ')}` : o.pantry.low.length ? `Queda poco: ${o.pantry.low.join(', ')}` : `${o.pantry.products} productos`, 'compras')}
        {row('Gasto del mes', `${formatEur(f.totalCents)}${f.budgetCents ? ` de ${formatEur(f.budgetCents)}` : ''}`, 'finanzas_hogar', !!f.budgetCents && f.totalCents > f.budgetCents)}
      </ul>
      {!!f.budgetCents && <div className="mt-2 px-1.5"><Meter label="Presupuesto del hogar gastado" value={f.totalCents / f.budgetCents} tone={f.totalCents > f.budgetCents ? 'danger' : f.totalCents > f.budgetCents * 0.8 ? 'warn' : 'accent'} /></div>}
      {d.settings.place && <div className="mt-3 border-t border-navy-700 pt-3"><WeatherCard place={d.settings.place} compact /></div>}
    </Panel>
  );
}

/** Centro de control: agentes de las dos zonas, tareas, agenda, actividad y resumen de la casa. */
export function ControlCenter({ navigate }: { navigate: Nav }) {
  const { data: house } = useCoreData(() => core.house(), [], 5000);
  const { data: tasks } = useCoreData(() => core.board({ open: true }), [], 15_000);
  const { data: audit } = useCoreData(() => core.audit(80), [], 15_000);
  const homeOn = !!house?.zones?.find((z) => z.id === 'home')?.active;
  const recent = (audit ?? []).filter((a) => !isScreenRead(a.action, a.target));
  if (!house?.zones) return null;
  return (
    <div className="space-y-4">
      <Panel title="Agentes" icon={Network} actions={<Button tone="ghost" onClick={() => navigate('agentes')}>Ver todos</Button>}>
        <HouseMap house={house} onSelect={() => navigate('agentes')} onActivate={() => navigate('hogar')} />
      </Panel>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title={`Tareas pendientes · ${tasks?.length ?? 0}`} icon={ListChecks} actions={<Button tone="ghost" onClick={() => navigate('tareas')}>Tareas</Button>}>
          {tasks?.length ? <ul className="space-y-2">{tasks.slice(0, 6).map((t) => (
            <li key={t.id} className="text-sm"><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{t.name}</span><Badge tone={STATE_TONE[t.state][1]}>{STATE_TONE[t.state][0]}</Badge></div>
              <div className="text-xs text-muted">{[DIVISION_LABEL[t.division], t.dueDate && day(t.dueDate)].filter(Boolean).join(' · ')}</div></li>
          ))}</ul> : <Empty>Nada pendiente.</Empty>}
        </Panel>
        {homeOn ? <><HomeSummary navigate={navigate} /><Upcoming navigate={navigate} /></> : (
          <Panel title="Resumen doméstico" icon={House}><p className="text-sm text-muted">Jarvis Home está sin activar. Al activarlo verás aquí el menú, la compra, las tareas y las cuentas de casa.</p><div className="mt-3"><Button tone="accent" onClick={() => navigate('hogar')}>Activar Jarvis Home</Button></div></Panel>
        )}
        <Panel title="Actividad reciente" icon={Radio} actions={<Button tone="ghost" onClick={() => navigate('historial')}>Historial</Button>} className={homeOn ? 'md:col-span-2 xl:col-span-3' : ''}>
          {recent.length ? <ul className={`gap-x-6 gap-y-1.5 text-sm ${homeOn ? 'grid grid-cols-1 sm:grid-cols-2' : 'space-y-1.5'}`}>{recent.slice(0, homeOn ? 10 : 7).map((a) => (
            <li key={a.seq} className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate"><span className="text-muted">{a.principal.id === 'owner' ? 'Tú' : a.principal.id}</span> · {actionLabel(a.action)}{a.target && !/^tarea:/.test(a.target) && ` · ${a.target}`}</span><span className="shrink-0 text-xs text-dim">{timeAgo(a.ts)}</span></li>
          ))}</ul> : <Empty>Sin actividad todavía.</Empty>}
        </Panel>
      </div>
    </div>
  );
}

function Upcoming({ navigate }: { navigate: Nav }) {
  const { data: d } = useCoreData(() => core.homeState(), [], 60_000);
  const events = d?.overview.events ?? [];
  return (
    <Panel title="Próximos eventos" icon={CalendarClock} actions={<Button tone="ghost" onClick={() => { openHomeTab('familia'); navigate('hogar'); }}>Agenda</Button>}>
      {events.length ? <ul className="space-y-2">{events.map((e) => <li key={e.id} className="flex items-baseline gap-3 text-sm"><span className="w-24 shrink-0 text-xs text-muted">{day(e.date)}{e.time && ` ${e.time}`}</span><span className="min-w-0 truncate">{e.title}</span></li>)}</ul> : <Empty>Nada en los próximos 14 días.</Empty>}
    </Panel>
  );
}
