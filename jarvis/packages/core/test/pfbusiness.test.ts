import { afterEach, describe, expect, it } from 'vitest';
import type { Principal } from '@jarvis/shared';
import { createJarvis, type Jarvis } from '../src/app';
import { loadConfig } from '../src/kernel/config';
import { tmpDir } from './helpers';

const USER: Principal = { kind: 'user', id: 'owner' };
const running: Jarvis[] = [];
afterEach(async () => { for (const j of running.splice(0)) await j.stop(); });

/** Mismo formato que exporta la app, con datos inventados. */
const copy = () => ({
  version: 2, theme: 'dark', savings: 1000, goal: 5000, seeded: true, created: '2026-01-01',
  movements: [
    { id: 'a', concept: 'Web de prueba', amount: 700, type: 'income', date: '2026-03-02', category: 'Webs', project: 'Panadería Ficticia', notes: '' },
    { id: 'b', concept: 'Dominio', amount: 12.1, type: 'expense', date: '2026-03-03', category: 'Herramientas', project: 'Panadería Ficticia', notes: '' },
    { id: 'auto-v-1', concept: 'Vinted: Libro', amount: 0.2, type: 'income', date: '2026-04-01', category: 'Vinted', project: 'Vinted', notes: '', auto: true },
  ],
  projects: [{ id: 'p', name: 'Panadería Ficticia', status: 'En desarrollo', url: '', budget: 700, created: '2026-01-01', target: '', notes: '', tasks: [] }, { id: 'q', name: 'Otro', status: 'Entregado' }],
  items: [{ id: '1', name: 'Libro', status: 'Vendido', price: 3, cost: 2.8, expenses: 0, soldDate: '2026-04-01' }],
  nfc: { stock: 4, operations: [{ id: 'n', type: 'purchase', units: 4, price: 0, note: '', date: '2026-02-01' }] },
  videos: [], goals: [{ id: 'g', name: 'Ahorrar', status: 'En marcha', amount: 5000, progress: 10, due: '2027-12-31', description: '' }],
  tasks: [{ id: 't', name: 'Llamar', priority: 'Alta', due: '', project: 'Personal', status: 'Pendiente', done: false }, { id: 'u', name: 'Hecha', priority: 'Baja', due: '', project: 'Personal', status: 'Completada', done: true }],
});

describe('PF Business', () => {
  it('sin copia no se activa; con copia responde con cuentas exactas y la fecha de los datos', async () => {
    const j = createJarvis(loadConfig({}, { dataDir: tmpDir(), logLevel: 'silent' }), { dbFile: ':memory:' });
    running.push(j);
    await j.start();
    expect(await j.connectors.enable(USER, 'pfbusiness')).toMatchObject({ ok: false, detail: expect.stringMatching(/carga la copia/) });
    await expect(j.connectors.action(USER, 'pfbusiness', 'import', { data: { hola: 1 } })).rejects.toThrow(/no es una copia/);
    const exportedAt = new Date(Date.now() - 10 * 86_400_000).toISOString();
    expect(await j.connectors.action(USER, 'pfbusiness', 'import', { data: copy(), exportedAt })).toEqual({ movements: 3, projects: 2, tasks: 2 });
    expect((await j.connectors.enable(USER, 'pfbusiness')).ok).toBe(true);

    const call = async (t: string, a: unknown = {}) => { const r = await j.tools.invoke(USER, t, a); if (r.status !== 'ok') throw new Error(JSON.stringify(r)); return r.output; };
    expect(await call('pfbusiness.summary')).toMatchObject({ available: 1688.1, income: 700.2, expenses: 12.1, pendingTasks: 1, daysOld: 10, projects: { 'En desarrollo': 1, Entregado: 1 }, note: expect.stringMatching(/Conviene cargar una nueva/) });
    expect(await call('pfbusiness.movements', { project: 'panaderia', type: 'expense' })).toMatchObject({ count: 1, expenses: 12.1, income: 0 });
    expect(await call('pfbusiness.projects', { status: 'entregado' })).toMatchObject({ count: 1 });
    expect(await call('pfbusiness.tasks')).toMatchObject({ count: 1, tasks: [{ name: 'Llamar' }] });
    expect(await call('pfbusiness.activities', { kind: 'nfc' })).toMatchObject({ stock: 4 });

    // Son sus cuentas: no pasan por el modelo gratuito, y guardadas van cifradas.
    expect(j.tools.isPrivateCall('pfbusiness.summary', {})).toBe(true);
    expect(JSON.stringify(j.db.prepare('SELECT * FROM settings').all())).not.toContain('Ficticia');
    await j.connectors.deleteCredentials(USER, 'pfbusiness');
    expect(j.connectors.list().find((c) => c.id === 'pfbusiness')).toMatchObject({ enabled: false, status: { exportedAt: null } });
  });
});
