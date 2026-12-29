import { LinearGradient } from "expo-linear-gradient";
import { useId, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, Image, type ImageSourcePropType, type ImageStyle, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Circle } from "react-native-svg";
import { color, esFoto, FOTOS, iris, type OpcionesIris } from "@augevision/core";
import { fotos } from "@augevision/core/fotos";
import { LOGO } from "@augevision/core/marca";
import { CIELO_CLARO, Fondo } from "./fondo";
import { Correr, Fluir, Girar, Letras, Vaiven } from "./vivo";

export const F = { n: "AtkinsonHyperlegibleNext_400Regular", s: "AtkinsonHyperlegibleNext_600SemiBold", b: "AtkinsonHyperlegibleNext_700Bold", t: "BricolageGrotesque_800ExtraBold", tm: "BricolageGrotesque_700Bold", d: "Dosis_700Bold" };
export const DEGRADADO = [color.azul, color.morado] as const;
export const FONDO_OSCURO = ["#1F5068", "#37507E", "#74306F"] as const;

type Tono = "titulo" | "seccion" | "saludo" | "fuerte" | "normal" | "nota";
export function T({ t = "normal", c, style, ...p }: TextProps & { t?: Tono; c?: string }) {
  return <Text accessibilityRole={t === "titulo" || t === "seccion" ? "header" : undefined} {...p} style={[e[t], c ? { color: c } : null, style]} />;
}
export function Boton({ children, onPress, tipo = "lleno", ocupado, desactivado, style, etiqueta }: { children: string; etiqueta?: string; onPress: () => void; tipo?: "lleno" | "suave" | "claro" | "noche" | "peligro"; ocupado?: boolean; desactivado?: boolean; style?: StyleProp<ViewStyle> }) {
  const parado = ocupado || desactivado, tinta = tipo === "lleno" || tipo === "noche" ? color.blanco : tipo === "peligro" ? color.morado900 : tipo === "claro" ? color.morado : color.azul900;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} accessibilityState={{ disabled: !!parado, busy: !!ocupado }} disabled={parado} onPress={onPress}
      style={({ pressed }) => [e.boton, tipo === "suave" && { backgroundColor: "#CFE0EC" }, tipo === "claro" && { backgroundColor: color.blanco }, tipo === "noche" && { backgroundColor: "#5A3A73" }, tipo === "peligro" && { backgroundColor: "#EBCFE8" }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }, desactivado && { opacity: 0.5 }, style]}>
      {tipo === "lleno" && <Fluir />}
      {ocupado ? <ActivityIndicator color={tinta} /> : <T t="fuerte" c={tinta} style={{ textAlign: "center" }}>{children}</T>}
    </Pressable>
  );
}
export function Campo({ etiqueta, error, ayuda, style, dentro, icono, ...p }: TextInputProps & { dentro?: ReactNode; icono?: string; etiqueta: string; error?: string; ayuda?: string }) {
  const [foco, setFoco] = useState(false), id = useId();
  return (
    <View style={{ gap: 6 }}>
      <T t="fuerte" nativeID={id}>{etiqueta}</T>
      <View><TextInput accessibilityLabel={etiqueta} accessibilityHint={error ?? ayuda} placeholderTextColor={color.tinta2} maxFontSizeMultiplier={1.6} {...p}
        onFocus={() => setFoco(true)} onBlur={() => setFoco(false)} style={[e.campo, foco && { borderColor: color.morado, borderWidth: 2, paddingHorizontal: 13 }, !!error && { borderColor: color.morado900 }, !!dentro && { paddingRight: 50 }, !!icono && { paddingLeft: foco ? 43.5 : 44 }, style]} />{!!icono && <View pointerEvents="none" style={{ position: "absolute", left: 13, top: 13 }}><Icono n={icono} c={foco ? color.morado : color.tinta2} t={22} /></View>}{dentro}</View>
      {(error ?? ayuda) ? <T t="nota" c={error ? color.morado900 : undefined} accessibilityLiveRegion="polite">{error ?? ayuda}</T> : null}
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
/** Casilla con su texto. */
export function Opcion({ marcada, onPress, children }: { marcada: boolean; onPress: () => void; children: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={children} onPress={onPress} style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: marcada ? 0 : 1.5, borderColor: "#8AA3B0", backgroundColor: marcada ? color.morado : color.blanco, alignItems: "center", justifyContent: "center" }}>{marcada && <Icono n="hecho" c="#fff" t={17} />}</View>
      <T style={{ flex: 1 }}>{children}</T>
    </Pressable>
  );
}
export const Aviso = ({ children, bien }: { children?: string | null; bien?: boolean }) => children ? (
  <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[e.aviso, bien && { backgroundColor: color.azul100 }]}><T c={bien ? color.azul900 : color.morado900}>{children}</T></View>) : null;

