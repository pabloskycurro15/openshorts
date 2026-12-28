import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import type { Database } from "@augevision/core";
import { almacen } from "./almacen";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL, clave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !clave) throw new Error("Falta la configuración de Supabase");
if (!__DEV__ && !url.startsWith("https://") && Platform.OS !== "web") throw new Error("La conexión debe ser cifrada");

export const CLAVE_SESION = "sesion";
export const supabase = createClient<Database>(url, clave, { auth: { storage: almacen, storageKey: CLAVE_SESION, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } });
/** Mientras no haya un servicio de correo: ni códigos por correo ni recuperación de la contraseña. */
export const SIN_CORREO = process.env.EXPO_PUBLIC_SIN_CORREO === "1";

/** Cliente de usar y tirar: recuperar la contraseña no debe abrir sesión en la app. */
export const clienteAislado = () => createClient<Database>(url, clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "aislado" } });

if (Platform.OS !== "web") AppState.addEventListener("change", (e) => { if (e === "active") supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh(); });
