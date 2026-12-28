import { LinearGradient } from "expo-linear-gradient";
import { useId, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Circle } from "react-native-svg";
import { color, iris, type OpcionesIris } from "@augevision/core";

export const F = { n: "AtkinsonHyperlegibleNext_400Regular", s: "AtkinsonHyperlegibleNext_600SemiBold", b: "AtkinsonHyperlegibleNext_700Bold" };
export const DEGRADADO = [color.azul, color.morado] as const;
export const FONDO_OSCURO = [color.noche, color.azul900, "#5A1D55"] as const;

type Tono = "titulo" | "seccion" | "fuerte" | "normal" | "nota";
export function T({ t = "normal", c, style, ...p }: TextProps & { t?: Tono; c?: string }) {
  return <Text accessibilityRole={t === "titulo" || t === "seccion" ? "header" : undefined} {...p} style={[e[t], c ? { color: c } : null, style]} />;
}
export function Boton({ children, onPress, tipo = "lleno", ocupado, desactivado, style }: { children: string; onPress: () => void; tipo?: "lleno" | "suave" | "claro" | "noche" | "peligro"; ocupado?: boolean; desactivado?: boolean; style?: StyleProp<ViewStyle> }) {
  const parado = ocupado || desactivado, tinta = tipo === "lleno" || tipo === "noche" ? color.blanco : tipo === "peligro" ? color.error : tipo === "claro" ? color.morado : color.azul900;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!parado, busy: !!ocupado }} disabled={parado} onPress={onPress}
      style={({ pressed }) => [e.boton, tipo === "suave" && { backgroundColor: color.azul100 }, tipo === "claro" && { backgroundColor: color.blanco }, tipo === "noche" && { backgroundColor: "rgba(255,255,255,0.16)" }, tipo === "peligro" && { backgroundColor: color.errorSuave }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }, desactivado && { opacity: 0.5 }, style]}>
      {tipo === "lleno" && <LinearGradient colors={DEGRADADO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={StyleSheet.absoluteFill} />}
      {ocupado ? <ActivityIndicator color={tinta} /> : <T t="fuerte" c={tinta} style={{ textAlign: "center" }}>{children}</T>}
    </Pressable>
  );
}
export function Campo({ etiqueta, error, ayuda, style, ...p }: TextInputProps & { etiqueta: string; error?: string; ayuda?: string }) {
  const [foco, setFoco] = useState(false), id = useId();
  return (
    <View style={{ gap: 6 }}>
      <T t="fuerte" nativeID={id}>{etiqueta}</T>
      <TextInput accessibilityLabel={etiqueta} accessibilityHint={error ?? ayuda} placeholderTextColor={color.tinta2} maxFontSizeMultiplier={1.6} {...p}
        onFocus={() => setFoco(true)} onBlur={() => setFoco(false)} style={[e.campo, foco && { borderColor: color.morado, borderWidth: 2, paddingHorizontal: 15 }, !!error && { borderColor: color.error }, style]} />
      {(error ?? ayuda) ? <T t="nota" c={error ? color.error : undefined} accessibilityLiveRegion="polite">{error ?? ayuda}</T> : null}
    </View>
  );
}
export const CampoCodigo = (p: { valor: string; cambiar: (v: string) => void; error?: string }) => (
  <Campo etiqueta="Código de 6 cifras" value={p.valor} onChangeText={(v) => p.cambiar(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" error={p.error}
    style={{ fontSize: 28, letterSpacing: 10, fontFamily: F.s, minHeight: 64 }} />
);
export const Aviso = ({ children, bien }: { children?: string | null; bien?: boolean }) => children ? (
  <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[e.aviso, bien && { backgroundColor: color.azul100 }]}><T c={bien ? color.azul900 : "#7F1A13"}>{children}</T></View>) : null;

/** Pantalla con desplazamiento que respeta el teclado y los bordes del móvil. */
export function Pantalla({ children, arriba = true, contenido, ...p }: { children: ReactNode; arriba?: boolean; contenido?: StyleProp<ViewStyle> } & Omit<React.ComponentProps<typeof ScrollView>, "children">) {
  const m = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.azul50 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" {...p} contentContainerStyle={[{ paddingTop: arriba ? m.top + 20 : 20, paddingBottom: m.bottom + 32, paddingHorizontal: 20, gap: 20, width: "100%", maxWidth: 640, alignSelf: "center" }, contenido]}>{children}</ScrollView>
    </KeyboardAvoidingView>
  );
}
export const Hoja = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[e.hoja, style]}>{children}</View>;

export function Iris({ children, anillo = true, ...o }: OpcionesIris & { children?: ReactNode; anillo?: boolean }) {
  const { lado } = o, fibras = o.fibras ?? 168, c = lado / 2;
  return (
    <View style={{ width: lado, height: lado, alignItems: "center", justifyContent: "center" }}>
      <Svg width={lado} height={lado} style={StyleSheet.absoluteFill} accessible={false}>
        {iris({ ...o, fibras }).map((t, i) => <Path key={i} d={t.d} stroke={t.color} strokeWidth={Math.max(1.1, (lado / fibras) * 0.95)} strokeLinecap="round" fill="none" />)}
        {anillo && <Circle cx={c} cy={c} r={c * 0.955} fill="none" stroke={o.oscuro ?? color.morado} strokeOpacity={0.5} strokeWidth={lado * 0.016} />}
      </Svg>
      {children}
    </View>
  );
}
const TRAZOS: Record<string, string> = {
  inicio: "M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  ejercicios: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 8.500v7l5.500-3.500Z", progreso: "M4 19.500V13M9.300 19.500V8M14.700 19.500v-9M20 19.500V4.500",
  perfil: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.500 20.500c.7-4.200 3.400-6 7.500-6s6.800 1.800 7.500 6", hecho: "m5 12.500 4.500 4.500L19 7", ir: "m9 5 7 7-7 7", volver: "m15 5-7 7 7 7", video: "M9 6.500v11l9-5.500Z",
};
export const Icono = ({ n, c = color.tinta, t = 24 }: { n: string; c?: string; t?: number }) => <Svg width={t} height={t} viewBox="0 0 24 24" accessible={false}><Path d={TRAZOS[n]!} stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;

const e = StyleSheet.create({
  titulo: { fontFamily: F.b, fontSize: 32, lineHeight: 36, letterSpacing: -0.6, color: color.tinta }, seccion: { fontFamily: F.s, fontSize: 20, lineHeight: 26, letterSpacing: -0.2, color: color.tinta },
  fuerte: { fontFamily: F.s, fontSize: 17, lineHeight: 23, color: color.tinta }, normal: { fontFamily: F.n, fontSize: 17, lineHeight: 25, color: color.tinta }, nota: { fontFamily: F.n, fontSize: 15, lineHeight: 21, color: color.tinta2 },
  boton: { minHeight: 54, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 12, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  campo: { minHeight: 54, borderRadius: 14, borderWidth: 1.5, borderColor: "#9FB5C0", backgroundColor: color.blanco, paddingHorizontal: 15.5, paddingVertical: 10, fontFamily: F.n, fontSize: 18, color: color.tinta, outlineWidth: 0 } as object,
  aviso: { backgroundColor: color.errorSuave, borderRadius: 14, padding: 14 },
  hoja: { backgroundColor: color.blanco, borderRadius: 22, padding: 20, gap: 12, boxShadow: "0 10 26 -16 rgba(15,39,51,0.28)" },
});
