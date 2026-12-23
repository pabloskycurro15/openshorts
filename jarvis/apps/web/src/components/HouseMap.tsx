import type { HouseAgent, HouseState } from '@jarvis/shared';
import { Dot } from './ui';
import { agentIcon, isLive, PRESENCE_TONE } from '../lib/agents';

function Node({ a, names, onSelect, selected }: { a: HouseAgent; names: Map<string, string>; onSelect?: (id: string) => void; selected?: boolean }) {
  const Icon = agentIcon(a.id);
  const off = a.paused || !!a.needsSetup;
  const label = a.paused ? 'Pausado' : a.needsSetup ? 'Por configurar' : a.label;
  const tone = off ? 'muted' : PRESENCE_TONE[a.presence];
  const live = !off && isLive(a.presence);
  const detail = a.activity ?? a.needsSetup;
  const mates = a.with.map((x) => names.get(x) ?? x).join(', ');
  return (
    <button type="button" onClick={() => onSelect?.(a.id)} disabled={!onSelect} aria-pressed={onSelect ? !!selected : undefined} data-live={live} data-presence={off ? 'off' : a.presence}
      title={[a.name, label, detail, mates && `Con ${mates}`].filter(Boolean).join(' · ')}
      className={`agent-node flex min-w-0 items-center gap-2.5 rounded-xl border bg-navy-900/70 px-2.5 py-2 text-left enabled:hover:border-accent/70 ${selected ? 'border-accent' : 'border-navy-700'} ${off ? 'opacity-65' : ''}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${live ? 'border-accent/70 bg-accent/20 text-accent' : 'border-navy-600 bg-navy-800/70 text-muted'}`}><Icon size={16} aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink">{a.name}</span>
        <span className="flex items-center gap-1.5 text-[11px] text-muted"><Dot tone={tone} pulse={live} /><span className="truncate">{label}{a.activity ? ` · ${a.activity}` : ''}</span></span>
      </span>
    </button>
  );
}

/**
 * Las dos zonas de JARVIS con el estado real de cada agente (/api/house): es la misma
 * fuente que usará la casa 3D. Aquí nada se anima si el agente no está trabajando.
 */
export function HouseMap({ house, onSelect, selected, shared = false, onActivate }: { house: HouseState; onSelect?: (id: string) => void; selected?: string | null; shared?: boolean; onActivate?: () => void }) {
  const names = new Map([...house.zones.flatMap((z) => z.agents), ...house.shared].map((a) => [a.id, a.name]));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {house.zones.map((z) => {
          const busy = z.agents.filter((a) => isLive(a.presence)).length;
          return (
            <section key={z.id} aria-label={z.name} className="rounded-2xl border border-navy-700 bg-navy-950/40 p-3">
              <header className="mb-3 flex items-center justify-between gap-2 px-1">
                <h3 className="font-display text-[11px] font-semibold tracking-[0.18em] text-ink">{z.name}</h3>
                <span className="text-[11px] text-muted">{!z.active ? 'Sin activar' : busy ? `${busy} trabajando` : 'En reposo'}</span>
              </header>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{z.agents.map((a) => <Node key={a.id} a={a} names={names} onSelect={onSelect} selected={selected === a.id} />)}</div>
              {!z.active && onActivate && <button type="button" onClick={onActivate} className="mt-3 w-full rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm text-ink hover:bg-accent/20">Activar Jarvis Home</button>}
            </section>
          );
        })}
      </div>
      {shared && (
        <section aria-label="Núcleo común" className="rounded-2xl border border-navy-700 bg-navy-950/40 p-3">
          <h3 className="mb-3 px-1 font-display text-[11px] font-semibold tracking-[0.18em] text-ink">NÚCLEO Y ESPECIALISTAS</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">{house.shared.map((a) => <Node key={a.id} a={a} names={names} onSelect={onSelect} selected={selected === a.id} />)}</div>
        </section>
      )}
    </div>
  );
}
