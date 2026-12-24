/**
 * Puente mínimo entre la ventana y la app de escritorio.
 * La ventana no tiene acceso a Node ni a Electron: recibe el token del núcleo, y puede pedir
 * Touch ID (lo comprueba macOS) y que la ventana se ponga delante.
 */
import { contextBridge, ipcRenderer } from 'electron';

const boot = ipcRenderer.sendSync('jarvis:bootstrap') as { token: string; version: string; platform: string } | null;
if (boot) {
  contextBridge.exposeInMainWorld('jarvisDesktop', Object.freeze({ token: boot.token, version: boot.version, platform: boot.platform,
    touchId: (ask: boolean) => ipcRenderer.invoke('jarvis:touchid', ask === true) as Promise<{ available: boolean; session?: string; error?: string }>,
    show: () => ipcRenderer.invoke('jarvis:show') as Promise<void>,
  }));
}
