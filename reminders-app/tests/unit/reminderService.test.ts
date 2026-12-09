import { DEFAULT_EXTRAS } from '../../src/domain/extras';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SqliteReminderRepository } from '../../src/data/ReminderRepository';
import { AppError } from '../../src/utils/errors';
import { createTestDatabase } from '../helpers/nodeSqlite';
import { createTestService } from '../helpers/fakes';

describe('ReminderService · CRUD', () => {
  test('crear valida, persiste y programa la notificación', async () => {
    const { service, gateway, repo } = await createTestService();
    const r = await service.createReminder({ title: '  Estudiar   inglés ', date: '2026-12-09', time: '18:00', category: 'study' });
    expect(r.title).toBe('Estudiar inglés');
    expect(r.status).toBe('pending');
    expect(await repo.get(r.id)).toEqual(r);
    const notes = gateway.forReminder(r.id);
    expect(notes).toHaveLength(1);
    expect(notes[0].fireAt).toEqual(new Date(2026, 11, 9, 18, 0));
  });

  test('crear rechaza datos no válidos', async () => {
    const { service } = await createTestService();
    await expect(service.createReminder({ title: '', date: '2026-12-09', time: '18:00' })).rejects.toBeInstanceOf(AppError);
    await expect(service.createReminder({ title: 'x', date: '2026-02-30', time: '18:00' })).rejects.toMatchObject({ code: 'validation' });
    await expect(service.createReminder({ title: 'x', date: '2026-12-09', time: '25:00' })).rejects.toMatchObject({ code: 'validation' });
  });

  test('editar la hora reemplaza la notificación (sin duplicados)', async () => {
    const { service, gateway } = await createTestService();
    const r = await service.createReminder({ title: 'Cita', date: '2026-12-09', time: '18:00' });
    await service.updateReminder(r.id, { time: '19:30' });
    const notes = gateway.forReminder(r.id);
    expect(notes).toHaveLength(1);
    expect(notes[0].time).toBe('19:30');
  });

  test('editar el título actualiza el contenido de la notificación', async () => {
    const { service, gateway } = await createTestService();
    const r = await service.createReminder({ title: 'Cita', date: '2026-12-09', time: '18:00' });
    await service.updateReminder(r.id, { title: 'Cita médica' });
    expect(gateway.forReminder(r.id).map((n) => n.title)).toEqual(['Cita médica']);
  });

  test('eliminar borra datos y cancela notificaciones', async () => {
    const { service, gateway, repo } = await createTestService();
    const r = await service.createReminder({ title: 'Borrar', date: '2026-12-09', time: '18:00', recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } });
    expect(gateway.forReminder(r.id).length).toBeGreaterThan(1);
    await service.deleteReminder(r.id);
    expect(await repo.get(r.id)).toBeNull();
    expect(gateway.forReminder(r.id)).toHaveLength(0);
  });

  test('eliminar uno inexistente lanza not_found', async () => {
    const { service } = await createTestService();
    await expect(service.deleteReminder('nope')).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('ReminderService · completar y repeticiones', () => {
  test('completar uno simple lo marca y cancela el aviso', async () => {
    const { service, gateway } = await createTestService();
    const r = await service.createReminder({ title: 'Entregar trabajo', date: '2026-12-09', time: '09:00' });
    const done = await service.completeReminder(r.id);
    expect(done.status).toBe('completed');
    expect(done.completedAt).not.toBeNull();
    expect(gateway.forReminder(r.id)).toHaveLength(0);
    const summary = await service.getDaySummary();
    expect(summary.pendingCount).toBe(0);
  });

  test('completar uno diario avanza al día siguiente sin duplicar avisos', async () => {
    const { service, gateway } = await createTestService(new Date(2026, 11, 8, 7, 0));
    const r = await service.createReminder({
      title: 'Preparar la mochila',
      date: '2026-12-08',
      time: '08:00',
      recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null },
    });
    const before = gateway.forReminder(r.id);
    expect(before[0].date).toBe('2026-12-08');
    const next = await service.completeReminder(r.id);
    expect(next.status).toBe('pending');
    expect(next.date).toBe('2026-12-09');
    const after = gateway.forReminder(r.id);
    expect(after[0].date).toBe('2026-12-09');
    // Cada fecha aparece una sola vez.
    const dates = after.map((n) => n.date);
    expect(new Set(dates).size).toBe(dates.length);
    expect((await service.getDaySummary()).completedToday).toHaveLength(1);
  });

  test('completar uno vencido varios días salta a hoy, no a días pasados', async () => {
    const { service, clock } = await createTestService(new Date(2026, 11, 1, 7, 0));
    const r = await service.createReminder({
      title: 'Leer',
      date: '2026-12-01',
      time: '20:00',
      recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null },
    });
    clock.set(new Date(2026, 11, 5, 10, 0));
    const next = await service.completeReminder(r.id);
    expect(next.date).toBe('2026-12-05');
  });

  test('completar la última aparición de una serie la finaliza', async () => {
    const { service } = await createTestService(new Date(2026, 11, 8, 7, 0));
    const r = await service.createReminder({
      title: 'Curso',
      date: '2026-12-08',
      time: '08:00',
      recurrence: { freq: 'daily', interval: 1, weekdays: [], until: '2026-12-09' },
    });
    await service.completeReminder(r.id);
    const last = await service.completeReminder(r.id);
    expect(last.status).toBe('completed');
  });

  test('deshacer completado restaura la aparición', async () => {
    const { service, gateway } = await createTestService(new Date(2026, 11, 8, 7, 0));
    const r = await service.createReminder({
      title: 'Hábito',
      date: '2026-12-08',
      time: '08:00',
      recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null },
    });
    await service.completeReminder(r.id);
    const back = await service.uncompleteReminder(r.id);
    expect(back.date).toBe('2026-12-08');
    expect(gateway.forReminder(r.id)[0].date).toBe('2026-12-08');
  });

  test('semanal L-X creado en martes empieza el miércoles', async () => {
    const { service } = await createTestService();
    const r = await service.createReminder({
      title: 'Entrenamiento',
      date: '2026-12-08',
      time: '17:00',
      recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 3], until: null },
    });
    expect(r.startDate).toBe('2026-12-08');
    expect(r.date).toBe('2026-12-09');
  });
});

