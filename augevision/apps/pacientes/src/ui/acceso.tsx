import { useId, useMemo, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ImageSourcePropType, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, Ellipse, LinearGradient as Tono, Path, RadialGradient, Stop } from "react-native-svg";
import { color } from "@augevision/core";
import { fotos } from "@augevision/core/fotos";
import { LOGO_SIN_FONDO } from "@augevision/core/marca";
import { Aparecer } from "./aparecer";
import { F, Icono, TINTA_ENTRADA, VIOLETA } from "./base";
import { Girar, Letras, Vaiven } from "./vivo";

// Bienvenida, iniciar sesión, crear cuenta y recuperar la contraseña: foto redonda con destellos, ondas azules y violetas y fondo lila muy claro.
const PAGINA = "#F6F2FE", AZULES = ["#2F4A86", "#6F78CC"] as const;
const L = StyleSheet.create({
  titulo: { fontFamily: F.et, letterSpacing: -0.7, color: TINTA_ENTRADA }, seccion: { fontFamily: F.et, fontSize: 20, lineHeight: 25, letterSpacing: -0.2, color: TINTA_ENTRADA },
  fuerte: { fontFamily: F.eb, fontSize: 16, lineHeight: 21, color: TINTA_ENTRADA }, normal: { fontFamily: F.em, fontSize: 16, lineHeight: 23, color: TINTA_ENTRADA }, nota: { fontFamily: F.em, fontSize: 14, lineHeight: 18, color: "#4A3B66" },
});
/** Letra de las pantallas de entrada. */
export const Letra = ({ t = "normal", style, ...p }: TextProps & { t?: keyof typeof L }) => <Text accessibilityRole={t === "titulo" || t === "seccion" ? "header" : undefined} {...p} style={[L[t], style]} />;
/** Palabras del título en azul. */
export const Azul = ({ children }: { children: string }) => <Letras tonos={AZULES}>{children}</Letras>;
/** Huella de mascota. */
export const Huella = ({ t }: { t: number }) => <Svg width={t} height={t} viewBox="0 0 24 24" accessible={false}><Path d="M12 11.800C9 11.800 6.300 14.700 6.300 17.400 6.300 19.400 7.700 20.500 9.300 20.500 10.400 20.500 11.100 20 12 20S13.600 20.500 14.700 20.500C16.300 20.500 17.700 19.400 17.700 17.400 17.700 14.700 15 11.800 12 11.800Z" fill="#fff" />{[[9.100, 6.300, 2, 2.900, -8], [14.900, 6.300, 2, 2.900, 8], [4.800, 11, 1.800, 2.500, -24], [19.200, 11, 1.800, 2.500, 24]].map(([x, y, a, b, g]) => <Ellipse key={x} cx={x} cy={y} rx={a} ry={b} fill="#fff" transform={`rotate(${g} ${x} ${y})`} />)}</Svg>;
/** Pincelada bajo el título. */
export const Pincelada = ({ ancho = 100 }: { ancho?: number }) => <Svg width={ancho} height={ancho * 0.12} viewBox="0 0 100 12" accessible={false} style={{ alignSelf: "center" }}><Path d="M0 11.500C22 3 62-1 99 4.500C99.800 5 99.600 6 98.500 6C66 2.500 30 5.500 0.500 12Z" fill="#B596E6" /></Svg>;
/** Logotipo oficial, sin placa: el fondo de estas pantallas es casi blanco. */
export const Logo = ({ ancho }: { ancho: number }) => <Image source={LOGO_SIN_FONDO.archivo as ImageSourcePropType} accessible accessibilityLabel="Augevisión" resizeMode="contain" style={{ alignSelf: "center", width: ancho, height: Math.round((ancho * LOGO_SIN_FONDO.alto) / LOGO_SIN_FONDO.ancho) }} />;
export const Tarjeta = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ backgroundColor: "rgba(255,255,255,0.86)", borderRadius: 20, borderWidth: 1, borderColor: color.blanco, padding: 16, gap: 12, boxShadow: "0 12px 26px -16px rgba(80,50,140,0.5)" }, style]}>{children}</View>;

