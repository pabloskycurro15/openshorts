import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Activity, Fingerprint, Hand, LockKeyhole, ScrollText } from 'lucide-react';
import { SYSTEM_STATE_LABEL, type LockStatus } from '@jarvis/shared';
import { core } from '../lib/api';
import { ClapDetector, clapSettings, saveClap, type ClapSettings } from '../lib/clap';
import { useConnection, useCoreData } from '../lib/connection';
import { desktop } from '../lib/desktop';
import { timeAgo } from '../lib/labels';
import { passkeyError, passkeyProblem, registerPasskey } from '../lib/passkey';
import { guessDeviceName } from '../lib/platform';
import { inputCls } from '../sections/hogar/common';
import { openMic } from '../voice/local';
import { Badge, Button, Empty, ErrorNote, Panel } from './ui';

const METHOD = { pin: 'PIN o contraseña', passkey: 'Huella o cara', touchid: 'Touch ID' } as const;
const KIND: Record<string, string> = { palmada: 'Palmada', pin: 'PIN o contraseña', passkey: 'Huella o cara', touchid: 'Touch ID', clave: 'Configuración', bloqueo: 'Bloqueo' };

/** Bloqueo, sesiones, huella, palmada, registro de accesos y estados. */
export function LockPanels() {
  const { unlocked } = useConnection();
  const { data: st, error, refresh } = useCoreData(() => core.lockStatus(), [], 15_000);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!st) return null;
  return (
    <>
      <LockPanel st={st} refresh={refresh} unlocked={unlocked} />
      <ClapPanel on={st.enabled} />
      <Logs />
      <EmergencyPanel st={st} refresh={refresh} />
    </>
  );
}

