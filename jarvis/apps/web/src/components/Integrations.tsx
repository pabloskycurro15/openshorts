import { PlugZap } from 'lucide-react';
import { Badge, Button, Empty, Panel } from './ui';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';

const STATUS = { connected: ['Conectado', 'ok'], needs_setup: ['Falta configurar', 'warn'], unavailable: ['No disponible', 'muted'] } as const;

/** Qué está conectado de verdad y qué paso falta en cada caso. */
export function IntegrationsPanel({ onConfigure, only }: { onConfigure?: () => void; only?: string[] }) {
  const { data } = useCoreData(() => core.integrations(), [], 30_000);
  const list = data?.filter((i) => !only || only.includes(i.id));
  return (
    <Panel title="Integraciones" icon={PlugZap} actions={onConfigure && <Button tone="ghost" onClick={onConfigure}>Conectores</Button>}>
      {!list ? <Empty>Cargando…</Empty> : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((i) => (
            <li key={i.id} className="rounded-xl border border-navy-700 bg-navy-900/50 p-3">
              <div className="flex items-center justify-between gap-2"><span className="text-sm text-ink">{i.name}</span><Badge tone={STATUS[i.status][1]}>{STATUS[i.status][0]}</Badge></div>
              {i.status !== 'needs_setup' && <p className="mt-1 text-xs text-muted">{i.detail}</p>}
              {i.needs.length > 0 && <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-muted">{i.needs.map((n) => <li key={n}>{n}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
