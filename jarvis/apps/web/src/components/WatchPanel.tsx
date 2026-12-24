import { useState, type FormEvent } from 'react';
import { Radar } from 'lucide-react';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { inputCls } from '../sections/hogar/common';
import { Button, Dot, Empty, ErrorNote, Panel } from './ui';

/** Vigilancia de tus aplicaciones y webs: disponibilidad real y avisos. */
export function WatchPanel() {
  const { data, refresh } = useCoreData(() => core.watch(), [], 30_000);
  const [name, setName] = useState(''); const [url, setUrl] = useState('');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (!data) return null;
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); setErr(null); await refresh(); return true; } catch (e) { setErr((e as Error).message); return false; } finally { setBusy(false); } };
  const add = (e: FormEvent) => { e.preventDefault(); void run(() => core.watchAdd(name, /^https?:/.test(url) ? url : `https://${url}`)).then((ok) => { if (ok) { setName(''); setUrl(''); } }); };
  return (
    <Panel title="Mis aplicaciones" icon={Radar} className="lg:col-span-2" actions={<Button disabled={busy || !data.targets.length} onClick={() => void run(core.watchCheck)}>{busy ? 'Comprobando…' : 'Comprobar ahora'}</Button>}>
      {data.targets.length ? <ul className="divide-y divide-navy-700">{data.targets.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
          <Dot tone={!t.enabled || t.up === null ? 'muted' : t.up ? 'ok' : 'danger'} />
          <span className="min-w-0 flex-1"><span className="text-ink">{t.name}</span><span className="block truncate text-xs text-dim">{t.url}</span></span>
          <span className={`text-xs ${t.up === false ? 'text-danger' : 'text-muted'}`}>{!t.enabled ? 'En pausa' : t.up === null ? 'Sin comprobar' : t.up ? `Funciona · ${t.ms} ms` : `${t.detail}${t.downSince ? ` · desde ${timeAgo(t.downSince)}` : ''}`}{t.uptime !== null && ` · ${(t.uptime * 100).toFixed(t.uptime === 1 ? 0 : 1)} % en 7 días`}</span>
          <Button tone="ghost" onClick={() => void run(() => core.watchToggle(t.id, !t.enabled))}>{t.enabled ? 'Pausar' : 'Vigilar'}</Button>
          {!t.own && <Button tone="ghost" onClick={() => { if (window.confirm(`¿Dejar de vigilar «${t.name}»?`)) void run(() => core.watchDelete(t.id)); }}>Quitar</Button>}
        </li>))}</ul> : <Empty>Añade la dirección de tus webs y aplicaciones para saber si se caen.</Empty>}
      <form onSubmit={add} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr_auto_auto]">
        <input aria-label="Nombre" required placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        <input aria-label="Dirección" required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className={inputCls} />
        <select aria-label="Cada cuánto" className={inputCls} value={data.everyMin} onChange={(e) => void run(() => core.watchEvery(Number(e.target.value)))}>{[...new Set([0, 5, 15, 30, 60, data.everyMin])].map((m) => <option key={m} value={m}>{m ? `Cada ${m} min` : 'Solo a mano'}</option>)}</select>
        <Button type="submit" tone="accent" disabled={busy}>Vigilar</Button>
      </form>
      {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
      {data.errors.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-warn">{data.errors.length} errores de conexiones en 24 h</summary><ul className="mt-2 space-y-1 text-xs text-muted">{data.errors.slice(0, 15).map((e, i) => <li key={i}>{timeAgo(e.ts)} · {e.connector} · {e.operation}: {e.detail}</li>)}</ul></details>}
    </Panel>
  );
}
