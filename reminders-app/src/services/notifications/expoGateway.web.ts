/**
 * Adaptador WEB de notificaciones (API Notification del navegador).
 *
 * LIMITACIÓN: un navegador no puede programar avisos para cuando la página
 * está cerrada (no existe una API estándar de notificaciones programadas).
 * Aquí los avisos se mantienen con temporizadores mientras la pestaña está
 * abierta. Con la pestaña cerrada, o el navegador en suspensión, NO llegan.
 * Para avisos fiables hay que usar la app instalada (APK / iOS).
 */
import { router } from 'expo-router';
import type { NotificationGateway } from './NotificationSync';
import type { NotificationPrefs, PlannedNotification } from './planner';

export const REMINDER_CATEGORY = 'reminder';
export const ACTION_COMPLETE = 'complete';
export const ACTION_SNOOZE = 'snooze10';

/** Límite propio: solo vive en memoria mientras la pestaña está abierta. */
export const PLATFORM_LIMIT = 100;

const VIBRATION_PATTERN = [300, 200, 300];
/** setTimeout admite como máximo ~24,8 días; los avisos más lejanos se re-arman. */
const MAX_DELAY_MS = 2_000_000_000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function supported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function show(title: string, body: string, tag: string, prefs: NotificationPrefs, reminderId?: string, urgent = false) {
  if (!supported() || Notification.permission !== 'granted') return;
  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    tag,
    silent: !prefs.sound,
    requireInteraction: urgent,
    icon: '/favicon.ico',
  };
  if (prefs.vibration) options.vibrate = VIBRATION_PATTERN;
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      if (reminderId) router.push(`/reminder/${reminderId}`);
      n.close();
    };
  } catch {
    // Algunos navegadores móviles solo permiten notificaciones desde un service worker.
  }
}

function arm(n: PlannedNotification, getPrefs: () => NotificationPrefs) {
  const remaining = n.fireAt.getTime() - Date.now();
  const t = setTimeout(
    () => {
      if (n.fireAt.getTime() - Date.now() > 1000) {
        arm(n, getPrefs);
        return;
      }
      timers.delete(n.identifier);
      show(n.title, n.body, n.identifier, getPrefs(), n.reminderId, n.priority === 'urgent');
    },
    Math.max(0, Math.min(remaining, MAX_DELAY_MS)),
  );
  timers.set(n.identifier, t);
}

export async function setupNotificationChannels(): Promise<void> {}
export async function setupNotificationCategories(): Promise<void> {}
export function configureForegroundPresentation(_getPrefs: () => NotificationPrefs): void {}

export function createExpoGateway(getPrefs: () => NotificationPrefs, _getAlarmClock: () => boolean): NotificationGateway {
  return {
    async getScheduledIds() {
      return [...timers.keys()];
    },
    async schedule(n: PlannedNotification) {
      const old = timers.get(n.identifier);
      if (old) clearTimeout(old);
      arm(n, getPrefs);
    },
    async cancel(identifier: string) {
      const t = timers.get(identifier);
      if (t) clearTimeout(t);
      timers.delete(identifier);
    },
  };
}

export async function getScheduledCount(): Promise<number> {
  return timers.size;
}

export async function scheduleTestNotification(prefs: NotificationPrefs, seconds = 15): Promise<void> {
  setTimeout(() => show('Prueba de recordatorio', 'Las notificaciones del navegador funcionan.', `test:${Date.now()}`, prefs), seconds * 1000);
}
