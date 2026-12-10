import { createHash } from 'node:crypto';
import { readBackup } from '../../src/data/backup';
import { DocStore } from '../../src/data/DocStore';
import { KeyValueStore } from '../../src/data/KeyValueStore';
import { DEFAULT_SETTINGS, mergeSettings, type AppSettings } from '../../src/data/settings';
import { validateRule } from '../../src/domain/automations';
import { learnSuggestions, memoryContext } from '../../src/domain/memory';
import { goalProgress, profileStats } from '../../src/domain/profiles';
import { normalizeTrip, parseTripPlan, tripCountdown } from '../../src/domain/trips';
import { AutomationEngine } from '../../src/services/AutomationEngine';
import { BackupService } from '../../src/services/BackupService';
import { Workspace } from '../../src/services/Workspace';
import { parseSubtasks, parseScanItems, sniffScanMime } from '../../src/ai/tools';
import { createTestService } from '../helpers/fakes';

const sha = async (s: string) => createHash('sha256').update(s).digest('hex');

async function setup() {
  const ctx = await createTestService(new Date(2026, 11, 10, 10, 0));
  let i = 0;
  const docs = new DocStore(ctx.db, () => ctx.clock.now());
  const ws = new Workspace(docs, () => `d${++i}`, () => ctx.clock.now());
  return { ...ctx, docs, ws };
}

describe('automatizaciones', () => {
  test('al crear: aplica la acción solo si cumple las condiciones, y guarda historial', async () => {
    const { service, ws, clock } = await setup();
    const engine = new AutomationEngine(service, ws, () => clock.now());
    engine.start(1e9);
    await ws.saveRule({ name: 'Exámenes urgentes', trigger: { type: 'created' }, conditions: { category: 'exam' }, action: { type: 'set_priority', priority: 'urgent' } });
    const exam = await service.createReminder({ title: 'Examen de física', date: '2026-12-15', time: '09:00', category: 'exam' });
    const other = await service.createReminder({ title: 'Pan', date: '2026-12-15', time: '09:00' });
    await engine.idle();
    expect((await service.getReminder(exam.id)).priority).toBe('urgent');
    expect((await service.getReminder(other.id)).priority).toBe('medium');
    const [rule] = await ws.rules();
    expect(rule.history).toHaveLength(1);
    expect(rule.history[0].ok).toBe(true);
    engine.stop();
  });

  test('al completar: crea un seguimiento que NO vuelve a disparar reglas (sin bucles)', async () => {
    const { service, ws, clock } = await setup();
    const engine = new AutomationEngine(service, ws, () => clock.now());
    engine.start(1e9);
    await ws.saveRule({ name: 'Seguimiento', trigger: { type: 'completed' }, conditions: {}, action: { type: 'create_followup', title: 'Revisar {titulo}', days: 2, time: '18:00' } });
    await ws.saveRule({ name: 'Subtareas', trigger: { type: 'created' }, conditions: {}, action: { type: 'add_subtasks', items: ['Paso'] } });
    const r = await service.createReminder({ title: 'Entrega', date: '2026-12-10', time: '12:00' });
    await engine.idle();
    await service.completeReminder(r.id);
    await engine.idle();
    const all = await service.getReminders();
    const follow = all.find((x) => x.title === 'Revisar Entrega');
    expect(follow).toMatchObject({ date: '2026-12-12', time: '18:00' });
    // El seguimiento lo creó una regla: la regla "al crear" no se aplicó sobre él.
    expect(follow?.subtasks).toHaveLength(0);
    expect((await service.getReminder(r.id)).subtasks.map((s) => s.title)).toEqual(['Paso']);
    engine.stop();
  });

  test('diaria: pasa a hoy lo atrasado una sola vez al día, sin tocar fijos ni repetitivos', async () => {
    const { service, ws, clock } = await setup();
    clock.set(new Date(2026, 11, 8, 10, 0));
    const late = await service.createReminder({ title: 'Atrasada', date: '2026-12-08', time: '09:00' });
    const locked = await service.createReminder({ title: 'Fija', date: '2026-12-08', time: '09:00', locked: true });
    clock.set(new Date(2026, 11, 10, 8, 0));
    const engine = new AutomationEngine(service, ws, () => clock.now());
    await ws.saveRule({ name: 'Rescatar', trigger: { type: 'daily', time: '07:30' }, conditions: {}, action: { type: 'move_overdue_today' } });
    await engine.tick();
    await engine.tick();
    expect((await service.getReminder(late.id)).date).toBe('2026-12-10');
    expect((await service.getReminder(locked.id)).date).toBe('2026-12-08');
    const [rule] = await ws.rules();
    expect(rule.history).toHaveLength(1);
    expect(rule.lastRunDate).toBe('2026-12-10');
  });

  test('diaria: sube la prioridad de lo que vence pronto (nunca la baja)', async () => {
    const { service, ws, clock } = await setup();
    const soon = await service.createReminder({ title: 'Informe', date: '2026-12-11', time: '09:00', priority: 'low' });
    const far = await service.createReminder({ title: 'Lejos', date: '2026-12-20', time: '09:00', priority: 'low' });
    const urgent = await service.createReminder({ title: 'Ya urgente', date: '2026-12-10', time: '18:00', priority: 'urgent' });
    const engine = new AutomationEngine(service, ws, () => clock.now());
    await ws.saveRule({ name: 'Subir', trigger: { type: 'daily', time: '09:00' }, conditions: {}, action: { type: 'raise_due_soon', days: 1, priority: 'high' } });
    await engine.tick();
    expect((await service.getReminder(soon.id)).priority).toBe('high');
    expect((await service.getReminder(far.id)).priority).toBe('low');
    expect((await service.getReminder(urgent.id)).priority).toBe('urgent');
    const [rule] = await ws.rules();
    expect(rule.history[0].summary).toMatch(/1 tarea/);
  });

  test('diaria: sugiere fecha para lo atrasado SIN moverlo', async () => {
    const { service, ws, clock } = await setup();
    clock.set(new Date(2026, 11, 8, 10, 0));
    const late = await service.createReminder({ title: 'Atrasada', date: '2026-12-08', time: '09:00' });
    clock.set(new Date(2026, 11, 10, 21, 0));
    await service.createReminder({ title: 'Hoy 1', date: '2026-12-10', time: '22:00' });
    const engine = new AutomationEngine(service, ws, () => clock.now());
    await ws.saveRule({ name: 'Sugerir', trigger: { type: 'daily', time: '20:00' }, conditions: {}, action: { type: 'suggest_reschedule' } });
    await engine.tick();
    expect((await service.getReminder(late.id)).date).toBe('2026-12-08');
    const [rule] = await ws.rules();
    expect(rule.history[0].summary).toContain('"Atrasada" → 11/12');
    expect(rule.lastRunDate).toBe('2026-12-10');
  });

  test('valida las reglas', () => {
    expect(validateRule({ name: 'x', trigger: { type: 'daily', time: '09:00' }, action: { type: 'raise_due_soon', days: 99, priority: 'high' } }).ok).toBe(false);
    expect(validateRule({ name: 'x', trigger: { type: 'created' }, action: { type: 'suggest_reschedule' } }).ok).toBe(false);
    expect(validateRule({ name: '', trigger: { type: 'created' }, action: { type: 'lock' } }).ok).toBe(false);
    expect(validateRule({ name: 'x', trigger: { type: 'daily' }, action: { type: 'move_overdue_today' } }).ok).toBe(false);
    expect(validateRule({ name: 'x', trigger: { type: 'completed' }, action: { type: 'lock' } }).ok).toBe(false);
  });
});

