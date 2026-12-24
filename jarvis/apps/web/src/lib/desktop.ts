/** Información que expone la app de escritorio (preload). Ausente en el navegador. */
export interface DesktopBridge {
  token: string;
  version: string;
  platform: string;
  /** Touch ID nativo del Mac: con ask=false solo dice si está disponible. */
  touchId?: (ask: boolean) => Promise<{ available: boolean; session?: string; error?: string }>;
  show?: () => Promise<void>;
}

export function desktop(): DesktopBridge | null {
  return (window as unknown as { jarvisDesktop?: DesktopBridge }).jarvisDesktop ?? null;
}
