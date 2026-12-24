/**
 * Adaptador WEB de notificaciones (API Notification del navegador).
 *
 * - Con push activado (PWA + cuenta + permiso): el plan de avisos se sube al
 *   servidor, que los envía a su hora aunque la app esté cerrada.
 * - Sin push: temporizadores mientras la página está abierta.
 */
import { router } from 'expo-router';
import type { NotificationGateway } from './NotificationSync';
import { pushActive, queuePushSchedule, showViaServiceWorker } from '../pwa';
import { alarmUrl, emitAlarm, TEST_ALARM_ID } from './alarms';
import { SNOOZE_PREFIX, type NotificationPrefs, type PlannedNotification } from './planner';

export const REMINDER_CATEGORY = 'reminder';
export const ACTION_COMPLETE = 'complete';
export const ACTION_SNOOZE = 'snooze10';

/** Límite propio: solo vive en memoria mientras la pestaña está abierta. */
export const PLATFORM_LIMIT = 190;

const VIBRATION_PATTERN = [300, 200, 300];
/** setTimeout admite como máximo ~24,8 días; los avisos más lejanos se re-arman. */
const MAX_DELAY_MS = 2_000_000_000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const planned = new Map<string, PlannedNotification>();

// Los pospuestos no salen de ningún recordatorio: se guardan aparte para no
// perderlos (ni borrarlos del servidor) al cerrar y volver a abrir la app.
const SNOOZE_STORE = 'orbita.snoozes';
function saveSnoozes() {
  try {
    localStorage.setItem(SNOOZE_STORE, JSON.stringify([...planned.values()].filter((n) => n.identifier.startsWith(SNOOZE_PREFIX))));
  } catch {
    /* almacenamiento lleno o bloqueado: el aviso sigue mientras la app esté abierta */
  }
}
function loadSnoozes(): PlannedNotification[] {
  try {
    const list = JSON.parse(localStorage.getItem(SNOOZE_STORE) ?? '[]') as (Omit<PlannedNotification, 'fireAt'> & { fireAt: string })[];
    return list.map((n) => ({ ...n, fireAt: new Date(n.fireAt) })).filter((n) => n.fireAt.getTime() > Date.now());
  } catch {
    return [];
  }
}

const urlFor = (n: PlannedNotification) => (n.priority === 'urgent' ? alarmUrl(n.reminderId, n.date, n.time) : '/');

function uploadPlan() {
  const now = Date.now();
  queuePushSchedule(
    [...planned.values()]
      .filter((n) => n.fireAt.getTime() > now - 60_000)
      .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime())
      .map((n) => ({ id: n.identifier, fireAt: n.fireAt.toISOString(), title: n.title, body: n.body, url: urlFor(n) })),
  );
}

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
    icon: '/icons/icon-192.png',
  };
  if (prefs.vibration) options.vibrate = VIBRATION_PATTERN;
  showViaServiceWorker(title, { ...options, badge: '/icons/badge-96.png', data: { url: reminderId ? `/reminder/${reminderId}` : '/' } }).then((ok) => {
    if (!ok) showDirect(title, options, reminderId);
  });
}

function showDirect(title: string, options: NotificationOptions, reminderId?: string) {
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
      // Con la app abierta, un urgente abre la alarma a pantalla completa. Si el móvil
      // tuvo la app congelada y el aviso es viejo, ya no se dispara.
      if (n.priority === 'urgent' && Date.now() - n.fireAt.getTime() < 10 * 60_000) emitAlarm(alarmUrl(n.reminderId, n.date, n.time));
      // Con push activo, el aviso lo manda el servidor: así no llega dos veces.
      if (pushActive()) return;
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
  for (const n of loadSnoozes()) {
    planned.set(n.identifier, n);
    arm(n, getPrefs);
  }
  return {
    async getScheduledIds() {
      return [...planned.keys()];
    },
    async schedule(n: PlannedNotification) {
      const old = timers.get(n.identifier);
      if (old) clearTimeout(old);
      planned.set(n.identifier, n);
      arm(n, getPrefs);
      if (n.identifier.startsWith(SNOOZE_PREFIX)) saveSnoozes();
      uploadPlan();
    },
    async cancel(identifier: string) {
      const t = timers.get(identifier);
      if (t) clearTimeout(t);
      timers.delete(identifier);
      planned.delete(identifier);
      if (identifier.startsWith(SNOOZE_PREFIX)) saveSnoozes();
      uploadPlan();
    },
  };
}

export async function getScheduledCount(): Promise<number> {
  return planned.size;
}

export async function scheduleTestNotification(prefs: NotificationPrefs, seconds = 15): Promise<void> {
  setTimeout(() => show('Prueba de recordatorio', 'Las notificaciones del navegador funcionan.', `test:${Date.now()}`, prefs), seconds * 1000);
}

/**
 * Prueba real de la alarma: pasa por el servidor como cualquier urgente, así que
 * llega con la app cerrada. Devuelve la hora a la que sonará.
 */
export async function scheduleTestAlarm(prefs: NotificationPrefs): Promise<Date> {
  // El servidor revisa los avisos al empezar cada minuto: con 20 s de margen da tiempo a cerrar la app.
  const at = new Date(Math.ceil((Date.now() + 20_000) / 60_000) * 60_000);
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const n: PlannedNotification = {
    identifier: `test-alarm:${at.getTime()}`,
    reminderId: TEST_ALARM_ID,
    date: '',
    time,
    fireAt: at,
    title: '🚨 Prueba de alarma',
    body: `Alarma de Órbita · ${time} · Toca para abrirla`,
    channelId: '',
    priority: 'urgent',
  };
  planned.set(n.identifier, n);
  arm(n, () => prefs);
  uploadPlan();
  return at;
}
