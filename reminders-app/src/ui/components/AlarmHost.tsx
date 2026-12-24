/** Abre la pantalla de alarma cuando un urgente vence con la app abierta. */
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { onAlarm } from '../../services/notifications/alarms';
import { unlockAlarmSound } from '../../services/notifications/alarmSound';

export function AlarmHost() {
  useEffect(() => unlockAlarmSound(), []);
  // `navigate` reutiliza la pantalla si la misma alarma ya está abierta (vuelve a insistir cada minuto).
  useEffect(() => onAlarm((url) => router.navigate(url as Href)), []);
  return null;
}
