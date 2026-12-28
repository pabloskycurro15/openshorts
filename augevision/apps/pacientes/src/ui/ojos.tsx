import type { ReactNode } from "react";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { AVATARES, color, esAvatar, type IdAvatar } from "@augevision/core";
import azul from "../../assets/ojos/azul.webp";
import lila from "../../assets/ojos/lila.webp";
import marca from "../../assets/ojos/marca.webp";
import morado from "../../assets/ojos/morado.webp";
import noche from "../../assets/ojos/noche.webp";
import { Correr } from "./vivo";

const IRIS = { marca, azul, morado, lila, noche } as Record<Tono, ImageSourcePropType>;
type Tono = "marca" | "azul" | "morado" | "lila" | "noche";
const NEGRO = "#070D16";

const FONDO: Record<IdAvatar, readonly [string, string]> = {
  "ojo-azul": ["#1F4F69", "#7CC3E2"], "ojo-morado": ["#4B1647", "#C27DBC"], "ojo-lila": ["#4A3E8C", "#C9B8F2"], "ojo-noche": ["#0F2733", "#4668B0"], estrella: ["#72246C", "#7CC3E2"], corazon: ["#97468F", "#F0C4EA"],
  gato: ["#28536A", "#B7A3E8"], buho: ["#3F103B", "#7A8FD0"], guino: ["#34657F", "#D8A7D3"], gafas: ["#5D62A8", "#A9DDF2"], lupa: ["#17394A", "#97468F"], letras: ["#34657F", "#72246C"],
};
const ESTRELLA = "M0-10 2.700-3.600 9.500-3.100 4.300 1.400 5.900 8.100 0 4.500-5.900 8.100-4.300 1.400-9.500-3.100-2.700-3.600Z", CORAZON = "M0 9C-14-1-9-10-4-9.500C-1.500-9.300 0-6.500 0-6.500C0-6.500 1.500-9.300 4-9.500C9-10 14-1 0 9Z";
/** Avatar del paciente: ojos y cosas de la consulta. Se dibuja en una cuadrícula de 100 y vale a cualquier tamaño. */
export function Avatar({ id, lado }: { id: string | null | undefined; lado: number }) {
  const k: IdAvatar = esAvatar(id) ? id : "ojo-azul", u = lado / 100;
  const iris = (x: number, y: number, r: number, t: Tono) => <Image key={`${x}`} source={IRIS[t]} style={{ position: "absolute", left: (x - r) * u, top: (y - r) * u, width: r * 2 * u, height: r * 2 * u }} />;
  const blanco = (x: number, y: number, r: number) => <G key={`b${x}`}><Circle cx={x} cy={y} r={r} fill="#C9D3E4" /><Circle cx={x - r * 0.04} cy={y - r * 0.06} r={r * 0.95} fill="#F8FBFF" /></G>;
  const brillo = (x: number, y: number, r: number) => <G key={`l${x}`}><Ellipse cx={x - r * 0.34} cy={y - r * 0.4} rx={r * 0.24} ry={r * 0.19} fill="#fff" /><Circle cx={x + r * 0.32} cy={y + r * 0.36} r={r * 0.09} fill="#fff" opacity={0.75} /></G>;
  const pupila = (x: number, y: number, r: number) => <Circle key={`p${x}`} cx={x} cy={y} r={r * 0.38} fill={NEGRO} />;
  const pestanas = (x: number, y: number, r: number) => <Path d={[-58, -36, -14, 8, 30, 52].map((g) => { const a = ((g - 90) * Math.PI) / 180; return `M${x + Math.cos(a) * r} ${y + Math.sin(a) * r}L${x + Math.cos(a) * r * 1.2} ${y + Math.sin(a) * r * 1.2}`; }).join("")} stroke="#fff" strokeOpacity={0.92} strokeWidth={3.4} strokeLinecap="round" />;
  let debajo: ReactNode = null, medio: ReactNode = null, encima: ReactNode = null;
  if (k.startsWith("ojo-")) { debajo = <>{pestanas(50, 54, 34)}{blanco(50, 54, 33)}</>; medio = iris(50, 54, 23, k.slice(4) as Tono); encima = <>{pupila(50, 54, 23)}{brillo(50, 54, 23)}</>; }
  else if (k === "estrella" || k === "corazon") { debajo = <>{pestanas(50, 54, 34)}{blanco(50, 54, 33)}</>; medio = iris(50, 54, 25, k === "estrella" ? "marca" : "morado"); encima = <><G transform={`translate(50 55) scale(${k === "estrella" ? 1.35 : 1.15})`}><Path d={k === "estrella" ? ESTRELLA : CORAZON} fill={k === "estrella" ? "#fff" : "#FBE3F8"} stroke={NEGRO} strokeWidth={1.2} /></G>{brillo(50, 54, 25)}</>; }
  else if (k === "gato") { debajo = <><Path d="M16 42 19 10 42 28ZM84 42 81 10 58 28Z" fill="#17394A" /><Path d="M21 34 23 18 35 28ZM79 34 77 18 65 28Z" fill="#CFA3CB" /><Ellipse cx={50} cy={56} rx={38} ry={33} fill="#17394A" />{blanco(33, 53, 15)}{blanco(67, 53, 15)}</>; medio = [iris(33, 53, 13, "azul"), iris(67, 53, 13, "azul")]; encima = <><Path d="M33 42Q38 53 33 64Q28 53 33 42ZM67 42Q72 53 67 64Q62 53 67 42Z" fill={NEGRO} />{brillo(33, 53, 13)}{brillo(67, 53, 13)}<Path d="M46 69H54L50 74Z" fill="#CFA3CB" /><Path d="M50 74Q46 80 41 77M50 74Q54 80 59 77" stroke="#CFA3CB" strokeWidth={2} fill="none" strokeLinecap="round" /></>; }
  else if (k === "buho") { debajo = <><Path d="M14 14Q30 18 50 24Q70 18 86 14Q92 50 82 78Q66 92 50 92Q34 92 18 78Q8 50 14 14Z" fill="#6D5BB5" /><Path d="M32 74Q38 80 44 74Q50 80 56 74Q62 80 68 74M38 83Q44 88 50 83Q56 88 62 83" stroke="#C9B8F2" strokeWidth={2.6} fill="none" strokeLinecap="round" />{blanco(32, 47, 18)}{blanco(68, 47, 18)}</>; medio = [iris(32, 47, 15, "lila"), iris(68, 47, 15, "lila")]; encima = <>{pupila(32, 47, 17)}{pupila(68, 47, 17)}{brillo(32, 47, 14)}{brillo(68, 47, 14)}<Path d="M44 56H56L50 68Z" fill="#A9DDF2" /></>; }
  else if (k === "guino") { debajo = <>{blanco(32, 50, 20)}</>; medio = iris(32, 50, 15, "azul"); encima = <>{pupila(32, 50, 15)}{brillo(32, 50, 15)}<Path d="M53 52Q69 38 85 52M57 58 53 63M69 60V67M81 58 85 63" stroke="#fff" strokeWidth={4.4} fill="none" strokeLinecap="round" /><Path d="M34 78Q50 90 66 78" stroke="#fff" strokeWidth={4.4} fill="none" strokeLinecap="round" /></>; }
  else if (k === "gafas") { debajo = <>{blanco(29, 52, 17)}{blanco(71, 52, 17)}</>; medio = [iris(29, 52, 11, "morado"), iris(71, 52, 11, "morado")]; encima = <>{pupila(29, 52, 11)}{pupila(71, 52, 11)}{brillo(29, 52, 11)}{brillo(71, 52, 11)}<Path d="M9 52A20 20 0 1 0 49 52A20 20 0 1 0 9 52ZM51 52A20 20 0 1 0 91 52A20 20 0 1 0 51 52ZM48 47Q50 44 52 47" stroke="#17394A" strokeWidth={5} fill="none" /><Path d="M36 82Q50 91 64 82" stroke="#17394A" strokeWidth={4} fill="none" strokeLinecap="round" /></>; }
  else if (k === "lupa") { debajo = <><Path d="M64 65 86 87" stroke="#C9DCE6" strokeWidth={11} strokeLinecap="round" />{blanco(44, 45, 30)}</>; medio = iris(44, 45, 23, "marca"); encima = <>{pupila(44, 45, 23)}{brillo(44, 45, 23)}<Circle cx={44} cy={45} r={31} stroke="#EAF3F8" strokeWidth={5.500} fill="none" /></>; }
  else debajo = <><Rect x={24} y={14} width={52} height={72} rx={7} fill="#F8FBFF" /><Path d="M39 21H61V26H45V29H58V34H45V37H61V42H39Z" fill="#72246C" /><Path d="M33 49H45V52H37V54H43V57H37V59H45V62H33ZM55 49H67V62H64V52H61V60H58V52H55Z" fill="#34657F" /><Path d="M32 69H38V76H32ZM43 69H49V76H43ZM54 69H60V76H54ZM64 69H69V76H64Z" fill="#8DB1C4" /></>;
  return (
    <LinearGradient colors={FONDO[k]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} accessible accessibilityLabel={`Avatar: ${AVATARES[k]}`} style={{ width: lado, height: lado, minHeight: lado, flexShrink: 0, borderRadius: lado / 2, overflow: "hidden" }}>
      <Svg width={lado} height={lado} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>{debajo}</Svg>{medio}<Svg width={lado} height={lado} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>{encima}</Svg>
    </LinearGradient>
  );
}

/** Cuadro blanco con el azul y el morado corriendo por el borde. */
export const Marco = ({ children, radio = 24, borde = 2.500, segundos = 9, style }: { children: ReactNode; radio?: number; borde?: number; segundos?: number; style?: React.ComponentProps<typeof View>["style"] }) => (
  <View style={{ borderRadius: radio, boxShadow: "0 16px 34px -18px rgba(0,0,0,0.6)" }}><View style={{ borderRadius: radio, overflow: "hidden", padding: borde }}>
    <Correr segundos={segundos} style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "200%" }}><LinearGradient colors={["#8FD0EA", "#C86FBE", "#8FD0EA", "#C86FBE", "#8FD0EA"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} /></Correr>
    <View style={[{ backgroundColor: color.blanco, borderRadius: radio - borde, padding: 16, gap: 10 }, style]}>{children}</View></View></View>
);
