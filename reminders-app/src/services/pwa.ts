/**
 * PWA (solo web). En el móvil nativo las notificaciones son locales del
 * sistema y no hace falta nada de esto: todo son operaciones vacías.
 */
export interface PushItem {
  id: string;
  fireAt: string;
  title: string;
  body: string;
}
export interface PushApi {
  serverUrl: () => string;
  supabase: import('@supabase/supabase-js').SupabaseClient;
  signedIn: () => boolean;
}

export const isStandalone = (): boolean => false;
export async function registerServiceWorker(): Promise<void> {}
export function configurePush(_api: PushApi): void {}
export async function enablePush(): Promise<boolean> {
  return false;
}
export function pushActive(): boolean {
  return false;
}
export function queuePushSchedule(_items: PushItem[]): void {}
export async function disablePush(): Promise<void> {}
export async function showViaServiceWorker(_title: string, _options: NotificationOptions): Promise<boolean> {
  return false;
}
