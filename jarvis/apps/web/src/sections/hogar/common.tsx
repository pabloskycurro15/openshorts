import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { HomeSnapshot } from '@jarvis/shared';
import { Button } from '../../components/ui';
import { ApiError, core } from '../../lib/api';

export interface HomeCtx {
  d: HomeSnapshot;
  refresh: () => Promise<void>;
  navigate: (id: string) => void;
  /** Mes que se está viendo en Finanzas. */
  month: string;
  setMonth: (m: string) => void;
  /** Ejecuta una herramienta del hogar, enseña el resultado y recarga. Devuelve si ha ido bien. */
  act: (tool: string, args: unknown, okMessage?: string, confirm?: string) => Promise<boolean>;
}
const Ctx = createContext<HomeCtx | null>(null);
export const HomeProvider = Ctx.Provider;
export function useHome(): HomeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useHome fuera de la sección Hogar');
  return v;
}

/** Envuelve una acción: mensaje de éxito o el motivo real del fallo. */
export function useAct(refresh: () => Promise<void>) {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const act: HomeCtx['act'] = async (tool, args, okMessage = 'Guardado.', confirm) => {
    try {
      await core.run(tool, args, confirm);
      setNote({ ok: true, text: okMessage });
      await refresh();
      return true;
    } catch (err) {
      setNote({ ok: err instanceof ApiError && err.code === 'cancelled', text: err instanceof Error ? err.message : String(err) });
      return false;
    }
  };
  return { act, note, setNote };
}

export const inputCls = 'w-full min-w-0 rounded-lg border border-navy-600 bg-navy-900 px-3 py-1.5 text-sm text-ink outline-none placeholder:text-dim focus:border-accent';

type Value = string | boolean;
export interface FieldDef {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'time' | 'select' | 'check' | 'list' | 'area' | 'month-day';
  options?: [string, string][];
  required?: boolean;
  placeholder?: string;
  /** Al vaciarlo se manda null (borra el dato) en lugar de omitirlo. */
  nullable?: boolean;
  wide?: boolean;
  /** Dos por fila. */
  half?: boolean;
  min?: number;
  step?: string;
  /** No se ve al escribirlo. */
  secret?: boolean;
}

