import { useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import Svg, { Circle } from "react-native-svg";
import { Vaiven } from "./vivo";

/** Primer tono del fondo: lo comparten las barras de arriba para que no se note el corte. */
export const CIELO_CLARO = "#E3EFFA";
const SALE = 90;
// Cada familia: centro de sus círculos (en partes de la pantalla), separación, tono y vaivén.
const FAMILIAS = [
  { x: -0.35, y: 1.12, paso: 66, c: "#3F86B0", s: 9, dx: 74, dy: -46, giro: 3 },
  { x: -0.7, y: 0.86, paso: 82, c: "#97468F", s: 12, dx: -68, dy: 58, giro: -4 },
] as const;
/** Líneas finas y curvas que se deslizan despacio, unas en azul y otras en morado. */
export function Lineas({ ancho, alto, claras }: { ancho: number; alto: number; claras?: boolean }) {
  const w = Math.ceil(ancho) + SALE * 2, h = Math.ceil(alto) + SALE * 2;
  return useMemo(() => <>{FAMILIAS.map(({ x, y, paso, c, s, dx, dy, giro }) => {
    const cx = x * ancho + SALE, cy = y * alto + SALE, cerca = Math.max(0, Math.hypot(Math.max(0, -cx), 0) - paso), lejos = Math.hypot(w - cx, Math.max(cy, h - cy));
    return (
      <Vaiven key={c} segundos={s} x={dx} y={dy} giro={giro} style={{ position: "absolute", left: -SALE, top: -SALE, width: w, height: h }}>
        <Svg width={w} height={h} accessible={false}>{Array.from({ length: Math.ceil((lejos - cerca) / paso) }, (_, i) => <Circle key={i} cx={cx} cy={cy} r={cerca + (i + 1) * paso} fill="none" stroke={claras ? "#fff" : c} strokeOpacity={(claras ? 0.2 : 0.17) + (i % 3) * 0.08} strokeWidth={i % 3 === 2 ? 1.8 : 1.2} />)}</Svg></Vaiven>);
  })}</>, [ancho, alto, w, h, claras]);
}
/** Fondo de todas las pantallas: azul y lila muy claros con líneas finas en movimiento. Solo se mueve en la que se está viendo. Con `barra`, las líneas nacen fundidas bajo la barra de arriba. */
export function Fondo({ barra }: { barra?: boolean }) {
  const { width, height } = useWindowDimensions(), delante = useIsFocused();
  return <LinearGradient pointerEvents="none" colors={[CIELO_CLARO, "#E4E3F7", "#F2E1F3"]} style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>{delante && <View style={StyleSheet.absoluteFill}><Lineas ancho={width} alto={height} />{barra && <LinearGradient colors={[CIELO_CLARO, "rgba(227,239,250,0)"]} style={{ position: "absolute", left: 0, right: 0, top: 0, height: 90 }} />}</View>}</LinearGradient>;
}
