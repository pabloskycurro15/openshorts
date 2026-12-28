import * as Application from "expo-application";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// La sesión vive en Keychain / Keystore, solo en este dispositivo y solo desbloqueado.
// Se parte en trozos porque algunas versiones de iOS rechazan valores de más de 2 KB.
const TROZO = 1800;
const opciones: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const limpio = (k: string) => k.replace(/[^\w.-]/g, "_");

async function borrar(k: string) {
  const n = Number(await SecureStore.getItemAsync(`${k}.n`, opciones)) || 0;
  await SecureStore.deleteItemAsync(`${k}.n`, opciones);
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, opciones);
}
const seguro = {
  async getItem(clave: string) {
    const k = limpio(clave), n = Number(await SecureStore.getItemAsync(`${k}.n`, opciones));
    if (!n) return null;
    const partes = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`, opciones)));
    return partes.some((p) => p === null) ? null : partes.join("");
  },
  async setItem(clave: string, valor: string) {
    const k = limpio(clave);
    await borrar(k);
    const partes = valor.match(new RegExp(`[\\s\\S]{1,${TROZO}}`, "g")) ?? [];
    for (const [i, p] of partes.entries()) await SecureStore.setItemAsync(`${k}.${i}`, p, opciones);
    // El contador se escribe al final: si la app se cierra a medias no queda una sesión corrupta.
    await SecureStore.setItemAsync(`${k}.n`, String(partes.length), opciones);
  },
  removeItem: (clave: string) => borrar(limpio(clave)),
};
// La versión web solo sirve para pruebas: no guarda nada fuera de la memoria.
const memoria = new Map<string, string>();
const volatil = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v), removeItem: (k: string) => void memoria.delete(k) };
export const almacen = Platform.OS === "web" ? volatil : seguro;

/** En iOS el Keychain sobrevive a la desinstalación: una app recién instalada no debe heredar la sesión. */
export async function descartarSesionHeredada(clave: string) {
  if (Platform.OS !== "ios") return;
  const instalada = (await Application.getInstallationTimeAsync()).toISOString();
  if ((await SecureStore.getItemAsync("instalacion", opciones)) === instalada) return;
  await seguro.removeItem(clave);
  await SecureStore.setItemAsync("instalacion", instalada, opciones);
}
