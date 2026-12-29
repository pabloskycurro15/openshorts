import type { ReactNode } from "react";
import { Circle, Ellipse, G, Path } from "react-native-svg";

// Los premios de Auge, en los mismos 240 puntos de lado que la mascota. La lista y los días están en packages/core/src/premios.ts.
const CX = 120, OJO = 112;
export type Colores = { cuerpo: readonly string[]; brazo: string; mano: string; raya: string; pierna: string; parpado: string; cierra: string; boca: string };
export const COLOR_NORMAL: Colores = { cuerpo: ["#8CCBE8", "#8E8AD6", "#B565AC"], brazo: "#8E86D4", mano: "#B2A9EC", raya: "#6D62B0", pierna: "#7A5BB0", parpado: "#8FA9DC", cierra: "#8E9CDA", boca: "#4A2F63" };
export const COLORES: Record<string, Colores> = {
  mar: { cuerpo: ["#A5EBE3", "#4FC0C4", "#2A86AE"], brazo: "#45AFC0", mano: "#93DEDD", raya: "#1F6D85", pierna: "#256F92", parpado: "#7ED3D2", cierra: "#62C5C8", boca: "#123F55" },
  frambuesa: { cuerpo: ["#FBC2DC", "#E6719F", "#A8337C"], brazo: "#D9608F", mano: "#F7B1CC", raya: "#9A2F6B", pierna: "#8E2B69", parpado: "#F09CBF", cierra: "#E987AF", boca: "#5A1744" },
  noche: { cuerpo: ["#5C78CC", "#2F3C86", "#3A1E63"], brazo: "#44539F", mano: "#94A2E4", raya: "#2A3373", pierna: "#2A2F6B", parpado: "#5468B6", cierra: "#4656A3", boca: "#F0D8F2" },
  arcoiris: { cuerpo: ["#7FD6F2", "#8AA6F5", "#B48AF0", "#EE86D0", "#FF9E9E"], brazo: "#A793F2", mano: "#CDBDFB", raya: "#7C63C9", pierna: "#D66BB6", parpado: "#93B4F5", cierra: "#97A5F2", boca: "#4A2F63" },
};
const estrella = (x: number, y: number, fuera: number, dentro: number, puntas = 5, giro = -90) => `M${Array.from({ length: puntas * 2 }, (_, i) => { const a = ((giro + (i * 180) / puntas) * Math.PI) / 180, d = i % 2 ? dentro : fuera; return `${(x + Math.cos(a) * d).toFixed(1)} ${(y + Math.sin(a) * d).toFixed(1)}`; }).join("L")}Z`;
/** Estrellas sobre la piel del color noche. Van recortadas con el cuerpo. */
export const Cielo = () => <G>{([[74, 92, 5], [168, 84, 4], [76, 142, 3.5], [163, 140, 5], [92, 176, 4], [146, 172, 3.5], [66, 116, 2.5], [175, 112, 2.5]] as const).map(([x, y, r]) => <Path key={`${x}${y}`} d={estrella(x, y, r, r * 0.42, 4)} fill="#E6E9FF" opacity={0.9} />)}</G>;
/** `ancho` es la mitad del cuerpo a la altura del ojo: cambia con cada etapa. */
export function Accesorio({ id, ancho }: { id: string; ancho: number }): ReactNode {
  if (id === "gorra") return (
    <G><Path d="M116 57Q150 46 164 56Q190 60 199 73Q172 77 146 68Q130 62 116 62Z" fill="#4B1846" />
      <Path d="M77 60C76 31 94 17 120 17C146 17 164 31 163 58Q120 50 77 60Z" fill="#8E3387" /><Path d="M77 60C76 31 94 17 120 17C108 26 101 38 100 55Q88 56.500 77 60Z" fill="#B257A9" /><Path d="M120 17C133 27 140 38 141 54.500M120 17C108 26 101 38 100 55" stroke="#5E1D58" strokeWidth={2} strokeLinecap="round" fill="none" />
      <Path d="M77 60Q120 50 163 58" stroke="#5E1D58" strokeWidth={3} strokeLinecap="round" fill="none" /><Circle cx={CX} cy={16.500} r={4.500} fill="#5E1D58" />
      <Path d="M104 40Q121 26 138 40Q121 54 104 40Z" fill="#fff" /><Circle cx={121} cy={40} r={6} fill="#34657F" /><Circle cx={121} cy={40} r={2.600} fill="#0B1826" /></G>);
  if (id === "pajarita") return (
    <G><Path d="M120 183L95 169Q88 183 95 198ZM120 183L145 169Q152 183 145 198Z" fill="#D23C93" stroke="#8C1F61" strokeWidth={2.500} strokeLinejoin="round" /><Path d="M99 176L113 182.500M99 191L113 184.500M141 176L127 182.500M141 191L127 184.500" stroke="#8C1F61" strokeWidth={2} strokeLinecap="round" /><Ellipse cx={CX} cy={183} rx={7} ry={8} fill="#E96BB2" stroke="#8C1F61" strokeWidth={2.500} /></G>);
  if (id === "gafas") return (
    <G><Path d={`M${CX - 38} ${OJO - 8}L${CX - ancho} ${OJO - 13}M${CX + 38} ${OJO - 8}L${CX + ancho} ${OJO - 13}`} stroke="#A32270" strokeWidth={6} strokeLinecap="round" />
      <Path d={`${estrella(CX, OJO + 1, 56, 40)}M${CX - 33} ${OJO}a33 33 0 1 0 66 0a33 33 0 1 0-66 0Z`} fill="#D9449B" fillRule="evenodd" stroke="#A32270" strokeWidth={3} strokeLinejoin="round" />
      <Circle cx={CX} cy={OJO} r={33} fill="#F0B9E9" opacity={0.2} /><Path d={`M${CX - 24} ${OJO - 10}Q${CX - 18} ${OJO - 24} ${CX - 5} ${OJO - 27}`} stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.9} fill="none" />
      {([[CX, OJO - 45], [CX - 42, OJO - 13], [CX + 42, OJO - 13], [CX - 26, OJO + 37], [CX + 26, OJO + 37]] as const).map(([x, y]) => <Circle key={`${x}${y}`} cx={x} cy={y} r={2.800} fill="#fff" />)}</G>);
  if (id === "fiesta") return (
    <G><Path d="M91 56L120 -3L149 56Q120 67 91 56Z" fill="#8FD0EA" /><Path d="M111.500 14.500Q120 18 128.500 14.500L134.500 26.500Q120 32 105.500 26.500ZM99.500 38.500Q120 47 140.500 38.500L146.500 51Q120 61 93.500 51Z" fill="#B24CA6" />
      <Circle cx={113} cy={34} r={3} fill="#fff" /><Circle cx={129} cy={36} r={3} fill="#fff" /><Path d="M91 56Q120 67 149 56" stroke="#F4F8FC" strokeWidth={5} strokeLinecap="round" fill="none" />
      <Path d={estrella(CX, -3, 11, 5.500, 8)} fill="#fff" stroke="#D89AD0" strokeWidth={1.500} strokeLinejoin="round" /></G>);
  if (id === "auriculares") { const i = CX - ancho - 1, d = CX + ancho + 1; return (
    <G><Path d={`M${i} 100C${i - 2} 42 ${CX - 38} 19 ${CX} 19S${d + 2} 42 ${d} 100`} stroke="#2B3C77" strokeWidth={9} strokeLinecap="round" fill="none" /><Path d={`M${CX - 34} 27Q${CX} 13 ${CX + 34} 27`} stroke="#8FB2EE" strokeWidth={3} strokeLinecap="round" fill="none" />
      {[i, d].map((x, k) => <G key={x}><Ellipse cx={x} cy={106} rx={12} ry={19} fill="#2B3C77" /><Ellipse cx={x + (k ? 3 : -3)} cy={106} rx={8} ry={14} fill="#D05FB8" /><Ellipse cx={x + (k ? 3 : -3)} cy={101} rx={3.500} ry={5} fill="#fff" opacity={0.55} /></G>)}
      <Path d="M186 52V32L200 28V47" stroke="#72246C" strokeWidth={3.500} strokeLinejoin="round" fill="none" /><Ellipse cx={181.500} cy={52} rx={5.500} ry={4.200} fill="#72246C" /><Ellipse cx={195.500} cy={47} rx={5.500} ry={4.200} fill="#72246C" /></G>); }
  if (id === "mago") return (
    <G><Path d="M87 54Q102 20 108 4Q115 -13 139 -10Q128 -3 132 8Q140 32 153 54Q120 64 87 54Z" fill="#4B3A9B" /><Path d="M87 54Q102 20 108 4Q115 -13 139 -10Q120 -4 116 12Q110 36 108 58Q97 57 87 54Z" fill="#6C58C4" /><Path d="M91.500 45Q120 55 148.500 45L153 54Q120 65 87 54Z" fill="#D05FB8" />
      <Path d="M62 58Q120 82 178 58Q172 47 151 50Q120 62 89 50Q68 47 62 58Z" fill="#3B2C80" /><Path d={estrella(124, 24, 8, 3.400)} fill="#BDE4F6" /><Path d={estrella(111, 38, 4.500, 1.900)} fill="#fff" /><Path d={estrella(135, 40, 4, 1.700)} fill="#fff" /><Path d={estrella(139, -10, 6, 2.500, 4)} fill="#F6C6EC" /></G>);
  if (id === "corona") return (
    <G><Path d="M83 58L77 22L99 38L120 9L141 38L163 22L157 58Q120 69 83 58Z" fill="#E7DBFA" stroke="#72246C" strokeWidth={3.500} strokeLinejoin="round" /><Path d="M82 49Q120 60 158 49" stroke="#B79BE0" strokeWidth={3} strokeLinecap="round" fill="none" />
      {([[77, 21, "#8FD0EA"], [120, 9, "#D23C93"], [163, 21, "#8FD0EA"]] as const).map(([x, y, f]) => <G key={x}><Circle cx={x} cy={y} r={6} fill={f} stroke="#72246C" strokeWidth={2.500} /><Circle cx={x - 2} cy={y - 2} r={1.600} fill="#fff" /></G>)}
      <Path d="M120 33L127 42L120 51L113 42Z" fill="#D23C93" stroke="#72246C" strokeWidth={2} strokeLinejoin="round" /><Circle cx={98} cy={46} r={3.600} fill="#34657F" /><Circle cx={142} cy={46} r={3.600} fill="#34657F" /></G>);
  if (id === "astronauta") return (
    <G><Path d="M120 18V4" stroke="#8DA6B8" strokeWidth={4} strokeLinecap="round" /><Circle cx={CX} cy={1} r={6} fill="#D23C93" /><Circle cx={118} cy={-1} r={1.800} fill="#fff" />
      <Circle cx={CX} cy={99} r={80} fill="#DDF3FC" opacity={0.26} /><Circle cx={CX} cy={99} r={80} fill="none" stroke="#7FA6BE" strokeWidth={8} /><Circle cx={CX} cy={99} r={80} fill="none" stroke="#F6FAFD" strokeWidth={5} />
      <Path d="M57 84Q63 52 92 36" stroke="#fff" strokeWidth={8} strokeLinecap="round" opacity={0.85} fill="none" /><Path d="M54 104V101" stroke="#fff" strokeWidth={8} strokeLinecap="round" opacity={0.85} />
      <Path d="M58 158Q120 196 182 158L186 173Q120 214 54 173Z" fill="#F6FAFD" stroke="#7FA6BE" strokeWidth={3} strokeLinejoin="round" /><Circle cx={88} cy={181} r={4} fill="#D23C93" /><Circle cx={CX} cy={187} r={4} fill="#34657F" /><Circle cx={152} cy={181} r={4} fill="#D23C93" /></G>);
  return null;
}
