import { useState, type FormEvent } from 'react';
import type { AiStatus } from '@jarvis/shared';
import { Brain, Building, Check, Circle, ExternalLink, KeyRound, Tags, Trash2, Users } from 'lucide-react';
import { core, formatUsd } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { inputCls } from '../sections/hogar/common';
import { GooglePaid, ProviderCard } from '../sections/AiSettings';
import { Badge, Button, Empty, ErrorNote, Panel } from './ui';

interface PfAgent { id: string; name: string; role: string; missing: string[]; installed: boolean; running: boolean; starting: boolean; busy: boolean; lastError: string | null }
interface Service { id: string; name: string | { es?: string }; description: string | { es?: string }; price: string | null }
interface Agency { name?: string; senderName?: string; senderRole?: string; email?: string; phone?: string; website?: string; services?: Service[] }
interface PfAi { on: boolean; model: string; perAgent: Record<string, string>; best: Record<string, string>; monthlyUsd: number; uses: string[]; spentUsd: number; byAgent: Record<string, number>; error: { at: string; from: string; text: string } | null }
interface Status {
  on: boolean; agents: PfAgent[]; keys: Record<string, string>; notices: { at: string; from: string; title: string; needsYou: boolean }[];
  agency: Agency | null; prices: Record<string, { min?: number; max?: number }> | null; units: Record<string, string>; citypulse: boolean; realSending: boolean; pdf: boolean;
  ai: PfAi;
}
const SERVICE_NAME: Record<string, string> = { web: 'Página web', reservas: 'Sistema de reservas', app: 'Aplicación', automatizacion: 'Automatización', asistente: 'Asistente con IA', digitalizacion: 'Digitalización' };
type Act = (name: string, body: Record<string, unknown>, ok: string) => Promise<boolean>;
const local = () => ['127.0.0.1', 'localhost'].includes(window.location.hostname);
const state = (a: PfAgent): [string, 'ok' | 'accent' | 'danger' | 'muted'] => !a.installed ? ['No incluido', 'danger'] : a.busy ? ['Trabajando', 'accent'] : a.starting ? ['Arrancando', 'accent'] : a.running ? ['Encendido', 'ok'] : a.lastError ? ['Falló', 'danger'] : ['En reposo', 'muted'];

