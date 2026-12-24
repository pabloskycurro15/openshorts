import { useState } from 'react';
import { BellRing } from 'lucide-react';
import { NOTIFY_TYPES, type NotifyType } from '@jarvis/shared';
import { core } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { ErrorNote, Panel } from './ui';

const LABEL: Record<NotifyType, [string, string]> = {
  approval: ['Confirmaciones', 'Cuando algo espera tu permiso'],
  automation: ['Automatizaciones', 'Lo que avisan tus rutinas'],
  autopilot: ['Piloto automático', 'Propuestas nuevas'],
  report: ['Informe diario', 'El resumen del día'],
  home: ['Hogar', 'Casa, familia y compra'],
  security: ['Seguridad y copias', 'Alertas y copias fallidas'],
  other: ['Lo demás', ''],
};

/** Qué avisos salen de la app y por dónde. */
export function NotifyPanel() {
  const { data, refresh } = useCoreData(() => core.notifySettings(), [], 60_000);
  const { data: connectors } = useCoreData(() => core.connectors(), [], 60_000);
  const { data: push } = useCoreData(() => core.pushKey(), [], 60_000);
  const [err, setErr] = useState<string | null>(null);
  const telegram = !!connectors?.find((c) => c.id === 'telegram')?.enabled;
  if (!data) return null;
  const set = async (t: NotifyType, channel: 'push' | 'telegram', on: boolean) => {
    try { setErr(null); await core.setNotifySettings({ [t]: { ...data[t], [channel]: on } }); await refresh(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Panel title="Dónde te aviso" icon={BellRing}>
      <table className="w-full text-sm">
        <thead><tr className="text-xs text-muted"><th className="pb-2 text-left font-normal">Dentro de la app los ves todos</th><th className="w-20 pb-2 font-normal">Móvil</th><th className="w-20 pb-2 font-normal">Telegram</th></tr></thead>
        <tbody>{NOTIFY_TYPES.map((t) => (
          <tr key={t} className="border-t border-navy-700">
            <td className="py-2"><span className="text-ink">{LABEL[t][0]}</span><span className="block text-xs text-dim">{LABEL[t][1]}</span></td>
            {(['push', 'telegram'] as const).map((c) => <td key={c} className="text-center"><input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" aria-label={`${LABEL[t][0]} por ${c === 'push' ? 'móvil' : 'Telegram'}`} checked={data[t][c]} onChange={(e) => void set(t, c, e.target.checked)} /></td>)}
          </tr>
        ))}</tbody>
      </table>
      <label className="mt-3 flex flex-wrap items-center gap-2 border-t border-navy-700 pt-3 text-sm text-ink">Avisos poco importantes
        <select className="rounded-lg border border-navy-600 bg-navy-900 px-2 py-1 text-sm" value={data.digest} onChange={(e) => void core.setNotifySettings({ digest: e.target.value as typeof data.digest }).then(refresh).catch((x: Error) => setErr(x.message))}>
          <option value="instant">Al momento</option><option value="hourly">Juntos, cada hora</option><option value="daily">Juntos, una vez al día</option>
        </select><span className="text-xs text-dim">Confirmaciones, seguridad, caídas y gasto llegan siempre al momento.</span></label>
      {push && !push.subscriptions && <p className="mt-3 text-xs text-warn">Ningún móvil tiene los avisos activados: hazlo en Seguridad y permisos → Dispositivos.</p>}
      {connectors && !telegram && <p className="mt-1.5 text-xs text-warn">Telegram está apagado: actívalo en Conectores.</p>}
      {err && <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>}
    </Panel>
  );
}
