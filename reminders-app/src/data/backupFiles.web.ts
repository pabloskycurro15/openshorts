/** Exportar/importar la copia de seguridad en la WEB (descarga y selector de archivo del navegador). */
import type { Container } from '../state/container';
import { createBackup, parseBackup } from './backup';
import { mergeSettings } from './settings';

export async function exportBackup(c: Container): Promise<void> {
  const reminders = await c.service.getReminders();
  const completions = await c.service.getCompletions();
  const backup = createBackup(reminders, completions, c.getSettings(), new Date());
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `recordatorios-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Devuelve el número de recordatorios importados, o null si se canceló. */
export async function importBackup(c: Container): Promise<number | null> {
  const file = await pickFile();
  if (!file) return null;
  const parsed = parseBackup(await file.text());
  await c.service.importAll(parsed.reminders, parsed.completions);
  if (parsed.settings) {
    const current = c.getSettings();
    const merged = mergeSettings({ ...current, ...parsed.settings, ai: current.ai, jarvis: current.jarvis });
    await c.saveSettings(merged);
  }
  return parsed.reminders.length;
}
