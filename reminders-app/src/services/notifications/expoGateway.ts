/**
 * Adaptador nativo: expo-notifications.
 *  - Android: AlarmManager (exacta si hay permiso SCHEDULE_EXACT_ALARM; si no,
 *    inexacta "allow while idle"). expo-notifications vuelve a registrar las
 *    alarmas tras reiniciar el dispositivo (BOOT_COMPLETED) o actualizar la app.
 *  - iOS: UNUserNotificationCenter (el sistema las entrega aunque la app esté
 *    cerrada; máximo 64 pendientes por app).
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';
import type { NotificationGateway } from './NotificationSync';
import { CHANNELS, channelFor, type NotificationPrefs, type PlannedNotification } from './planner';

export const REMINDER_CATEGORY = 'reminder';
export const ACTION_COMPLETE = 'complete';
export const ACTION_SNOOZE = 'snooze10';

/** Límite de pendientes: iOS permite 64 por app; Android ~500 alarmas por app. */
export const PLATFORM_LIMIT = Platform.OS === 'ios' ? 60 : 300;

const VIBRATION_PATTERN = [0, 300, 200, 300];

/**
 * Canales de Android. Su sonido/vibración no puede cambiarse tras crearlos
 * (restricción de Android), por eso hay un canal por combinación y se elige
 * uno según los ajustes del usuario.
 */
export async function setupNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const base = {
    importance: AndroidImportance.HIGH,
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    showBadge: true,
    enableLights: true,
    lightColor: '#34E89E',
  };
  await Notifications.setNotificationChannelAsync(CHANNELS.soundVibration, {
    ...base,
    name: 'Recordatorios (sonido y vibración)',
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: VIBRATION_PATTERN,
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.sound, {
    ...base,
    name: 'Recordatorios (solo sonido)',
    sound: 'default',
    enableVibrate: false,
    vibrationPattern: null,
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.vibration, {
    ...base,
    name: 'Recordatorios (solo vibración)',
    sound: null,
    enableVibrate: true,
    vibrationPattern: VIBRATION_PATTERN,
  });
  await Notifications.setNotificationChannelAsync(CHANNELS.silent, {
    ...base,
    importance: AndroidImportance.DEFAULT,
    name: 'Recordatorios (silencioso)',
    sound: null,
    enableVibrate: false,
    vibrationPattern: null,
  });
}

/** Botones de acción en la notificación. Abren la app para ejecutar la acción con garantías. */
export async function setupNotificationCategories(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
    { identifier: ACTION_COMPLETE, buttonTitle: 'Completar', options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Posponer 10 min', options: { opensAppToForeground: true } },
  ]);
}

/** Cómo se muestran las notificaciones si llegan con la app abierta. */
export function configureForegroundPresentation(getPrefs: () => NotificationPrefs): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: getPrefs().sound,
      shouldSetBadge: false,
    }),
  });
}

export function createExpoGateway(getPrefs: () => NotificationPrefs, getAlarmClock: () => boolean): NotificationGateway {
  return {
    async getScheduledIds() {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      return all.map((n) => n.identifier);
    },
    async schedule(n: PlannedNotification) {
      const prefs = getPrefs();
      const urgent = n.priority === 'urgent';
      await Notifications.scheduleNotificationAsync({
        identifier: n.identifier,
        content: {
          title: n.title,
          body: n.body,
          data: { reminderId: n.reminderId, date: n.date },
          sound: prefs.sound ? 'default' : false,
          vibrate: prefs.vibration ? VIBRATION_PATTERN : undefined,
          priority: urgent ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
          categoryIdentifier: REMINDER_CATEGORY,
          interruptionLevel: 'active',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: n.fireAt,
          channelId: n.channelId || channelFor(prefs),
          delivery: getAlarmClock() || urgent ? 'alarmClock' : 'bestEffort',
        },
      });
    },
    async cancel(identifier: string) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    },
  };
}

/** Número de avisos programados en el sistema (diagnóstico). */
export async function getScheduledCount(): Promise<number> {
  return (await Notifications.getAllScheduledNotificationsAsync()).length;
}

/** Programa una notificación de prueba dentro de `seconds` segundos. */
export async function scheduleTestNotification(prefs: NotificationPrefs, seconds = 15): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: `test:${Date.now()}`,
    content: { title: 'Prueba de recordatorio', body: 'Si ves esto con la app cerrada, los avisos funcionan.', sound: prefs.sound ? 'default' : false },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: channelFor(prefs) },
  });
}

/** Prueba de la alarma de los urgentes (con el modo alarma del sistema en Android). */
export async function scheduleTestAlarm(prefs: NotificationPrefs): Promise<Date> {
  const at = new Date(Date.now() + 20_000);
  await Notifications.scheduleNotificationAsync({
    identifier: `test-alarm:${at.getTime()}`,
    content: { title: '🚨 Prueba de alarma', body: 'Alarma de Órbita', sound: prefs.sound ? 'default' : false, vibrate: prefs.vibration ? VIBRATION_PATTERN : undefined },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: channelFor(prefs), delivery: 'alarmClock' },
  });
  return at;
}