/** Los 14 agentes de PF Digital y CityPulse: estado real de cada uno, su panel y los datos que solo puede poner el usuario. */
export function PfAgents({ navigate }: { navigate: (id: string) => void }) {
  const { data, error, refresh } = useCoreData(() => core.connectorAction('pf', 'status') as unknown as Promise<Status>, [], 5000);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Empty>Cargando…</Empty>;
  if (!data.on) return <Panel title="Agentes PF" icon={Users}><p className="mb-3 text-sm text-muted">Están apagados. Se encienden en Conectores → Agentes PF.</p><Button tone="accent" onClick={() => navigate('conectores')}>Ir a Conectores</Button></Panel>;

  const act: Act = async (name, body, ok) => {
    try {
      const r = await core.connectorAction('pf', name, body);
      const failed = (r.failed as string[] | undefined) ?? [];
      setNote(failed.length ? { ok: false, text: `No se ha podido en: ${failed.join(' · ')}` } : { ok: true, text: ok });
      await refresh();
      return !failed.length;
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); return false; }
  };
  const open = async (a: PfAgent) => {
    try { const r = await core.connectorAction('pf', 'open', { agent: a.id }); window.open(String(r.url), '_blank', 'noopener'); setNote({ ok: true, text: `El panel de ${a.name} se ha abierto en el navegador.` }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
  };
  const nameOf = (id: string) => data.agents.find((a) => a.id === id)?.name ?? id;
  const mine = data.keys.commerce;
  const steps: [string, boolean, string][] = [
    ['Tu clave de aprobación', !!mine, mine ? `Aprueba ${mine}` : 'Sin ella no se puede aprobar nada'],
    ['Clave del adulto responsable', !!data.keys['email-sender:adulto'], data.keys['email-sender:adulto'] ? `Aprueba ${data.keys['email-sender:adulto']}` : 'Solo hace falta para enviar correos'],
    ['Datos de tu agencia', !!data.agency, data.agency ? data.agency.name ?? '' : 'Para firmar los correos'],
    ['Tus precios', !!data.prices, data.prices ? `${Object.keys(data.prices).length} servicios` : 'Sin ellos, las propuestas van sin presupuesto'],
    ['CityPulse', data.citypulse, data.citypulse ? 'Conectado' : 'Para buscar negocios. Se activa en Conectores'],
    ['Envío real de correos', data.realSending, data.realSending ? 'Con Resend' : 'Ahora los envíos son simulados. Se activa en Conectores → Agentes PF'],
    ['IA para los agentes', data.ai.on, data.ai.on ? 'Encendida' : 'Opcional: sin ella trabajan con reglas y plantillas'],
    ['Informes en PDF', data.pdf, data.pdf ? 'Con tu navegador' : 'Instala Google Chrome para tenerlos'],
  ];
  return (
    <div className="space-y-4">
      {note && <p role="status" className={`text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
      <Panel title="Agentes PF" icon={Users}>
        <p className="mb-4 max-w-3xl text-sm text-muted">Pídeselo a JARVIS y él se lo encarga a quien toque: cada agente arranca solo cuando hace falta y descansa después. Lo que haya que aprobar lo apruebas tú en su panel, con tu clave.</p>
        {!local() && <p className="mb-3 text-sm text-warn">Los paneles solo se abren en el equipo donde está JARVIS.</p>}
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.agents.map((a) => {
            const [label, tone] = state(a);
            return (
              <li key={a.id} className="flex flex-col rounded-xl border border-navy-700 bg-navy-900/50 p-3">
                <div className="flex items-start justify-between gap-2"><h3 className="text-sm text-ink">{a.name}</h3><Badge tone={tone}>{label}</Badge></div>
                <p className="mt-1 flex-1 text-xs text-muted">{a.role}</p>
                {a.missing.length > 0 && <p className="mt-2 text-xs text-warn">Falta: {a.missing.join(', ')}</p>}
                {a.lastError && !a.running && <p className="mt-2 text-xs break-words text-danger">{a.lastError}</p>}
                {a.installed && <div className="mt-3 flex flex-wrap gap-2">
                  <Button onClick={() => void open(a)} disabled={!local()}><ExternalLink size={14} aria-hidden /> Abrir panel</Button>
                  {a.running && !a.busy && <Button tone="ghost" onClick={() => void act('stop', { agent: a.id }, `${a.name} está en reposo.`)}>Parar</Button>}
                </div>}
              </li>
            );
          })}
          <li className="flex flex-col rounded-xl border border-navy-700 bg-navy-900/50 p-3">
            <div className="flex items-start justify-between gap-2"><h3 className="text-sm text-ink">CityPulse</h3><Badge tone={data.citypulse ? 'ok' : 'warn'}>{data.citypulse ? 'Conectado' : 'Sin conectar'}</Badge></div>
            <p className="mt-1 flex-1 text-xs text-muted">Negocios, zonas y estadísticas por municipio. Funciona en Internet y lo consultan JARVIS y tus agentes.</p>
            <div className="mt-3"><Button onClick={() => navigate('conectores')}>{data.citypulse ? 'Ver su conexión' : 'Conectarlo'}</Button></div>
          </li>
        </ul>
      </Panel>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Puesta a punto" icon={Check}>
          <ul className="space-y-2">
            {steps.map(([title, done, detail]) => <li key={title} className="flex items-start gap-2 text-sm">{done ? <Check size={16} className="mt-0.5 shrink-0 text-ok" aria-label="Hecho" /> : <Circle size={16} className="mt-0.5 shrink-0 text-dim" aria-label="Pendiente" />}<span><span className="text-ink">{title}</span><span className="block text-xs text-muted">{detail}</span></span></li>)}
          </ul>
        </Panel>
        <Panel title="Últimos avisos" icon={Users} actions={data.notices.length > 0 && <Button tone="ghost" onClick={() => void act('clearNotices', {}, 'Avisos borrados.')}>Borrar</Button>}>
          {data.notices.length ? <ul className="space-y-2">{data.notices.map((n, i) => <li key={`${n.at}-${i}`} className="text-sm"><div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-words text-ink">{n.title}</span>{n.needsYou && <Badge tone="warn">Revísalo</Badge>}</div><div className="text-xs text-dim">{nameOf(n.from)} · {timeAgo(n.at)}</div></li>)}</ul> : <Empty>Cuando un agente termine algo, lo verás aquí.</Empty>}
        </Panel>
      </div>
      <AgentsAi key={`ia-${JSON.stringify([data.ai.on, data.ai.model, data.ai.perAgent, data.ai.monthlyUsd])}`} ai={data.ai} nameOf={nameOf} act={act} />
      <Keys act={act} mine={mine} adult={data.keys['email-sender:adulto']} />
      <AgencyForm key={`agencia-${JSON.stringify(data.agency)}`} agency={data.agency} act={act} />
      <Prices key={`precios-${JSON.stringify(data.prices)}`} prices={data.prices} units={data.units} act={act} />
    </div>
  );
}

/** Orden en que se propone un modelo al encenderla: buen texto a precio medio primero; el gratuito de Google, el último. */
const PREFER = ['claude-sonnet-5-5', 'gpt-6.1-terra', 'claude-opus-5-5', 'claude-haiku-5-5', 'local'];
/** Claves de los modelos (las mismas que usa JARVIS), qué modelo usa cada agente y su tope de gasto. */
function AgentsAi({ ai, nameOf, act }: { ai: PfAi; nameOf: (id: string) => string; act: Act }) {
  const { data: s, refresh } = useCoreData(() => core.aiStatus(), []);
  const [on, setOn] = useState(ai.on);
  const [chosen, setChosen] = useState(ai.model);
  const [per, setPer] = useState(ai.perAgent);
  const [limit, setLimit] = useState(String(ai.monthlyUsd));
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (!s) return <Panel title="IA de los agentes" icon={Brain}><p className="text-sm text-muted">Cargando…</p></Panel>;
  const ready = new Set<string>(s.providers.filter((p) => p.configured).map((p) => p.id));
  const usable = s.models.filter((m) => ready.has(m.provider));
  const model = chosen || [...PREFER, ...usable.map((m) => m.id)].find((id) => usable.some((m) => m.id === id)) || '';
  const price = (m: AiStatus['models'][number]) => (m.provider === 'ollama' ? 'en tu equipo' : m.price.output === 0 ? 'gratis' : `${m.price.input} $ / ${m.price.output} $ por millón de tokens`);
  const options = s.models.map((m) => <option key={m.id} value={m.id} disabled={!ready.has(m.provider)}>{m.label} · {ready.has(m.provider) ? price(m) : 'falta la clave'}</option>);
  const google = [model, ...Object.values(per)].some((id) => s.models.find((m) => m.id === id)?.provider === 'google') && !s.settings.googlePaid;
  const label = (id: string) => s.models.find((m) => m.id === id)?.label ?? id;
  const waiting = ai.uses.filter((id) => per[id] && !usable.some((m) => m.id === per[id]));
  const best = ai.uses.filter((id) => s.models.some((m) => m.id === ai.best[id]));
  const cap = Number(limit.trim().replace(',', '.'));
  const badCap = !limit.trim() || !Number.isFinite(cap) || cap < 0;
  return (
    <Panel title="IA de los agentes" icon={Brain}>
      <p className="mb-4 max-w-3xl text-sm text-muted">Cada agente puede usar un modelo distinto. Solo necesitas una clave por empresa (Anthropic, OpenAI y Google), no una por agente. Son las mismas claves de Configuración → Cerebro IA. Una suscripción de Claude, ChatGPT o Gemini no vale; hace falta una clave de API, que se paga por uso.</p>
      <h3 className="mb-2 text-xs tracking-wider text-dim uppercase">1. Las claves</h3>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {s.providers.filter((p) => p.id !== 'ollama').map((p) => <ProviderCard key={p.id} p={p} onChange={(m) => { setNote(m); void refresh(); }} />)}
      </div>
      <div className="mt-3"><GooglePaid s={s} onChange={(m) => { setNote(m); void refresh(); }} /></div>
      {note && <p role="status" className={`mt-2 text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
      <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void act('saveAi', { on, model, perAgent: per, monthlyUsd: cap }, on ? 'IA de los agentes encendida.' : 'IA de los agentes apagada: usan reglas y plantillas.'); }}>
        <h3 className="text-xs tracking-wider text-dim uppercase">2. Los agentes</h3>
        <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={on} disabled={!usable.length && !on} onChange={(e) => setOn(e.target.checked)} />
          <span>Dejar que los agentes usen IA<span className="block text-xs text-muted">{usable.length ? 'Para redactar y planificar mejor. Apagada, trabajan con reglas y plantillas, sin gastar.' : 'Primero pon una clave arriba, o una IA local en Configuración.'}</span></span></label>
        {on && <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <label className="block text-xs text-muted">Modelo general<select className={`mt-1 ${inputCls}`} value={model} onChange={(e) => setChosen(e.target.value)}>{options}</select></label>
            <label className="block text-xs text-muted">Tope al mes entre todos ($)<input inputMode="decimal" className={`mt-1 ${inputCls}`} value={limit} onChange={(e) => setLimit(e.target.value)} aria-invalid={badCap} /></label>
          </div>
          <p className="text-xs text-dim">Este tope va dentro del límite mensual de JARVIS ({formatUsd(s.settings.monthlyLimitUsd)}). Al llegar a él, los agentes siguen con plantillas.</p>
          {google && <p className="text-xs text-warn">Gemini gratis: Google puede usar lo que reciba, incluidos los datos de tus clientes, para mejorar sus productos.</p>}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs tracking-wider text-dim uppercase">3. Un modelo para cada agente</h3>
              <Button type="button" onClick={() => setPer({ ...per, ...Object.fromEntries(best.map((id) => [id, ai.best[id]!])) })}>Usar el reparto recomendado</Button></div>
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ai.uses.map((id) => <li key={id}><label className="block text-xs text-muted">{nameOf(id)}{(ai.byAgent[id] ?? 0) > 0 && <span className="text-dim"> · {formatUsd(ai.byAgent[id]!)} este mes</span>}
                <select className={`mt-1 ${inputCls}`} value={id in per ? per[id] || 'off' : ''} onChange={(e) => { const next = { ...per }; if (e.target.value === '') delete next[id]; else next[id] = e.target.value === 'off' ? '' : e.target.value; setPer(next); }}>
                  <option value="">El general</option><option value="off">Sin IA (plantillas)</option>{options}
                </select></label></li>)}
            </ul>
            <p className="mt-2 text-xs text-dim">Los agentes que no salen aquí no usan IA: trabajan con cálculos y plantillas.</p>
            {waiting.length > 0 && <p className="mt-2 text-xs text-warn">Falta la clave de {[...new Set(waiting.map((id) => label(per[id]!)))].join(', ')}. Hasta que la pongas, {waiting.map(nameOf).join(', ')} {waiting.length > 1 ? 'seguirán' : 'seguirá'} con plantillas.</p>}
          </div>
        </>}
        {ai.on && <p className="text-xs text-muted">Gastado este mes por los agentes: <span className="font-mono text-ink">{formatUsd(ai.spentUsd)}</span></p>}
        {ai.on && ai.error && <p role="alert" className="text-xs text-danger">{nameOf(ai.error.from)} no pudo usar la IA {timeAgo(ai.error.at)} y siguió con su plantilla: {ai.error.text}</p>}
        <Button type="submit" tone="accent" disabled={on && (!model || badCap)}>Guardar</Button>
      </form>
    </Panel>
  );
}

