import { addDays, monthMatrix, toInstant, weekdayOf } from '../../src/domain/dates';
import {
  describeRecurrence,
  firstOccurrenceOnOrAfter,
  isOccurrence,
  nextOccurrenceAfter,
  occurrencesBetween,
} from '../../src/domain/recurrence';
import type { Recurrence } from '../../src/domain/types';

const rule = (r: Partial<Recurrence>, startDate = '2026-01-31') => ({
  startDate,
  recurrence: { freq: 'none', interval: 1, weekdays: [], until: null, ...r } as Recurrence,
});

describe('fechas locales', () => {
  test('días de la semana', () => {
    expect(weekdayOf('2026-12-08')).toBe(2); // martes
    expect(weekdayOf('1970-01-01')).toBe(4);
  });

  test('sumar días atraviesa cambios de hora sin saltos', () => {
    // En Europe/Madrid el horario de verano termina el 25-10-2026.
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  test('la hora de pared se mantiene tras el cambio de hora', () => {
    const before = toInstant('2026-03-28', '08:00');
    const after = toInstant('2026-03-30', '08:00');
    expect(before.getHours()).toBe(8);
    expect(after.getHours()).toBe(8);
    // Entre ambos hay 47 h reales, no 48, por el salto de primavera.
    expect((after.getTime() - before.getTime()) / 3_600_000).toBe(47);
  });

  test('hora inexistente por DST se desplaza hacia delante, no se pierde', () => {
    const d = toInstant('2026-03-29', '02:30');
    expect(d.getHours()).toBe(3);
  });

  test('matriz mensual empieza en lunes', () => {
    const m = monthMatrix(2026, 12);
    expect(m[0][0]).toBe('2026-11-30');
    expect(m.flat()).toContain('2026-12-31');
  });
});

describe('repeticiones', () => {
  test('sin repetición: solo la fecha inicial', () => {
    const r = rule({ freq: 'none' }, '2026-12-10');
    expect(firstOccurrenceOnOrAfter(r, '2026-12-01')).toBe('2026-12-10');
    expect(nextOccurrenceAfter(r, '2026-12-10')).toBeNull();
  });

  test('cada día', () => {
    const r = rule({ freq: 'daily' }, '2026-12-08');
    expect(occurrencesBetween(r, '2026-12-08', '2026-12-11')).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
  });

  test('cada 3 días, alineado con el ancla', () => {
    const r = rule({ freq: 'daily', interval: 3 }, '2026-12-01');
    expect(firstOccurrenceOnOrAfter(r, '2026-12-05')).toBe('2026-12-07');
    expect(isOccurrence(r, '2026-12-04')).toBe(true);
    expect(isOccurrence(r, '2026-12-05')).toBe(false);
  });

  test('días concretos de la semana (lunes y miércoles) empezando un martes', () => {
    const r = rule({ freq: 'weekly', weekdays: [1, 3] }, '2026-12-08');
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-21')).toEqual(['2026-12-09', '2026-12-14', '2026-12-16', '2026-12-21']);
  });

  test('cada 2 semanas', () => {
    const r = rule({ freq: 'weekly', interval: 2, weekdays: [5] }, '2026-12-04');
    expect(occurrencesBetween(r, '2026-12-01', '2027-01-10')).toEqual(['2026-12-04', '2026-12-18', '2027-01-01']);
  });

  test('semanal sin días usa el día de inicio', () => {
    const r = rule({ freq: 'weekly' }, '2026-12-08');
    expect(nextOccurrenceAfter(r, '2026-12-08')).toBe('2026-12-15');
  });

  test('mensual el día 31 se ajusta a meses cortos sin derivar', () => {
    const r = rule({ freq: 'monthly' }, '2026-01-31');
    expect(occurrencesBetween(r, '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  test('mensual en año bisiesto', () => {
    const r = rule({ freq: 'monthly', interval: 12 }, '2024-02-29');
    expect(occurrencesBetween(r, '2024-01-01', '2028-12-31')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  });

  test('fecha de finalización inclusiva', () => {
    const r = rule({ freq: 'daily', until: '2026-12-10' }, '2026-12-08');
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-31')).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
    expect(nextOccurrenceAfter(r, '2026-12-10')).toBeNull();
  });

  test('búsqueda lejana es eficiente (ancla antigua)', () => {
    const r = rule({ freq: 'monthly', interval: 1 }, '2000-01-15');
    expect(firstOccurrenceOnOrAfter(r, '2026-12-16')).toBe('2027-01-15');
  });

  test('descripciones legibles', () => {
    expect(describeRecurrence(rule({ freq: 'daily' }))).toBe('Cada día');
    expect(describeRecurrence(rule({ freq: 'weekly', weekdays: [3, 1] }))).toBe('Cada semana: lunes, miércoles');
    expect(describeRecurrence(rule({ freq: 'daily', interval: 2, until: '2027-01-05' }))).toBe('Cada 2 días hasta el 05/01/2027');
  });
});
