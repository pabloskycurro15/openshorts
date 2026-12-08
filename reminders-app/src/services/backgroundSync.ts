/**
 * Tarea periódica en segundo plano (WorkManager en Android, BGTaskScheduler
 * en iOS). Rellena la ventana de notificaciones programadas para que los
 * recordatorios repetitivos sigan avisando aunque no se abra la app.
 *
 * El sistema decide cuándo ejecutarla (mínimo 15 min; en iOS puede tardar
 * horas o no ejecutarse si el usuario cierra la app a la fuerza). Por eso NO
 * es el mecanismo principal: las notificaciones ya están programadas por
 * adelantado en el sistema (hasta 60 días / límite del SO).
 *
 * Debe importarse en el ámbito global (index.ts), no dentro de un componente.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { getContainer } from '../state/container';
import { reportError } from '../utils/errors';

export const BACKGROUND_SYNC_TASK = 'recordatorios-sync-notificaciones';

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const { service } = await getContainer();
    await service.syncNotifications();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    reportError(e, 'background');
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync(): Promise<boolean> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    if (!(await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK))) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 6 * 60 });
    }
    return true;
  } catch (e) {
    reportError(e, 'background');
    return false;
  }
}
