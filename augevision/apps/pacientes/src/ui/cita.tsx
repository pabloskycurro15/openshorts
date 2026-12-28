import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { View } from "react-native";
import { color, fechaClinica, fechaLegible, MOTIVO_CITA } from "@augevision/core";
import { useSesion, type Datos } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Boton, FONDO_OSCURO, Icono, T } from "./base";

type Cita = Datos["citas"][number];
const hora = (f: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(f));
const motivo = (c: Cita) => MOTIVO_CITA[c.motivo as keyof typeof MOTIVO_CITA];
/** La próxima cita, la petición en espera o, si no hay nada, el botón para pedirla. */
export function TarjetaCita({ citas, soloSiHay }: { citas: Cita[]; soloSiHay?: boolean }) {
  const router = useRouter(), { recargar } = useSesion(), [espera, setEspera] = useState(false), [fallo, setFallo] = useState(false), [seguro, setSeguro] = useState(false);
  const espera_ = citas.find((c) => c.estado === "pendiente"), ahora = new Date().toISOString();
  const proxima = citas.filter((c) => c.estado === "confirmada" && new Date(c.cita_en!).toISOString() > ahora).sort((a, b) => a.cita_en!.localeCompare(b.cita_en!))[0];
  const rechazada = !espera_ && !proxima && citas[0]?.estado === "descartada" ? citas[0] : null;
  if (soloSiHay && !proxima) return null;
  async function anular() {
    if (!seguro) { setSeguro(true); return; }
    setEspera(true); setFallo(false); const { error } = await supabase.rpc("anular_cita", { p_id: espera_!.id }); setFallo(!!error); await recargar(); setSeguro(false); setEspera(false);
  }
  return (
    <LinearGradient colors={FONDO_OSCURO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 18, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}><Icono n="cita" c="#fff" t={24} /><View style={{ flex: 1, gap: 2 }}>
        {proxima ? <><T c={color.cielo} t="mano">Tu próxima cita</T><T t="seccion" c="#fff">{fechaLegible(fechaClinica(proxima.cita_en!))}, {hora(proxima.cita_en!)}</T><T c="#E3EEF3">{motivo(proxima)}</T>{!!proxima.respuesta && <T c="#E3EEF3">{proxima.respuesta}</T>}</>
          : espera_ ? <><T t="seccion" c="#fff">Cita pedida</T><T c="#E3EEF3">{motivo(espera_)}. La clínica te responderá aquí con el día y la hora.</T></>
          : <><T t="seccion" c="#fff">{rechazada ? "No ha podido ser" : "Pide cita"}</T><T c="#E3EEF3">{rechazada ? rechazada.respuesta || "La clínica no tenía hueco para tu petición. Prueba con otro horario o llámanos." : "Dinos qué necesitas y cuándo te viene bien."}</T></>}</View></View>
      {fallo && <T c="#fff" accessibilityLiveRegion="polite">No se ha podido anular. Puede que la clínica ya la haya respondido.</T>}
      {espera_ ? <Boton tipo="noche" ocupado={espera} onPress={anular}>{seguro ? "Sí, anular la petición" : "Anular petición"}</Boton> : !soloSiHay && <Boton tipo="claro" onPress={() => router.push("/pedir-cita")}>{proxima ? "Pedir otra cita" : "Pedir cita"}</Boton>}
    </LinearGradient>
  );
}
