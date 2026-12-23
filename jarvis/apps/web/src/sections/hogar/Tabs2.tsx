import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarHeart, CloudSun, KeyRound, Lightbulb, Lock, Receipt, Settings2, ShieldCheck, SunMedium, Users, Wallet } from 'lucide-react';
import type { HomeEvent, HomeExpense, HomeMember, HomeSettings } from '@jarvis/shared';
import { Badge, Button, Empty, ErrorNote, Panel, Stat } from '../../components/ui';
import { IntegrationsPanel } from '../../components/Integrations';
import { core, formatEur } from '../../lib/api';
import { useCoreData } from '../../lib/connection';
import { CategoryBars, MonthColumns } from './Charts';
import { addDays, Adder, day, EVENT_KIND, Form, inputCls, Item, List, MEALS, monthName, shiftMonth, useHome, type FieldDef } from './common';
import { TaskItems } from './Tasks';

// ───────────────────────── Familia ─────────────────────────

const REMIND: [string, string][] = [['', 'Sin aviso'], ['0', 'A la hora'], ['30', '30 minutos antes'], ['60', '1 hora antes'], ['1440', '1 día antes'], ['10080', '1 semana antes']];

function eventArgs(v: Record<string, unknown>) {
  return { ...v, remindMinutes: v.remindMinutes === null || v.remindMinutes === undefined ? null : Number(v.remindMinutes) };
}
function EventForm({ e, close, kind }: { e?: HomeEvent; close: () => void; kind?: string }) {
  const { d, act } = useHome();
  const [people, setPeople] = useState<string[]>(e?.memberIds ?? []);
  const fields: FieldDef[] = [
    { key: 'title', label: 'Título', required: true, wide: true }, { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'time', label: 'Hora', type: 'time', nullable: true }, { key: 'kind', label: 'Tipo', type: 'select', options: EVENT_KIND },
    { key: 'place', label: 'Lugar', nullable: true }, { key: 'remindMinutes', label: 'Avisar', type: 'select', nullable: true, options: REMIND }, { key: 'private', label: 'Privado: los agentes solo ven «Ocupado»', type: 'check' },
  ];
  return (
    <>
      {d.members.length > 0 && <fieldset className="mb-3 flex flex-wrap gap-2"><legend className="mb-1 text-xs text-muted">Para quién</legend>{d.members.map((m) => <label key={m.id} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${people.includes(m.id) ? 'border-accent bg-accent/15 text-ink' : 'border-navy-600 text-muted'}`}><input type="checkbox" className="sr-only" checked={people.includes(m.id)} onChange={(x) => setPeople((p) => (x.target.checked ? [...p, m.id] : p.filter((y) => y !== m.id)))} />{m.name}</label>)}</fieldset>}
      <Form id={`ev-${e?.id ?? kind ?? 'new'}`} fields={fields} initial={e ? { ...e, remindMinutes: e.remindMinutes === null ? '' : String(e.remindMinutes) } : { date: d.today, kind: kind ?? 'event', remindMinutes: '' }} submit={e ? 'Guardar' : 'Añadir'} onCancel={close}
        onSubmit={async (v) => { const ok = await act('events.save', { ...(e ? { id: e.id } : {}), ...eventArgs(v), memberIds: people }, 'Guardado en la agenda.'); if (ok) close(); return ok; }} />
    </>
  );
}

export function Agenda({ title = 'Agenda familiar', kind, only }: { title?: string; kind?: string; only?: (e: HomeEvent) => boolean }) {
  const { d, act } = useHome();
  const [edit, setEdit] = useState<string | null>(null);
  const events = d.events.filter((e) => !only || only(e));
  return (
    <Panel title={title} icon={CalendarHeart}>
      <Adder label="Nuevo evento">{(close) => <EventForm close={close} kind={kind} />}</Adder>
      {events.length ? <List>{events.slice(0, 30).map((e) => (
        <Item key={`${e.id}${e.date}`} title={e.title} tags={<><Badge>{EVENT_KIND.find(([k]) => k === e.kind)![1]}</Badge>{e.private && <Badge tone="warn"><Lock size={10} aria-hidden />Privado</Badge>}</>}
          meta={[day(e.date), e.time, e.place, e.memberIds.map((x) => d.members.find((m) => m.id === x)?.name).filter(Boolean).join(', '), e.remindMinutes !== null && `aviso: ${REMIND.find(([k]) => k === String(e.remindMinutes))?.[1]?.toLowerCase() ?? `${e.remindMinutes} min antes`}`].filter(Boolean).join(' · ')}
          onEdit={e.id.startsWith('birthday') ? undefined : () => setEdit(edit === e.id ? null : e.id)} onDelete={e.id.startsWith('birthday') ? undefined : () => void act('events.delete', { id: e.id }, 'Evento borrado.', `¿Borrar «${e.title}»?`)}>
          {edit === e.id && <div className="mt-3"><EventForm e={e} close={() => setEdit(null)} /></div>}
        </Item>
      ))}</List> : <Empty>Nada en los próximos 90 días.</Empty>}
    </Panel>
  );
}

const memberFields: FieldDef[] = [
  { key: 'name', label: 'Nombre', required: true }, { key: 'role', label: 'Es', type: 'select', options: [['adult', 'Adulto'], ['minor', 'Menor']] }, { key: 'birthday', label: 'Cumpleaños (día/mes)', type: 'month-day', nullable: true, placeholder: '24/06' },
  { key: 'allergies', label: 'Alergias', type: 'list', placeholder: 'huevo, frutos secos' }, { key: 'dislikes', label: 'No le gusta', type: 'list' }, { key: 'preferences', label: 'Le gusta', type: 'list' },
  { key: 'shareDiet', label: 'Comparte alergias y gustos con los agentes', type: 'check' }, { key: 'shareBirthday', label: 'Comparte su cumpleaños', type: 'check' }, { key: 'shareAgenda', label: 'Comparte su agenda', type: 'check' },
];
export function FamilyTab() {
  const { d, act, navigate } = useHome();
  const [edit, setEdit] = useState<string | null>(null);
  const shares = (m: HomeMember) => [m.shareDiet && 'comida', m.shareBirthday && 'cumpleaños', m.shareAgenda && 'agenda'].filter(Boolean).join(', ');
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Agenda />
        <Panel title="Personas de la casa" icon={Users}>
          <p className="mb-3 text-xs text-muted">Cada persona decide qué ven los agentes. Lo que no comparte, no les llega. Las alergias se respetan siempre en el menú, aunque no se muestren.</p>
          <Adder label="Añadir persona">{(close) => <Form id="member" fields={memberFields} initial={{ role: 'adult' }} onCancel={close} onSubmit={async (v) => { const ok = await act('members.save', v, 'Persona añadida.'); if (ok) close(); return ok; }} />}</Adder>
          {d.members.length ? <List>{d.members.map((m) => (
            <Item key={m.id} title={m.name} tags={<Badge>{m.role === 'adult' ? 'Adulto' : 'Menor'}</Badge>} onEdit={() => setEdit(edit === m.id ? null : m.id)} onDelete={() => void act('members.delete', { id: m.id }, 'Ficha borrada.', `¿Borrar la ficha de ${m.name}? Hará falta el PIN de un adulto.`)}
              meta={[m.birthday && `cumple el ${m.birthday.split('-').reverse().join('/')}`, m.allergies.length > 0 && `alergias: ${m.allergies.join(', ')}`, `comparte: ${shares(m) || 'nada'}`].filter(Boolean).join(' · ')}>
              {edit === m.id && <div className="mt-3"><Form id={`member-${m.id}`} fields={memberFields} initial={{ ...m }} submit="Guardar (pide PIN)" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('members.save', { id: m.id, ...v }, 'Ficha guardada.'); if (ok) setEdit(null); return ok; }} /></div>}
            </Item>
          ))}</List> : <Empty>Añade a quienes viven en casa para tener en cuenta alergias, cumpleaños y agendas.</Empty>}
        </Panel>
      </div>
      <IntegrationsPanel only={['google-calendar', 'google-tasks']} onConfigure={() => navigate('conectores')} />
    </div>
  );
}

// ───────────────────────── Casa inteligente ─────────────────────────

interface Device { id: string; name: string; domain: string; state: string; unit: string | null; sensitive: boolean; attributes: Record<string, unknown> }
const DOMAIN: Record<string, string> = { light: 'Luces', climate: 'Clima', switch: 'Enchufes', fan: 'Ventiladores', media_player: 'Multimedia', input_boolean: 'Interruptores', sensor: 'Sensores', binary_sensor: 'Sensores', lock: 'Cerraduras', cover: 'Persianas y puertas', alarm_control_panel: 'Alarma', valve: 'Agua', siren: 'Sirenas', scene: 'Escenas', script: 'Rutinas' };
const STATE: Record<string, string> = { on: 'Encendido', off: 'Apagado', locked: 'Cerrada', unlocked: 'Abierta', open: 'Abierta', closed: 'Cerrada', unavailable: 'No responde', unknown: 'Desconocido', heat: 'Calentando', cool: 'Enfriando', armed_away: 'Armada', armed_home: 'Armada en casa', disarmed: 'Desarmada' };
const SENSITIVE_ACTIONS: Record<string, [string, string][]> = {
  lock: [['lock', 'Cerrar'], ['unlock', 'Abrir']], cover: [['open_cover', 'Abrir'], ['close_cover', 'Cerrar']], alarm_control_panel: [['alarm_arm_away', 'Armar'], ['alarm_disarm', 'Desarmar']], valve: [['open_valve', 'Abrir'], ['close_valve', 'Cerrar']], siren: [['turn_on', 'Activar'], ['turn_off', 'Parar']],
};

function DeviceRow({ v, act }: { v: Device; act: (tool: string, args: unknown, ok: string) => Promise<unknown> }) {
  const [temp, setTemp] = useState(String(v.attributes.temperature ?? 21));
  const dead = v.state === 'unavailable';
  const on = v.state !== 'off';
  const control = ['light', 'switch', 'fan', 'media_player', 'input_boolean', 'climate'].includes(v.domain);
  return (
    <Item title={v.name} tags={v.sensitive && <Badge tone="warn"><Lock size={10} aria-hidden />Pide PIN</Badge>} meta={`${STATE[v.state] ?? v.state}${v.unit ? ` ${v.unit}` : ''}${v.attributes.current_temperature !== undefined ? ` · ahora ${String(v.attributes.current_temperature)} °C` : ''}`}
      actions={!dead && <>
        {control && <Button tone={on ? 'accent' : 'default'} onClick={() => void act('smarthome.control', { entity: v.id, action: on ? 'turn_off' : 'turn_on' }, `${v.name}: orden enviada.`)}>{on ? 'Apagar' : 'Encender'}</Button>}
        {v.domain === 'climate' && <span className="flex items-center gap-1"><input aria-label={`Temperatura de ${v.name}`} type="number" min={5} max={30} step={0.5} value={temp} onChange={(e) => setTemp(e.target.value)} className="w-16 rounded-lg border border-navy-600 bg-navy-900 px-2 py-1.5 text-sm" /><Button onClick={() => void act('smarthome.control', { entity: v.id, action: 'set_temperature', temperature: Number(temp) }, `${v.name}: ${temp} °C.`)}>Fijar °C</Button></span>}
        {(v.domain === 'scene' || v.domain === 'script') && <Button onClick={() => void act('smarthome.routine', { id: v.id }, `${v.name}: lanzada.`)}>Lanzar</Button>}
        {SENSITIVE_ACTIONS[v.domain]?.map(([a, l]) => <Button key={a} onClick={() => void act('smarthome.sensitive', { entity: v.id, action: a }, `${v.name}: orden enviada.`)}>{l}</Button>)}
      </>} />
  );
}

export function SmartTab() {
  const { act, navigate } = useHome();
  const { data: ints } = useCoreData(() => core.integrations(), [], 30_000);
  const ready = ints?.find((i) => i.id === 'homeassistant')?.status === 'connected';
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { try { setDevices(await core.run<Device[]>('smarthome.devices')); setErr(null); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => {
    if (!ready) return;
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    return () => clearInterval(t);
  }, [ready, load]);
  const run = async (tool: string, args: unknown, ok: string) => { await act(tool, args, ok); await load(); };
  const groups = [...new Set((devices ?? []).map((v) => DOMAIN[v.domain] ?? 'Otros'))];
  return (
    <div className="space-y-4">
      {ready && (
        <Panel title="Dispositivos" icon={Lightbulb} actions={<Button tone="ghost" onClick={() => void load()}>Actualizar</Button>}>
          {err && <ErrorNote>{err}</ErrorNote>}
          {!devices ? !err && <Empty>Leyendo Home Assistant…</Empty> : devices.length ? (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{groups.map((g) => <section key={g}><h3 className="mb-2 text-xs text-muted">{g}</h3><List>{devices.filter((v) => (DOMAIN[v.domain] ?? 'Otros') === g).map((v) => <DeviceRow key={v.id} v={v} act={run} />)}</List></section>)}</div>
          ) : <Empty>Ningún dispositivo autorizado. Añádelos en Conectores → Home Assistant.</Empty>}
        </Panel>
      )}
      <IntegrationsPanel only={['homeassistant', 'apple-home']} onConfigure={() => navigate('conectores')} />
      <Panel title="Qué pide permiso" icon={ShieldCheck}>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted"><li>Consultar y manejar luces, clima y enchufes: solo los que autorices en el conector.</li><li>Cerraduras, puertas, persianas, alarma, agua y sirenas: siempre con el PIN de un adulto, lo pida quien lo pida.</li><li>Escenas y rutinas: con PIN, salvo las que marques como «Rutinas sin PIN».</li></ul>
      </Panel>
    </div>
  );
}

// ───────────────────────── Finanzas ─────────────────────────

export function FinanceTab() {
  const { d, act, month, setMonth } = useHome();
  const [edit, setEdit] = useState<string | null>(null);
  const f = d.finance;
  const fields: FieldDef[] = [
    { key: 'amount', label: 'Importe (€)', type: 'number', required: true }, { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'kind', label: 'Tipo', type: 'select', options: [['expense', 'Gasto'], ['invoice', 'Factura']] },
    { key: 'category', label: 'Categoría', placeholder: 'Se deduce si la dejas vacía' }, { key: 'merchant', label: 'Dónde o a quién', nullable: true }, { key: 'dueOn', label: 'Vence el', type: 'date', nullable: true }, { key: 'paid', label: 'Ya está pagado', type: 'check' }, { key: 'note', label: 'Nota', wide: true },
  ];
  const ex = (e: HomeExpense) => ({ ...e, amount: e.amountCents / 100 });
  const diff = f.totalCents - f.previousTotalCents;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button tone="ghost" onClick={() => setMonth(shiftMonth(month, -1))} title="Mes anterior">←</Button>
        <h2 className="min-w-40 text-center text-base text-ink first-letter:uppercase">{monthName(f.month)}</h2>
        <Button tone="ghost" disabled={month >= d.today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))} title="Mes siguiente">→</Button>
        <p className="ml-auto text-xs text-muted">JARVIS solo apunta: no paga ni mueve dinero.</p>
      </div>
      <Panel>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Gastado" value={formatEur(f.totalCents)} />
          <Stat label="Frente al mes anterior" value={f.previousTotalCents ? `${diff > 0 ? '+' : ''}${formatEur(diff)}` : '—'} sub={f.previousTotalCents ? `${formatEur(f.previousTotalCents)} en ${monthName(f.previousMonth)}` : 'Sin datos del mes anterior'} />
          <Stat label="Presupuesto" value={f.budgetCents === null ? 'Sin fijar' : formatEur(f.budgetCents)} sub={f.budgetCents === null ? undefined : f.totalCents > f.budgetCents ? `Superado en ${formatEur(f.totalCents - f.budgetCents)}` : `Quedan ${formatEur(f.budgetCents - f.totalCents)}`} />
          <Stat label="Facturas por pagar" value={f.unpaid.length} sub={f.unpaid.length ? formatEur(f.unpaid.reduce((a, e) => a + e.amountCents, 0)) : undefined} />
        </div>
      </Panel>
      {f.byMonth.some((m) => m.cents > 0) && <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2"><Panel><MonthColumns data={f.byMonth} current={f.month} budget={f.budgetCents} onPick={setMonth} /></Panel>{f.byCategory.length > 0 && <Panel><CategoryBars data={f.byCategory} /></Panel>}</div>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Gastos del mes" icon={Receipt}>
          <Adder label="Apuntar gasto o factura">{(close) => <Form id="exp" fields={fields} initial={{ date: d.today, kind: 'expense', paid: true }} submit="Apuntar" onCancel={close} onSubmit={(v) => act('expenses.save', v, 'Apuntado.')} />}</Adder>
          {d.expenses.length ? <List>{d.expenses.map((e) => <Item key={e.id} title={e.merchant ?? e.category} tags={<>{e.kind === 'invoice' && <Badge>Factura</Badge>}{!e.paid && <Badge tone="warn">Por pagar</Badge>}</>} meta={[formatEur(e.amountCents), day(e.date), e.category, e.dueOn && `vence ${day(e.dueOn)}`, e.note].filter(Boolean).join(' · ')}
            onEdit={() => setEdit(edit === e.id ? null : e.id)} onDelete={() => void act('expenses.delete', { id: e.id }, 'Gasto borrado.', '¿Borrar este gasto?')} actions={!e.paid && <Button onClick={() => void act('expenses.save', { id: e.id, paid: true }, 'Marcada como pagada (JARVIS no ha pagado nada).')}>Ya la pagué</Button>}>
            {edit === e.id && <div className="mt-3"><Form id={`exp-${e.id}`} fields={fields} initial={ex(e)} submit="Guardar" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('expenses.save', { id: e.id, ...v }); if (ok) setEdit(null); return ok; }} /></div>}
          </Item>)}</List> : <Empty>Sin gastos apuntados este mes.</Empty>}
        </Panel>
        <Panel title="Límites mensuales" icon={Wallet}>
          <Form id="bud" fields={[{ key: 'category', label: 'Categoría («total» para todo el mes)', required: true }, { key: 'amount', label: 'Límite (€)', type: 'number', required: true }]} submit="Fijar límite" onSubmit={(v) => act('budgets.set', v, 'Límite fijado.')} />
          <ul className="mt-3 space-y-1.5 text-sm">{Object.entries(d.budgets).map(([c, v]) => <li key={c} className="flex items-center justify-between gap-2"><span>{c}</span><span className="flex items-center gap-2">{formatEur(v)}<Button tone="ghost" onClick={() => void act('budgets.set', { category: c, amount: null }, 'Límite quitado.')}>Quitar</Button></span></li>)}</ul>
        </Panel>
      </div>
    </div>
  );
}

// ───────────────────────── Asistente personal ─────────────────────────

interface Weather { place: string; now: { temp: number; feelsLike: number; sky: string; windKmh: number }; today: { max: number; min: number; rainChance: number | null }; tomorrow: { sky: string; max: number; min: number; rainChance: number | null } }
export function WeatherCard({ place, compact }: { place: string; compact?: boolean }) {
  const { data: w, error } = useSlow(() => core.run<Weather>('weather.forecast', { place }), place);
  if (error) return <p className="text-sm text-muted">El tiempo no está disponible: {error}</p>;
  if (!w) return <p className="text-sm text-muted">Consultando el tiempo…</p>;
  const rain = (r: number | null) => (r === null ? '' : ` · lluvia ${r} %`);
  return (
    <div className="text-sm">
      <div className="flex items-baseline gap-3"><span className="text-3xl font-semibold text-ink">{w.now.temp}°</span><span className="text-muted first-letter:uppercase">{w.now.sky}</span></div>
      <p className="mt-1 text-xs text-muted">{w.place}{!compact && ` · sensación ${w.now.feelsLike}° · viento ${w.now.windKmh} km/h`}</p>
      <p className="mt-1 text-xs text-muted">Hoy {w.today.min}°–{w.today.max}°{rain(w.today.rainChance)}</p>
      <p className="text-xs text-muted">Mañana {w.tomorrow.min}°–{w.tomorrow.max}°, {w.tomorrow.sky}{rain(w.tomorrow.rainChance)}</p>
    </div>
  );
}
/** Datos externos que no hace falta pedir con cada evento: al entrar y cada media hora. */
function useSlow<T>(load: () => Promise<T>, key: string) {
  const [s, setS] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    const go = () => { load().then((data) => { if (alive) setS({ data, error: null }); }, (e: Error) => { if (alive) setS({ data: null, error: e.message }); }); };
    go();
    const t = setInterval(go, 1_800_000);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return s;
}

export function PersonalTab() {
  const { d, act } = useHome();
  const o = d.overview;
  const today = d.events.filter((e) => e.date === d.today);
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Tu día" icon={SunMedium}>
          <ul className="space-y-2 text-sm">
            <li><span className="text-muted">Agenda: </span>{today.length ? today.map((e) => `${e.time ? `${e.time} ` : ''}${e.title}`).join(' · ') : 'nada apuntado hoy'}</li>
            <li><span className="text-muted">Tareas: </span>{o.tasks.pending ? `${o.tasks.pending} ${o.tasks.pending === 1 ? 'pendiente' : 'pendientes'}${o.tasks.overdue ? `, ${o.tasks.overdue} con retraso` : ''}` : 'ninguna pendiente'}</li>
            <li><span className="text-muted">Menú de hoy: </span>{o.menuToday.length ? o.menuToday.map((m) => `${MEALS.find(([k]) => k === m.meal)![1].toLowerCase()}, ${m.title}`).join(' · ') : 'sin planificar'}</li>
            {o.pantry.expiring.length > 0 && <li><span className="text-muted">Caduca pronto: </span>{o.pantry.expiring.map((p) => p.name).join(', ')}</li>}
          </ul>
        </Panel>
        <Panel title="Tiempo" icon={CloudSun}>{d.settings.place ? <WeatherCard place={d.settings.place} /> : <Empty>Escribe tu localidad en Ajustes para ver el tiempo.</Empty>}</Panel>
        <TaskItems title="Mis pendientes" tasks={d.tasks} today={d.today} division="home" act={act} only={(t) => t.agentId === 'asistente_personal' || (!!t.dueDate && t.dueDate <= addDays(d.today, 1))} />
      </div>
      <Agenda title="Recordatorios y compromisos" kind="reminder" only={(e) => e.kind === 'reminder' || e.kind === 'commitment' || e.date <= addDays(d.today, 7)} />
    </div>
  );
}

// ───────────────────────── Ajustes ─────────────────────────

const pinInput = (id: string, label: string, v: string, set: (x: string) => void) => (
  <div><label htmlFor={id} className="mb-1 block text-xs text-muted">{label}</label><input id={id} type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={v} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} className={inputCls} /></div>
);
export function PinPanel({ pinSet, onDone }: { pinSet: boolean; onDone: () => void }) {
  const [f, setF] = useState({ current: '', pin: '', again: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (f.pin !== f.again) return setMsg({ ok: false, text: 'Los dos PIN no coinciden.' });
    try { await core.setHomePin(f.pin, pinSet ? f.current : undefined); setF({ current: '', pin: '', again: '' }); setMsg({ ok: true, text: 'PIN guardado.' }); onDone(); } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
  };
  return (
    <Panel title={pinSet ? 'Cambiar el PIN de adulto' : 'PIN de adulto'} icon={KeyRound}>
      <p className="mb-3 text-sm text-muted">Autoriza lo delicado: cerraduras, fichas de la familia y activar o desactivar el módulo. Solo se guarda su huella cifrada; si lo olvidas, no se puede recuperar.</p>
      <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {pinSet && pinInput('pin-current', 'PIN actual', f.current, (current) => setF((s) => ({ ...s, current })))}
        {pinInput('pin-new', 'PIN nuevo (4 a 8 cifras)', f.pin, (pin) => setF((s) => ({ ...s, pin })))}
        {pinInput('pin-again', 'Repítelo', f.again, (again) => setF((s) => ({ ...s, again })))}
        <div className="sm:col-span-3"><Button type="submit" tone="accent" disabled={f.pin.length < 4}>Guardar PIN</Button></div>
      </form>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
    </Panel>
  );
}

export function SettingsTab({ settings, pinSet, reload, navigate }: { settings: HomeSettings; pinSet: boolean; reload: () => void; navigate: (id: string) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const put = async (patch: Partial<HomeSettings>) => { try { await core.setHomeSettings(patch); setMsg({ ok: true, text: 'Guardado.' }); reload(); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Panel title="Ajustes del hogar" icon={Settings2}>
          <Form id="hset" key={`${settings.place}${settings.servings}`} submit="Guardar" initial={{ ...settings }} fields={[{ key: 'place', label: 'Localidad (para el tiempo)' }, { key: 'servings', label: 'Personas a la mesa', type: 'number', required: true }]} onSubmit={(v) => put({ place: (v.place as string | undefined) ?? '', servings: Number(v.servings) })} />
          <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={settings.allowFreeModels} onChange={(e) => void put({ allowFreeModels: e.target.checked })} /><span>Permitir los datos del hogar en Gemini gratuito<span className="block text-xs text-muted">Google puede usar lo que pasa por su versión gratuita para mejorar sus productos. Sin marcar, el hogar usa solo tu IA local o de pago.</span></span></label>
          {msg && <p role="status" className={`mt-3 text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
          <div className="mt-4 border-t border-navy-700 pt-3"><Button tone="danger" onClick={() => { if (window.confirm('¿Desactivar Jarvis Home? Los agentes domésticos dejan de trabajar y pierden sus permisos. Tus datos se conservan.')) void put({ active: false }); }}>Desactivar Jarvis Home</Button></div>
        </Panel>
        <PinPanel pinSet={pinSet} onDone={reload} />
      </div>
      <IntegrationsPanel onConfigure={() => navigate('conectores')} />
    </div>
  );
}
