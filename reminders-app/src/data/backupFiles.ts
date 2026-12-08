/** Exportar/importar la copia de seguridad como archivo (expo-file-system + expo-sharing). */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppError } from '../utils/errors';
import type { Container } from '../state/container';
import { createBackup, parseBackup } from './backup';
import { mergeSettings } from './settings';

export async function exportBackup(c: Container): Promise<void> {
  const reminders = await c.service.getReminders();
  const completions = await c.service.getCompletions();
  const backup = createBackup(reminders, completions, c.getSettings(), new Date());
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `recordatorios-${stamp}.json`);
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(backup, null, 2));
  if (!(await Sharing.isAvailableAsync())) throw new AppError('storage', 'Compartir archivos no está disponible en este dispositivo');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Guardar copia de seguridad', UTI: 'public.json' });
}

/** Devuelve el número de recordatorios importados, o null si se canceló. */
export async function importBackup(c: Container): Promise<number | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled || !picked.result) return null;
  const parsed = parseBackup(await picked.result.text());
  await c.service.importAll(parsed.reminders, parsed.completions);
  if (parsed.settings) {
    const current = c.getSettings();
    // Solo se restauran preferencias visuales/de uso; las conexiones (IA/JARVIS) se mantienen.
    const merged = mergeSettings({ ...current, ...parsed.settings, ai: current.ai, jarvis: current.jarvis });
    await c.saveSettings(merged);
  }
  return parsed.reminders.length;
}
