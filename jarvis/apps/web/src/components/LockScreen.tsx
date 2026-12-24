import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Fingerprint, LockKeyhole, Mic, MicOff, Siren } from 'lucide-react';
import type { LockPublic } from '@jarvis/shared';
import { core } from '../lib/api';
import { ClapDetector, clapSettings } from '../lib/clap';
import { useConnection } from '../lib/connection';
import { desktop } from '../lib/desktop';
import { loginPasskey, passkeyError, passkeyProblem } from '../lib/passkey';
import { ACCENTS, useSettings } from '../lib/settings';
import { openMic } from '../voice/local';
import { AICore } from './AICore';
import { Button, ErrorNote } from './ui';

/**
 * Pantalla de bloqueo. En reposo, una palmada (si está activada), un toque o una tecla la despiertan;
 * para entrar siempre hay que identificarse con huella, cara, PIN o contraseña.
 */
export function LockScreen() {
  const { unlocked } = useConnection();
  const { appearance } = useSettings();
  const [st, setSt] = useState<LockPublic | null>(null);
  const [secret, setSecret] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState<'touchid' | 'passkey' | null>(null);
  const [heard, setHeard] = useState(false);
  const [mic, setMic] = useState<'off' | 'on' | 'error'>('off');
  const [stopped, setStopped] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const typed = useRef(0);
  const clap = clapSettings();

  const load = useCallback(() => core.lockPublic().then((s) => { setSt(s); if (!s.enabled) unlocked(''); return s; }).catch(() => null), [unlocked]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 3000); return () => clearInterval(t); }, [load]);
  const asleep = st?.state === 'SLEEPING';
  const wake = useCallback((how: 'sound' | 'open') => { void core.lockWake(how).then(load); }, [load]);

  // ¿Qué huella hay de verdad? Touch ID en la app de Mac; si no, la del navegador si está registrada.
  const passkeys = !!st?.passkeys;
  useEffect(() => {
    let live = true;
    void (async () => {
      if ((await desktop()?.touchId?.(false).catch(() => null))?.available) { if (live) setBio('touchid'); return; }
      if (passkeys && !(await passkeyProblem()) && live) setBio('passkey');
    })();
    return () => { live = false; };
  }, [passkeys]);

  useEffect(() => { if (!asleep) { field.current?.focus(); return; } setSecret(''); setErr(null); }, [asleep]);
  useEffect(() => {
    if (!asleep) return;
    const on = () => wake('open');
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [asleep, wake]);

  // Palmada: el micrófono solo se abre con esta pantalla a la vista y se cierra al entrar.
  const { enabled, sensitivity, claps } = clap;
  useEffect(() => {
    if (!enabled) return;
    let close: (() => void) | null = null; let gone = false;
    const d = new ClapDetector({ sensitivity, claps }, () => {
      setHeard(true); setTimeout(() => setHeard(false), 1400);
      wake('sound');
      void desktop()?.show?.();
    });
    openMic((c) => d.push(c), true).then((c) => { if (gone) c(); else { close = c; setMic('on'); } }).catch(() => setMic('error'));
    return () => { gone = true; close?.(); setMic('off'); };
  }, [enabled, sensitivity, claps, wake]);

  const enter = async (fn: () => Promise<string>, say: (e: unknown) => string) => {
    setBusy(true); setErr(null);
    try { unlocked(await fn()); } catch (e) { setErr(say(e)); setSecret(''); void load(); field.current?.focus(); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (secret) void enter(async () => (await core.lockUnlock(secret)).session, (x) => (x as Error).message); };
  const useBio = () => void enter(async () => {
    if (bio === 'passkey') return loginPasskey();
    const r = await desktop()!.touchId!(true);
    if (!r.session) throw new Error(r.error ?? 'Touch ID no está disponible ahora');
    return r.session;
  }, passkeyError);
  // Escribir también cuenta: que no vuelva al reposo a media contraseña.
  const onType = (v: string) => { setSecret(v); if (Date.now() - typed.current > 5000) { typed.current = Date.now(); void core.lockWake('open').catch(() => undefined); } };

  const wait = st?.retryInSec ?? 0;
  const core3d = <AICore state={busy ? 'authenticating' : asleep && !heard ? 'sleeping' : heard ? 'listening' : 'locked'} accent={ACCENTS[appearance.accent].hex} motion={appearance.motion} labels={false} className="h-full w-full" />;
  return (
    <div className={`relative flex min-h-full items-center justify-center p-4 ${heard ? 'clap-wake' : ''}`}>
      {asleep ? (
        <button type="button" onClick={() => wake('open')} className="flex flex-col items-center gap-3 text-center" aria-label="Despertar JARVIS">
          <span className="block aspect-square w-64 sm:w-80">{core3d}</span>
          <span className="font-display text-2xl font-bold tracking-[0.35em] glow-text">JARVIS</span>
          <span className="text-sm text-muted">En reposo. {mic === 'on' ? `Da ${claps === 1 ? 'una palmada' : 'dos palmadas'} o toca la pantalla.` : 'Toca la pantalla o pulsa una tecla.'}</span>
        </button>
      ) : (
        <div className="panel w-full max-w-sm p-6">
          <div className="mx-auto aspect-square w-44">{core3d}</div>
          <h1 className="mt-2 text-center font-display text-2xl font-bold tracking-[0.35em] glow-text">JARVIS</h1>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted"><LockKeyhole size={14} aria-hidden /> Identifícate para entrar</p>
          {bio && <div className="mt-5"><button type="button" onClick={useBio} disabled={busy || wait > 0} className="flex w-full items-center justify-center gap-2 rounded-xl border border-accent bg-accent/15 py-3 text-ink hover:bg-accent/25 disabled:opacity-40"><Fingerprint size={22} className="text-accent" aria-hidden /> {bio === 'touchid' ? 'Entrar con Touch ID' : 'Entrar con huella o cara'}</button></div>}
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label htmlFor="lock-secret" className="block text-xs text-muted">PIN o contraseña</label>
            <input ref={field} id="lock-secret" type="password" autoComplete="current-password" value={secret} onChange={(e) => onType(e.target.value)} disabled={wait > 0}
              className="w-full rounded-lg border border-navy-600 bg-navy-950 px-3 py-2.5 text-center font-mono text-xl tracking-[0.4em] text-ink outline-none focus:border-accent disabled:opacity-40" />
            {wait > 0 ? <ErrorNote>Demasiados intentos. Podrás probar otra vez en {wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.</ErrorNote> : err && <ErrorNote>{err}</ErrorNote>}
            <div className="grid"><Button type="submit" tone="accent" disabled={busy || !secret || wait > 0}>{busy ? 'Comprobando…' : 'Entrar'}</Button></div>
          </form>
          <div className="mt-5 flex items-center justify-between gap-2 border-t border-navy-700 pt-3 text-xs text-dim">
            <span className="flex items-center gap-1.5">{mic === 'on' ? <><Mic size={13} className="text-accent" aria-hidden /> Micrófono abierto solo para la palmada. No graba.</> : enabled ? <><MicOff size={13} aria-hidden /> Sin micrófono: la palmada no funciona.</> : <><MicOff size={13} aria-hidden /> Micrófono apagado</>}</span>
            {stopped ? <span role="status" className="text-danger">Todo parado</span> : confirmStop
              ? <button type="button" className="font-semibold text-danger" onClick={() => void core.lockEmergency().then(() => { setStopped(true); setConfirmStop(false); }).catch((e: Error) => setErr(e.message))}>¿Parar todo? Sí</button>
              : <button type="button" className="flex shrink-0 items-center gap-1 text-danger hover:underline" onClick={() => setConfirmStop(true)}><Siren size={13} aria-hidden /> Emergencia</button>}
          </div>
        </div>
      )}
    </div>
  );
}
