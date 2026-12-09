/** Archivos en el MÓVIL: guardar/compartir (expo-sharing) y elegir (selector del sistema). */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppError } from '../utils/errors';

export interface PickedFile {
  name: string;
  size: number;
  bytes: Uint8Array;
}

export async function saveTextFile(name: string, text: string, mime = 'application/json'): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new AppError('storage', 'Compartir archivos no está disponible en este dispositivo');
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: 'Guardar archivo' });
}

/** Devuelve null si el usuario cancela. `maxBytes` se comprueba antes de leer. */
export async function pickFile(mimeTypes: string[], maxBytes: number): Promise<PickedFile | null> {
  const picked = await File.pickFileAsync({ mimeTypes });
  if (picked.canceled || !picked.result) return null;
  const f = picked.result;
  if (f.size > maxBytes) throw new AppError('validation', `El archivo es demasiado grande (máximo ${Math.round(maxBytes / 1024 / 1024)} MB)`);
  return { name: f.name, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) };
}