/** Pantalla con desplazamiento que respeta el teclado y los bordes del móvil. */
export function Pantalla({ children, arriba = true, contenido, ...p }: { children: ReactNode; arriba?: boolean; contenido?: StyleProp<ViewStyle> } & Omit<React.ComponentProps<typeof ScrollView>, "children">) {
  const m = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: CIELO_CLARO }} behavior={Platform.OS === "ios" ? "padding" : undefined}><Fondo barra={!arriba} />
      <ScrollView keyboardShouldPersistTaps="handled" {...p} contentContainerStyle={[{ paddingTop: arriba ? m.top + 16 : 12, paddingBottom: m.bottom + 24, paddingHorizontal: 20, gap: 16, width: "100%", maxWidth: 640, alignSelf: "center" }, contenido]}>{children}</ScrollView>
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
/** Un ojo con una fotografía por pupila. Todas las medidas son fijas para que ningún navegador lo aplaste ni lo recorte. */
export function Ojo({ foto, lado, semilla = 11, descrita }: { foto: keyof typeof fotos; lado: number; semilla?: number; descrita?: string }) {
  const a = Math.round(lado), f = Math.round(a * 0.35) * 2, d = (a - f) / 2;
  return (
    <LinearGradient colors={[color.noche, "#24495C", "#5A1D55"]} style={{ width: a, height: a, minHeight: a, flexShrink: 0, borderRadius: a / 2, boxShadow: "0 18px 40px -14px rgba(0,0,0,0.55)" }}>
      <Girar segundos={50} style={{ width: a, height: a }}><Iris lado={a} fibras={190} pupila={0.74} semilla={semilla} anillo={false} claro="#A9D0E3" oscuro="#E3A3DB" /></Girar>
      <View style={{ position: "absolute", left: d, top: d, width: f, height: f, borderRadius: f / 2, overflow: "hidden", borderWidth: 3, borderColor: color.blanco, backgroundColor: color.azul100 }}>
        <Image source={fotos[foto] as ImageSourcePropType} accessible={!!descrita} accessibilityLabel={descrita} resizeMode="cover" style={{ width: "100%", height: "100%" }} /></View>
    </LinearGradient>
  );
}
/** El ojo de la clínica asomando por una esquina, como un sol a medio salir: gira despacio y su pupila respira. */
export function OjoEsquina({ arriba }: { arriba: number }) {
  // Su centro queda en el borde: mide según el ancho para no llegar nunca a la placa del logotipo.
  const { width } = useWindowDimensions(), a = Math.round(Math.min(width * 0.105, 46)) * 2, g = Math.round(a * 1.42), p = Math.round(a * 0.19) * 2, c = { position: "absolute", right: 0, top: 0 } as const;
  return (
    <View pointerEvents="none" accessible={false} style={{ position: "absolute", right: -a / 2 + 3 - Math.max(0, (width - 640) / 2), top: arriba - a / 2, width: a, height: a }}>
      <Girar alReves segundos={90} style={{ position: "absolute", left: (a - g) / 2, top: (a - g) / 2, width: g, height: g, opacity: 0.4 }}><Iris lado={g} fibras={72} pupila={0.62} semilla={4} anillo={false} claro="#5BA3CC" oscuro="#B565AC" /></Girar>
      <LinearGradient colors={["#1F5068", "#4A4A8C", "#8E4589"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[c, { width: a, height: a, borderRadius: a / 2, boxShadow: "0 8px 22px -8px rgba(74,47,99,0.6)" }]}><Girar segundos={45} style={{ width: a, height: a }}><Iris lado={a} fibras={120} pupila={0.42} semilla={11} anillo={false} claro="#BDE4F6" oscuro="#F0B4E8" /></Girar></LinearGradient>
      <Vaiven segundos={3.2} escala={1.14} style={{ position: "absolute", left: (a - p) / 2, top: (a - p) / 2, width: p, height: p, borderRadius: p / 2, backgroundColor: "#0B1826" }} />
      <View style={{ position: "absolute", left: a * 0.34, top: a * 0.33, width: a * 0.13, height: a * 0.11, borderRadius: a, backgroundColor: "#fff" }} />
    </View>
  );
}
/** Barra de avance en el azul y el morado de la clínica. */
export const Avance = ({ parte, claro, alto = 10 }: { parte: number; claro?: boolean; alto?: number }) => (
  <View accessible={false} style={{ alignSelf: "stretch", height: alto, borderRadius: alto / 2, overflow: "hidden", backgroundColor: claro ? "rgba(255,255,255,0.2)" : "#D3E1EC" }}>
    <LinearGradient colors={claro ? ["#8FD0EA", "#F0B9E9"] : DEGRADADO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: alto, borderRadius: alto / 2, width: `${Math.round(Math.max(0, Math.min(1, parte)) * 100)}%` }} /></View>
);
/** Ondas azules y moradas al pie de las cabeceras. */
export function Ondas({ ancho, alto = 56 }: { ancho: number; alto?: number }) {
  const w = Math.ceil(ancho), onda = (y: number, h: number) => { let d = `M0 ${alto}V${y}`; for (let i = 0; i < 4; i++) d += `q${w / 4} ${i % 2 ? h : -h} ${w / 2} 0`; return `${d}V${alto}Z`; };
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, bottom: 0, width: w, height: alto, overflow: "hidden" }}>{([[color.azul, 0.75, 22, 26, 16], ["#97468F", 0.55, 32, 22, 11]] as const).map(([c, o, y, h, t], i) =>
    <Correr key={c} segundos={t} alReves={i > 0} style={{ position: "absolute", left: 0, top: 0, width: w * 2, height: alto }}><Svg width={w * 2} height={alto} accessible={false}><Path d={onda(y, h)} fill={c} fillOpacity={o} /></Svg></Correr>)}</View>;
}
/** Título de apartado con el azul y el morado de la clínica recorriendo las letras. */
export const Titular = ({ grande, claro, style, ...p }: TextProps & { grande?: boolean; claro?: boolean }) => <Letras accessibilityRole="header" claras={claro} {...p} style={[grande ? e.titulo : e.seccion, !grande && { fontSize: 22, lineHeight: 28 }, style]} />;
/** Cordón de Brock que cruza por detrás: el material con el que se trabaja en la clínica. */
export function Cordon({ ancho, alto }: { ancho: number; alto: number }) {
  const y = (t: number) => alto * (0.82 - 0.62 * t) + Math.sin(t * Math.PI) * alto * 0.1, B = [[0.07, 13, color.morado500], [0.17, 9, color.cielo], [0.86, 10, "#6FA9D6"], [0.95, 7, color.cielo]] as const;
  return (
    <Svg width={ancho} height={alto} style={StyleSheet.absoluteFill} accessible={false}>
      <Path d={`M-4 ${y(-0.01)}Q${ancho / 2} ${alto * 0.72} ${ancho + 4} ${y(1.01)}`} stroke="#fff" strokeOpacity={0.75} strokeWidth={2.5} fill="none" />
      {B.map(([t, r, c]) => { const q = (1 - t) ** 2 * y(-0.01) + 2 * (1 - t) * t * alto * 0.72 + t * t * y(1.01); return <Circle key={t} cx={ancho * t} cy={q} r={r} fill={c} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} />; })}
    </Svg>
  );
}
/** Cabecera oscura con el ojo completo, común a la bienvenida, el acceso y el alta. */
export function CabeceraOjo({ foto, alto, lado, ancho, descrita }: { foto: keyof typeof fotos; alto: number; lado: number; ancho: number; descrita?: string }) {
  const m = useSafeAreaInsets(), h = alto + m.top, g = Math.round(Math.max(ancho, alto) * 1.25);
  return (
    <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: h, minHeight: h, flexShrink: 0, overflow: "hidden", borderBottomLeftRadius: 32, borderBottomRightRadius: 32, alignItems: "center", justifyContent: "center", paddingTop: m.top }}>
      <Girar alReves segundos={120} style={{ position: "absolute", left: (ancho - g) / 2, top: (h + m.top - g) / 2, width: g, height: g, opacity: 0.2 }}><Iris lado={g} fibras={150} pupila={0.5} semilla={4} anillo={false} claro="#7FC4E0" oscuro="#D77BCB" /></Girar>
      <Ondas ancho={ancho} alto={44} />
      <Cordon ancho={ancho} alto={h} />
      <Ojo foto={foto} lado={lado} descrita={descrita} />
    </LinearGradient>
  );
}
/** Etiqueta de un ejercicio que hoy ya está hecho o no toca. */
export const Estado = ({ s }: { s: "hecho" | "descanso" }) => (
  <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#CFE0EC", borderRadius: 20, paddingVertical: 3, paddingHorizontal: 9 }}>{s === "hecho" ? <Icono n="hecho" c={color.azul900} t={14} /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.azul }} />}<Text style={{ fontFamily: F.s, fontSize: 13, lineHeight: 18, color: color.azul900 }}>{s === "hecho" ? "Hecho" : "Hoy no toca"}</Text></View>
);
/** Aspecto de botón dentro de una tarjeta que ya es pulsable entera. */
export const LeerMas = ({ children = "Leer más", n = "ir", claro }: { children?: string; n?: string; claro?: boolean }) => (
  <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, minHeight: 34, borderRadius: 17, paddingLeft: 13, paddingRight: 9, backgroundColor: claro ? color.blanco : color.morado }}><Text style={{ fontFamily: F.s, fontSize: 14, lineHeight: 19, color: claro ? color.morado : color.blanco }}>{children}</Text><Icono n={n} c={claro ? color.morado : color.blanco} t={16} /></View>
);
/** El logotipo en su placa blanca, para ponerlo sobre los fondos de color. */
export const Placa = ({ ancho }: { ancho: number }) => <View style={{ alignSelf: "flex-start", backgroundColor: color.blanco, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10, boxShadow: "0 8px 20px -14px rgba(15,39,51,0.4)" }}><Marca ancho={ancho} /></View>;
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
  mapa: "M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21ZM12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z", enlace: "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9", abajo: "m5 9 7 7 7-7", arriba: "m5 15 7-7 7 7", buscar: "M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13ZM15.500 15.500 20 20",
  clave: "M7 10.500h10a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-2.500 2.500H7A2.500 2.500 0 0 1 4.500 18v-5A2.500 2.500 0 0 1 7 10.500ZM8 10.500V8a4 4 0 0 1 8 0v2.500M12 14.500v2.200", reloj: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM12 7.500V12l3 2", familia: "M8.500 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM2.800 19.500c.4-3.600 2.500-5.500 5.700-5.500 1.900 0 3.400.7 4.400 2M17 10.500a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600ZM12.800 20.500c.4-2.200 1.900-3.300 4.200-3.300s3.800 1.100 4.200 3.300",
  fuerza: "M7 7.500v9M4 9.500v5M17 7.500v9M20 9.500v5M7 12h10", perfil: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.500 20.500c.7-4.200 3.400-6 7.500-6s6.800 1.800 7.500 6", hecho: "m5 12.500 4.500 4.500L19 7", ir: "m9 5 7 7-7 7", volver: "m15 5-7 7 7 7", video: "M9 6.500v11l9-5.500Z",
};
export const Icono = ({ n, c = color.tinta, t = 24 }: { n: string; c?: string; t?: number }) => <Svg width={t} height={t} viewBox="0 0 24 24" accessible={false}><Path d={TRAZOS[n]!} stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>;

