/** Alarma en el móvil nativo: vibración continua (el sonido lo pone la notificación del sistema). */
import { Vibration } from 'react-native';

export function unlockAlarmSound(): () => void {
  return () => undefined;
}
/** Devuelve true si la alarma está sonando (en nativo no hay nada que desbloquear). */
export async function startAlarmSound(opts: { sound: boolean; vibration: boolean }): Promise<boolean> {
  if (opts.vibration) Vibration.vibrate([0, 700, 400], true);
  return true;
}
export function stopAlarmSound(): void {
  Vibration.cancel();
}
