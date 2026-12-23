import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { core } from '../lib/api';
import { Button } from './ui';

/** Pide el PIN de un adulto cuando el núcleo lo exige, esté donde esté la petición. No lo guarda. */
export function AdultPinHost() {
  const [ask, setAsk] = useState<{ message: string; done: (pin: string | null) => void } | null>(null);
  const [pin, setPin] = useState('');
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    core.askAdultPin = (message) => new Promise((ok) => {
      setPin('');
      setAsk((prev) => { prev?.done(null); return { message, done: ok }; });
    });
    return () => { core.askAdultPin = null; };
  }, []);
  useEffect(() => { if (ask) field.current?.focus(); }, [ask]);

  if (!ask) return null;
  const close = (value: string | null) => { ask.done(value); setAsk(null); setPin(''); };
  const submit = (e: FormEvent) => { e.preventDefault(); if (pin) close(pin); };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="pin-title" onKeyDown={(e) => { if (e.key === 'Escape') close(null); }}>
      <button type="button" aria-label="Cancelar" tabIndex={-1} className="absolute inset-0 bg-black/70" onClick={() => close(null)} />
      <form onSubmit={submit} className="panel relative w-full max-w-sm bg-navy-900! p-5">
        <h2 id="pin-title" className="flex items-center gap-2 font-display text-sm tracking-[0.12em] text-ink uppercase"><ShieldCheck size={17} className="text-accent" aria-hidden /> Autorización de un adulto</h2>
        <p className="mt-2 text-sm text-muted">{ask.message}</p>
        <label htmlFor="adult-pin" className="mt-4 block text-xs text-muted">PIN de adulto</label>
        <input ref={field} id="adult-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          className="mt-1 w-full rounded-lg border border-navy-600 bg-navy-950 px-3 py-2 text-center font-mono text-xl tracking-[0.5em] outline-none focus:border-accent" />
        <div className="mt-4 flex justify-end gap-2"><Button tone="ghost" onClick={() => close(null)}>Cancelar</Button><Button type="submit" tone="accent" disabled={pin.length < 4}>Autorizar</Button></div>
      </form>
    </div>
  );
}
