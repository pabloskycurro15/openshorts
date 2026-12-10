import { DEFAULT_EXTRAS } from '../../src/domain/extras';
import { forecastLoad, proposeDayPlan, rankNext } from '../../src/domain/planning';
import { NO_RECURRENCE, type Occurrence, type Reminder } from '../../src/domain/types';

const DAY = '2026-12-10';
let n = 0;
function rem(p: Partial<Reminder>): Reminder {
  n++;
  return {
    ...DEFAULT_EXTRAS,
    id: p.id ?? `r${n}`,
    title: p.title ?? `Tarea ${n}`,
    notes: '',
    category: 'other',
    priority: 'medium',
    startDate: p.date ?? DAY,
    date: DAY,
    time: '10:00',
    recurrence: { ...NO_RECURRENCE },
    status: 'pending',
    completedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...p,
  };
}
const occ = (r: Reminder): Occurrence => ({ reminder: r, date: r.date, time: r.time, completed: false });
const WD = { start: '09:00', end: '21:00', capacityMin: 360 };

describe('planificador del día', () => {
  test('un solapamiento se resuelve con el hueco más cercano a su hora, no al principio del día', () => {
    const a = rem({ id: 'a', time: '18:00', priority: 'high' });
    const b = rem({ id: 'b', time: '18:00', priority: 'low' });
    const plan = proposeDayPlan(DAY, [a, b].map(occ), [], WD, null);
    const byId = Object.fromEntries(plan.items.map((i) => [i.reminderId, i]));
    expect(byId.a.changed).toBe(false);
    expect(byId.b.after.time).toBe('18:30');
  });

  test('resuelve un solapamiento moviendo la de menor prioridad, sin tocar el horario fijo', () => {
    const fixed = rem({ id: 'fijo', time: '10:00', durationMin: 60, locked: true, priority: 'low' });
    const high = rem({ id: 'alta', time: '10:30', durationMin: 30, priority: 'high' });
    const low = rem({ id: 'baja', time: '10:30', durationMin: 30, priority: 'low' });
    const plan = proposeDayPlan(DAY, [fixed, high, low].map(occ), [], WD, null);
    expect(plan.conflicts.length).toBeGreaterThan(0);
    const byId = Object.fromEntries(plan.items.map((i) => [i.reminderId, i]));
    expect(byId.fijo.changed).toBe(false);
    expect(byId.fijo.fixed).toBe(true);
    // Ninguna tarea movible queda solapada con el bloque fijo 10:00-11:00.
    for (const id of ['alta', 'baja']) {
      const t = byId[id].after.time;
      expect(t < '10:00' || t >= '11:00').toBe(true);
    }
    // La de mayor prioridad consigue el primer hueco.
    expect(byId.alta.after.time < byId.baja.after.time).toBe(true);
  });

  test('las repetitivas no se mueven y lo atrasado se trae a hoy', () => {
    const rep = rem({ id: 'rep', time: '09:00', recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } });
    const late = rem({ id: 'late', date: '2026-12-08', time: '18:00', priority: 'high' });
    const plan = proposeDayPlan(DAY, [occ(rep)], [late], WD, null);
    const byId = Object.fromEntries(plan.items.map((i) => [i.reminderId, i]));
    expect(byId.rep.fixed).toBe(true);
    expect(byId.rep.reason).toMatch(/repite/);
    expect(byId.late.after.date).toBe(DAY);
    expect(byId.late.reason).toMatch(/Atrasada 2 días/);
  });

  test('hoy: lo que ya pasó se mueve a después de ahora; si no cabe, pasa a mañana', () => {
    const past = rem({ id: 'pasada', time: '08:00' });
    const big = rem({ id: 'grande', time: '20:00', durationMin: 600 });
    const plan = proposeDayPlan(DAY, [past, big].map(occ), [], WD, 19 * 60 + 2);
    const byId = Object.fromEntries(plan.items.map((i) => [i.reminderId, i]));
    expect(byId.pasada.after.time >= '19:05').toBe(true);
    expect(byId.grande.after.date).toBe('2026-12-11');
  });

  test('no propone cambios si todo cabe', () => {
    const plan = proposeDayPlan(DAY, [rem({ time: '10:00' }), rem({ time: '12:00' })].map(occ), [], WD, null);
    expect(plan.changes).toBe(0);
  });
});

describe('predicción de sobrecarga', () => {
  test('marca el día sobrecargado y sugiere mover una tarea de baja prioridad al día más ligero', () => {
    const heavy = Array.from({ length: 5 }, (_, i) => rem({ time: `1${i}:00`, durationMin: 90, priority: i === 0 ? 'low' : 'high' }));
    const { days, advice } = forecastLoad(heavy.map(occ), DAY, 3, 360);
    expect(days[0].level).toBe('overloaded');
    expect(days[1].level).toBe('free');
    expect(advice[0].move?.reminderId).toBe(heavy[0].id);
    expect(advice[0].move?.to).toBe('2026-12-11');
    expect(advice[0].text).not.toMatch(/deberías|mal/i);
  });
});

describe('¿qué hago primero?', () => {
  test('prioriza lo atrasado y urgente, con motivos', () => {
    const list = [rem({ id: 'luego', date: '2026-12-12' }), rem({ id: 'atrasada', date: '2026-12-08' }), rem({ id: 'urgente', priority: 'urgent', time: '10:30' })];
    const ranked = rankNext(list, DAY, 10 * 60, 3);
    expect(ranked[0].reminder.id).not.toBe('luego');
    expect(ranked.map((r) => r.reminder.id)).toContain('atrasada');
    expect(ranked.find((r) => r.reminder.id === 'urgente')?.reasons).toContain('Es urgente');
  });
});
