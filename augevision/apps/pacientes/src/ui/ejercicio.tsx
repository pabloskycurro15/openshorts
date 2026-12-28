import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { color, describirFrecuencia } from "@augevision/core";
import type { EjercicioHoy } from "@/lib/sesion";
import { DEGRADADO, Icono, T } from "./base";

export function FilaEjercicio({ e }: { e: EjercicioHoy }) {
  const router = useRouter();
  const hecho = e.situacion === "hecho", descanso = e.situacion === "descanso";
  const nota = hecho ? "Completado hoy" : e.total > 1 ? `${e.duracion_min} min, ${e.hecho} de ${e.total} hoy` : descanso ? describirFrecuencia(e.dias_semana, e.veces_dia) : `${e.duracion_min} min`;
  return (
      <Pressable onPress={() => router.push({ pathname: "/ejercicio/[id]", params: { id: e.id } })} accessibilityRole="button" accessibilityLabel={`${e.titulo}. ${nota}`} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 16, padding: 14, borderRadius: 20, backgroundColor: hecho ? color.azul100 : color.blanco, opacity: pressed ? 0.85 : 1, boxShadow: hecho ? undefined : "0 10 24 -16 rgba(15,39,51,0.35)" })}>
        <LinearGradient colors={hecho || descanso ? [color.blanco, color.blanco] : DEGRADADO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" }}>
          <Icono n={hecho ? "hecho" : "video"} c={hecho || descanso ? color.morado : color.blanco} t={28} />
        </LinearGradient>
        <View style={{ flex: 1 }}><T t="fuerte">{e.titulo}</T><T t="nota">{nota}</T></View>
        <Icono n="ir" c={color.tinta2} t={20} />
      </Pressable>
  );
}
