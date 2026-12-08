import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ACTION_COMPLETE, ACTION_SNOOZE } from '../../services/notifications/expoGateway';
import { useApp } from '../../state/AppContext';
import { reportError } from '../../utils/errors';

/**
 * Gestiona toques y botones de las notificaciones (también si la app estaba
 * cerrada: `useLastNotificationResponse` entrega la respuesta que la abrió).
 */
export function NotificationResponder() {
  const { container } = useApp();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}|${response.actionIdentifier}|${response.notification.date}`;
    if (handled.current.has(key)) return;
    handled.current.add(key);
    const data = response.notification.request.content.data as { reminderId?: string; date?: string } | undefined;
    const id = data?.reminderId;
    if (!id) return;
    const { service } = container;
    (async () => {
      try {
        if (response.actionIdentifier === ACTION_COMPLETE) {
          const r = await service.getReminder(id);
          // Solo completa si la notificación corresponde a la aparición pendiente actual.
          if (r.status === 'pending' && (!data?.date || data.date === r.date)) await service.completeReminder(id);
          await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
        } else if (response.actionIdentifier === ACTION_SNOOZE) {
          await service.snoozeReminder(id, 10);
          await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
        } else {
          router.push(`/reminder/${id}`);
        }
      } catch (e) {
        reportError(e, 'notification-response');
      }
    })();
  }, [response, container]);
  return null;
}
