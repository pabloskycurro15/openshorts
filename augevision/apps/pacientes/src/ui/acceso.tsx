import type { ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient as Tono, Path, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { color } from "@augevision/core";
import { Aparecer } from "./aparecer";
import { DEGRADADO, Placa, T, Titular } from "./base";
import { Mascota } from "./mascota";
import { Marco } from "./ojos";
import { Vaiven } from "./vivo";

const SOMBRA = "0 12px 26px -16px rgba(15,39,51,0.5)", BLANCO = { backgroundColor: color.blanco, boxShadow: SOMBRA } as const;
/** Logotipo pequeño para la barra de arriba. */
export const LogoBarra = () => <View style={{ alignItems: "center" }}><Placa ancho={86} /></View>;
/** En qué paso del alta estamos. */
export const Pasos = ({ paso, de }: { paso: number; de: number }) => (
  <View accessible accessibilityRole="progressbar" accessibilityLabel={`Paso ${paso + 1} de ${de}`} style={{ flexDirection: "row", gap: 6, width: 168 }}>
    {Array.from({ length: de }, (_, i) => <LinearGradient key={i} colors={i <= paso ? DEGRADADO : ["#C5D5E3", "#C5D5E3"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, height: 8, borderRadius: 4 }} />)}</View>
);
/** Auge y, en un bocadillo, lo que dice o pregunta. */
export const AugeDice = ({ nivel, cerrado, saludo, children }: { nivel: number; cerrado?: boolean; saludo: string; children: string }) => { const estrecho = useWindowDimensions().width < 360; return (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <View style={{ marginLeft: -10, marginVertical: -4 }}><Mascota nivel={nivel} lado={128} cerrado={cerrado} /></View>
    <View style={{ flex: 1, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, ...BLANCO }}>
      <View style={{ position: "absolute", left: -7, top: "50%", width: 18, height: 18, borderRadius: 4, backgroundColor: color.blanco, transform: [{ rotate: "45deg" }] }} />
      <T t="saludo">{saludo}</T><Titular grande accessibilityLiveRegion="polite" style={estrecho ? { fontSize: 20, lineHeight: 24 } : { fontSize: 24, lineHeight: 28 }}>{children}</Titular></View></View>
); };
/** Botón secundario con aspecto de texto. */
export const Enlace = ({ onPress, children }: { onPress: () => void; children: string }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 44, alignSelf: "center", paddingHorizontal: 12, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}><T t="fuerte" c={color.morado} style={{ textDecorationLine: "underline" }}>{children}</T></Pressable>
);
/** Un cuadro con Auge asomada por detrás, con una mano apoyada en el borde. */
export function Asomada({ cerrado, children }: { cerrado?: boolean; children: ReactNode }) {
  const lado = 208, u = lado / 240, mano = { width: 30 * u, height: 25 * u, borderRadius: 13 * u, backgroundColor: "#B9A6EE" } as const;
  return (
    <View><Aparecer orden={1} style={{ alignSelf: "center", height: 178 * u }}><Mascota nivel={1} lado={lado} cerrado={cerrado} /></Aparecer>
      <Marco style={{ gap: 14, paddingTop: 20, paddingBottom: 18 }}>{children}</Marco>
      <View pointerEvents="none" style={{ position: "absolute", left: "50%", top: 168 * u, marginLeft: -66 * u, flexDirection: "row" }}><View style={mano} /></View></View>
  );
}
/** La loma azul y morada sobre la que está Auge en la portada. El degradado va solo de lado a lado para que la curva y el cuerpo casen. */
export function Loma({ ancho, children }: { ancho: number; children: ReactNode }) {
  const w = Math.ceil(ancho), s = Math.round(Math.min(ancho * 0.12, 60)), TONOS = [color.azul, "#574C82", color.morado] as const;
  return (
    <View style={{ flexGrow: 1 }}>
      <Svg width={w} height={s} accessible={false} style={{ marginBottom: -1 }}><Defs><Tono id="loma" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={w} y2="0">{TONOS.map((c, i) => <Stop key={c} offset={i / 2} stopColor={c} />)}</Tono></Defs><Path d={`M0 ${s}Q${w / 2} ${-s} ${w} ${s}Z`} fill="url(#loma)" /></Svg>
      <LinearGradient colors={TONOS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flexGrow: 1 }}>{children}</LinearGradient></View>
  );
}
/** Saludo de Auge en la portada. */
export const Hola = () => (
  <Vaiven segundos={2.6} y={-5} style={{ borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14, ...BLANCO }}>
    <View style={{ position: "absolute", right: 18, bottom: -6, width: 15, height: 15, borderRadius: 3, backgroundColor: color.blanco, transform: [{ rotate: "45deg" }] }} />
    <T t="saludo">¡Hola!</T><T t="fuerte">Soy Auge</T></Vaiven>
);