const e = StyleSheet.create({
  titulo: { fontFamily: F.t, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, color: color.tinta }, seccion: { fontFamily: F.tm, fontSize: 19, lineHeight: 24, letterSpacing: -0.2, color: color.tinta },
  // Letra redonda, de la misma familia que la del logotipo: solo para saludos y frases cortas.
  saludo: { fontFamily: F.d, fontSize: 20, lineHeight: 24, letterSpacing: 0.3, color: color.morado },
  fuerte: { fontFamily: F.s, fontSize: 16, lineHeight: 21, color: color.tinta }, normal: { fontFamily: F.n, fontSize: 16, lineHeight: 23, color: color.tinta }, nota: { fontFamily: F.n, fontSize: 14, lineHeight: 19, color: color.tinta2 },
  boton: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  // 16 es el mínimo: por debajo, Safari amplía la página al tocar el campo.
  campo: { minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderColor: "#9FB5C0", backgroundColor: color.blanco, paddingHorizontal: 13.5, paddingVertical: 8, fontFamily: F.n, fontSize: 16, color: color.tinta, outlineWidth: 0 } as object,
  aviso: { backgroundColor: color.morado100, borderRadius: 12, padding: 12 },
  hoja: { backgroundColor: color.blanco, borderRadius: 18, padding: 16, gap: 10, boxShadow: "0 10 26 -16 rgba(15,39,51,0.28)" },
});