function Keys({ act, mine, adult }: { act: Act; mine?: string; adult?: string }) {
  return (
    <Panel title="Claves de aprobación" icon={KeyRound}>
      <p className="mb-4 max-w-3xl text-sm text-muted">Cada persona escribe la suya. JARVIS no las guarda ni las ve la IA: si la olvidas, pon otra aquí. Mínimo 10 caracteres.</p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <KeyForm title={mine ? 'Cambiar tu clave' : 'Tu clave'} role="usuario" act={act} />
        <KeyForm title={adult ? 'Cambiar la del adulto responsable' : 'Clave del adulto responsable'} role="adulto" act={act} />
      </div>
    </Panel>
  );
}

function KeyForm({ title, role, act }: { title: string; role: 'usuario' | 'adulto'; act: Act }) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const wrong = again !== '' && again !== key;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (await act('setKey', { name, key, role }, role === 'adulto' ? 'Clave del adulto guardada en PF EMAIL SENDER.' : 'Clave guardada en todos los agentes que la usan.')) { setName(''); setKey(''); setAgain(''); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="space-y-2">
      <h3 className="text-sm text-ink">{title}</h3>
      <label className="block text-xs text-muted">Nombre<input className={`mt-1 ${inputCls}`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
      <label className="block text-xs text-muted">Clave<input type="password" className={`mt-1 ${inputCls}`} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" /></label>
      <label className="block text-xs text-muted">Repítela<input type="password" className={`mt-1 ${inputCls}`} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" aria-invalid={wrong} /></label>
      {wrong && <p className="text-xs text-danger">No coinciden.</p>}
      <Button type="submit" tone="accent" disabled={busy || name.trim().length < 2 || key.length < 10 || key !== again}>{busy ? 'Guardando…' : 'Guardar clave'}</Button>
    </form>
  );
}