/** Botón redondeado: lleno en violeta, con borde o en azul claro. */
export function Pildora({ children, onPress, tipo = "lleno", flecha, baja, ocupado, desactivado, style }: { children: string; onPress: () => void; tipo?: "lleno" | "linea" | "cielo"; flecha?: boolean; baja?: boolean; ocupado?: boolean; desactivado?: boolean; style?: StyleProp<ViewStyle> }) {
  const lleno = tipo === "lleno", parado = ocupado || desactivado, tinta = lleno ? color.blanco : TINTA_ENTRADA, alto = baja ? 44 : lleno ? 52 : 48;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!parado, busy: !!ocupado }} disabled={parado} onPress={onPress}
      style={({ pressed }) => [{ minHeight: alto, borderRadius: 26, paddingHorizontal: baja ? 18 : 22, paddingVertical: 8, flexDirection: "row", gap: baja ? 8 : 14, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1.5, borderColor: lleno ? "rgba(255,255,255,0.85)" : tipo === "linea" ? "#7C93C9" : "transparent", backgroundColor: lleno ? VIOLETA : tipo === "linea" ? "rgba(222,234,252,0.7)" : "#CBDDF6" }, lleno && { boxShadow: "0 12px 22px -10px rgba(69,40,123,0.7)" }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }, desactivado && { opacity: 0.55 }, style]}>
      {lleno && <LinearGradient colors={["#8A58B6", "#5E3896", "#45287B"]} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.75, y: 1 }} style={StyleSheet.absoluteFill} />}
      {ocupado ? <ActivityIndicator color={tinta} /> : <><Text style={{ fontFamily: F.eb, fontSize: baja ? 16 : lleno ? 19 : 17, lineHeight: 24, color: tinta, textAlign: "center" }}>{children}</Text>{flecha && <View><Icono n="flecha" c={tinta} t={baja ? 20 : 23} /></View>}</>}
    </Pressable>
  );
}

