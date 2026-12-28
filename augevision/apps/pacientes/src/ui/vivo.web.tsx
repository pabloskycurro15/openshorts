// Movimiento de marca en azul y morado. En la web es CSS; con «reducir movimiento» activado se queda quieto.
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { color } from "@augevision/core";
const quieto = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = (x: object) => x as ViewStyle;
const e = StyleSheet.create({
  gira: css({ animationKeyframes: { "0%": { transform: "rotate(0deg)" }, "100%": { transform: "rotate(360deg)" } }, animationTimingFunction: "linear", animationIterationCount: "infinite", willChange: "transform" }),
  corre: css({ animationKeyframes: { "0%": { transform: "translateX(0%)" }, "100%": { transform: "translateX(-50%)" } }, animationTimingFunction: "linear", animationIterationCount: "infinite", willChange: "transform" }),
  fluye: css({ animationKeyframes: { "0%": { backgroundPosition: "0% 50%" }, "100%": { backgroundPosition: "200% 50%" } }, animationDuration: "9s", animationTimingFunction: "linear", animationIterationCount: "infinite", backgroundSize: "200% 100%" }),
});
/** Gira sobre su centro. El hueco no cambia de tamaño. */
export const Girar = ({ children, segundos = 60, alReves, parado, style }: { children: ReactNode; segundos?: number; alReves?: boolean; parado?: boolean; style?: StyleProp<ViewStyle> }) =>
  <View pointerEvents="none" style={[style, !quieto && e.gira, !quieto && css({ animationDuration: `${segundos}s`, animationDirection: alReves ? "reverse" : "normal", animationPlayState: parado ? "paused" : "running" })]}>{children}</View>;
/** Desplaza sin fin un dibujo que se repite dos veces a lo ancho. */
export const Correr = ({ children, segundos = 14, alReves, style }: { children: ReactNode; segundos?: number; alReves?: boolean; style?: StyleProp<ViewStyle> }) =>
  <View pointerEvents="none" style={[style, !quieto && e.corre, !quieto && css({ animationDuration: `${segundos}s`, animationDirection: alReves ? "reverse" : "normal" })]}>{children}</View>;
/** Letras recorridas por el azul y el morado de la clínica. */
export const Letras = ({ claras, style, ...p }: TextProps & { claras?: boolean }) =>
  <Text {...p} style={[style, css({ backgroundImage: claras ? "linear-gradient(90deg,#A9DDF2,#F0B4E6,#A9DDF2)" : `linear-gradient(90deg,${color.azul},#9A2F92,${color.azul})`, backgroundSize: "200% 100%", backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent" }), !quieto && e.fluye]} />;
/** Fondo de los botones principales. */
export const Fluir = () => <View style={[StyleSheet.absoluteFill, css({ backgroundImage: `linear-gradient(100deg,${color.azul},${color.morado},${color.azul})`, backgroundSize: "200% 100%" }), !quieto && e.fluye]} />;
