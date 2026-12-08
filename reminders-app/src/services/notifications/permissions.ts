/**
 * Permisos y restricciones del sistema que afectan a la entrega de avisos.
 */
import * as Notifications from 'expo-notifications';
import { IosAuthorizationStatus } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

export type PermState = 'granted' | 'denied' | 'undetermined' | 'not_applicable';

export interface NotificationHealth {
  notifications: PermState;
  canAskAgain: boolean;
  /** Android 12+: permiso de alarmas exactas. */
  exactAlarms: PermState;
}

export async function getNotificationHealth(): Promise<NotificationHealth> {
  const perm = await Notifications.getPermissionsAsync();
  let exactAlarms: PermState = 'not_applicable';
  if (Platform.OS === 'android') {
    try {
      const ex = await Notifications.getExactAlarmPermissionsAsync();
      exactAlarms = ex.granted ? 'granted' : 'denied';
    } catch {
      exactAlarms = 'not_applicable';
    }
  }
  const iosProvisional = perm.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  return {
    notifications: perm.granted || iosProvisional ? 'granted' : perm.status === 'undetermined' ? 'undetermined' : 'denied',
    canAskAgain: perm.canAskAgain,
    exactAlarms,
  };
}

export async function requestNotificationPermission(): Promise<boolean> {
  const res = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return res.granted;
}

/** Abre la pantalla del sistema para conceder "Alarmas y recordatorios" (Android 12+). */
export async function requestExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const res = await Notifications.requestExactAlarmPermissionsAsync();
  return res.granted;
}

export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}

/**
 * Abre la lista de optimización de batería (Android). No pedimos la excepción
 * directa (REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) porque Google Play la restringe;
 * el usuario elige la app en la lista.
 */
export async function openBatteryOptimizationSettings(): Promise<void> {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try {
    await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
  } catch {
    await Linking.openSettings();
  }
}
