import { useState } from 'react';
import { ClipboardList, Compass, FileText, Pause, Play, SlidersHorizontal, Target } from 'lucide-react';
import type { AutopilotProposal, AutopilotSettings, AutopilotView } from '@jarvis/shared';
import { whenText } from '../components/QueuePanel';
import { Badge, Button, Empty, ErrorNote, Meter, Panel } from '../components/ui';
import { core, formatUsd } from '../lib/api';
import { useCoreData } from '../lib/connection';
import { timeAgo } from '../lib/labels';
import { Adder, Form, Item, List, type FieldDef } from './hogar/common';

const DIVISION: Record<string, string> = { pf: 'JARVIS PF', home: 'JARVIS HOME', general: 'General' };
const TASK: Record<string, [string, 'accent' | 'ok' | 'danger' | 'muted' | 'warn']> = { done: ['Hecha', 'ok'], failed: ['Con fallo', 'danger'], cancelled: ['Detenida', 'muted'], approval_required: ['Espera tu permiso', 'warn'] };
const EVERY: [string, string][] = [['60', 'Cada hora'], ['360', 'Cada 6 horas'], ['1440', 'Una vez al día'], ['10080', 'Una vez a la semana']];

export function AutopilotSection({ navigate }: { navigate: (id: string) => void }) {
  const { data: v, error, refresh } = useCoreData(() => core.autopilot(), [], 4000);
  const { data: home } = useCoreData(() => core.homeSettings(), [], 60_000);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [report, setReport] = useState<string | null>(null);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!v) return <Empty>Cargando…</Empty>;

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setNote({ ok: true, text: ok }); await refresh(); return true; } catch (e) { setNote({ ok: false, text: (e as Error).message }); return false; }
  };
  const rank = { high: 0, normal: 1, low: 2 };
  const open = v.proposals.filter((p) => p.status === 'proposed').sort((a, b) => rank[a.priority] - rank[b.priority]);
  const past = v.proposals.filter((p) => p.status !== 'proposed');
  const divisions: [string, string][] = [['general', 'General'], ['pf', 'JARVIS PF'], ...(home?.settings.active ? [['home', 'JARVIS HOME'] as [string, string]] : [])];

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
      <Status v={v} act={act} />
      {note && <p role="status" className={`text-sm lg:col-span-2 ${note.ok ? 'text-ok' : 'text-danger'}`}>{note.text}</p>}

      <div className="space-y-4">
        <Panel title="Te propone" icon={ClipboardList}>
          {open.length ? <List>{open.map((p) => <Proposal key={p.id} p={p} act={act} />)}</List>
            : <Empty>{v.goals.length ? 'No hay propuestas por contestar.' : 'Añade un objetivo y aquí verás las tareas que propone.'}</Empty>}
          {past.length > 0 && (
            <details className="mt-3"><summary className="cursor-pointer text-xs text-accent-soft">Ya contestadas ({past.length})</summary>
              <ul className="mt-2 space-y-1.5">{past.slice(0, 20).map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm text-muted"><span className="min-w-0 flex-1">{p.title}</span>
                  {p.auto && <Badge>Encargada por el piloto</Badge>}
                  <Badge tone={p.status === 'dismissed' ? 'muted' : TASK[p.taskStatus ?? '']?.[1] ?? 'accent'}>{p.status === 'dismissed' ? 'Descartada' : TASK[p.taskStatus ?? '']?.[0] ?? (p.taskStatus ? 'En marcha' : 'Encargada')}</Badge></li>
              ))}</ul>
              <div className="mt-2"><Button tone="ghost" onClick={() => navigate('tareas')}>Ver en Centro de tareas</Button></div>
            </details>
          )}
        </Panel>

        <Panel title="Objetivos permanentes" icon={Target}>
          <Adder label="Añadir objetivo">{(close) => (
            <Form id="objetivo" onCancel={close} fields={[{ key: 'text', label: 'Qué quieres ir consiguiendo', type: 'area', required: true, wide: true, placeholder: 'Ej.: Conseguir dos clientes nuevos al mes en Nerja y Torrox.' }, { key: 'division', label: 'Para', type: 'select', options: divisions }]}
              initial={{ division: 'general' }} onSubmit={async (g) => { const ok = await act(() => core.addGoal(g), 'Objetivo añadido.'); if (ok) close(); return ok; }} />
          )}</Adder>
          {v.goals.length ? <List>{v.goals.map((g) => (
            <Item key={g.id} title={g.text} done={!g.enabled} tags={<Badge>{DIVISION[g.division]}</Badge>}
              meta={g.progress ? <>{g.progress} <span className="text-dim">· {timeAgo(g.reviewedAt!)}</span></> : 'Sin repasar todavía'}
              actions={<Button tone="ghost" onClick={() => void act(() => core.updateGoal(g.id, { enabled: !g.enabled }), g.enabled ? 'Objetivo aparcado.' : 'Objetivo activo.')}>{g.enabled ? 'Aparcar' : 'Activar'}</Button>}
              onDelete={() => { if (window.confirm('¿Borrar este objetivo y sus propuestas? Las tareas ya encargadas se quedan.')) void act(() => core.deleteGoal(g.id), 'Borrado.'); }} />
          ))}</List> : <Empty>Ningún objetivo todavía.</Empty>}
        </Panel>
      </div>

      <div className="space-y-4">
        <Settings s={v.settings} act={act} />
        <Panel title="Informe" icon={FileText} actions={<Button tone="ghost" onClick={() => void core.report().then((r) => setReport(r.text)).catch((e: Error) => setReport(e.message))}>Ver ahora</Button>}>
          {report ? <p className="text-sm break-words whitespace-pre-wrap text-ink">{report}</p> : <p className="text-sm text-muted">Lo hecho en las últimas 24 horas y lo que espera por ti, sacado del registro. No gasta IA.</p>}
        </Panel>
        {v.runs.length > 0 && <Panel title="Últimos repasos"><ul className="space-y-2">{v.runs.slice(0, 6).map((r) => <li key={r.id} className="text-sm"><span className={r.status === 'error' ? 'text-danger' : 'text-ink'}>{r.status === 'running' ? 'Repasando…' : r.summary}</span><div className="text-xs text-dim">{timeAgo(r.startedAt)} · {formatUsd(r.costUsd)}</div></li>)}</ul></Panel>}
      </div>
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, ok: string) => Promise<boolean>;