const es = (v: string | { es?: string } | undefined) => (typeof v === 'string' ? v : v?.es ?? '');
function AgencyForm({ agency, act }: { agency: Agency | null; act: Act }) {
  const [v, setV] = useState({ name: agency?.name ?? 'PF Digital', senderName: agency?.senderName ?? '', senderRole: agency?.senderRole ?? '', email: agency?.email ?? '', phone: agency?.phone ?? '', website: agency?.website ?? '' });
  const [services, setServices] = useState(() => (agency?.services?.length ? agency.services.map((s) => ({ id: s.id, name: es(s.name), description: es(s.description), price: s.price ?? '' })) : [{ id: '', name: '', description: '', price: '' }]));
  const field = (k: keyof typeof v, label: string, placeholder = '') => <label className="block text-xs text-muted">{label}<input className={`mt-1 ${inputCls}`} value={v[k]} placeholder={placeholder} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>;
  const set = (i: number, patch: Partial<(typeof services)[number]>) => setServices(services.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  return (
    <Panel title="Tu agencia" icon={Building}>
      <p className="mb-4 max-w-3xl text-sm text-muted">PF EMAIL WRITER firma los correos con estos datos y solo ofrece los servicios que pongas aquí.</p>
      <form onSubmit={(e) => { e.preventDefault(); void act('saveAgency', { ...v, services }, 'Datos de la agencia guardados.'); }} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {field('name', 'Nombre')}{field('senderName', 'Quién firma')}{field('senderRole', 'Cargo (opcional)')}
          {field('email', 'Correo de contacto')}{field('phone', 'Teléfono (opcional)')}{field('website', 'Web (opcional)', 'https://…')}
        </div>
        {services.map((s, i) => (
          <fieldset key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-navy-700 p-3 sm:grid-cols-[1fr_2fr_10rem_auto] sm:items-end">
            <legend className="px-1 text-xs text-muted">Servicio {i + 1}</legend>
            <label className="block text-xs text-muted">Nombre<input className={`mt-1 ${inputCls}`} value={s.name} onChange={(e) => set(i, { name: e.target.value })} /></label>
            <label className="block text-xs text-muted">Qué haces, en una o dos frases<input className={`mt-1 ${inputCls}`} value={s.description} onChange={(e) => set(i, { description: e.target.value })} /></label>
            <label className="block text-xs text-muted">Precio (opcional)<input className={`mt-1 ${inputCls}`} value={s.price} placeholder="desde 300 €" onChange={(e) => set(i, { price: e.target.value })} /></label>
            {services.length > 1 && <button type="button" aria-label={`Quitar servicio ${i + 1}`} className="rounded-lg p-2 text-dim hover:text-danger" onClick={() => setServices(services.filter((_, n) => n !== i))}><Trash2 size={14} aria-hidden /></button>}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2"><Button type="submit" tone="accent">Guardar agencia</Button><Button onClick={() => setServices([...services, { id: '', name: '', description: '', price: '' }])}>Añadir servicio</Button></div>
      </form>
    </Panel>
  );
}

function Prices({ prices, units, act }: { prices: Status['prices']; units: Record<string, string>; act: Act }) {
  const [v, setV] = useState<Record<string, { min: string; max: string }>>(() => Object.fromEntries(Object.keys(units).map((id) => [id, { min: String(prices?.[id]?.min ?? ''), max: String(prices?.[id]?.max ?? '') }])));
  const [err, setErr] = useState<string | null>(null);
  const num = (s: string) => Number(s.trim().replace(',', '.'));
  const save = (e: FormEvent) => {
    e.preventDefault();
    const services: Record<string, { min: number; max: number }> = {};
    for (const [id, p] of Object.entries(v)) {
      if (!p.min.trim() && !p.max.trim()) continue;
      const min = num(p.min || p.max);
      const max = num(p.max || p.min);
      if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) { setErr(`Revisa los precios de ${SERVICE_NAME[id] ?? id}.`); return; }
      services[id] = { min, max };
    }
    setErr(null);
    void act('savePrices', { services }, 'Precios guardados.');
  };
  return (
    <Panel title="Tus precios" icon={Tags}>
      <p className="mb-4 max-w-3xl text-sm text-muted">PF COMMERCE los usa en las propuestas, como una horquilla en euros. Deja en blanco lo que no quieras presupuestar.</p>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(units).map(([id, unit]) => (
            <fieldset key={id} className="rounded-xl border border-navy-700 p-3">
              <legend className="px-1 text-xs text-muted">{SERVICE_NAME[id] ?? id} (por {unit})</legend>
              <div className="flex items-center gap-2 text-xs text-muted">
                {(['min', 'max'] as const).map((k) => <label key={k} className="min-w-0 flex-1">{k === 'min' ? 'Desde' : 'Hasta'}<input inputMode="decimal" className={`mt-1 ${inputCls}`} value={v[id]?.[k] ?? ''} onChange={(e) => setV({ ...v, [id]: { ...v[id]!, [k]: e.target.value } })} /></label>)}
              </div>
            </fieldset>
          ))}
        </div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <Button type="submit" tone="accent">Guardar precios</Button>
      </form>
    </Panel>
  );
}
