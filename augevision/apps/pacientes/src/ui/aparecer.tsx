import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { Easing, FadeInDown, Keyframe, ReduceMotion } from "react-native-reanimated";
const abrir = new Keyframe({ 0: { opacity: 0, transform: [{ scale: 0.86 }, { rotate: "-14deg" }] }, 100: { opacity: 1, transform: [{ scale: 1 }, { rotate: "0deg" }], easing: Easing.out(Easing.cubic) } }).duration(1200).reduceMotion(ReduceMotion.System);
/** Los cuadros del inicio entran por abajo, creciendo y enderezándose. */
export const Entrar = ({ children, orden = 0, style }: { children: ReactNode; orden?: number; style?: StyleProp<ViewStyle> }) =>
  <Animated.View style={style} entering={new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 46 }, { scale: 0.9 }, { rotate: orden % 2 ? "2.5deg" : "-2.5deg" }] }, 70: { opacity: 1, transform: [{ translateY: -5 }, { scale: 1.015 }, { rotate: "0deg" }], easing: Easing.out(Easing.cubic) }, 100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: "0deg" }], easing: Easing.inOut(Easing.ease) } }).delay(orden * 90).duration(620).reduceMotion(ReduceMotion.System)}>{children}</Animated.View>;
/** Entrada suave; con "reducir movimiento" activado en el sistema, no se anima. */
export const Aparecer = ({ children, orden = 0, escala, style }: { children: ReactNode; orden?: number; escala?: boolean; style?: StyleProp<ViewStyle> }) =>
  <Animated.View style={style} entering={escala ? abrir : FadeInDown.delay(orden * 60).duration(420).reduceMotion(ReduceMotion.System)}>{children}</Animated.View>;
