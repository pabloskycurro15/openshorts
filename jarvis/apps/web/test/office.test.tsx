import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficeAgent, OfficeState } from '@jarvis/shared';
import { ABOUT, PLAN, ROOM, along, length, plan, route } from '../src/office/layout';

const agent = (id: string, o: Partial<OfficeAgent> = {}): OfficeAgent => ({ id, name: `PF ${id.toUpperCase()}`, role: 'Hace cosas', state: 'off', jobs: [], last: null, missing: [], model: null, error: null, order: { label: `Encargo de ${id}`, note: null, fields: [{ key: 'name', label: 'Negocio', required: true }] }, ...o });
let office: OfficeState;
let reply: () => Promise<{ ok: boolean; status: string | null; found?: { name: string; detail: string }[]; note?: string }>;
const orders: unknown[] = [];
vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<object>()), core: { aiStatus: async () => ({ configured: false }), officeOrder: (id: string, f: unknown) => { orders.push([id, f]); return reply(); }, connectorAction: async () => ({}) } }));
vi.mock('../src/lib/connection', () => ({ useCoreData: (load: () => unknown) => ({ data: String(load).includes('office') ? office : { configured: false }, error: null, refresh: async () => undefined }), useConnection: () => ({ status: 'online', revision: 0 }) }));
vi.mock('../src/voice/VoiceProvider', () => ({ useVoice: () => ({}) }));

async function show(navigate = vi.fn()) {
  const { OfficeSection } = await import('../src/sections/Office');
  const { SettingsProvider } = await import('../src/lib/settings');
  render(<SettingsProvider><OfficeSection navigate={navigate} /></SettingsProvider>);
  return navigate;
}

describe('Casa 3D', () => {
  beforeEach(() => {
    orders.length = 0;
    reply = async () => ({ ok: true, status: null });
    office = { updatedAt: '', on: true, core: { state: 'idle', activeTasks: 0, pendingApprovals: 0, lockdown: false }, helpers: [], events: [], agents: [agent('design'), agent('email-sender', { order: null }), agent('citypulse', { name: 'CityPulse', state: 'unplugged', order: null, missing: ['Su dirección y su clave'] })] };
  });

  it('cada sala tiene su sitio, sin solaparse, y JARVIS está en el centro', () => {
    for (const narrow of [false, true]) {
      const p = plan(narrow);
      const spots = Object.values(p.spots);
      expect(spots).toHaveLength(PLAN.length);
      expect(p.spots.jarvis).toMatchObject({ x: 0, z: 0 });
      for (const a of spots) for (const b of spots) if (a !== b) expect(Math.abs(a.x - b.x) >= ROOM.w || Math.abs(a.z - b.z) >= ROOM.d).toBe(true);
    }
  });

  it('los mensajeros van por los pasillos: nunca atraviesan otra sala', () => {
    for (const narrow of [false, true]) {
      const p = plan(narrow);
      for (const from of [...PLAN, 'persona']) for (const to of [...PLAN, 'persona']) {
        if (from === to) continue;
        const path = route(p, from, to);
        expect(length(path)).toBeGreaterThan(0);
        along(path, 1).forEach((v, k) => { expect(v).toBeCloseTo(path.at(-1)![k]!, 6); });
        for (let i = 0; i <= 200; i++) {
          const [x, z] = along(path, i / 200);
          const inside = Object.values(p.spots).find((s) => Math.abs(x - s.x) < ROOM.w / 2 - 0.01 && Math.abs(z - s.z) < ROOM.d / 2 - 0.01);
          if (inside && inside.id !== from && inside.id !== to) throw new Error(`${from} → ${to} atraviesa ${inside.id}`);
        }
      }
    }
  });

  it('cada sala tiene su propia decoración y dice en qué se basa', async () => {
    const { THEMES } = await import('../src/office/rooms');
    expect(Object.keys(THEMES).sort()).toEqual(PLAN.filter((id) => id !== 'jarvis').sort());
    expect(new Set(Object.values(THEMES).map((t) => t.color)).size).toBe(15);
    expect(Object.keys(ABOUT).sort()).toEqual(Object.keys(THEMES).sort());
  });

  it('sin 3D en el equipo lo dice y la lista enseña lo mismo', async () => {
    office.agents[0] = agent('design', { state: 'working', jobs: [{ from: 'persona', doing: 'Diseñando', about: 'Panadería', detail: null, thinking: false, since: new Date().toISOString() }] });
    await show();
    expect(await screen.findByText(/no puede mostrar la casa en 3D/, undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Trabaja ahora: DESIGN');
    fireEvent.click(screen.getByRole('button', { name: /PF DESIGN/ }));
    expect(screen.getByText('Panadería')).toBeTruthy();
    // Al tocar la lista, la pantalla sube hasta la ficha también sin 3D.
    expect(document.getElementById('casa')).toBeTruthy();
    expect(screen.getByText(/Se lo ha encargado tú mismo|Se lo has encargado tú/)).toBeTruthy();
  }, 15_000);

  it('en reposo no dice que nadie trabaje', async () => {
    await show();
    expect(screen.getByRole('status').textContent).toContain('Nadie tiene trabajo');
    expect(screen.getByText(/Todavía no ha habido movimiento/)).toBeTruthy();
  });

  it('se le encarga trabajo desde su sala y se dice si ha ido bien o no', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /PF DESIGN/ }));
    fireEvent.change(screen.getByLabelText('Negocio'), { target: { value: 'Bar Ejemplo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Encargar' }));
    await screen.findByText(/Hecho/);
    expect(orders).toEqual([['design', { name: 'Bar Ejemplo' }]]);
    reply = async () => { throw new Error('PF DESIGN: no puede'); };
    fireEvent.change(screen.getByLabelText('Negocio'), { target: { value: 'Otro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Encargar' }));
    await screen.findByText('PF DESIGN: no puede');
    expect((screen.getByLabelText('Negocio') as HTMLInputElement).value).toBe('Otro');
  });

  it('a PF EMAIL SENDER no se le encarga nada desde la casa', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: /PF EMAIL-SENDER/ }));
    expect(screen.getByText(/solo envía correos que ya habéis aprobado/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Encargar' })).toBeNull();
  });

  it('CityPulse tiene su sala: sin conectar lleva a Conectores y, conectado, enseña ahí mismo los negocios', async () => {
    const navigate = await show();
    fireEvent.click(screen.getByRole('button', { name: /CityPulse.*Sin conectar/ }));
    expect(screen.queryByRole('button', { name: 'Encargar' })).toBeNull();
    expect(screen.queryByText(/ya habéis aprobado/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ponerlo en Conectores' }));
    expect(navigate).toHaveBeenCalledWith('conectores');
    cleanup();
    office.agents[2] = agent('citypulse', { name: 'CityPulse', state: 'ready' });
    reply = async () => ({ ok: true, status: null, found: [{ name: 'Bar Ficticio', detail: 'Calle Falsa 1' }], note: '1 de 9 posibles' });
    await show();
    fireEvent.click(screen.getByRole('button', { name: /CityPulse.*Conectado/ }));
    expect(screen.getByRole('button', { name: /Abrir su web/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Negocio'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Encargar' }));
    expect(await screen.findByText('Bar Ficticio')).toBeTruthy();
    expect(screen.getByText('1 de 9 posibles')).toBeTruthy();
  });

  it('con los agentes apagados la casa está cerrada y lleva a Conectores', async () => {
    office = { ...office, on: false, agents: [] };
    const navigate = await show();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Conectores' }));
    await waitFor(() => { expect(navigate).toHaveBeenCalledWith('conectores'); });
  });
});
