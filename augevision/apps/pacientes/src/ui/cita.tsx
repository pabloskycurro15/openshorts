import { LinearGradient } from "expo-linear-gradient";
import { View } from "react-native";
import { color, fechaClinica, fechaLegible, MOTIVO_CITA } from "@augevision/core";
import type { Datos } from "@/lib/sesion";
import { FONDO_OSCURO, Icono, T } from "./base";

const hora = (f: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(f));
/** La próxima cita que haya confirmado la clínica. Desde la app no se piden. */
export function ProximaCita({ citas }: { citas: Datos["citas"] }) {
  const ahora = new Date().toISOString(), c = citas.filter((x) => x.estado === "confirmada" && new Date(x.cita_en!).toISOString() > ahora).sort((a, b) => a.cita_en!.localeCompare(b.cita_en!))[0];
  if (!c) return null;
  return (
    <LinearGradient colors={FONDO_OSCURO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 18, padding: 16, flexDirection: "row", gap: 12, alignItems: "flex-start" }}><Icono n="cita" c="#fff" t={24} />
      <View style={{ flex: 1, gap: 2 }}><T c={color.cielo} t="saludo">Tu próxima cita</T><T t="seccion" c="#fff">{fechaLegible(fechaClinica(c.cita_en!))}, {hora(c.cita_en!)}</T><T c="#E3EEF3">{MOTIVO_CITA[c.motivo as keyof typeof MOTIVO_CITA]}</T>{!!c.respuesta && <T c="#E3EEF3">{c.respuesta}</T>}</View>
    </LinearGradient>
  );
}
