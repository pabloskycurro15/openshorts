import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { HouseState } from '@jarvis/shared';
import { AdultPinHost } from '../src/components/PinDialog';
import { HouseMap } from '../src/components/HouseMap';
import { ApiError, core } from '../src/lib/api';
import { SettingsProvider, useSettings } from '../src/lib/settings';
import { Form } from '../src/sections/hogar/common';
import { CategoryBars, MonthColumns, niceMax } from '../src/sections/hogar/Charts';
import { parseIngredient } from '../src/sections/hogar/Tabs1';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

/** Núcleo que exige el PIN 4827 para aprobar. */
function pinCore() {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const b = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    if (url === '/api/tools/invoke') return new Response(JSON.stringify({ status: 'pending_approval', approvalId: 'a1', reason: 'x' }));
    sent.push(b);
    if (b.decision !== 'denied' && b.adultPin !== '4827') return new Response(JSON.stringify({ error: b.adultPin ? 'PIN incorrecto' : 'Hace falta un adulto', code: 'adult_pin' }), { status: 403 });
    return new Response(JSON.stringify(b.decision === 'denied' ? { status: 'denied', reason: 'no' } : { status: 'ok', output: 'abierta' }));
  }));
  return sent;
}
const type = (pin: string) => { fireEvent.change(screen.getByLabelText('PIN de adulto'), { target: { value: pin } }); fireEvent.click(screen.getByText('Autorizar')); };

describe('PIN de adulto', () => {
  it('lo pide cuando el núcleo lo exige, repite si está mal y no lo guarda', async () => {
    const sent = pinCore();
    render(<AdultPinHost />);
    const done = core.run('smarthome.sensitive', {});
    await screen.findByText('Hace falta un adulto');
    type('0000');
    await screen.findByText('PIN incorrecto');
    type('4827');
    expect(await done).toBe('abierta');
    expect(sent.map((s) => s.adultPin)).toEqual([undefined, '0000', '4827']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.stringify({ ...localStorage })).not.toContain('4827');
  });
  it('cancelar no hace nada y deja la operación denegada', async () => {
    const sent = pinCore();
    render(<AdultPinHost />);
    const done = core.run('smarthome.sensitive', {}).catch((e: ApiError) => e);
    await screen.findByText('Hace falta un adulto');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(await done).toMatchObject({ code: 'cancelled' });
    expect(sent.at(-1)).toMatchObject({ decision: 'denied' });
  });
});

describe('apariencia', () => {
  function Probe() { const { appearance, update } = useSettings(); return <button type="button" onClick={() => update({ theme: 'light', accent: 'naranja' })}>{appearance.accent}</button>; }
  it('pasa al azul una sola vez y después respeta lo que elija la persona', () => {
    localStorage.setItem('jarvis.appearance', JSON.stringify({ accent: 'naranja', grid: false }));
    const a = render(<SettingsProvider><Probe /></SettingsProvider>);
    fireEvent.click(screen.getByText('azul'));
    expect(document.documentElement.dataset.theme).toBe('light');
    a.unmount();
    render(<SettingsProvider><Probe /></SettingsProvider>);
    expect(screen.getByText('naranja')).toBeTruthy();
  });
});

describe('mapa de agentes', () => {
  const agent = (id: string, o: object = {}) => ({ id, name: id, presence: 'available' as const, label: 'Disponible', activity: null, taskId: null, with: [], paused: false, needsSetup: null, since: null, ...o });
  it('solo se anima quien trabaja de verdad', () => {
    const house: HouseState = { updatedAt: '', core: { state: 'idle', activeTasks: 1, pendingApprovals: 0, lockdown: false }, shared: [], zones: [
      { id: 'pf', name: 'JARVIS PF', active: true, agents: [agent('analista'), agent('sistema', { presence: 'working', label: 'Trabajando', activity: 'Mirar la CPU' })] },
      { id: 'home', name: 'JARVIS HOME', active: true, agents: [agent('cocina', { presence: 'working', paused: true }), agent('compras', { presence: 'waiting', label: 'Esperando' })] }] };
    const { container } = render(<HouseMap house={house} />);
    expect([...container.querySelectorAll('.agent-node')].map((n) => n.getAttribute('data-live'))).toEqual(['false', 'true', 'false', 'false']);
    expect(screen.getByText('Trabajando · Mirar la CPU')).toBeTruthy();
    expect(screen.getByText('Pausado')).toBeTruthy();
  });
});

describe('formularios y gráficos', () => {
  it('convierte los valores: coma decimal, listas, fechas de cumpleaños y vacíos', async () => {
    const got = vi.fn(async () => true);
    render(<Form id="f" initial={{ note: 'algo', room: 'Baño' }} onSubmit={got} submit="Enviar" fields={[{ key: 'amount', label: 'Importe', type: 'number' }, { key: 'tags', label: 'Etiquetas', type: 'list' }, { key: 'birthday', label: 'Cumple', type: 'month-day' }, { key: 'room', label: 'Sala', nullable: true }, { key: 'note', label: 'Nota', type: 'area' }, { key: 'extra', label: 'Extra' }]} />);
    const set = (l: string, value: string) => fireEvent.change(screen.getByLabelText(l), { target: { value } });
    set('Importe', '12,5'); set('Etiquetas', 'a, b,,'); set('Cumple', '4/6'); set('Sala', ''); set('Nota', '');
    fireEvent.click(screen.getByText('Enviar'));
    await waitFor(() => expect(got).toHaveBeenCalledWith({ amount: 12.5, tags: ['a', 'b'], birthday: '06-04', room: null, note: '' }));
  });
  it('lee ingredientes escritos a mano', () => {
    expect(parseIngredient('200 g de arroz')).toEqual({ name: 'arroz', quantity: 200, unit: 'g' });
    expect(parseIngredient('1,5 l leche')).toEqual({ name: 'leche', quantity: 1.5, unit: 'l' });
    expect(parseIngredient('4 huevos')).toEqual({ name: 'huevos', quantity: 4, unit: 'ud' });
    expect(parseIngredient('sal')).toEqual({ name: 'sal', quantity: 1, unit: 'ud' });
  });
  it('gráficos: eje redondo, tabla equivalente y aviso de límite superado', () => {
    expect([0, 0.4, 7, 230, 5000].map(niceMax)).toEqual([1, 0.5, 10, 250, 5000]);
    const pick = vi.fn();
    render(<><MonthColumns data={[{ month: '2026-11', cents: 5000 }, { month: '2026-12', cents: 0 }]} current="2026-12" budget={null} onPick={pick} /><CategoryBars data={[{ category: 'Luz', cents: 9500, previousCents: 0, budgetCents: 9000 }]} /></>);
    fireEvent.click(screen.getByLabelText(/noviembre de 2026: 50,00/));
    expect(pick).toHaveBeenCalledWith('2026-11');
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(/Límite superado/)).toBeTruthy();
  });
});
