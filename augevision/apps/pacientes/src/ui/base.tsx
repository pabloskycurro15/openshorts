import { LinearGradient } from "expo-linear-gradient";
import { useId, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Image, type ImageSourcePropType, type ImageStyle, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Circle } from "react-native-svg";
import { color, esFoto, FOTOS, iris, type OpcionesIris } from "@augevision/core";
import { fotos } from "@augevision/core/fotos";
import { LOGO } from "@augevision/core/marca";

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
export function Campo({ etiqueta, error, ayuda, style, dentro, ...p }: TextInputProps & { dentro?: ReactNode; etiqueta: string; error?: string; ayuda?: string }) {
  const [foco, setFoco] = useState(false), id = useId();
  return (
    <View style={{ gap: 6 }}>
      <T t="fuerte" nativeID={id}>{etiqueta}</T>
      <View><TextInput accessibilityLabel={etiqueta} accessibilityHint={error ?? ayuda} placeholderTextColor={color.tinta2} maxFontSizeMultiplier={1.6} {...p}
        onFocus={() => setFoco(true)} onBlur={() => setFoco(false)} style={[e.campo, foco && { borderColor: color.morado, borderWidth: 2, paddingHorizontal: 13 }, !!error && { borderColor: color.error }, !!dentro && { paddingRight: 50 }, style]} />{dentro}</View>
      {(error ?? ayuda) ? <T t="nota" c={error ? color.error : undefined} accessibilityLiveRegion="polite">{error ?? ayuda}</T> : null}
    </View>
  );
}
/** Contraseña que se puede mostrar mientras se escribe. */
export function CampoClave({ etiqueta = "Contraseña", ...p }: Omit<React.ComponentProps<typeof Campo>, "etiqueta" | "dentro" | "secureTextEntry"> & { etiqueta?: string }) {
  const [visible, setVisible] = useState(false);
  return <Campo etiqueta={etiqueta} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} spellCheck={false} {...p} dentro={
    <Pressable accessibilityRole="button" accessibilityLabel={visible ? "Ocultar contraseña" : "Mostrar contraseña"} onPress={() => setVisible(!visible)} style={{ position: "absolute", right: 2, top: 2, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icono n={visible ? "ocultar" : "ver"} c={color.tinta2} t={22} /></Pressable>} />;
}
export const CampoCodigo = (p: { valor: string; cambiar: (v: string) => void; error?: string }) => (
  <Campo etiqueta="Código de 6 cifras" value={p.valor} onChangeText={(v) => p.cambiar(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" error={p.error}
    style={{ fontSize: 24, letterSpacing: 8, fontFamily: F.s, minHeight: 54 }} />
);
export const Aviso = ({ children, bien }: { children?: string | null; bien?: boolean }) => children ? (
  <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[e.aviso, bien && { backgroundColor: color.azul100 }]}><T c={bien ? color.azul900 : "#7F1A13"}>{children}</T></View>) : null;

/** Pantalla con desplazamiento que respeta el teclado y los bordes del móvil. */
export function Pantalla({ children, arriba = true, contenido, blanco, ...p }: { children: ReactNode; arriba?: boolean; blanco?: boolean; contenido?: StyleProp<ViewStyle> } & Omit<React.ComponentProps<typeof ScrollView>, "children">) {
  const m = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: blanco ? color.blanco : color.azul50 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" {...p} contentContainerStyle={[{ paddingTop: arriba ? m.top + 16 : 12, paddingBottom: m.bottom + 24, paddingHorizontal: 16, gap: 16, width: "100%", maxWidth: 640, alignSelf: "center" }, contenido]}>{children}</ScrollView>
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
/** Logotipo oficial, siempre sobre blanco y sin deformar. */
export const Marca = ({ ancho = 180 }: { ancho?: number }) => <Image source={LOGO.archivo as ImageSourcePropType} accessibilityLabel="Augevisión" accessible resizeMode="contain" style={{ width: ancho, height: Math.round((ancho * LOGO.alto) / LOGO.ancho) }} />;
/** Fotografía de la clínica o, si no tiene, un iris propio de cada contenido. */
export function Foto({ n, semilla = 1, style, lado = 120, descrita }: { n: string | null; semilla?: number; style?: StyleProp<ViewStyle>; lado?: number; descrita?: string }) {
  return (
    <View style={[{ overflow: "hidden", backgroundColor: color.azul100, alignItems: "center", justifyContent: "center" }, style]}>
      {esFoto(n) ? <Image source={fotos[n] as ImageSourcePropType} accessible={!!descrita} accessibilityLabel={descrita ?? FOTOS[n]} resizeMode="cover" style={{ width: "100%", height: "100%" } as ImageStyle} />
        : <><LinearGradient colors={[color.azul900, color.azul, color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /><Iris lado={lado} fibras={90} semilla={semilla} pupila={0.3 + (semilla % 5) * 0.04} claro="#A9D0E3" oscuro="#D69BD0" /></>}
    </View>
  );
}
/** Lente circular con montura, como las de la caja de pruebas. */
export const Lente = ({ n, lado, semilla }: { n: string | null; lado: number; semilla?: number }) => (
  <View style={{ width: lado, height: lado, borderRadius: lado / 2, borderWidth: 2, borderColor: "#C4D3DB", padding: 4, backgroundColor: color.blanco }}><Foto n={n} semilla={semilla} lado={lado * 0.86} style={{ flex: 1, borderRadius: lado / 2 }} /></View>
);
const TRAZOS: Record<string, string> = {
  inicio: "M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  ejercicios: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 8.500v7l5.500-3.500Z", progreso: "M4 19.500V13M9.300 19.500V8M14.700 19.500v-9M20 19.500V4.500",
  clinica: "M7 9.300a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400ZM17 9.300a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400ZM11.200 13a1 1 0 0 1 1.600 0M3 12l1.800-6M21 12l-1.800-6",
  ver: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z", ocultar: "M9.500 5.800A9 9 0 0 1 12 5.500C18 5.500 21.500 12 21.500 12a16 16 0 0 1-2.800 3.500M6.200 7.300A15 15 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-.9M4 4l16 16",
  cita: "M6.500 5h11a3 3 0 0 1 3 3v9.500a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM3.500 10h17M8 2.800v4M16 2.800v4M9 15l2.200 2.200L15.200 13.200",
  telefono: "M7.800 3.800 9.800 8 7.700 9.800c1.200 2.800 3.700 5.300 6.500 6.500L16 14.200l4.200 2v3.300c0 .8-.7 1.400-1.500 1.300C10.900 20 4 13.100 3.200 5.300c-.1-.8.5-1.500 1.300-1.500Z", correo: "M6 5.500h12a3 3 0 0 1 3 3V16a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8.500a3 3 0 0 1 3-3ZM4 8l8 5.500L20 8",
  mapa: "M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21ZM12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z", enlace: "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9", abajo: "m5 9 7 7 7-7", buscar: "M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13ZM15.500 15.500 20 20",
  perfil: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.500 20.500c.7-4.200 3.400-6 7.500-6s6.800 1.800 7.500 6", hecho: "m5 12.500 4.500 4.500L19 7", ir: "m9 5 7 7-7 7", volver: "m15 5-7 7 7 7", video: "M9 6.500v11l9-5.500Z",
};
export const Icono = ({ n, c = color.tinta, t = 24 }: { n: string; c?: string; t?: number }) => <Svg width={t} height={t} viewBox="0 0 24 24" accessible={false}><Path d={TRAZOS[n]!} stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;

const e = StyleSheet.create({
  titulo: { fontFamily: F.b, fontSize: 25, lineHeight: 30, letterSpacing: -0.4, color: color.tinta }, seccion: { fontFamily: F.s, fontSize: 18, lineHeight: 23, letterSpacing: -0.1, color: color.tinta },
  fuerte: { fontFamily: F.s, fontSize: 16, lineHeight: 21, color: color.tinta }, normal: { fontFamily: F.n, fontSize: 16, lineHeight: 23, color: color.tinta }, nota: { fontFamily: F.n, fontSize: 14, lineHeight: 19, color: color.tinta2 },
  boton: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  // 16 es el mínimo: por debajo, Safari amplía la página al tocar el campo.
  campo: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderColor: "#9FB5C0", backgroundColor: color.blanco, paddingHorizontal: 13.5, paddingVertical: 8, fontFamily: F.n, fontSize: 16, color: color.tinta, outlineWidth: 0 } as object,
  aviso: { backgroundColor: color.errorSuave, borderRadius: 12, padding: 12 },
  hoja: { backgroundColor: color.blanco, borderRadius: 18, padding: 16, gap: 10, boxShadow: "0 10 26 -16 rgba(15,39,51,0.28)" },
});
