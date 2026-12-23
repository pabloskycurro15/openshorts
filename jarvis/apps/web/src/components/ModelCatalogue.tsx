import type { AiStatus, CustomModel, ModelRole } from '@jarvis/shared';
import { core } from '../lib/api';
import { Adder, Form, inputCls } from '../sections/hogar/common';
import { Button } from './ui';

const ROLES: [ModelRole, string, string][] = [
  ['planner', 'Planificar', 'Divide los objetivos'], ['analyst', 'Analizar', 'Datos e informes'], ['reviewer', 'Revisar', 'Comprueba el trabajo de otros'],
  ['fast', 'Lo rápido', 'Tareas sencillas'], ['classifier', 'Clasificar', 'Decide a quién le toca'],
];

/** Papel de cada modelo, modelos retirados, modelos añadidos y tope por tarea. */
export function ModelCatalogue({ s, run }: { s: AiStatus; run: (fn: () => Promise<string>) => Promise<void> }) {
  const c = s.settings;
  const active = s.models.filter((m) => !c.disabledModels.includes(m.id));
  const save = (patch: Parameters<typeof core.aiSettings>[0], msg: string) => run(async () => { await core.aiSettings(patch); return msg; });
  return (
    <details className="rounded-lg border border-navy-700 p-3">
      <summary className="cursor-pointer text-sm text-ink">Modelos por papel y catálogo</summary>
      <div className="mt-4 space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLES.map(([k, l, hint]) => (
            <label key={k} className="text-xs text-muted">{l} <span className="text-dim">· {hint}</span>
              <select className={`mt-1 ${inputCls}`} value={c.roles[k]} onChange={(e) => void save({ roles: { ...c.roles, [k]: e.target.value } }, `${l}: guardado.`)}>
                <option value="">Que decida el repartidor</option>
                {active.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                {c.roles[k] && !active.some((m) => m.id === c.roles[k]) && <option value={c.roles[k]}>{c.roles[k]} (retirado)</option>}
              </select>
            </label>
          ))}
          <label className="text-xs text-muted">Tope por tarea ($) <span className="text-dim">· al llegar, entrega lo hecho y para</span>
            <input type="number" min={0.01} max={100} step={0.05} key={c.taskLimitUsd} defaultValue={c.taskLimitUsd} className={`mt-1 ${inputCls}`} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== c.taskLimitUsd) void save({ taskLimitUsd: v }, `Tope por tarea: ${v} $.`); }} />
          </label>
        </div>
        <div>
          <h3 className="mb-2 text-xs text-muted">Modelos que puede usar JARVIS</h3>
          <ul className="space-y-1.5">{s.models.map((m) => {
            const custom = c.customModels.some((x) => x.id === m.id);
            const on = !c.disabledModels.includes(m.id);
            return (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--accent)]" checked={on} onChange={(e) => void save({ disabledModels: e.target.checked ? c.disabledModels.filter((x) => x !== m.id) : [...c.disabledModels, m.id] }, e.target.checked ? `${m.label}: disponible.` : `${m.label}: retirado.`)} /><span className="truncate">{m.label}</span></label>
                <span className="shrink-0 text-xs text-dim">{m.price.input === 0 ? 'gratis' : `${m.price.input} / ${m.price.output} $`}</span>
                {custom && <Button tone="ghost" onClick={() => void save({ customModels: c.customModels.filter((x) => x.id !== m.id) }, `${m.label}: quitado.`)}>Quitar</Button>}
              </li>
            );
          })}</ul>
        </div>
        <Adder label="Añadir un modelo">{(close) => (
          <Form id="modelo" onCancel={close}
            fields={[
              { key: 'provider', label: 'Proveedor', type: 'select', options: [['anthropic', 'Anthropic'], ['openai', 'OpenAI'], ['google', 'Google']] },
              { key: 'id', label: 'Id exacto del modelo', required: true }, { key: 'label', label: 'Nombre', required: true },
              { key: 'input', label: 'Entrada ($/millón)', type: 'number', required: true }, { key: 'output', label: 'Salida ($/millón)', type: 'number', required: true },
            ]}
            initial={{ provider: 'anthropic' }}
            onSubmit={async (v) => { let ok = true; await run(async () => { try { await core.aiSettings({ customModels: [...c.customModels, v as CustomModel] }); } catch (e) { ok = false; throw e; } return 'Modelo añadido.'; }); if (ok) close(); return ok; }} />
        )}</Adder>
        <p className="text-xs text-dim">Copia el id y los precios de la página del proveedor: con ellos se calcula tu gasto.</p>
      </div>
    </details>
  );
}