// En la web, la pantalla de debajo sigue montada: con nombres repetidos, los degradados de esta se quedarían sin color.
const useNombre = () => `e${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
/** Alto del dibujo de la cabecera y dónde acaba, a partir del hueco que ocupa. */
const dibujo = (alto: number) => { const h = Math.round(alto / 0.945); return { h, fin: Math.ceil(h * 1.06) }; };
const S = 24;
/** Las ondas, medidas sobre un ancho de 393 y un alto de 314. Cada una es [curva de arriba, tono de izquierda a derecha, brillo del borde]. */
type Onda = readonly [readonly (readonly number[])[], readonly [string, number, string, number], number];
const DETRAS: readonly Onda[] = [
  [[[190, 300], [250, 262, 268, 150, 318, 92], [350, 56, 380, 58, 430, 72]], ["#5C8FD6", 0.5, "#3B2E86", 0.75], 0.35],
  [[[-30, 128], [40, 178, 96, 208, 160, 262], [170, 280, 180, 290, 200, 310]], ["#2F5FA6", 0.75, "#4E58B4", 0.2], 0.2],
  [[[215, 296], [276, 268, 300, 262, 338, 214], [360, 190, 386, 186, 430, 178]], ["#D58CEB", 0.85, "#7C4FC0", 0.85], 0.6],
];
const DELANTE: readonly Onda[] = [
  [[[-30, 194], [30, 176, 74, 200, 112, 240], [130, 262, 146, 268, 170, 282]], ["#86C4EE", 0.95, "#7C9BE6", 0.35], 0.75],
  [[[-30, 232], [20, 196, 62, 196, 106, 228], [140, 254, 158, 266, 190, 284]], ["#6E93DC", 0.95, "#A79CEE", 0.7], 0.6],
  [[[200, 292], [262, 296, 290, 282, 330, 250], [360, 226, 384, 222, 430, 216]], ["#8E86E0", 0.6, "#5E93D8", 0.95], 0.7],
  [[[-30, 268], [14, 220, 60, 220, 104, 244], [140, 264, 160, 270, 200, 286]], ["#A9B4F0", 0.95, "#D3C6F8", 0.9], 0.75],
  [[[190, 288], [262, 300, 300, 292, 340, 268], [366, 252, 390, 244, 430, 236]], ["#C5C4F6", 0.8, "#93C0EE", 0.95], 0.75],
];
const CLARO: Onda = [[[-30, 330], [20, 276, 70, 264, 122, 267], [212, 272, 250, 312, 318, 314], [360, 315, 390, 302, 430, 288]], [PAGINA, 1, PAGINA, 1], 0.85];
function Capa({ ondas, w, h }: { ondas: readonly Onda[]; w: number; h: number }) {
  const id = useNombre(), fx = w / 393, fy = h / 314, n = (v: number, i: number) => Math.round(i % 2 ? v * fy * 10 : (v * fx + S) * 10) / 10, alto = Math.ceil(h * 1.08);
  return (
    <Svg width={w + S * 2} height={alto} accessible={false}>
      <Defs>{ondas.map(([, [a, oa, b, ob]], i) => <Tono key={i} id={`${id}${i}`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={a} stopOpacity={oa} /><Stop offset="1" stopColor={b} stopOpacity={ob} /></Tono>)}</Defs>
      {ondas.map(([p, , brillo], i) => { const d = p.map((t, k) => `${k ? "C" : "M"}${t.map(n).join(" ")}`).join(""), ult = p[p.length - 1]!; return [
        <Path key={`f${i}`} d={`${d}L${n(ult[ult.length - 2]!, 0)} ${alto}L${n(p[0]![0]!, 0)} ${alto}Z`} fill={`url(#${id}${i})`} />,
        <Path key={`l${i}`} d={d} stroke="#fff" strokeOpacity={brillo} strokeWidth={1.2} fill="none" />]; })}
    </Svg>
  );
}
/** Destellos ondulados alrededor de la foto, como las fibras de un iris. */
function Destellos({ r }: { r: number }) {
  const id = useNombre(), g = Math.round(r * 1.86), trazos = useMemo(() => {
    let s = 7; const az = () => (s = (s * 16807) % 2147483647) / 2147483647, n = 144, grupos = ["", "", ""];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + az() * 0.03, largo = r * (0.3 + az() * 0.52), on = 0.035 + az() * 0.045, sg = az() > 0.5 ? 1 : -1;
      const p = (t: number, d: number) => { const q = r - 1 + largo * t, b = a + d * (r / q); return `${(g + Math.cos(b) * q).toFixed(1)} ${(g + Math.sin(b) * q).toFixed(1)}`; };
      grupos[i % 3] += `M${p(0, 0)}C${p(0.15, on * sg)} ${p(0.3, on * sg)} ${p(0.45, 0)}S${p(0.72, -on * 1.3 * sg)} ${p(1, on * 0.8 * sg)}`;
    }
    return grupos;
  }, [r, g]);
  return (
    <Svg width={g * 2} height={g * 2} accessible={false}>
      <Defs><RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={g} cy={g} r={g}><Stop offset="0.52" stopColor="#FFFFFF" stopOpacity={0.95} /><Stop offset="0.75" stopColor="#D9CCFF" stopOpacity={0.55} /><Stop offset="1" stopColor="#CDB8FF" stopOpacity={0} /></RadialGradient></Defs>
      {trazos.map((d, i) => <Path key={i} d={d} stroke={`url(#${id})`} strokeWidth={[1.5, 1.1, 0.8][i]} strokeLinecap="round" fill="none" />)}
    </Svg>
  );
}
const Halo = ({ r }: { r: number }) => { const id = useNombre(); return <Svg width={r * 4} height={r * 4} accessible={false}><Defs><RadialGradient id={id} cx="0.5" cy="0.5" r="0.5"><Stop offset="0.46" stopColor="#C3A8FF" stopOpacity={0.95} /><Stop offset="0.64" stopColor="#9C84F0" stopOpacity={0.4} /><Stop offset="1" stopColor="#8E7BEA" stopOpacity={0} /></RadialGradient></Defs><Path d={`M0 0H${r * 4}V${r * 4}H0Z`} fill={`url(#${id})`} /></Svg>; };
/** Cabecera de color con la foto. Ocupa `alto` y la última onda baja un poco más, por detrás de lo que viene después. */
function Cabecera({ foto, descrita, lado, alto, volver }: { foto: keyof typeof fotos; descrita?: string; lado: number; alto: number; volver?: boolean }) {
  const { width: w } = useWindowDimensions(), m = useSafeAreaInsets(), { h, fin } = dibujo(alto), router = useRouter(), r = lado / 2, cy = m.top + Math.round(h * 0.845) - r, g = Math.round(r * 1.86);
  const capa = { position: "absolute", left: -S, top: m.top } as const, centro = (d: number) => ({ position: "absolute", left: w / 2 - d, top: cy - d, width: d * 2, height: d * 2 }) as const;
  return (
    <View style={{ height: alto + m.top, zIndex: 0 }}><View pointerEvents={descrita ? "box-none" : "none"} style={{ position: "absolute", left: 0, right: 0, top: 0, height: m.top + fin, overflow: "hidden" }}>
      <LinearGradient colors={["#4B86BD", "#4A62B0", "#4B3F92"]} locations={[0, 0.5, 1]} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.35 }} style={StyleSheet.absoluteFill} />
      <Vaiven segundos={9} x={12} y={3} style={capa}><Capa ondas={DETRAS} w={w} h={h} /></Vaiven>
      <View style={centro(r * 2)}><Halo r={r} /></View>
      <Girar segundos={140} style={centro(g)}><Destellos r={r} /></Girar>
      <Vaiven segundos={11} x={-12} y={2} style={capa}><Capa ondas={DELANTE} w={w} h={h} /></Vaiven>
      <View style={capa}><Capa ondas={[CLARO]} w={w} h={h} /></View>
      <Aparecer escala style={[centro(r), { borderRadius: r, borderWidth: Math.max(3, lado * 0.022), borderColor: color.blanco, overflow: "hidden", backgroundColor: "#DAD2F5", boxShadow: "0 0 26px 3px rgba(205,184,255,0.9)" }]}>
        <Image source={fotos[foto] as ImageSourcePropType} accessible={!!descrita} accessibilityLabel={descrita} resizeMode="cover" style={{ width: "100%", height: "100%" }} /></Aparecer>
    </View>
      {volver && <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace("/bienvenida"))} style={({ pressed }) => ({ position: "absolute", left: 10, top: m.top + 10, width: 48, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}><Icono n={Platform.OS === "ios" ? "volver" : "atras"} c="#fff" t={27} /></Pressable>}
    </View>
  );
}
/** Ondas suaves al pie de la página. */
const Pie = ({ w }: { w: number }) => {
  const id = useNombre(), x = (v: number) => Math.round((v / 393) * w * 10) / 10;
  return (
    <Svg width={w} height={92} accessible={false} style={{ position: "absolute", left: 0, bottom: 0 }}>
      <Defs><Tono id={`${id}1`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#B99AEA" /><Stop offset="1" stopColor="#D9CDF8" stopOpacity={0.6} /></Tono><Tono id={`${id}2`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#B4C8F4" /><Stop offset="1" stopColor="#A9D3F4" /></Tono></Defs>
      <Path d={`M0 12C${x(40)} 66 ${x(110)} 74 ${x(200)} 82S${x(340)} 74 ${w} 56V92H0Z`} fill="#CDBBF4" fillOpacity={0.6} /><Path d={`M0 44C${x(50)} 62 ${x(110)} 84 ${x(210)} 92H0Z`} fill={`url(#${id}1)`} />
      <Path d={`M${x(205)} 92C${x(270)} 60 ${x(330)} 52 ${w} 64V92Z`} fill={`url(#${id}2)`} /><Path d={`M0 12C${x(40)} 66 ${x(110)} 74 ${x(200)} 82S${x(340)} 74 ${w} 56`} stroke="#fff" strokeOpacity={0.7} strokeWidth={1.2} fill="none" />
    </Svg>
  );
};
/** Página común: cabecera con foto, contenido centrado y ondas al pie. Todo se desplaza junto y respeta el teclado. */
export function Entrada({ foto, descrita, lado, alto, volver, children, style }: { foto: keyof typeof fotos; descrita?: string; lado: number; alto: number; /** Con la flecha de volver encima de la cabecera. */ volver?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions(), m = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: "#DED5F8" }} behavior={Platform.OS === "ios" ? "padding" : undefined}><StatusBar style="light" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <LinearGradient colors={[PAGINA, "#EAE3FC", "#DED5F8"]} style={[StyleSheet.absoluteFill, { top: m.top + dibujo(alto).fin }]} />
        {/* Al tirar hacia abajo en iPhone, lo que asoma por arriba sigue siendo azul. */}
        {Platform.OS === "ios" && <View style={{ position: "absolute", left: 0, right: 0, top: -600, height: 600, backgroundColor: "#4A6FB5" }} />}
        <Pie w={width} /><Cabecera foto={foto} descrita={descrita} lado={lado} alto={alto} volver={volver} />
        <View style={[{ flexGrow: 1, width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 22, paddingBottom: m.bottom + 44, gap: 14 }, style]}>{children}</View>
      </ScrollView></KeyboardAvoidingView>
  );
}
/** Medidas de la cabecera según el alto que queda en pantalla. */
export function useCabecera(ideal: number, resto: number) {
  const { width, height } = useWindowDimensions(), m = useSafeAreaInsets(), alto = Math.round(Math.max(150, Math.min(ideal, height - m.top - m.bottom - resto)));
  return { alto, lado: Math.round(Math.min(alto * 0.68, width * 0.52, 230)) };
}
