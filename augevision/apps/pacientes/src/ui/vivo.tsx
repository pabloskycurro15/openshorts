// Movimiento de marca en azul y morado para iOS y Android (la web tiene su propia versión en CSS).
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { color } from "@augevision/core";
type Movido = { children: ReactNode; segundos?: number; alReves?: boolean; parado?: boolean; style?: StyleProp<ViewStyle> };
function useVuelta(segundos: number) {
  const v = useSharedValue(0);
  useEffect(() => { v.value = withRepeat(withTiming(1, { duration: segundos * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false, undefined, ReduceMotion.System); }, [v, segundos]);
  return v;
}
export function Girar({ children, segundos = 60, alReves, parado, style }: Movido) {
  const v = useVuelta(segundos), a = useAnimatedStyle(() => ({ transform: [{ rotate: `${(parado ? 0 : v.value) * (alReves ? -360 : 360)}deg` }] }));
  return <Animated.View pointerEvents="none" style={[style, a]}>{children}</Animated.View>;
}
export function Correr({ children, segundos = 14, alReves, style }: Movido) {
  const v = useVuelta(segundos), a = useAnimatedStyle(() => ({ transform: [{ translateX: `${(alReves ? v.value - 1 : -v.value) * 50}%` }] }));
  return <Animated.View pointerEvents="none" style={[style, a]}>{children}</Animated.View>;
}
export function Vaiven({ children, segundos = 6, retraso = 0, x = 0, y = 0, escala = 1, giro = 0, brillo = 1, style }: { children?: ReactNode; segundos?: number; retraso?: number; x?: number; y?: number; escala?: number; giro?: number; brillo?: number; style?: StyleProp<ViewStyle> }) {
  const v = useSharedValue(0), a = useAnimatedStyle(() => ({ opacity: 1 + (brillo - 1) * v.value, transform: [{ translateX: x * v.value }, { translateY: y * v.value }, { scale: 1 + (escala - 1) * v.value }, { rotate: `${giro * v.value}deg` }] }));
  useEffect(() => { v.value = withDelay((retraso % segundos) * 1000, withRepeat(withTiming(1, { duration: segundos * 1000, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.System }), -1, true, undefined, ReduceMotion.System)); }, [v, segundos, retraso]);
  return <Animated.View pointerEvents="none" style={[style, a]}>{children}</Animated.View>;
}
export function Parpadeo({ children, segundos = 4, style }: { children: ReactNode; segundos?: number; style?: StyleProp<ViewStyle> }) {
  const v = useSharedValue(0), a = useAnimatedStyle(() => ({ opacity: v.value }));
  useEffect(() => { const r = { reduceMotion: ReduceMotion.System }; v.value = withRepeat(withDelay(segundos * 1000, withSequence(withTiming(1, { duration: 60, ...r }), withDelay(120, withTiming(0, { duration: 60, ...r })))), -1, false, undefined, ReduceMotion.System); }, [v, segundos]);
  return <Animated.View pointerEvents="none" style={[style, a]}>{children}</Animated.View>;
}
export function Onda({ style }: { style?: StyleProp<ViewStyle> }) {
  const v = useSharedValue(0), a = useAnimatedStyle(() => ({ opacity: 0.8 * (1 - v.value), transform: [{ scale: 1 + 0.28 * v.value }] }));
  useEffect(() => { v.value = withTiming(1, { duration: 700, reduceMotion: ReduceMotion.System }); }, [v]);
  return <Animated.View pointerEvents="none" style={[style, a]} />;
}
export const Letras = ({ claras, tonos, style, ...p }: TextProps & { claras?: boolean; tonos?: readonly string[] }) => <Text {...p} style={[style, { color: tonos ? tonos[0] : claras ? "#F0D3EC" : color.morado }]} />;
export const Fluir = () => <LinearGradient colors={[color.azul, color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={StyleSheet.absoluteFill} />;
