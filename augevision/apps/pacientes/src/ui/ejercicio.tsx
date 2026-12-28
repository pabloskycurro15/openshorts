import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { color, describirFrecuencia, modoPractica } from "@augevision/core";
import type { EjercicioHoy } from "@/lib/sesion";
import { Boton, DEGRADADO, Estado, Icono, T } from "./base";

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
/** Un ejercicio del tratamiento, con sus dos pasos a la vista: ver el vídeo y hacerlo. */
export function TarjetaEjercicio({ e, n }: { e: EjercicioHoy; n: number }) {
  const router = useRouter(), hecho = e.situacion === "hecho", porTiempo = modoPractica(e) === "tiempo", conVideo = !!e.videos && e.plan.estado === "activo", min = `${e.duracion_min} ${e.duracion_min === 1 ? "minuto" : "minutos"}`;
  const ver = () => router.push({ pathname: "/ejercicio/[id]", params: conVideo ? { id: e.id, ver: "1" } : { id: e.id } }), muestra = e.videos?.ruta.startsWith("/ejemplos/") ? e.videos.ruta.replace(/mp4$/, "jpg") : null;
  return (
    <View style={{ backgroundColor: color.blanco, borderRadius: 22, padding: 12, gap: 12, boxShadow: "0 12px 28px -18px rgba(15,39,51,0.45)" }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Pressable accessible={false} tabIndex={-1} aria-hidden onPress={ver} style={{ width: 112, height: 72, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          <LinearGradient colors={["#2C6B86", "#6A3A7C", color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          {muestra && <Image source={{ uri: muestra }} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />}
          {conVideo ? <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.94)", alignItems: "center", justifyContent: "center" }}><Icono n="video" c={color.morado} t={22} /></View> : <T t="titulo" c="#fff">{n}</T>}
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}><T t="seccion" style={{ fontSize: 18, lineHeight: 22 }}>{e.titulo}</T><T t="nota">{porTiempo ? min : `${e.repeticiones} repeticiones, ${min}`}</T><Estado s={e.situacion} texto={situacion(e)} /></View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Boton tipo="suave" etiqueta={`${conVideo ? "Ver vídeo" : "Ver los pasos"}: ${e.titulo}`} style={{ flexGrow: 1, paddingHorizontal: 12 }} onPress={ver}>{conVideo ? "Ver vídeo" : "Ver los pasos"}</Boton>
        {e.situacion === "pendiente" && <Boton etiqueta={`Hacer: ${e.titulo}`} style={{ flexGrow: 2, paddingHorizontal: 12 }} onPress={() => router.push({ pathname: "/practica/[id]", params: { id: e.id } })}>{porTiempo ? "Usar cronómetro" : `Hacer ${e.repeticiones} repeticiones`}</Boton>}
        {hecho && <View style={{ flexGrow: 2, minHeight: 48, borderRadius: 14, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: color.verdeSuave }}><Icono n="hecho" c="#1B5539" t={18} /><T t="fuerte" c="#1B5539">Hecho</T></View>}
      </View>
    </View>
  );
}
