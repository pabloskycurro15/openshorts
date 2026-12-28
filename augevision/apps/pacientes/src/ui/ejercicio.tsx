import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { color, describirFrecuencia, modoPractica } from "@augevision/core";
import type { EjercicioHoy } from "@/lib/sesion";
import { Boton, DEGRADADO, F, Icono, T, Titular } from "./base";
import { Marco } from "./ojos";

const situacion = (e: EjercicioHoy) => (e.situacion === "pendiente" && e.total > 1 ? `Pendiente, ${e.hecho} de ${e.total}` : undefined);

/** Un ejercicio del tratamiento. En el inicio va sin vídeo; en «Ejercicios», con él. */
export function TarjetaEjercicio({ e, n, video }: { e: EjercicioHoy; n: number; video?: boolean }) {
  const router = useRouter(), hecho = e.situacion === "hecho", pendiente = e.situacion === "pendiente", porTiempo = modoPractica(e) === "tiempo", conVideo = !!e.videos && e.plan.estado === "activo", min = `${e.duracion_min} ${e.duracion_min === 1 ? "minuto" : "minutos"}`;
  const abrir = (ver?: boolean) => router.push({ pathname: "/ejercicio/[id]", params: ver && conVideo ? { id: e.id, ver: "1" } : { id: e.id } }), muestra = e.videos?.ruta.startsWith("/ejemplos/") ? e.videos.ruta.replace(/mp4$/, "jpg") : null;
  const nota = porTiempo ? min : `${e.repeticiones} repeticiones, ${min}`;
  return (
    <Marco radio={22} segundos={9 + (n % 3) * 2} style={{ padding: 14, gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${e.titulo}. ${nota}. ${hecho ? "Completado hoy" : pendiente ? situacion(e) ?? "Pendiente" : "Hoy no toca"}`} onPress={() => abrir()} style={({ pressed }) => ({ flexDirection: "row", gap: 12, alignItems: "center", opacity: pressed ? 0.8 : 1 })}>
        {video && conVideo ? <View style={{ width: 112, height: 72, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          <LinearGradient colors={["#2C6B86", "#6A3A7C", color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          {muestra && <Image source={{ uri: muestra }} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} />}
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.94)", alignItems: "center", justifyContent: "center" }}><Icono n="video" c={color.morado} t={22} /></View></View>
          : <View style={{ width: 50, height: 50, borderRadius: 25, overflow: "hidden", alignItems: "center", justifyContent: "center" }}><LinearGradient colors={pendiente ? DEGRADADO : hecho ? [color.azul700, color.azul] : [color.azul300, color.morado300]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />{hecho ? <Icono n="hecho" c="#fff" t={26} /> : <T c="#fff" maxFontSizeMultiplier={1.2} style={{ fontFamily: F.t, fontSize: 23, lineHeight: 28 }}>{n}</T>}</View>}
        <View style={{ flex: 1 }}><T t="mano" style={{ fontSize: 21, lineHeight: 24 }}>{hecho ? "Hecho, muy bien" : pendiente ? situacion(e) ?? "Pendiente" : "Hoy no toca"}</T><Titular style={{ fontSize: 20, lineHeight: 25 }}>{e.titulo}</Titular><T t="nota">{pendiente || hecho ? nota : describirFrecuencia(e.dias_semana, e.veces_dia)}</T></View>
        <Icono n="ir" c={color.tinta2} t={18} />
      </Pressable>
      {(video || pendiente) && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {video && <Boton tipo="suave" etiqueta={`${conVideo ? "Ver vídeo" : "Ver los pasos"}: ${e.titulo}`} style={{ flexGrow: 1, paddingHorizontal: 12 }} onPress={() => abrir(true)}>{conVideo ? "Ver vídeo" : "Ver los pasos"}</Boton>}
        {pendiente && <Boton etiqueta={`Hacer: ${e.titulo}`} style={{ flexGrow: 2, paddingHorizontal: 12 }} onPress={() => router.push({ pathname: "/practica/[id]", params: { id: e.id } })}>{porTiempo ? "Usar cronómetro" : `Hacer ${e.repeticiones} repeticiones`}</Boton>}</View>}
    </Marco>
  );
}
