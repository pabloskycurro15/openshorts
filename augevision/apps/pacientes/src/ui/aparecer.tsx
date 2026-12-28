import type { ReactNode } from "react";
import Animated, { Easing, FadeInDown, Keyframe, ReduceMotion } from "react-native-reanimated";
const abrir = new Keyframe({ 0: { opacity: 0, transform: [{ scale: 0.86 }, { rotate: "-14deg" }] }, 100: { opacity: 1, transform: [{ scale: 1 }, { rotate: "0deg" }], easing: Easing.out(Easing.cubic) } }).duration(1200).reduceMotion(ReduceMotion.System);
/** Entrada suave; con "reducir movimiento" activado en el sistema, no se anima. */
export const Aparecer = ({ children, orden = 0, escala }: { children: ReactNode; orden?: number; escala?: boolean }) =>
  <Animated.View entering={escala ? abrir : FadeInDown.delay(orden * 60).duration(420).reduceMotion(ReduceMotion.System)}>{children}</Animated.View>;
