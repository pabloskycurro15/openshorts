import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { color, describirFrecuencia } from "@augevision/core";
import type { EjercicioHoy } from "@/lib/sesion";
import { Girar } from "./vivo";
import { Boton, DEGRADADO, Estado, Icono, Iris, T } from "./base";

const semilla = (id: string) => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
const situacion = (e: EjercicioHoy) => (e.situacion === "pendiente" && e.total > 1 ? `Pendiente, ${e.hecho} de ${e.total}` : undefined);

export function FilaEjercicio({ e }: { e: EjercicioHoy }) {
  const router = useRouter(), hecho = e.situacion === "hecho", descanso = e.situacion === "descanso";
  const nota = descanso ? describirFrecuencia(e.dias_semana, e.veces_dia) : `${e.duracion_min} min`, estado = hecho ? "Completado hoy" : descanso ? "" : situacion(e) ?? "Pendiente";
  return (
    <Pressable onPress={() => router.push({ pathname: "/ejercicio/[id]", params: { id: e.id } })} accessibilityRole="button" accessibilityLabel={`${e.titulo}. ${nota}. ${estado}`} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, backgroundColor: color.blanco, opacity: pressed ? 0.85 : 1, boxShadow: "0 10px 24px -16px rgba(15,39,51,0.35)" })}>
      <LinearGradient colors={hecho ? [color.verde, color.verde] : descanso ? [color.azul100, color.azul100] : DEGRADADO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" }}>
        <Icono n={hecho ? "hecho" : "video"} c={descanso ? color.azul900 : color.blanco} t={24} />
      </LinearGradient>
      <View style={{ flex: 1, gap: 4 }}><T t="fuerte">{e.titulo}</T><View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{!descanso && <Estado s={e.situacion} texto={situacion(e)} />}<T t="nota">{nota}</T></View></View>
      <Icono n="ir" c={color.tinta2} t={18} />
    </Pressable>
  );
}
/** Lo de hoy, ensartado en un cordón de Brock: ámbar lo pendiente, verde lo hecho. */
export function CordonDeHoy({ lista }: { lista: EjercicioHoy[] }) {
  return <View>{lista.map((e, i) => { const hecho = e.situacion === "hecho"; return (
    <View key={e.id} style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ width: 20, alignItems: "center" }}>
        <View style={{ width: 3, flex: 1, backgroundColor: i ? "#B9CBD5" : "transparent" }} />
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: hecho ? color.verde : color.ambar, alignItems: "center", justifyContent: "center" }}>{hecho ? <Icono n="hecho" c="#fff" t={14} /> : <View style={{ width: 6, height: 6, marginRight: 5, marginBottom: 5, borderRadius: 3, backgroundColor: "#fff" }} />}</View>
        <View style={{ width: 3, flex: 1, backgroundColor: i < lista.length - 1 ? "#B9CBD5" : "transparent" }} />
      </View>
      <View style={{ flex: 1, paddingVertical: 5 }}><FilaEjercicio e={e} /></View>
    </View>); })}</View>;
}
/** El siguiente ejercicio, en grande. */
export function Siguiente({ e, seguir }: { e: EjercicioHoy; seguir: boolean }) {
  const router = useRouter(), abrir = () => router.push({ pathname: "/ejercicio/[id]", params: { id: e.id } });
  return (
    <View style={{ backgroundColor: color.blanco, borderRadius: 24, overflow: "hidden", boxShadow: "0 18px 40px -18px rgba(15,39,51,0.5)" }}>
      <Pressable accessible={false} tabIndex={-1} aria-hidden onPress={abrir}><LinearGradient colors={["#2C6B86", "#6A3A7C", color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 136, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 120, height: 120, alignItems: "center", justifyContent: "center" }}>
          <Girar segundos={40} style={{ position: "absolute", left: 0, top: 0, width: 120, height: 120 }}><Iris lado={120} fibras={130} pupila={0.62} semilla={semilla(e.id)} anillo={false} claro="#CBE6F2" oscuro="#F0B9E9" /></Girar>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: color.blanco, alignItems: "center", justifyContent: "center", boxShadow: "0 8px 20px -6px rgba(0,0,0,0.5)" }}><Icono n="video" c={color.morado} t={34} /></View></View>
      </LinearGradient></Pressable>
      <View style={{ padding: 16, gap: 12 }}><View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}><Estado s="pendiente" texto={situacion(e)} /><View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}><Icono n="reloj" c={color.tinta2} t={16} /><T t="nota">{e.duracion_min} min</T></View></View><View><T t="mano">{seguir ? "Ahora toca" : "Empezamos con"}</T><T t="seccion" style={{ fontSize: 22, lineHeight: 27 }}>{e.titulo}</T></View><Boton onPress={abrir}>{seguir ? "Seguir con los ejercicios" : "Empezar"}</Boton></View>
    </View>
  );
}
