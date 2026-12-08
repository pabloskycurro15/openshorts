/** Permisos en la WEB: API Notification del navegador. */
export type PermState = 'granted' | 'denied' | 'undetermined' | 'not_applicable';

export interface NotificationHealth {
  notifications: PermState;
  canAskAgain: boolean;
  exactAlarms: PermState;
}

function supported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function getNotificationHealth(): Promise<NotificationHealth> {
  if (!supported()) return { notifications: 'denied', canAskAgain: false, exactAlarms: 'not_applicable' };
  const p = Notification.permission;
  return {
    notifications: p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'undetermined',
    canAskAgain: p === 'default',
    exactAlarms: 'not_applicable',
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!supported()) return false;
  return (await Notification.requestPermission()) === 'granted';
}

export async function requestExactAlarms(): Promise<boolean> {
  return true;
}

export async function openAppSettings(): Promise<void> {
  if (typeof window !== 'undefined') {
    window.alert('Para cambiar el permiso de notificaciones, usa el icono del candado junto a la dirección de la página.');
  }
}

export async function openBatteryOptimizationSettings(): Promise<void> {}
