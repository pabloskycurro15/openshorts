import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
// En la web la entrada es CSS puro. La de Reanimated dejaba el ojo fuera de su hueco en Safari para iPhone.
const quieto = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const e = StyleSheet.create({
  sube: { animationKeyframes: { "0%": { opacity: 0, transform: "translateY(18px)" }, "100%": { opacity: 1, transform: "none" } }, animationDuration: "420ms", animationTimingFunction: "ease-out", animationFillMode: "backwards" } as object,
  abre: { animationKeyframes: { "0%": { opacity: 0, transform: "scale(0.86) rotate(-14deg)" }, "100%": { opacity: 1, transform: "none" } }, animationDuration: "1000ms", animationTimingFunction: "cubic-bezier(0.2,0.8,0.2,1)", animationFillMode: "backwards" } as object,
});
export const Aparecer = ({ children, orden = 0, escala, style }: { children: ReactNode; orden?: number; escala?: boolean; style?: StyleProp<ViewStyle> }) =>
  <View style={[!quieto && (escala ? e.abre : e.sube), !quieto && !escala && ({ animationDelay: `${orden * 60}ms` } as object), style]}>{children}</View>;
