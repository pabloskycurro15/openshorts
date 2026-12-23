import { Layers } from 'lucide-react';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { Badge, Panel } from './ui';

export const whenText = (iso: string) => new Date(iso).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Qué se está haciendo ahora mismo y qué viene después, según el núcleo. */
export function QueuePanel() {
  const { data: q } = useCoreData(() => core.queue(), [], 3000);
  if (!q) return null;
  return (
    <Panel title="Ahora y después" icon={Layers} actions={q.paused ? <Badge tone="warn">En pausa</Badge> : <span className="text-xs text-dim">{q.slots.used} de {q.slots.max} puestos</span>}>
      {q.running.length ? (
        <ul className="space-y-2">{q.running.map((r) => (
          <li key={`${r.kind}-${r.id}`} className="text-sm"><span className="text-ink">{r.title}</span>
            <div className="text-xs text-muted">{r.who}{r.status === 'waiting_approval' ? <span className="text-warn"> · espera tu permiso</span> : r.since ? ` · ${timeAgo(r.since)}` : ''}</div></li>
        ))}</ul>
      ) : <p className="text-sm text-muted">Nada en marcha.</p>}
      {q.slots.waiting > 0 && <p className="mt-2 text-xs text-muted">{q.slots.waiting} en cola, esperando puesto.</p>}
      {q.next.length > 0 && (
        <div className="mt-3 border-t border-navy-700 pt-3">
          <h3 className="mb-1.5 text-xs text-muted">Próximo{q.paused && ' (cuando reanudes)'}</h3>
          <ul className="space-y-1">{q.next.slice(0, 5).map((n) => <li key={`${n.kind}-${n.id}`} className="flex justify-between gap-3 text-xs"><span className="min-w-0 truncate text-ink">{n.title}</span><span className="shrink-0 text-dim">{whenText(n.at)}</span></li>)}</ul>
        </div>
      )}
    </Panel>
  );
}