function Status({ v, act }: { v: AutopilotView; act: Act }) {
  const on = v.settings.enabled;
  const line = v.paused ? 'JARVIS está en pausa: ni automatizaciones ni piloto.' : v.running ? 'Repasando tus objetivos…'
    : !on ? 'Apagado. Encendido, repasa tus objetivos a su hora y te propone el siguiente paso.' : v.blocked ? `Parado: ${v.blocked}.` : v.nextRunAt ? `Próximo repaso: ${whenText(v.nextRunAt)}` : 'Encendido.';
  return (
    <Panel className="lg:col-span-2">
      <div className="flex flex-wrap items-center gap-4">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${v.running ? 'border-accent bg-accent/20' : 'border-navy-600 bg-navy-900'}`}><Compass size={20} className="text-accent" aria-hidden /></span>
        <div className="min-w-[12rem] flex-1">
          <h2 className="text-lg text-ink">Piloto automático {on ? 'encendido' : 'apagado'}</h2>
          <p className={`text-sm ${on && v.blocked && !v.running ? 'text-warn' : 'text-muted'}`}>{line}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button tone={on ? 'default' : 'accent'} onClick={() => { if (on || window.confirm(`El piloto usará IA de pago por su cuenta, hasta ${formatUsd(v.settings.monthlyLimitUsd)} al mes (dentro de tu límite general). ¿Encenderlo?`)) void act(() => core.setAutopilot({ enabled: !on }), on ? 'Piloto apagado.' : 'Piloto encendido.'); }}>{on ? 'Apagar' : 'Encender'}</Button>
          <Button disabled={v.running || !v.goals.some((g) => g.enabled)} onClick={() => void act(() => core.runAutopilot(), 'Repasando tus objetivos: las propuestas aparecerán aquí.')}>Repasar ahora</Button>
          <Button tone="ghost" title="Para o reanuda todo lo que JARVIS hace sin que se lo pidas" onClick={() => void act(() => core.setPaused(!v.paused), v.paused ? 'Lo automático vuelve a funcionar.' : 'En pausa. Sigo contestando si me hablas.')}>{v.paused ? <><Play size={14} aria-hidden /> Reanudar todo</> : <><Pause size={14} aria-hidden /> Pausar todo</>}</Button>
        </div>
      </div>
      <div className="mt-4 max-w-md">
        <div className="mb-1 flex justify-between text-xs text-muted"><span>Gastado este mes</span><span>{formatUsd(v.spentMonthUsd)} de {formatUsd(v.settings.monthlyLimitUsd)}</span></div>
        <Meter label="Gasto del piloto este mes" value={v.settings.monthlyLimitUsd ? v.spentMonthUsd / v.settings.monthlyLimitUsd : 0} tone={v.spentMonthUsd >= v.settings.monthlyLimitUsd ? 'danger' : 'accent'} />
      </div>
    </Panel>
  );
}

function Proposal({ p, act }: { p: AutopilotProposal; act: Act }) {
  return (
    <Item title={p.title} meta={p.reason} tags={<>{p.priority === 'high' && <Badge tone="warn">Prioridad alta</Badge>}<Badge>{DIVISION[p.division]}</Badge></>}
      actions={<><Button tone="accent" onClick={() => void act(() => core.resolveProposal(p.id, true), 'Encargada al equipo.')}>Encargar</Button><Button tone="ghost" onClick={() => void act(() => core.resolveProposal(p.id, false), 'Descartada: no la volverá a proponer.')}>Descartar</Button></>}>
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-accent-soft">Qué haría exactamente</summary><p className="mt-1 break-words whitespace-pre-wrap text-muted">{p.instructions}</p></details>
    </Item>
  );
}

function Settings({ s, act }: { s: AutopilotSettings; act: Act }) {
  const fields: FieldDef[] = [
    { key: 'mode', label: 'Con lo que se le ocurra', type: 'select', wide: true, options: [['propose', 'Solo me lo propone'], ['auto', 'Lo encarga él, y luego lo veo']] },
    { key: 'everyMinutes', label: 'Repasa', type: 'select', wide: true, options: EVERY.some(([k]) => k === String(s.everyMinutes)) ? EVERY : [...EVERY, [String(s.everyMinutes), `Cada ${s.everyMinutes} min`]] },
    { key: 'from', label: 'Desde', type: 'time', required: true, half: true }, { key: 'to', label: 'Hasta', type: 'time', required: true, half: true },
    { key: 'monthlyLimitUsd', label: 'Tope al mes ($)', type: 'number', required: true }, { key: 'perRunLimitUsd', label: 'Tope por repaso ($)', type: 'number', required: true },
    { key: 'maxTasksPerDay', label: 'Tareas suyas al día', type: 'number', required: true }, { key: 'taskLimitUsd', label: 'Tope por tarea ($)', type: 'number', required: true },
    { key: 'reportAt', label: 'Informe diario a las (vacío = no)', type: 'time', wide: true },
  ];
  return (
    <Panel title="Ajustes" icon={SlidersHorizontal}>
      <Form key={JSON.stringify(s)} id="piloto" fields={fields} initial={{ ...s }} submit="Guardar ajustes"
        onSubmit={(x) => act(() => core.setAutopilot({ ...x, everyMinutes: Number(x.everyMinutes), reportAt: (x.reportAt as string) ?? '' }), 'Ajustes guardados.')} />
      <p className="mt-3 text-xs text-dim">Aunque encargue tareas él, enviar, publicar, gastar o borrar te sigue pidiendo permiso.</p>
    </Panel>
  );
}
