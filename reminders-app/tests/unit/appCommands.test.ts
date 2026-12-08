import { interpretCommand, interpretLocally } from '../../src/ai/commands';
import { AssistantEngine } from '../../src/ai/AssistantEngine';
import { createTestService } from '../helpers/fakes';

const NOW = new Date(2026, 11, 8, 10, 0);

describe('órdenes sobre la app (sin IA)', () => {
  test('navegación', () => {
    expect(interpretLocally('abre el calendario', NOW)).toMatchObject({ type: 'navigate', screen: 'calendar' });
    expect(interpretLocally('ve a los ajustes de notificaciones', NOW)).toMatchObject({ type: 'navigate', screen: 'notifications' });
  });
  test('ajustes', () => {
    expect(interpretLocally('pon el modo oscuro', NOW)).toEqual({ type: 'set_setting', change: { key: 'theme', value: 'dark' } });
    expect(interpretLocally('desactiva la vibración', NOW)).toEqual({ type: 'set_setting', change: { key: 'vibration', value: false } });
    expect(interpretLocally('pon el color rosa', NOW)).toEqual({ type: 'set_setting', change: { key: 'accent', value: '#FF5C8A' } });
  });
  test('consultas', () => {
    expect(interpretLocally('qué tengo vencido', NOW)).toEqual({ type: 'list_overdue' });
    expect(interpretLocally('busca dentista', NOW)).toEqual({ type: 'search', target: 'dentista' });
    expect(interpretLocally('sincroniza', NOW)).toEqual({ type: 'sync_now' });
  });
  test('respuesta del modelo: valida pantalla y ajuste', () => {
    expect(interpretCommand({ intent: 'navigate', screen: 'nope' }, NOW).type).toBe('unknown');
    expect(interpretCommand({ intent: 'set_setting', setting: { key: 'accent', value: 'lima' } }, NOW)).toEqual({
      type: 'set_setting',
      change: { key: 'accent', value: '#B8F35A' },
    });
    expect(interpretCommand({ intent: 'set_setting', setting: { key: 'sound', value: 'yes' } }, NOW).type).toBe('unknown');
  });
});

describe('motor: efectos sobre la app', () => {
  async function setup(syncNow?: () => Promise<string>) {
    const ctx = await createTestService(NOW);
    const engine = new AssistantEngine({
      service: ctx.service,
      getTransport: () => null,
      now: () => NOW,
      timeZone: () => 'Europe/Madrid',
      defaultTime: () => '09:00',
      organizerConsent: () => false,
      syncNow,
    });
    return { ...ctx, engine };
  }

  test('navegar y cambiar ajustes devuelven efectos, sin tocar recordatorios', async () => {
    const { engine, service } = await setup();
    const nav = await engine.handle('abre el calendario');
    expect(nav.effects?.navigate?.screen).toBe('calendar');
    const set = await engine.handle('quita el sonido');
    expect(set.effects?.settings).toEqual({ key: 'sound', value: false });
    expect(await service.getReminders()).toHaveLength(0);
  });

  test('buscar y vencidos', async () => {
    const { engine, service } = await setup();
    await service.createReminder({ title: 'Cita con el dentista', date: '2026-12-10', time: '17:00' });
    await service.createReminder({ title: 'Entregar trabajo', date: '2026-12-07', time: '09:00' });
    expect((await engine.handle('busca dentista')).reminders).toHaveLength(1);
    const overdue = await engine.handle('qué tengo vencido');
    expect(overdue.reminders?.[0].title).toBe('Entregar trabajo');
  });

  test('sincronizar: sin configurar lo dice; configurada llama al servicio', async () => {
    expect((await (await setup()).engine.handle('sincroniza')).text).toMatch(/no está configurada/);
    const sync = jest.fn(async () => 'Sincronizado.');
    expect((await (await setup(sync)).engine.handle('sincroniza')).text).toBe('Sincronizado.');
    expect(sync).toHaveBeenCalledTimes(1);
  });
});

describe('prioridad: órdenes de la app frente a crear', () => {
  const { interpretAppCommandLocally } = jest.requireActual('../../src/ai/commands') as typeof import('../../src/ai/commands');
  test('"pon el color rosa" es un ajuste, no un recordatorio', () => {
    expect(interpretAppCommandLocally('pon el color rosa')?.type).toBe('set_setting');
  });
  test('las frases de crear no se confunden', () => {
    expect(interpretAppCommandLocally('Tengo un examen de matemáticas el viernes')).toBeNull();
    expect(interpretAppCommandLocally('Recuérdame comprar pintura color verde mañana')).toBeNull();
  });
});