describe('perfiles, memoria y viajes', () => {
  test('estadísticas y objetivo medido por tareas completadas del perfil', async () => {
    const { service, ws, repo } = await setup();
    const a = await service.createReminder({ title: 'Informe', date: '2026-12-10', time: '09:00', profile: 'work' });
    await service.createReminder({ title: 'Paseo', date: '2026-12-10', time: '09:00', profile: 'personal' });
    await service.completeReminder(a.id);
    const goal = await ws.saveGoal({ title: 'Cerrar tareas', profile: 'work', metric: 'completions', target: 4, period: 'week' });
    const p = goalProgress(goal, await repo.list(), await repo.listCompletions(), '2026-12-10');
    expect(p).toMatchObject({ done: 1, target: 4, reached: false });
    expect(profileStats('work', await repo.list(), await repo.listCompletions(), '2026-12-10')).toMatchObject({ pending: 0, completed7d: 1 });
    await expect(ws.saveGoal({ title: '', profile: 'work', target: 1 })).rejects.toThrow();
  });

  test('memoria: sugerencias desde los datos y contexto solo con las activas', async () => {
    const { service, ws } = await setup();
    for (let i = 0; i < 3; i++) await service.createReminder({ title: `Estudiar ${i}`, date: '2026-12-11', time: '18:00', category: 'study' });
    const sugg = learnSuggestions(await service.getReminders(), [], new Set());
    expect(sugg.some((s) => s.text.includes('18:00'))).toBe(true);
    const known = learnSuggestions(await service.getReminders(), [], new Set([sugg[0].key]));
    expect(known.find((s) => s.key === sugg[0].key)).toBeUndefined();
    await ws.saveMemory({ text: 'Prefiero estudiar por la tarde', kind: 'preference' });
    await ws.saveMemory({ text: 'Secreto desactivado', kind: 'fact', enabled: false });
    const ctx = memoryContext(await ws.memories());
    expect(ctx).toContain('Prefiero estudiar por la tarde');
    expect(ctx).not.toContain('Secreto desactivado');
  });

  test('viaje: validación, cuenta atrás y el plan de la IA se recorta al viaje', () => {
    expect(normalizeTrip({ name: 'Roma', destination: 'Roma', startDate: '2027-01-10', endDate: '2027-01-05' }, 't')).toBeNull();
    const t = normalizeTrip({ name: 'Roma', destination: 'Roma', startDate: '2027-01-10', endDate: '2027-01-14', packing: [{ id: 'p1', title: 'Cargador' }, { id: 'mal id!', title: 'x' }] }, 't')!;
    expect(t.packing).toHaveLength(1);
    expect(tripCountdown(t, '2027-01-01')).toBe('Faltan 9 días');
    expect(tripCountdown(t, '2027-01-11')).toBe('Día 2 de 5');
    const plan = parseTripPlan({ days: [{ date: '2027-01-11', items: ['Coliseo'] }, { date: '2030-01-01', items: ['Fuera'] }], packing: ['Adaptador'] }, t);
    expect(plan.days.map((d) => d.date)).toEqual(['2027-01-11']);
  });
});

