// Movimiento de marca en azul y morado. En la web es CSS; con «reducir movimiento» activado se queda quieto.
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { color } from "@augevision/core";
const quieto = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = (x: object) => x as ViewStyle;
const e = StyleSheet.create({
  gira: css({ animationKeyframes: { "0%": { transform: "rotate(0deg)" }, "100%": { transform: "rotate(360deg)" } }, animationTimingFunction: "linear", animationIterationCount: "infinite", willChange: "transform" }),
  corre: css({ animationKeyframes: { "0%": { transform: "translateX(0%)" }, "100%": { transform: "translateX(-50%)" } }, animationTimingFunction: "linear", animationIterationCount: "infinite", willChange: "transform" }),
  onda: css({ opacity: 0, animationKeyframes: { "0%": { transform: "scale(1)", opacity: 0.8 }, "100%": { transform: "scale(1.28)", opacity: 0 } }, animationDuration: "700ms", animationTimingFunction: "ease-out" }),
  parpadeo: css({ opacity: 0, animationKeyframes: { "0%": { opacity: 0 }, "93%": { opacity: 0 }, "94.5%": { opacity: 1 }, "97.5%": { opacity: 1 }, "99%": { opacity: 0 }, "100%": { opacity: 0 } }, animationTimingFunction: "linear", animationIterationCount: "infinite" }),
  fluye: css({ animationKeyframes: { "0%": { backgroundPosition: "0% 50%" }, "100%": { backgroundPosition: "200% 50%" } }, animationDuration: "9s", animationTimingFunction: "linear", animationIterationCount: "infinite", backgroundSize: "200% 100%" }),
});
/** Gira sobre su centro. El hueco no cambia de tamaño. */
export const Girar = ({ children, segundos = 60, alReves, parado, style }: { children: ReactNode; segundos?: number; alReves?: boolean; parado?: boolean; style?: StyleProp<ViewStyle> }) =>
  <View pointerEvents="none" style={[style, !quieto && e.gira, !quieto && css({ animationDuration: `${segundos}s`, animationDirection: alReves ? "reverse" : "normal", animationPlayState: parado ? "paused" : "running" })]}>{children}</View>;
/** Desplaza sin fin un dibujo que se repite dos veces a lo ancho. */
export const Correr = ({ children, segundos = 14, alReves, style }: { children: ReactNode; segundos?: number; alReves?: boolean; style?: StyleProp<ViewStyle> }) =>
  <View pointerEvents="none" style={[style, !quieto && e.corre, !quieto && css({ animationDuration: `${segundos}s`, animationDirection: alReves ? "reverse" : "normal" })]}>{children}</View>;
// En la web los fotogramas solo valen dentro de StyleSheet.create: puestos en el propio componente se ignoran. Cada combinación se registra una vez.
const vaivenes = new Map<string, ViewStyle>();
const vaiven = (final: string, brillo: number) => {
  const clave = `${final}|${brillo}`, hecho = vaivenes.get(clave);
  if (hecho) return hecho;
  const { v } = StyleSheet.create({ v: css({ animationKeyframes: { "0%": { transform: "translate(0px,0px) scale(1) rotate(0deg)", opacity: 1 }, "100%": { transform: final, opacity: brillo } }, animationDirection: "alternate", animationIterationCount: "infinite", animationTimingFunction: "ease-in-out", willChange: "transform" }) });
  vaivenes.set(clave, v);
  return v;
};
/** Va y viene sin fin entre su sitio y el desplazamiento, la escala o el brillo que se le den. */
export const Vaiven = ({ children, segundos = 6, retraso = 0, x = 0, y = 0, escala = 1, giro = 0, brillo = 1, style }: { children?: ReactNode; segundos?: number; retraso?: number; x?: number; y?: number; escala?: number; giro?: number; brillo?: number; style?: StyleProp<ViewStyle> }) =>
  <View pointerEvents="none" style={[style, !quieto && vaiven(`translate(${x}px,${y}px) scale(${escala}) rotate(${giro}deg)`, brillo), !quieto && css({ animationDuration: `${segundos}s`, animationDelay: `${-retraso}s` })]}>{children}</View>;
/** Un anillo que se abre y se apaga una sola vez, al montarse. */
export const Onda = ({ style }: { style?: StyleProp<ViewStyle> }) => quieto ? null : <View pointerEvents="none" style={[style, e.onda]} />;
/** Cierra los ojos un instante cada pocos segundos. */
export const Parpadeo = ({ children, segundos = 4, style }: { children: ReactNode; segundos?: number; style?: StyleProp<ViewStyle> }) => quieto ? null :
  <View pointerEvents="none" style={[style, e.parpadeo, css({ animationDuration: `${segundos}s` })]}>{children}</View>;
/** Letras recorridas por el azul y el morado de la clínica, o con un degradado propio y quieto. */
export const Letras = ({ claras, tonos, style, ...p }: TextProps & { claras?: boolean; tonos?: readonly string[] }) =>
  <Text {...p} style={[style, css({ backgroundImage: tonos ? `linear-gradient(90deg,${tonos.join(",")})` : claras ? "linear-gradient(90deg,#A9DDF2,#F0B4E6,#A9DDF2)" : `linear-gradient(90deg,${color.azul},#9A2F92,${color.azul})`, backgroundSize: tonos ? "100% 100%" : "200% 100%", backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent" }), !quieto && !tonos && e.fluye]} />;
/** Fondo de los botones principales. */
export const Fluir = () => <View style={[StyleSheet.absoluteFill, css({ backgroundImage: `linear-gradient(100deg,${color.azul},${color.morado},${color.azul})`, backgroundSize: "200% 100%" }), !quieto && e.fluye]} />;
