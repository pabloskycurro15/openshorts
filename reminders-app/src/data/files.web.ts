/** Archivos en la WEB: descarga y selector de archivos del navegador. */
import { AppError } from '../utils/errors';
import type { PickedFile } from './files';

export type { PickedFile };

export async function saveTextFile(name: string, text: string, mime = 'application/json'): Promise<void> {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFile(mimeTypes: string[], maxBytes: number): Promise<PickedFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = mimeTypes.join(',');
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      if (f.size > maxBytes) return reject(new AppError('validation', `El archivo es demasiado grande (máximo ${Math.round(maxBytes / 1024 / 1024)} MB)`));
      try {
        resolve({ name: f.name, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) });
      } catch (e) {
        reject(e);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
