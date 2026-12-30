import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Platform } from "react-native";
import { fechaClinica } from "@augevision/core";
import { conCalma } from "./calma";
import { anotarEjemplo, esEjemplo } from "./ejemplo";
import { useSesion } from "./sesion";
import { supabase } from "./supabase";
/** Registra una sesión del ejercicio en el servidor. La usan la ficha y la pantalla de práctica. */
export function useCompletar(ejercicio: string | undefined) {
  const { datos, recargar } = useSesion(), [ocupado, setOcupado] = useState(false), [aviso, setAviso] = useState<string | null>(null), [hecho, setHecho] = useState(false), intento = useRef<string | null>(null);
  async function completar() {
    if (!ejercicio || ocupado) return;
    setOcupado(true); setAviso(null);
    if (esEjemplo(ejercicio)) { if (datos) anotarEjemplo(datos.paciente.id, ejercicio, fechaClinica()); await recargar(); setHecho(true); setOcupado(false); return; }
    // Mismo identificador en los reintentos: si el primero llegó, no se cuenta dos veces.
    const id = (intento.current ??= Crypto.randomUUID());
    const { error } = await conCalma(() => supabase.rpc("registrar_realizacion", { p_ejercicio: ejercicio, p_id: id }));
    if (error) setAviso(error.code === "22023" || error.code === "P0002" ? error.message : "No se ha podido guardar. Comprueba la conexión y vuelve a intentarlo.");
    else { intento.current = null; if (Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await recargar(); setHecho(true); }
    setOcupado(false);
  }
  return { completar, ocupado, aviso, hecho };
}
