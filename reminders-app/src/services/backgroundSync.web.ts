/** En la web no hay tareas en segundo plano: los avisos solo viven con la pestaña abierta. */
export const BACKGROUND_SYNC_TASK = 'recordatorios-sync-notificaciones';

export async function registerBackgroundSync(): Promise<boolean> {
  return false;
}
