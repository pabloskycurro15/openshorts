/** Colores corporativos: Pantone 7699 C y Pantone 255 C (equivalencias sRGB de Pantone). */
export const marca = { azul: "#34657F", morado: "#72246C" } as const;

export const color = {
  noche: "#0F2733", azul900: "#17394A", azul700: "#28536A", azul: marca.azul, azul300: "#8DB1C4", azul100: "#DCE8EE", azul50: "#F2F6F8",
  morado900: "#3F103B", morado: marca.morado, morado500: "#97468F", morado300: "#CFA3CB", morado100: "#F2E6F1",
  blanco: "#FFFFFF", tinta: "#122B38", tinta2: "#48616E", linea: "#D3DFE5",
  // Bolas del cordón de Brock: lo pendiente, lo hecho y un acento.
  ambar: "#F5B83D", ambarSuave: "#FFEDC2", ambarTinta: "#6B4300", verde: "#2F7D57", verdeSuave: "#DBF1E5", coral: "#E4572E",
  // Acento claro de la app de pacientes, para letras sobre fondo oscuro.
  cielo: "#9BD8F0",
  error: "#A3231B", errorSuave: "#FBE9E7",
} as const;

const canales = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mezclar(a: string, b: string, t: number): string {
  const [x, y] = [canales(a), canales(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("");
}