function LockPanel({ st, refresh, unlocked }: { st: LockStatus; refresh: () => Promise<void>; unlocked: (s: string) => void }) {
  const [form, setForm] = useState<'set' | 'off' | null>(null);
  const [cur, setCur] = useState(''); const [a, setA] = useState(''); const [b, setB] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  useEffect(() => { void passkeyProblem().then(setWhy); void desktop()?.touchId?.(false).then((r) => setTouch(r.available)).catch(() => undefined); }, [st.enabled]);
  const run = async (fn: () => Promise<string>, bad = (e: unknown) => (e as Error).message) => { try { setNote({ ok: true, text: await fn() }); await refresh(); } catch (e) { setNote({ ok: false, text: bad(e) }); } };
  const done = () => { setForm(null); setCur(''); setA(''); setB(''); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (form === 'off') { await core.lockDisable(cur); core.setSession(null); done(); return 'Bloqueo quitado.'; }
      if (a !== b) throw new Error('Los dos no coinciden');
      const r = await core.lockSecret(a, st.enabled ? cur : undefined);
      done();
      if (r.session) unlocked(r.session);
      return st.enabled ? 'PIN cambiado.' : 'Bloqueo activado.';
    });
  };
  return (
    <Panel title="Bloqueo de JARVIS" icon={LockKeyhole} actions={<Badge tone={st.enabled ? 'ok' : 'muted'}>{st.enabled ? 'Activado' : 'Sin activar'}</Badge>}>
      <p className="text-sm text-muted">{st.enabled ? 'Para entrar hay que identificarse. Tus rutinas, avisos y Telegram siguen funcionando con la pantalla bloqueada.' : 'Crea un PIN de 6 cifras o más (o una contraseña) y JARVIS pedirá que te identifiques al abrirlo y tras un rato sin uso.'}</p>
      {form ? (
        <form onSubmit={submit} className="mt-3 max-w-sm space-y-2">
          {(st.enabled || form === 'off') && <label className="block text-xs text-muted">PIN o contraseña actual<input type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} className={`mt-1 ${inputCls}`} /></label>}
          {form === 'set' && <><label className="block text-xs text-muted">Nuevo PIN o contraseña<input type="password" autoComplete="new-password" required value={a} onChange={(e) => setA(e.target.value)} className={`mt-1 ${inputCls}`} /></label>
            <label className="block text-xs text-muted">Repítelo<input type="password" autoComplete="new-password" required value={b} onChange={(e) => setB(e.target.value)} className={`mt-1 ${inputCls}`} /></label></>}
          <div className="flex gap-2"><Button type="submit" tone={form === 'off' ? 'danger' : 'accent'}>{form === 'off' ? 'Quitar bloqueo' : 'Guardar'}</Button><Button tone="ghost" onClick={done}>Cancelar</Button></div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button tone={st.enabled ? 'default' : 'accent'} onClick={() => setForm('set')}>{st.enabled ? 'Cambiar PIN' : 'Crear PIN'}</Button>
          {st.enabled && <><Button onClick={() => void core.lockNow()}>Bloquear ahora</Button><Button tone="ghost" onClick={() => setForm('off')}>Quitar bloqueo</Button></>}
        </div>
      )}
      {st.enabled && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-xs text-muted">Bloquear sin actividad<select className={`mt-1 ${inputCls}`} value={st.settings.autoLockMin} onChange={(e) => void run(async () => { await core.lockSettings({ autoLockMin: Number(e.target.value) }); return 'Guardado.'; })}>
              {[...new Set([1, 5, 10, 30, 60, 0, st.settings.autoLockMin])].map((m) => <option key={m} value={m}>{m ? `A los ${m} min` : 'Nunca'}</option>)}</select></label>
            <label className="text-xs text-muted">Volver al reposo si nadie entra<select className={`mt-1 ${inputCls}`} value={st.settings.standbySec} onChange={(e) => void run(async () => { await core.lockSettings({ standbySec: Number(e.target.value) }); return 'Guardado.'; })}>
              {[...new Set([15, 30, 60, 120, st.settings.standbySec])].map((m) => <option key={m} value={m}>A los {m} s</option>)}</select></label>
          </div>
          <h3 className="mt-4 mb-2 flex items-center gap-1.5 text-sm text-ink"><Fingerprint size={15} className="text-accent" aria-hidden /> Huella o cara</h3>
          {touch ? <p className="text-sm text-ok">Touch ID de este Mac disponible: aparecerá en la pantalla de desbloqueo.</p> : why ? <p className="text-sm text-muted">{desktop() ? 'Este equipo no ofrece Touch ID. Usa tu PIN.' : why}</p>
            : <Button onClick={() => void run(async () => { await registerPasskey(guessDeviceName().name); return 'Dispositivo registrado. Ya puedes entrar con su huella o cara.'; }, passkeyError)}>Registrar este dispositivo</Button>}
          {st.passkeyList.length > 0 && <ul className="mt-2 divide-y divide-navy-700">{st.passkeyList.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span>{p.name}<span className="block text-xs text-dim">{p.rpId} · {p.lastUsedAt ? `usada ${timeAgo(p.lastUsedAt)}` : 'sin usar'}</span></span><Button tone="ghost" onClick={() => void run(async () => { await core.passkeyRemove(p.id); return 'Eliminada.'; })}>Quitar</Button></li>)}</ul>}
          <h3 className="mt-4 mb-1 text-sm text-ink">Sesiones abiertas</h3>
          <ul className="divide-y divide-navy-700">{st.sessions.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span>{s.device}{s.current && ' (esta)'}<span className="block text-xs text-dim">{METHOD[s.method]} · activa {timeAgo(s.lastSeenAt)}</span></span><Button tone="ghost" onClick={() => void run(async () => { await core.lockRevoke(s.id); return 'Sesión cerrada.'; })}>Cerrar</Button></li>)}</ul>
        </>
      )}
      {note && <p role="status" className={`mt-3 text-sm ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}
    </Panel>
  );
}

function ClapPanel({ on }: { on: boolean }) {
  const [s, setS] = useState<ClapSettings>(clapSettings);
  const [test, setTest] = useState<'off' | 'on' | 'heard'>('off');
  const [err, setErr] = useState<string | null>(null);
  const close = useRef<(() => void) | null>(null);
  const set = (p: Partial<ClapSettings>) => {
    const n = { ...s, ...p }; setS(n); saveClap(n); stop();
    if (p.enabled !== undefined) void core.voiceEvent(p.enabled ? 'clap_on' : 'clap_off').catch(() => undefined);
  };
  const stop = () => { close.current?.(); close.current = null; setTest('off'); };
  useEffect(() => () => close.current?.(), []);
  const start = async () => {
    setErr(null);
    try { const d = new ClapDetector(s, () => { setTest('heard'); setTimeout(() => setTest((t) => (t === 'heard' ? 'on' : t)), 1500); }); close.current = await openMic((c) => d.push(c), true); setTest('on'); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Panel title="Despertar con una palmada" icon={Hand} actions={<Badge tone={s.enabled && on ? 'ok' : 'muted'}>{s.enabled && on ? 'Activado' : 'Apagado'}</Badge>}>
      <p className="text-sm text-muted">Con JARVIS bloqueado, dar palmadas enciende la pantalla de desbloqueo. No abre nada por sí sola: después hay que identificarse. El sonido se analiza en este equipo y no se guarda.</p>
      {!on && <p className="mt-2 text-sm text-warn">Crea antes un PIN en «Bloqueo de JARVIS».</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={s.enabled} disabled={!on} onChange={(e) => set({ enabled: e.target.checked })} /> Usar el micrófono para la palmada en este dispositivo</label>
        <label className="text-xs text-muted">Palmadas<select className={`mt-1 ${inputCls}`} value={s.claps} onChange={(e) => set({ claps: Number(e.target.value) as 1 | 2 })}><option value={2}>Dos seguidas (menos errores)</option><option value={1}>Una</option></select></label>
        <label className="text-xs text-muted">Sensibilidad<select className={`mt-1 ${inputCls}`} value={s.sensitivity} onChange={(e) => set({ sensitivity: Number(e.target.value) })}>{['Muy baja', 'Baja', 'Normal', 'Alta', 'Muy alta'].map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {test === 'off' ? <Button onClick={() => void start()}>Probar</Button> : <Button tone="danger" onClick={stop}>Cerrar micrófono</Button>}
        {test !== 'off' && <span role="status" className={`text-sm ${test === 'heard' ? 'text-ok' : 'text-muted'}`}>{test === 'heard' ? '¡Palmada reconocida!' : `Escuchando: da ${s.claps === 1 ? 'una palmada' : 'dos palmadas'}.`}</span>}
      </div>
      {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
      <p className="mt-3 text-xs text-dim">En la app de Mac funciona aunque la ventana esté cerrada, si JARVIS sigue en la barra de menús. En un navegador hace falta tener la pestaña abierta, y en iPhone, la app en pantalla: el sistema corta el micrófono al salir.</p>
    </Panel>
  );
}

function Logs() {
  const { data: access } = useCoreData(() => core.accessLog(), [], 30_000);
  const { data: state } = useCoreData(() => core.systemState(), [], 30_000);
  const time = (t: string) => new Date(t).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <>
      <Panel title="Registro de accesos" icon={ScrollText}>
        {access?.length ? <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">{access.map((a) => <li key={a.id} className="flex items-baseline gap-2"><span className="w-24 shrink-0 font-mono text-xs text-dim">{time(a.ts)}</span><span className={a.outcome === 'fail' ? 'text-danger' : a.outcome === 'ok' ? 'text-ok' : 'text-muted'}>{KIND[a.kind] ?? a.kind}</span><span className="min-w-0 flex-1 truncate text-muted">{a.detail}</span></li>)}</ul> : <Empty>Todavía no hay accesos apuntados.</Empty>}
      </Panel>
      <Panel title="Estados de JARVIS" icon={Activity} actions={state && <Badge tone="accent">{SYSTEM_STATE_LABEL[state.state]}</Badge>}>
        {state?.log.length ? <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">{state.log.slice(0, 60).map((l) => <li key={l.id} className="flex items-baseline gap-2"><span className="w-24 shrink-0 font-mono text-xs text-dim">{time(l.ts)}</span><span className="text-muted">{SYSTEM_STATE_LABEL[l.from]} → <span className="text-ink">{SYSTEM_STATE_LABEL[l.to]}</span></span></li>)}</ul> : <Empty>Sin cambios de estado todavía.</Empty>}
        <div className="mt-3"><Button onClick={() => void core.setMaintenance(state?.state !== 'MAINTENANCE')}>{state?.state === 'MAINTENANCE' ? 'Salir de mantenimiento' : 'Entrar en mantenimiento'}</Button></div>
        <p className="mt-1.5 text-xs text-dim">En mantenimiento se pausa lo que JARVIS hace por su cuenta. Lo que le pidas tú sigue funcionando.</p>
      </Panel>
    </>
  );
}

function EmergencyPanel({ st, refresh }: { st: LockStatus; refresh: () => Promise<void> }) {
  const { data: conns } = useCoreData(() => core.connectors(), [], 60_000);
  const on = conns?.filter((c) => c.enabled) ?? [];
  if (!on.length) return null;
  const cur = st.settings.emergencyConnectors;
  return (
    <Panel title="Qué apaga la emergencia" icon={LockKeyhole}>
      <p className="text-sm text-muted">La parada de emergencia cancela las tareas, detiene las automatizaciones, cierra las sesiones y bloquea. Elige qué conexiones quieres que apague también:</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{on.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={cur.includes(c.id)} onChange={(e) => void core.lockSettings({ emergencyConnectors: e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id) }).then(refresh)} />{c.name}</label>)}</div>
    </Panel>
  );
}
