import { DEFAULT_EXTRAS } from '../../src/domain/extras';
import { ALARM_RINGS, alarmKey, planNotifications, reconcile, channelFor, CHANNELS } from '../../src/services/notifications/planner';
import { NotificationSync } from '../../src/services/notifications/NotificationSync';
import type { Reminder } from '../../src/domain/types';
import { FakeGateway } from '../helpers/fakes';

const now = new Date(2026, 11, 8, 10, 0);
const prefs = { sound: true, vibration: true };
const opts = { maxTotal: 64, horizonDays: 60, maxPerReminder: 30 };

function reminder(p: Partial<Reminder>): Reminder {
  return {
    id: 'r1', title: 'T', notes: '', category: 'other', priority: 'medium', startDate: '2026-12-08', date: '2026-12-08',
    time: '18:00', recurrence: { freq: 'none', interval: 1, weekdays: [], until: null }, status: 'pending',
    completedAt: null, createdAt: '', updatedAt: '', ...DEFAULT_EXTRAS, ...p,
  };
}

describe('planificación de notificaciones', () => {
  test('omite apariciones pasadas y completados', () => {
    const plan = planNotifications(
      [reminder({ id: 'past', time: '09:00' }), reminder({ id: 'done', status: 'completed' }), reminder({ id: 'ok' })],
      now, prefs, opts,
    );
    expect(plan.map((p) => p.reminderId)).toEqual(['ok']);
  });

  test('repetitivo diario genera varias apariciones dentro del horizonte', () => {
    const plan = planNotifications(
      [reminder({ recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } })],
      now, prefs, { ...opts, maxPerReminder: 5 },
    );
    expect(plan.map((p) => p.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
  });

  test('respeta el límite global (iOS: 64) priorizando las más cercanas', () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      reminder({ id: `d${i}`, time: `1${i}:30`, recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } }),
    );
    const plan = planNotifications(many, now, prefs, opts);
    expect(plan).toHaveLength(64);
    for (let i = 1; i < plan.length; i++) expect(+plan[i].fireAt).toBeGreaterThanOrEqual(+plan[i - 1].fireAt);
  });

  test('identificadores deterministas', () => {
    const a = planNotifications([reminder({})], now, prefs, opts);
    const b = planNotifications([reminder({})], now, prefs, opts);
    expect(a[0].identifier).toBe(b[0].identifier);
    const c = planNotifications([reminder({ title: 'Otro' })], now, prefs, opts);
    expect(c[0].identifier).not.toBe(a[0].identifier);
  });

  test('canal según preferencias de sonido y vibración', () => {
    expect(channelFor({ sound: true, vibration: true })).toBe(CHANNELS.soundVibration);
    expect(channelFor({ sound: false, vibration: true })).toBe(CHANNELS.vibration);
    expect(channelFor({ sound: true, vibration: false })).toBe(CHANNELS.sound);
    expect(channelFor({ sound: false, vibration: false })).toBe(CHANNELS.silent);
  });

  test('la conciliación no toca identificadores ajenos y limpia pospuestos huérfanos', () => {
    const desired = planNotifications([reminder({})], now, prefs, opts);
    const plan = reconcile(
      ['otro-modulo', 'rem:viejo:2026-12-01T10:00:x', `snooze:r1:${now.getTime() + 60000}`, `snooze:borrado:${now.getTime() + 60000}`],
      desired, new Set(['r1']), now,
    );
    expect(plan.toCancel).toEqual(['rem:viejo:2026-12-01T10:00:x', `snooze:borrado:${now.getTime() + 60000}`]);
    expect(plan.toSchedule).toHaveLength(1);
  });
});

describe('NotificationSync', () => {
  test('sincronizar dos veces es idempotente', async () => {
    const gw = new FakeGateway();
    const sync = new NotificationSync(gw, () => prefs, opts, () => now);
    const rs = [reminder({ recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } })];
    const r1 = await sync.sync(rs);
    const r2 = await sync.sync(rs);
    expect(r1.scheduled).toBe(30);
    expect(r2.scheduled).toBe(0);
    expect(r2.kept).toBe(30);
    expect(r2.cancelled).toBe(0);
  });

  test('llamadas concurrentes se serializan sin duplicar', async () => {
    const gw = new FakeGateway();
    const sync = new NotificationSync(gw, () => prefs, opts, () => now);
    const rs = [reminder({})];
    await Promise.all([sync.sync(rs), sync.sync(rs), sync.sync(rs)]);
    expect(gw.scheduled.size).toBe(1);
    expect(gw.scheduleCalls).toBe(1);
  });

  test('cambiar preferencias reprograma en el canal nuevo', async () => {
    const gw = new FakeGateway();
    let p = { sound: true, vibration: true };
    const sync = new NotificationSync(gw, () => p, opts, () => now);
    await sync.sync([reminder({})]);
    p = { sound: false, vibration: false };
    const rep = await sync.sync([reminder({})]);
    expect(rep.cancelled).toBe(1);
    expect([...gw.scheduled.values()][0].channelId).toBe(CHANNELS.silent);
  });

  test('posponer crea un aviso único que se limpia al completar', async () => {
    const gw = new FakeGateway();
    const sync = new NotificationSync(gw, () => prefs, opts, () => now);
    const r = reminder({});
    const at = await sync.snooze(r, 10);
    expect(at.getTime() - now.getTime()).toBe(600000);
    expect([...gw.scheduled.keys()].some((k) => k.startsWith('snooze:r1:'))).toBe(true);
    await sync.sync([{ ...r, status: 'completed' }]);
    expect(gw.scheduled.size).toBe(0);
  });
  test('los urgentes insisten como una alarma; los demás avisan una vez', () => {
    const plan = planNotifications([reminder({ id: 'u', priority: 'urgent' }), reminder({ id: 'n' })], now, prefs, opts);
    const urgent = plan.filter((p) => p.reminderId === 'u');
    expect(urgent.map((u) => (+u.fireAt - +urgent[0].fireAt) / 60_000)).toEqual(ALARM_RINGS);
    expect(new Set(urgent.map((p) => p.identifier)).size).toBe(ALARM_RINGS.length);
    expect(plan.filter((p) => p.reminderId === 'n')).toHaveLength(1);
  });

  test('alarma: abrir la app a mitad conserva los avisos que faltan y pararla los quita', () => {
    const r = reminder({ id: 'u', priority: 'urgent' });
    const start = planNotifications([r], now, prefs, opts)[0].fireAt;
    const mid = new Date(+start + 90_000);
    expect(planNotifications([r], mid, prefs, opts).map((n) => (+n.fireAt - +start) / 60_000)).toEqual([2, 3, 5]);
    expect(planNotifications([r], mid, prefs, { ...opts, stopped: new Set([alarmKey('u', r.date, r.time)]) })).toHaveLength(0);
  });

  test('alarma repetitiva: solo las primeras apariciones insisten con todos los avisos', () => {
    const plan = planNotifications([reminder({ id: 'u', priority: 'urgent', recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } })], now, prefs, { ...opts, maxTotal: 200, maxPerReminder: 5 });
    const perDay = [...new Set(plan.map((n) => n.date))].map((d) => plan.filter((n) => n.date === d).length);
    expect(perDay).toEqual([5, 5, 5, 2, 2]);
  });
});
