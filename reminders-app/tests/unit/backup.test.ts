import { createBackup, parseBackup } from '../../src/data/backup';
import { DEFAULT_SETTINGS, mergeSettings } from '../../src/data/settings';
import { createTestService } from '../helpers/fakes';

describe('copia de seguridad', () => {
  test('exportar e importar restaura recordatorios, compleciones y avisos', async () => {
    const a = await createTestService();
    const r = await a.service.createReminder({ title: 'Hábito', date: '2026-12-08', time: '20:00', recurrence: { freq: 'daily', interval: 1, weekdays: [], until: null } });
    await a.service.completeReminder(r.id);
    const backup = createBackup(await a.repo.list(), await a.repo.listCompletions(), { ...DEFAULT_SETTINGS, jarvis: { ...DEFAULT_SETTINGS.jarvis, baseUrl: 'https://privado' } }, new Date());
    const text = JSON.stringify(backup);
    expect(text).not.toContain('https://privado');

    const b = await createTestService();
    const parsed = parseBackup(text);
    await b.service.importAll(parsed.reminders, parsed.completions);
    expect(await b.repo.list()).toEqual(await a.repo.list());
    expect(await b.repo.listCompletions()).toHaveLength(1);
    expect(b.gateway.forReminder(r.id).length).toBeGreaterThan(0);
  });

  test('rechaza archivos no válidos', () => {
    expect(() => parseBackup('no json')).toThrow();
    expect(() => parseBackup('{"format":"otro","version":1}')).toThrow();
    expect(() => parseBackup(JSON.stringify({ format: 'recordatorios-ia-backup', version: 99, reminders: [] }))).toThrow();
    expect(() => parseBackup(JSON.stringify({ format: 'recordatorios-ia-backup', version: 1, reminders: [{ id: 'a', title: '', startDate: '2026-01-01', date: '2026-01-01', time: '10:00' }] }))).toThrow();
  });

  test('ajustes guardados de versiones anteriores se completan con valores por defecto', () => {
    const s = mergeSettings({ themeMode: 'dark', ai: { mode: 'proxy' } as any });
    expect(s.themeMode).toBe('dark');
    expect(s.ai.mode).toBe('proxy');
    expect(s.ai.model).toBe(DEFAULT_SETTINGS.ai.model);
    expect(s.jarvis.enabled).toBe(false);
  });
});
