import { Image, View, type ImageSourcePropType } from "react-native";
import { fotos } from "@augevision/core/fotos";
import { Fluir } from "./vivo";
/** Un ojo de verdad: la fotografía de la clínica en pequeño, con el azul y el morado de la marca recorriendo el borde. */
export function OjoReal({ ancho }: { ancho: number }) {
  const alto = Math.round(ancho * 0.62), b = Math.max(3, Math.round(ancho * 0.025));
  return (
    <View accessible={false} style={{ width: ancho, height: alto, minHeight: alto, flexShrink: 0, borderRadius: alto / 2, overflow: "hidden", padding: b }}>
      <Fluir />
      <Image source={fotos.ojo as ImageSourcePropType} resizeMode="cover" style={{ width: ancho - b * 2, height: alto - b * 2, borderRadius: alto / 2, borderWidth: 2, borderColor: "#fff" }} />
    </View>
  );
}
