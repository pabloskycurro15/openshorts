import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus } from 'lucide-react';
import type { VisionResult } from '@jarvis/shared';
import { core, formatUsd } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { Button, ErrorNote } from './ui';

/** Reduce la foto en el propio equipo antes de mandarla: menos coste y sin datos de cámara (EXIF). */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

/** Enseñar una imagen al agente Visión. La imagen se analiza y se olvida. */
export function ImageAsk({ onUse }: { onUse: (text: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [r, setR] = useState<VisionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: agents } = useCoreData(() => core.agents(), [], 120_000);
  const close = () => { setImg(null); setR(null); setErr(null); setQ(''); };
  useEffect(() => {
    if (!img) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [img]);
  const ask = async () => { setBusy(true); setErr(null); try { setR(await core.vision(img!.split(',')[1]!, 'image/jpeg', q)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const agent = r?.suggestedAgent && agents?.find((a) => a.id === r.suggestedAgent);
  return (
    <>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Elegir imagen" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void shrink(f).then(setImg).catch(() => { setErr('No he podido abrir esa imagen'); setImg(''); }); }} />
      <button type="button" onClick={() => file.current?.click()} aria-label="Enseñar una imagen" title="Enseñar una imagen" className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-navy-600 bg-navy-900 text-accent hover:border-accent"><ImagePlus size={18} aria-hidden /></button>
      {img !== null && createPortal(
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Analizar imagen">
          <button type="button" aria-label="Cerrar" tabIndex={-1} className="absolute inset-0 bg-black/70" onClick={close} />
          <div className="panel relative max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto bg-navy-900! p-5">
            {img && <img src={img} alt="Imagen elegida" className="mx-auto max-h-60 rounded-lg" />}
            {r ? <><p className="text-sm whitespace-pre-line text-ink">{r.text}</p><p className="text-xs text-dim">{r.model} · {formatUsd(r.costUsd)}</p>
              <div className="flex flex-wrap gap-2"><Button tone="accent" onClick={() => { onUse(`${agent ? `Pásaselo al agente ${agent.name}. ` : ''}Esto es lo que se ve en una imagen que te he enseñado:\n${r.text}`); close(); }}>{agent ? `Encargárselo a ${agent.name}` : 'Seguir en el chat'}</Button><Button tone="ghost" onClick={close}>Cerrar</Button></div></>
              : img && <><label className="block text-xs text-muted">¿Qué quieres saber?<input autoFocus value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} placeholder="Ej.: ¿Qué error sale aquí?" className="mt-1 w-full rounded-lg border border-navy-600 bg-navy-950 px-3 py-2 text-sm text-ink outline-none focus:border-accent" /></label>
                <p className="text-xs text-dim">La imagen se envía a tu proveedor de IA de pago y no se guarda en JARVIS. No enseñes contraseñas ni documentos personales.</p>
                <div className="flex gap-2"><Button tone="accent" disabled={busy} onClick={() => void ask()}>{busy ? 'Mirando…' : 'Analizar'}</Button><Button tone="ghost" onClick={close}>Cancelar</Button></div></>}
            {err && <ErrorNote>{err}</ErrorNote>}
          </div>
        </div>, document.body,
      )}
    </>
  );
}