describe('copias de seguridad', () => {
  async function backupCtx() {
    const ctx = await setup();
    let settings: AppSettings = mergeSettings(DEFAULT_SETTINGS);
    let id = 0;
    const backups = new BackupService(ctx.service, ctx.docs, new KeyValueStore(ctx.db), () => settings, async (s) => {
      settings = s;
    }, sha, () => null, () => ctx.clock.now(), () => `b${++id}`);
    return { ...ctx, backups };
  }

  test('crea, verifica integridad y detecta manipulación', async () => {
    const { service, ws, backups } = await backupCtx();
    await service.createReminder({ title: 'Uno', date: '2026-12-11', time: '10:00' });
    await ws.saveTrip({ name: 'Lisboa', destination: 'Lisboa', startDate: '2027-03-01', endDate: '2027-03-04' });
    const { text } = await backups.snapshot();
    expect((await backups.inspect(text)).summary).toMatchObject({ reminders: 1, docs: 1 });
    expect((await backups.inspect(text)).integrity).toBe('ok');
    const tampered = text.replace('"Uno"', '"Dos"');
    await expect(readBackup(tampered, sha)).rejects.toThrow(/huella/);
  });

  test('restaurar guarda antes una copia, sustituye todo y deja lápidas para sincronizar', async () => {
    const { service, ws, repo, backups, clock } = await backupCtx();
    const keep = await service.createReminder({ title: 'Se queda', date: '2026-12-11', time: '10:00' });
    await ws.saveMemory({ text: 'Me gusta el té', kind: 'preference' });
    const { text } = await backups.snapshot();
    clock.set(new Date(2026, 11, 10, 11, 0));
    const extra = await service.createReminder({ title: 'Nuevo después', date: '2026-12-11', time: '10:00' });
    await ws.saveMemory({ text: 'Otra memoria', kind: 'fact' });

    clock.set(new Date(2026, 11, 10, 12, 0));
    const { safety } = await backups.restore(text);
    expect(safety.reason).toBe('pre_restore');
    const titles = (await service.getReminders()).map((r) => r.title);
    expect(titles).toEqual(['Se queda']);
    expect((await ws.memories()).map((m) => m.text)).toEqual(['Me gusta el té']);
    // Lo restaurado es "lo más nuevo" y lo eliminado deja lápida.
    expect((await service.getReminder(keep.id)).updatedAt).toBe(clock.now().toISOString());
    expect((await repo.listTombstones()).map((t) => t.id)).toContain(extra.id);
    // Y se puede volver atrás con la copia de seguridad previa.
    await backups.restore(await backups.localText(safety.id));
    expect((await service.getReminders()).map((r) => r.title).sort()).toEqual(['Nuevo después', 'Se queda']);
  });

  test('copia automática una vez al día y solo 5 locales', async () => {
    const { service, backups } = await backupCtx();
    expect(await backups.autoDaily()).toBe(false); // sin datos, no hace nada
    await service.createReminder({ title: 'Uno', date: '2026-12-11', time: '10:00' });
    expect(await backups.autoDaily()).toBe(true);
    expect(await backups.autoDaily()).toBe(false);
    for (let i = 0; i < 6; i++) await backups.createLocal('manual');
    expect(await backups.listLocal()).toHaveLength(5);
  });
});

describe('IA: validación de respuestas', () => {
  test('subtareas: limpia, sin duplicados y con límite', () => {
    expect(parseSubtasks({ subtasks: ['  Paso  1 ', 'Paso 1', '', 'Paso 2'] })).toEqual(['Paso 1', 'Paso 2']);
    expect(() => parseSubtasks({ nada: 1 })).toThrow();
  });
  test('escáner: tipo real por firma y elementos validados', () => {
    expect(sniffScanMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe('application/pdf');
    expect(sniffScanMime(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]))).toBeNull();
    const items = parseScanItems({ items: [{ title: 'Cita médico', date: '2027-01-15', time: '25:00', kind: 'raro' }, { title: '' }] });
    expect(items).toEqual([{ title: 'Cita médico', date: '2027-01-15', time: '', kind: 'task', notes: '', confidence: 0.5 }]);
  });
});
