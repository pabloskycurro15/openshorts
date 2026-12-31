import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Image, Linking, Pressable, StyleSheet, useWindowDimensions, View, type ImageSourcePropType } from "react-native";
import { coincide, color, enlaceTelefono, fragmento, SECCIONES, seccionesOrden } from "@augevision/core";
import { fotos } from "@augevision/core/fotos";
import { useClinica } from "@/lib/clinica";
import { useSesion } from "@/lib/sesion";
import { Aparecer } from "@/ui/aparecer";
import { Campo, Foto, Hoja, Icono, LeerMas, Marca, Pantalla, T } from "@/ui/base";
import { Enlace, Espera } from "@/ui/clinica";

/** Puerta del juego. La foto del equipo ya está justo encima. */
function EntradaJuego() {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Jugar a Misión Visión, un día en Augevisión" onPress={() => router.push("/juego")} style={({ pressed }) => ({ borderRadius: 24, overflow: "hidden", transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <LinearGradient colors={["#2C6B86", "#6A3A7C", color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 18 }}>
        <View style={{ flex: 1 }}><T t="saludo" c="#fff">El juego de tu clínica</T><T t="titulo" c="#fff" style={{ fontSize: 26, lineHeight: 31 }}>Misión Visión</T></View>
        <View style={{ backgroundColor: "#fff", borderRadius: 22, paddingHorizontal: 20, paddingVertical: 10 }}><T t="fuerte" c={color.morado}>Jugar</T></View></LinearGradient>
    </Pressable>
  );
}

export default function Clinica() {
  const { clinica } = useClinica(), { datos } = useSesion(), router = useRouter(), { width } = useWindowDimensions(), [q, setQ] = useState("");
  if (!clinica || !datos) return <Espera arriba />;
  const con = seccionesOrden.filter((s) => clinica.contenidos.some((x) => x.seccion === s)), columnas = width < 300 ? 1 : width >= 600 ? 3 : 2;
  const hallados = q.trim().length > 1 ? clinica.contenidos.filter((x) => coincide(`${x.titulo} ${x.resumen} ${x.cuerpo}`, q)).sort((a, b) => Number(coincide(b.titulo, q)) - Number(coincide(a.titulo, q))) : null;
  return (
    <Pantalla>
      <View style={{ height: 212, borderRadius: 24, overflow: "hidden", justifyContent: "space-between", padding: 14 }}><Image source={fotos.equipo as ImageSourcePropType} accessible accessibilityLabel="El equipo de Augevisión" resizeMode="cover" style={{ position: "absolute", left: 0, right: 0, top: 0, width: "100%", height: Math.min(width, 640) * 0.92 }} />
        <LinearGradient colors={["rgba(15,39,51,0)", "rgba(15,39,51,0.9)"]} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ alignSelf: "flex-end", backgroundColor: color.blanco, borderRadius: 14, padding: 8 }}><Marca ancho={92} /></View>
        <View><T t="saludo" c={color.cielo}>Aquí nos tienes</T><T t="titulo" c="#fff">Tu clínica</T></View></View>
      <Campo etiqueta="Buscar" placeholder="Ambliopía, lentillas…" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" dentro={<View pointerEvents="none" style={{ position: "absolute", right: 13, top: 13 }}><Icono n="buscar" c={color.tinta2} t={22} /></View>} />
      {hallados ? <View style={{ gap: 10 }}><T t="nota" accessibilityLiveRegion="polite">{hallados.length === 1 ? "1 resultado" : `${hallados.length} resultados`}</T>
        {hallados.map((x) => <Enlace key={x.id} titulo={x.titulo} nota={fragmento(`${x.resumen}\n${x.cuerpo}`, q, 110) || SECCIONES[x.seccion].titulo} onPress={() => router.push(`/contenido/${x.seccion}/${x.slug}`)} />)}</View>
        : <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 }}>{con.map((s, i) => (
            <View key={s} style={{ width: `${100 / columnas}%`, paddingHorizontal: 5 }}><Aparecer orden={i}><Pressable accessibilityRole="button" accessibilityLabel={`${SECCIONES[s].titulo}. ${SECCIONES[s].texto}`} onPress={() => router.push(`/apartado/${s}`)} style={({ pressed }) => pressed && { transform: [{ scale: 0.97 }] }}>
              <Hoja style={{ padding: 0, gap: 0, overflow: "hidden" }}><Foto n={SECCIONES[s].foto} style={{ width: "100%", height: 96 }} /><View style={{ padding: 12, gap: 10 }}><T t="seccion" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 17, lineHeight: 21 }}>{SECCIONES[s].corto}</T><LeerMas /></View></Hoja></Pressable></Aparecer></View>))}</View>
          <EntradaJuego />
          <Enlace icono={<Icono n="telefono" c={color.morado} />} titulo="Llamar a la clínica" nota={clinica.contacto.telefono} accion="Llamar" onPress={() => void Linking.openURL(enlaceTelefono(clinica.contacto.telefono))} />
          <Enlace icono={<Icono n="mapa" c={color.morado} />} titulo="Dónde estamos y contacto" nota={clinica.contacto.direccion} accion="Cómo llegar" onPress={() => router.push("/contacto")} />
        </>}
    </Pantalla>
  );
}