describe('ReminderService · consultas', () => {
  test('hoy, próximo, vencidos y búsqueda sin acentos', async () => {
    const { service } = await createTestService(new Date(2026, 11, 8, 12, 0));
    await service.createReminder({ title: 'Estudiar inglés', date: '2026-12-08', time: '18:00' });
    await service.createReminder({ title: 'Llamar al médico', date: '2026-12-08', time: '09:00' });
    await service.createReminder({ title: 'Examen de matemáticas', date: '2026-12-11', time: '10:00', category: 'exam' });
    expect((await service.getTodayTasks()).map((r) => r.title)).toEqual(['Llamar al médico', 'Estudiar inglés']);
    expect((await service.getNextReminder())?.title).toBe('Estudiar inglés');
    expect((await service.getOverdue()).map((r) => r.title)).toEqual(['Llamar al médico']);
    expect((await service.findReminders('la tarea de ingles')).map((r) => r.title)).toEqual(['Estudiar inglés']);
    expect((await service.findReminders('matematicas'))[0].title).toBe('Examen de matemáticas');
    expect(await service.findReminders('piano')).toEqual([]);
  });

  test('apariciones de repetitivos en un rango (calendario)', async () => {
    const { service } = await createTestService(new Date(2026, 11, 8, 7, 0));
    const r = await service.createReminder({
      title: 'Gimnasio',
      date: '2026-12-08',
      time: '19:00',
      recurrence: { freq: 'weekly', interval: 1, weekdays: [2, 4], until: null },
    });
    await service.completeReminder(r.id);
    const occ = await service.getOccurrences('2026-12-07', '2026-12-13');
    expect(occ.map((o) => [o.date, o.completed])).toEqual([
      ['2026-12-08', true],
      ['2026-12-10', false],
    ]);
  });
});

describe('Persistencia', () => {
  test('los datos sobreviven a cerrar y reabrir la base de datos', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rem-')), 'test.db');
    const db1 = await createTestDatabase(file);
    const repo1 = new SqliteReminderRepository(db1);
    await repo1.insert({
      id: 'a',
      title: 'Persistente',
      notes: 'nota',
      category: 'habit',
      priority: 'high',
      startDate: '2026-12-08',
      date: '2026-12-08',
      time: '08:00',
      recurrence: { freq: 'weekly', interval: 2, weekdays: [1, 5], until: '2027-06-30' },
      status: 'pending',
      completedAt: null,
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
      ...DEFAULT_EXTRAS,
      profile: 'study',
      durationMin: 45,
      locked: true,
      subtasks: [{ id: 's1', title: 'Repasar tema 1', done: true }],
    });
    await repo1.addCompletion({ reminderId: 'a', occurrenceDate: '2026-12-08', completedAt: 'x' });
    const db2 = await createTestDatabase(file); // "reinicio de la app": migraciones idempotentes
    const repo2 = new SqliteReminderRepository(db2);
    const r = await repo2.get('a');
    expect(r?.recurrence).toEqual({ freq: 'weekly', interval: 2, weekdays: [1, 5], until: '2027-06-30' });
    expect(r?.priority).toBe('high');
    expect(r?.profile).toBe('study');
    expect(r?.durationMin).toBe(45);
    expect(r?.locked).toBe(true);
    expect(r?.subtasks).toEqual([{ id: 's1', title: 'Repasar tema 1', done: true }]);
    expect(await repo2.listCompletions()).toHaveLength(1);
  });

  test('replaceAll es atómico: si falla, no se pierde nada', async () => {
    const db = await createTestDatabase();
    const repo = new SqliteReminderRepository(db);
    const base = {
      title: 't', notes: '', category: 'other' as const, priority: 'low' as const, startDate: '2026-12-08', date: '2026-12-08',
      time: '08:00', recurrence: { freq: 'none' as const, interval: 1, weekdays: [], until: null }, status: 'pending' as const,
      completedAt: null, createdAt: 'x', updatedAt: 'x', ...DEFAULT_EXTRAS,
    };
    await repo.insert({ ...base, id: 'keep' });
    await expect(repo.replaceAll([{ ...base, id: 'dup' }, { ...base, id: 'dup' }], [])).rejects.toMatchObject({ code: 'storage' });
    expect((await repo.list()).map((r) => r.id)).toEqual(['keep']);
  });
});