const parse = (f: FieldDef, v: Value | undefined, had = false): unknown => {
  if (f.type === 'check') return !!v;
  const s = String(v ?? '').trim();
  if (f.type === 'list') return s.split(',').map((x) => x.trim()).filter(Boolean);
  if (!s) return f.nullable ? null : had && f.type === 'area' ? '' : undefined;
  if (f.type === 'number') return Number(s.replace(',', '.'));
  if (f.type === 'month-day') { const m = /^(\d{1,2})[/-](\d{1,2})$/.exec(s); return m ? `${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : s; }
  return s;
};
const show = (f: FieldDef, v: unknown): Value => {
  if (f.type === 'check') return !!v;
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (f.type === 'month-day') return String(v).split('-').reverse().join('/');
  return String(v);
};

/** Formulario compacto: describe los campos y recibe los valores ya convertidos. Se vacía al guardar. */
export function Form({ id, fields, initial = {}, submit = 'Añadir', onSubmit, onCancel }: { id: string; fields: FieldDef[]; initial?: Record<string, unknown>; submit?: string; onSubmit: (v: Record<string, unknown>) => Promise<boolean>; onCancel?: () => void }) {
  const start = () => Object.fromEntries(fields.map((f) => [f.key, show(f, initial[f.key])]));
  const [v, setV] = useState<Record<string, Value>>(start);
  const [busy, setBusy] = useState(false);
  const set = (k: string, x: Value) => setV((s) => ({ ...s, [k]: x }));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = Object.fromEntries(fields.map((f) => [f.key, parse(f, v[f.key], !!initial[f.key])]).filter(([, x]) => x !== undefined));
      if (await onSubmit(out)) setV(start());
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-6">
      {fields.map((f) => {
        const fid = `${id}-${f.key}`;
        if (f.type === 'check') return <label key={f.key} className="col-span-2 flex items-center gap-2 py-1.5 text-sm text-muted"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={!!v[f.key]} onChange={(e) => set(f.key, e.target.checked)} />{f.label}</label>;
        const common = { id: fid, required: f.required, value: String(v[f.key] ?? ''), className: inputCls };
        return (
          <div key={f.key} className={f.wide ? 'col-span-2 sm:col-span-6' : f.half ? 'col-span-1 sm:col-span-3' : f.type === undefined || f.type === 'text' || f.type === 'list' ? 'col-span-2 sm:col-span-3' : 'col-span-1 sm:col-span-2'}>
            <label htmlFor={fid} className="mb-1 block text-xs text-muted">{f.label}</label>
            {f.type === 'select' ? <select {...common} onChange={(e) => set(f.key, e.target.value)}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              : f.type === 'area' ? <textarea {...common} rows={4} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
                : <input {...common} type={f.secret ? 'password' : f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : 'text'} autoComplete={f.secret ? 'off' : undefined} inputMode={f.type === 'number' ? 'decimal' : undefined} pattern={f.type === 'number' ? '[0-9]+([.,][0-9]+)?' : f.type === 'month-day' ? '[0-9]{1,2}[/\\-][0-9]{1,2}' : undefined}
                  title={f.type === 'number' ? 'Un número' : f.type === 'month-day' ? 'Día/mes, por ejemplo 24/06' : undefined} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />}
          </div>
        );
      })}
      <div className="col-span-2 flex gap-2 sm:col-span-6">
        <Button type="submit" tone="accent" disabled={busy}>{submit}</Button>
        {onCancel && <Button tone="ghost" onClick={onCancel}>Cancelar</Button>}
      </div>
    </form>
  );
}

/** Formulario plegado tras un botón: deja la pantalla limpia. */
export function Adder({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? <div className="mb-3 rounded-xl border border-navy-700 bg-navy-900/40 p-3">{children(() => setOpen(false))}</div>
    : <div className="mb-3"><Button onClick={() => setOpen(true)}>{label}</Button></div>;
}

export function Item({ title, meta, tags, children, onEdit, onDelete, actions, done }: { title: ReactNode; meta?: ReactNode; tags?: ReactNode; children?: ReactNode; onEdit?: () => void; onDelete?: () => void; actions?: ReactNode; done?: boolean }) {
  const name = typeof title === 'string' ? title : 'elemento';
  return (
    <li className="rounded-xl border border-navy-700 bg-navy-900/50 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-[9rem] flex-1">
          <div className="flex flex-wrap items-center gap-1.5"><span className={`text-sm break-words ${done ? 'text-dim line-through' : 'text-ink'}`}>{title}</span>{tags}</div>
          {meta && <div className="mt-0.5 text-xs text-muted">{meta}</div>}
        </div>
        <div className="flex items-center gap-1">
          {actions}
          {onEdit && <button type="button" onClick={onEdit} aria-label={`Editar ${name}`} title="Editar" className="rounded-lg p-2 text-dim hover:text-accent"><Pencil size={14} aria-hidden /></button>}
          {onDelete && <button type="button" onClick={onDelete} aria-label={`Borrar ${name}`} title="Borrar" className="rounded-lg p-2 text-dim hover:text-danger"><Trash2 size={14} aria-hidden /></button>}
        </div>
      </div>
      {children}
    </li>
  );
}
export const List = ({ children }: { children: ReactNode }) => <ul className="space-y-2">{children}</ul>;

const noon = (iso: string) => new Date(`${iso}T12:00:00`);
export const day = (iso: string) => noon(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
export const monthName = (m: string, short = false) => noon(`${m}-01`).toLocaleDateString('es-ES', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
export const addDays = (iso: string, n: number) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const shiftMonth = (m: string, n: number) => { const t = new Date(`${m}-01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 7); };
export const qty = (n: number, unit: string) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })} ${unit}`;
export const MEALS: [string, string][] = [['breakfast', 'Desayuno'], ['lunch', 'Comida'], ['snack', 'Merienda'], ['dinner', 'Cena']];
export const EVENT_KIND: [string, string][] = [['event', 'Evento'], ['birthday', 'Cumpleaños'], ['activity', 'Actividad'], ['commitment', 'Compromiso'], ['reminder', 'Recordatorio']];
