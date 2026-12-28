import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

const disponible = Platform.OS !== "web" && Device.isDevice;
let tokenActual: string | null = null;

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
