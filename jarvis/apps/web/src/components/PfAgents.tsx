import { useState, type FormEvent } from 'react';
import { Building, Check, Circle, ExternalLink, KeyRound, Tags, Trash2, Users } from 'lucide-react';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { inputCls } from '../sections/hogar/common';
import { Badge, Button, Empty, ErrorNote, Panel } from './ui';

interface PfAgent { id: string; name: string; role: string; missing: string[]; installed: boolean; running: boolean; starting: boolean; busy: boolean; lastError: string | null }
interface Service { id: string; name: string | { es?: string }; description: string | { es?: string }; price: string | null }
interface Agency { name?: string; senderName?: string; senderRole?: string; email?: string; phone?: string; website?: string; services?: Service[] }
interface Status {
  on: boolean; agents: PfAgent[]; keys: Record<string, string>; notices: { at: string; from: string; title: string; needsYou: boolean }[];
  agency: Agency | null; prices: Record<string, { min?: number; max?: number }> | null; units: Record<string, string>; citypulse: boolean; realSending: boolean; pdf: boolean;
}
const SERVICE_NAME: Record<string, string> = { web: 'Página web', reservas: 'Sistema de reservas', app: 'Aplicación', automatizacion: 'Automatización', asistente: 'Asistente con IA', digitalizacion: 'Digitalización' };
type Act = (name: string, body: Record<string, unknown>, ok: string) => Promise<boolean>;
const local = () => ['127.0.0.1', 'localhost'].includes(window.location.hostname);
const state = (a: PfAgent): [string, 'ok' | 'accent' | 'danger' | 'muted'] => !a.installed ? ['No incluido', 'danger'] : a.busy ? ['Trabajando', 'accent'] : a.starting ? ['Arrancando', 'accent'] : a.running ? ['Encendido', 'ok'] : a.lastError ? ['Falló', 'danger'] : ['En reposo', 'muted'];

/** Los 14 agentes de PF Digital: estado real de cada uno, su panel y los datos que solo puede poner el usuario. */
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
      <Keys act={act} mine={mine} adult={data.keys['email-sender:adulto']} />
      <AgencyForm key={JSON.stringify(data.agency)} agency={data.agency} act={act} />
      <Prices key={JSON.stringify(data.prices)} prices={data.prices} units={data.units} act={act} />
    </div>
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
