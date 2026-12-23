import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import type { BoardTask, HomeMember } from '@jarvis/shared';
import { Badge, Button, Empty, Panel } from '../../components/ui';
import { DIVISION_LABEL, PRIORITY_LABEL, STATE_TONE } from '../../lib/agents';
import { Adder, day, Form, Item, List, type FieldDef, type HomeCtx } from './common';

const PRIORITIES = (['normal', 'high', 'low'] as const).map((k) => [k, PRIORITY_LABEL[k]] as [string, string]);
const open = (t: BoardTask) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(t.state);

/** Pendientes de una división (o de todas): los crea la persona o cualquier agente, y se ve su historial. */
export function TaskItems({ tasks, today, division, members = [], agents = [], act, title = 'Tareas', only }: { tasks: BoardTask[]; today: string; division: 'pf' | 'home'; members?: HomeMember[]; agents?: [string, string][]; act: HomeCtx['act']; title?: string; only?: (t: BoardTask) => boolean }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const home = division === 'home';
  const items = tasks.filter((t) => t.kind === 'item' && (!only || only(t)));
  const shown = items.filter((t) => closed || open(t));
  const fields: FieldDef[] = [
    { key: 'name', label: 'Qué hay que hacer', required: true, wide: true }, { key: 'dueDate', label: 'Para el', type: 'date', nullable: true }, { key: 'priority', label: 'Prioridad', type: 'select', options: PRIORITIES },
    { key: 'repeatDays', label: 'Repetir cada (días)', type: 'number', nullable: true },
    ...(home ? [{ key: 'room', label: 'Habitación', nullable: true } as FieldDef, ...(members.length ? [{ key: 'memberId', label: 'Quién', type: 'select', nullable: true, options: [['', 'Sin asignar'], ...members.map((m) => [m.id, m.name] as [string, string])] } as FieldDef] : [])] : []),
    ...(agents.length ? [{ key: 'agent', label: 'Agente que la sigue', type: 'select', options: agents } as FieldDef] : []),
  ];
  const clean = (v: Record<string, unknown>, creating: boolean) => (creating ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)) : v);
  return (
    <Panel title={title} icon={ListChecks} actions={items.length > items.filter(open).length && <Button tone="ghost" onClick={() => setClosed((x) => !x)}>{closed ? 'Ocultar cerradas' : 'Ver cerradas'}</Button>}>
      <Adder label="Nueva tarea">{(close) => <Form id={`task-${division}`} fields={fields} initial={{ priority: 'normal', agent: agents[0]?.[0] }} onCancel={close} onSubmit={async (v) => { const ok = await act('tasks.create', { ...clean(v, true), division }, 'Tarea creada.'); if (ok) close(); return ok; }} />}</Adder>
      {shown.length ? (
        <List>
          {shown.map((t) => (
            <Item key={t.id} title={t.name} done={t.state === 'COMPLETED'}
              tags={<><Badge tone={STATE_TONE[t.state][1]}>{STATE_TONE[t.state][0]}</Badge>{t.priority === 'high' && <Badge tone="warn">Prioridad alta</Badge>}{open(t) && t.dueDate && t.dueDate < today && <Badge tone="danger">Atrasada</Badge>}{t.division === 'both' && <Badge>{DIVISION_LABEL.both}</Badge>}</>}
              meta={[t.dueDate && day(t.dueDate), t.room, members.find((m) => m.id === t.memberId)?.name, t.repeatDays && `cada ${t.repeatDays} días`, agents.find(([k]) => k === t.agentId)?.[1]].filter(Boolean).join(' · ') || undefined}
              onEdit={open(t) ? () => setEdit(edit === t.id ? null : t.id) : undefined}
              actions={open(t) && <>
                <Button onClick={() => void act('tasks.update', { id: t.id, state: 'COMPLETED' }, t.repeatDays ? 'Hecha. Ya está apuntada la siguiente.' : 'Hecha.')}>Hecha</Button>
                <Button tone="ghost" onClick={() => void act('tasks.update', { id: t.id, state: 'CANCELLED' }, 'Tarea cancelada.')}>Cancelar</Button>
              </>}>
              {t.description && <p className="mt-1 text-xs whitespace-pre-wrap text-muted">{t.description}</p>}
              {t.result && <p className="mt-1 text-xs text-ink">Resultado: {t.result}</p>}
              {edit === t.id && <div className="mt-3"><Form id={`task-${t.id}`} fields={fields} initial={{ ...t, agent: t.agentId }} submit="Guardar" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('tasks.update', { id: t.id, ...v }); if (ok) setEdit(null); return ok; }} /></div>}
              <details className="mt-1.5 text-xs text-muted"><summary className="cursor-pointer text-dim hover:text-ink">Historial</summary>
                <ul className="mt-1 space-y-0.5">{t.history.map((h, i) => <li key={i}>{new Date(h.ts).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })} · {STATE_TONE[h.state][0]} · {h.by}{h.note && ` · ${h.note}`}</li>)}</ul>
              </details>
            </Item>
          ))}
        </List>
      ) : <Empty>No hay tareas pendientes.</Empty>}
    </Panel>
  );
}
