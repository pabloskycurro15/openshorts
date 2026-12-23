import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutopilotSettings, NotifySettings, type AutopilotView, type QueueView } from '@jarvis/shared';
import { core } from '../src/lib/api';

vi.mock('../src/lib/connection', async () => {
  const { useCallback, useEffect, useState } = await import('react');
  return {
    useConnection: () => ({ status: 'online', feed: [], revision: 0 }),
    useCoreData: (fn: () => Promise<unknown>) => {
      const [data, setData] = useState<unknown>(null);
      const refresh = useCallback(async () => { setData(await fn()); }, []); // eslint-disable-line react-hooks/exhaustive-deps
      useEffect(() => { void refresh(); }, [refresh]);
      return { data, error: null, refresh };
    },
  };
});

const view = (o: Partial<AutopilotView> = {}): AutopilotView => ({ settings: AutopilotSettings.parse({}), goals: [], proposals: [], runs: [], spentMonthUsd: 0, nextRunAt: null, running: false, paused: false, blocked: 'Apagado', ...o });
const goal = { id: 'g', text: 'Más clientes en Nerja', division: 'pf' as const, enabled: true, createdAt: '2026-12-23T10:00:00Z', progress: null, reviewedAt: null };

beforeEach(() => {
  vi.spyOn(core, 'homeSettings').mockResolvedValue({ settings: { active: false } } as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Piloto automático', () => {
  it('apagado y sin objetivos lo dice; encenderlo avisa del gasto y se puede cancelar', async () => {
    const { AutopilotSection } = await import('../src/sections/Autopilot');
    vi.spyOn(core, 'autopilot').mockResolvedValue(view());
    const put = vi.spyOn(core, 'setAutopilot').mockResolvedValue({} as never);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<AutopilotSection navigate={() => undefined} />);
    expect(await screen.findByText('Piloto automático apagado')).toBeTruthy();
    expect(screen.queryByText('JARVIS HOME')).toBeNull();
    expect((screen.getByText('Repasar ahora') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Encender'));
    expect(ask.mock.calls[0]![0]).toMatch(/IA de pago.*1\.00 \$ al mes/);
    expect(put).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByText('Encender'));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ enabled: true }));
  });

  it('una propuesta se encarga o se descarta; el error del núcleo se enseña', async () => {
    const { AutopilotSection } = await import('../src/sections/Autopilot');
    vi.spyOn(core, 'autopilot').mockResolvedValue(view({ goals: [goal], proposals: [{ id: 'p', goalId: 'g', goalText: goal.text, division: 'pf', title: 'Buscar 20 negocios', instructions: 'Usa CityPulse', reason: 'Es el primer paso', priority: 'high', status: 'proposed', auto: false, taskId: null, taskStatus: null, createdAt: goal.createdAt }] }));
    const r = vi.spyOn(core, 'resolveProposal').mockResolvedValueOnce({} as never).mockRejectedValueOnce(new Error('Propuesta ya resuelta'));
    render(<AutopilotSection navigate={() => undefined} />);
    fireEvent.click(await screen.findByText('Encargar'));
    expect(await screen.findByText('Encargada al equipo.')).toBeTruthy();
    expect(r).toHaveBeenCalledWith('p', true);
    fireEvent.click(screen.getByText('Descartar'));
    expect(await screen.findByText('Propuesta ya resuelta')).toBeTruthy();
  });
});

describe('Cola, avisos y niveles', () => {
  it('la cola enseña lo que hay; vacía lo dice', async () => {
    const { QueuePanel } = await import('../src/components/QueuePanel');
    const q: QueueView = { slots: { used: 1, max: 4, waiting: 2 }, running: [{ kind: 'subtask', id: '1', title: 'Analizar datos', who: 'Analista', status: 'waiting_approval', since: null }], next: [], paused: true };
    vi.spyOn(core, 'queue').mockResolvedValue(q);
    render(<QueuePanel />);
    expect(await screen.findByText('Analizar datos')).toBeTruthy();
    expect(screen.getByText(/espera tu permiso/)).toBeTruthy();
    expect(screen.getByText('En pausa')).toBeTruthy();
    expect(screen.getByText(/2 en cola/)).toBeTruthy();
  });

  it('los avisos se cambian por tipo y canal, y avisa si el canal no está listo', async () => {
    const { NotifyPanel } = await import('../src/components/NotifyPanel');
    vi.spyOn(core, 'notifySettings').mockResolvedValue(NotifySettings.parse({}));
    vi.spyOn(core, 'connectors').mockResolvedValue([]);
    vi.spyOn(core, 'pushKey').mockResolvedValue({ publicKey: '', subscriptions: 0 });
    const put = vi.spyOn(core, 'setNotifySettings').mockResolvedValue({} as never);
    render(<NotifyPanel />);
    fireEvent.click(await screen.findByLabelText('Automatizaciones por Telegram'));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ automation: { push: true, telegram: true } }));
    expect(await screen.findByText(/Telegram está apagado/)).toBeTruthy();
    expect(screen.getByText(/Ningún móvil/)).toBeTruthy();
  });

  it('nivel 3 se confirma dos veces; nivel 2 y denegar, una', async () => {
    const send = vi.spyOn(core, 'resolveApproval').mockResolvedValue({ status: 'ok', output: null } as never);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(await core.decide({ id: 'a', tool: 'x', risk: 'critical' }, 'approved')).toBeNull();
    expect(send).not.toHaveBeenCalled();
    await core.decide({ id: 'a', tool: 'x', risk: 'critical' }, 'denied');
    await core.decide({ id: 'b', tool: 'x', risk: 'high' }, 'approved');
    expect(ask).toHaveBeenCalledTimes(1);
    ask.mockReturnValue(true);
    await core.decide({ id: 'a', tool: 'x', risk: 'critical' }, 'approved');
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('la confirmación de una tarea consulta su nivel antes de aprobarla', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ id: 'z', tool: 'x', risk: 'critical' }), { headers: { 'content-type': 'application/json' } }));
    const send = vi.spyOn(core, 'resolveApproval').mockResolvedValue({ status: 'ok', output: null } as never);
    send.mockClear();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(await core.decideById('z', 'approved')).toBeNull();
    expect(String(f.mock.calls.at(-1)![0])).toContain('/api/approvals/z');
    expect(send).not.toHaveBeenCalled();
  });
});
