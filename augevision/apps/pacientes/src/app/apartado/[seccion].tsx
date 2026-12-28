import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { color, cuestionario, esSeccion, SECCIONES } from "@augevision/core";
import { useClinica, type Contenido } from "@/lib/clinica";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Foto, Hoja, Icono, Lente, Pantalla, T } from "@/ui/base";
import { Cuerpo, Enlace, Espera } from "@/ui/clinica";

function Pregunta({ x }: { x: Contenido }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <Hoja style={{ padding: 0, gap: 0 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: abierta }} onPress={() => setAbierta(!abierta)} style={{ flexDirection: "row", gap: 14, alignItems: "center", padding: 18, minHeight: 60 }}><T t="fuerte" c={abierta ? color.morado : undefined} style={{ flex: 1 }}>{x.titulo}</T><View style={abierta && { transform: [{ rotate: "180deg" }] }}><Icono n="abajo" c={color.morado} t={20} /></View></Pressable>
      {abierta && <View style={{ paddingHorizontal: 18, paddingBottom: 18, gap: 12 }}><Cuerpo texto={x.cuerpo} /></View>}
    </Hoja>
  );
}
export default function Apartado() {
  const { seccion } = useLocalSearchParams<{ seccion: string }>(), { clinica } = useClinica(), router = useRouter(), { width } = useWindowDimensions();
  if (!clinica) return <Espera />;
  if (!esSeccion(seccion)) return <Pantalla arriba={false}><Aviso>Este apartado no existe.</Aviso></Pantalla>;
  const lista = clinica.contenidos.filter((x) => x.seccion === seccion), s = SECCIONES[seccion], abrir = (x: Contenido) => router.push(`/contenido/${seccion}/${x.slug}`), dos = width >= 600;
  return (
    <Pantalla arriba={false}><Stack.Screen options={{ title: s.corto }} />
      <View style={{ gap: 6 }}><T t="titulo">{s.titulo}</T><T c={color.tinta2}>{s.texto}</T></View>
      {!lista.length ? <Hoja><T>Este apartado todavía no tiene contenido.</T></Hoja>
        : seccion === "preguntas" ? <View style={{ gap: 10 }}>{lista.map((x) => <Pregunta key={x.id} x={x} />)}</View>
        : seccion === "cuestionarios" ? <View style={{ gap: 10 }}>{lista.map((x, i) => <Enlace key={x.id} icono={<Lente n={x.imagen} lado={52} semilla={i * 7 + 3} />} titulo={x.titulo} nota={`${x.resumen} ${cuestionario(x.cuerpo).total} signos.`} onPress={() => abrir(x)} />)}</View>
        : <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -7, rowGap: 14 }}>{lista.map((x, i) => (
          <View key={x.id} style={{ width: seccion === "equipo" || dos ? "50%" : "100%", paddingHorizontal: 7 }}><Aparecer orden={Math.min(i, 6)}><Pressable accessibilityRole="button" accessibilityLabel={x.resumen ? `${x.titulo}. ${x.resumen}` : x.titulo} onPress={() => abrir(x)} style={({ pressed }) => pressed && { transform: [{ scale: 0.98 }] }}>
            <Hoja style={{ padding: 0, gap: 0, overflow: "hidden" }}><Foto n={x.imagen} semilla={i * 5 + 2} lado={170} style={{ width: "100%", aspectRatio: seccion === "equipo" ? 0.82 : 16 / 9 }} />
              <View style={{ padding: 12, gap: 2 }}><T t="seccion">{x.titulo}</T>{!!x.resumen && <T t="nota" numberOfLines={3}>{x.resumen}</T>}</View></Hoja></Pressable></Aparecer></View>))}</View>}
    </Pantalla>
  );
}
