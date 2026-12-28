// Movimiento de marca en azul y morado para iOS y Android (la web tiene su propia versión en CSS).
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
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
export const Letras = ({ claras, style, ...p }: TextProps & { claras?: boolean }) => <Text {...p} style={[style, { color: claras ? "#F0D3EC" : color.morado }]} />;
export const Fluir = () => <LinearGradient colors={[color.azul, color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={StyleSheet.absoluteFill} />;
