import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const status = {
  on: true, keys: {}, notices: [{ at: '2026-12-23T10:00:00Z', from: 'research', title: 'Precios de cursos', needsYou: true }], agency: null, prices: null, units: { web: 'proyecto', reservas: 'mes' }, citypulse: false, realSending: false, pdf: true,
  ai: { on: false, model: '', perAgent: {}, best: { commerce: 'claude-opus-5-5', research: 'gpt-6.1-terra' }, monthlyUsd: 2, uses: ['commerce', 'research'], spentUsd: 0, byAgent: {}, error: null },
  agents: [
    { id: 'commerce', name: 'PF COMMERCE', role: 'Ventas', missing: ['Tus precios'], installed: true, running: true, starting: false, busy: false, lastError: null },
    { id: 'research', name: 'PF RESEARCH', role: 'Investiga', missing: [], installed: true, running: false, starting: false, busy: false, lastError: null },
  ],
};
vi.mock('../src/lib/connection', async () => {
  const { useEffect, useState } = await import('react');
  return { useCoreData: (load: () => Promise<unknown>) => { const [data, set] = useState<unknown>(null); useEffect(() => { void load().then(set); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return { data, error: null, refresh: async () => undefined }; } };
});
const { PfAgents } = await import('../src/components/PfAgents');
const { core } = await import('../src/lib/api');
afterEach(() => vi.restoreAllMocks());

const provider = (id: string, configured: boolean) => ({ id, name: id, configured, keyUpdatedAt: null, keyUrl: 'https://example.test' });
const model = (id: string, prov: string, output: number) => ({ id, provider: prov, label: id, description: '', price: { input: 1, output, cacheRead: 0, cacheWrite: 0 } });
const aiStatus = { providers: [provider('anthropic', true), provider('openai', false), provider('google', true), provider('ollama', false)], models: [model('claude-opus-5-5', 'anthropic', 20), model('claude-sonnet-5-5', 'anthropic', 10), model('gpt-6.1-terra', 'openai', 5), model('gemini-3.5-flash-lite', 'google', 0)], settings: { monthlyLimitUsd: 5 } };

describe('Agentes PF en la interfaz', () => {
  it('enseña el estado real, guarda claves iguales y precios completos, y abre el panel', async () => {
    const calls: [string, unknown][] = [];
    vi.spyOn(core, 'connectorAction').mockImplementation(async (_id, name, body) => { if (name === 'status') return status as never; calls.push([name, body]); return (name === 'open' ? { url: 'http://127.0.0.1:1/__jarvis?k=x' } : { ok: true }) as never; });
    vi.spyOn(core, 'aiStatus').mockResolvedValue(aiStatus as never);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<PfAgents navigate={() => undefined} />);
    expect(await screen.findByText('Falta: Tus precios')).toBeTruthy();
    // Dos formularios con la misma clave de React se multiplicaban en pantalla al guardar.
    expect(errors.mock.calls.flat().join(' ')).not.toContain('same key');
    expect(screen.getByText('Encendido')).toBeTruthy();
    expect(screen.getByText('En reposo')).toBeTruthy();
    expect(screen.getByText('Precios de cursos')).toBeTruthy();

    const [save] = screen.getAllByText('Guardar clave') as [HTMLElement];
    fireEvent.change(screen.getAllByLabelText('Nombre')[0]!, { target: { value: 'Ana' } });
    fireEvent.change(screen.getAllByLabelText('Clave')[0]!, { target: { value: 'una-clave-larga' } });
    fireEvent.change(screen.getAllByLabelText('Repítela')[0]!, { target: { value: 'otra-clave-larga' } });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getAllByLabelText('Repítela')[0]!, { target: { value: 'una-clave-larga' } });
    fireEvent.click(save);
    await waitFor(() => expect(calls).toContainEqual(['setKey', { name: 'Ana', key: 'una-clave-larga', role: 'usuario' }]));
    await waitFor(() => expect((screen.getAllByLabelText('Clave')[0] as HTMLInputElement).value).toBe(''));

    fireEvent.change(screen.getAllByLabelText('Desde')[0]!, { target: { value: '900' } });
    fireEvent.change(screen.getAllByLabelText('Hasta')[0]!, { target: { value: '400' } });
    fireEvent.click(screen.getByText('Guardar precios'));
    expect(screen.getByRole('alert').textContent).toContain('Página web');
    fireEvent.change(screen.getAllByLabelText('Desde')[0]!, { target: { value: '399,5' } });
    fireEvent.click(screen.getByText('Guardar precios'));
    await waitFor(() => expect(calls).toContainEqual(['savePrices', { services: { web: { min: 399.5, max: 400 } } }]));

    fireEvent.click(screen.getAllByText('Abrir panel')[0]!);
    await waitFor(() => expect(open).toHaveBeenCalledWith('http://127.0.0.1:1/__jarvis?k=x', '_blank', 'noopener'));
  });

  it('IA de los agentes: propone un modelo con clave, avisa con Gemini gratis y guarda modelo, excepciones y tope', async () => {
    const calls: [string, unknown][] = [];
    vi.spyOn(core, 'connectorAction').mockImplementation(async (_id, name, body) => { if (name === 'status') return status as never; calls.push([name, body]); return { ok: true } as never; });
    vi.spyOn(core, 'aiStatus').mockResolvedValue(aiStatus as never);
    render(<PfAgents navigate={() => undefined} />);
    fireEvent.click(await screen.findByLabelText(/Dejar que los agentes usen IA/));
    const all = screen.getByLabelText('Modelo general') as HTMLSelectElement;
    expect(all.value).toBe('claude-sonnet-5-5');
    expect([...all.options].find((o) => o.value === 'gpt-6.1-terra')!.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('PF COMMERCE'), { target: { value: 'gemini-3.5-flash-lite' } });
    expect(screen.getByText(/^Gemini gratis: Google puede usar/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('PF COMMERCE'), { target: { value: 'off' } });
    fireEvent.change(screen.getByLabelText(/Tope al mes/), { target: { value: '1,5' } });
    fireEvent.click(screen.getAllByText('Guardar').at(-1)!);
    await waitFor(() => expect(calls).toContainEqual(['saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: { commerce: '' }, monthlyUsd: 1.5 }]));

    // El reparto recomendado pone un modelo a cada agente y dice qué clave falta.
    fireEvent.click(screen.getByText('Usar el reparto recomendado'));
    expect(screen.getByText(/Falta la clave de gpt-6.1-terra/).textContent).toContain('PF RESEARCH');
    fireEvent.click(screen.getAllByText('Guardar').at(-1)!);
    await waitFor(() => expect(calls).toContainEqual(['saveAi', { on: true, model: 'claude-sonnet-5-5', perAgent: { commerce: 'claude-opus-5-5', research: 'gpt-6.1-terra' }, monthlyUsd: 1.5 }]));
  });
});
