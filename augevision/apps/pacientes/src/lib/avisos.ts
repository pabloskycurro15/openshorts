import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Recordatorio } from "@augevision/core";
import { supabase } from "./supabase";

const disponible = Platform.OS !== "web" && Device.isDevice;
let tokenActual: string | null = null;
export const TEXTO_RECORDATORIO = "Te estoy esperando";

if (Platform.OS !== "web") Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function puedePreguntar(): Promise<boolean> {
  return disponible && (await Notifications.getPermissionsAsync()).canAskAgain && !(await Notifications.getPermissionsAsync()).granted;
}
/** Registra este móvil. Con `preguntar`, muestra antes el permiso del sistema. */
export async function registrarMovil(preguntar = false): Promise<boolean> {
  if (!disponible) return false;
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("plan", {
    name: "Cambios en tu plan", importance: Notifications.AndroidImportance.DEFAULT,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  const permiso = preguntar ? await Notifications.requestPermissionsAsync() : await Notifications.getPermissionsAsync();
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!permiso.granted || !projectId) return permiso.granted;
  tokenActual = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await supabase.rpc("registrar_dispositivo", { p_token: tokenActual, p_plataforma: Platform.OS });
  return true;
}
/** Antes de cerrar sesión: este móvil deja de recibir avisos de la cuenta. */
export async function olvidarMovil() {
  if (tokenActual) await supabase.from("dispositivos").delete().eq("token", tokenActual);
  tokenActual = null;
  if (disponible) await Notifications.dismissAllNotificationsAsync();
}

let programado = "", cola: Promise<void> = Promise.resolve();
/**
 * Deja en el móvil los avisos de Auge y quita los anteriores. Los da el propio teléfono: funcionan sin conexión y no pasan por ningún servidor.
 * El texto no dice de quién es ni nombra ningún ejercicio, porque puede leerse con la pantalla bloqueada.
 */
export function programarRecordatorios(avisos: Recordatorio[]): Promise<void> {
  const clave = JSON.stringify(avisos);
  if (!disponible || clave === programado) return cola;
  programado = clave;
  cola = cola.then(async () => {
    if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("recordatorio", {
      name: "Recordatorio diario", importance: Notifications.AndroidImportance.DEFAULT, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const { paciente, cuando } of avisos) await Notifications.scheduleNotificationAsync({
      content: { title: "Auge", body: TEXTO_RECORDATORIO, data: { destino: "ejercicios", paciente } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: cuando, channelId: "recordatorio" },
    });
  }).catch(() => { programado = ""; });
  return cola;
}
