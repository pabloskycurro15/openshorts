import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { apartados, color } from "@augevision/core";
import { useClinica } from "@/lib/clinica";
import { Aviso, Boton, Hoja, Icono, Pantalla, T } from "./base";

/** Lo que se ve mientras llega la información o si falla la conexión. */
export function Espera({ arriba = false }: { arriba?: boolean }) {
  const { fallo, pedir } = useClinica();
  return <Pantalla arriba={arriba}>{fallo ? <><Aviso>No hay conexión. Comprueba tu red y vuelve a intentarlo.</Aviso><Boton onPress={() => void pedir()}>Reintentar</Boton></> : <ActivityIndicator accessibilityLabel="Cargando" color={color.morado} size="large" style={{ marginTop: 80 }} />}</Pantalla>;
}
const Punto = () => <View style={{ width: 10, height: 10, marginTop: 8, borderRadius: 5, borderWidth: 2.5, borderColor: color.morado, borderLeftColor: "transparent" }} />;
export function Cuerpo({ texto }: { texto: string }) {
  return apartados(texto).map((a, i) => (
    <View key={i} style={{ gap: 12, marginTop: i ? 14 : 0 }}>
      {a.titulo && <T t="seccion" style={{ fontSize: 23, lineHeight: 29 }}>{a.titulo}</T>}
      {a.bloques.map((b, j) => b.t === "lista" ? <View key={j} style={{ gap: 8 }}>{b.items.map((x, k) => <View key={k} style={{ flexDirection: "row", gap: 12 }}><Punto /><T style={{ flex: 1 }}>{x}</T></View>)}</View>
        : b.t === "aviso" ? <View key={j} style={{ backgroundColor: "#F2E6F1", borderRadius: 16, padding: 16 }}><T t="fuerte" c="#3F103B">{b.x}</T></View>
        : b.t === "subtitulo" ? <T key={j} t="fuerte" accessibilityRole="header" c={color.azul900} style={{ marginBottom: -8 }}>{b.x}</T> : <T key={j} selectable>{b.x}</T>)}
    </View>
  ));
}
export function Enlace({ icono, titulo, nota, onPress, fin = "ir" }: { icono?: ReactNode; titulo: string; nota?: string; onPress: () => void; fin?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={nota ? `${titulo}. ${nota}` : titulo} onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.75 }}>
      <Hoja style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14 }}>{icono}<View style={{ flex: 1, gap: 2 }}><T t="fuerte">{titulo}</T>{!!nota && <T t="nota" numberOfLines={3}>{nota}</T>}</View><Icono n={fin} c={color.tinta2} t={20} /></Hoja>
    </Pressable>
  );
}
