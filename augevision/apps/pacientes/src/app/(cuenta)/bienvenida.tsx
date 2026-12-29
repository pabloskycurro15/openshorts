import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Azul, Entrada, Huella, Letra, Logo, Pildora, Pincelada, Tarjeta, useCabecera } from "@/ui/acceso";
import { Aparecer } from "@/ui/aparecer";
import { F, Icono } from "@/ui/base";

const DENTRO = [["video", "Vídeos\npaso a paso", ["#B06CC4", "#7E479F"]], ["progreso", "Tu progreso\ndiario", ["#7C82D6", "#4B4FA6"]], ["huella", "Una mascota\nque crece\ncontigo", ["#4B8FB4", "#2C6488"]]] as const;
export default function Bienvenida() {
  // Los dos botones deben verse sin desplazar: la cabecera ocupa lo que sobra y, en los móviles más bajos, se quitan las tarjetas.
  const router = useRouter(), m = useSafeAreaInsets(), { width, height } = useWindowDimensions(), libre = height - m.top - m.bottom;
  const amplia = libre >= 770, baja = libre < 600, estrecha = width < 360, cabecera = useCabecera(340, amplia ? 548 : baja ? 324 : 454), letra = amplia ? 37 : estrecha ? 29 : 32;
  return (
    <Entrada foto="cordon-de-brock" descrita="Una terapeuta de Augevisión trabajando con el cordón de Brock" {...cabecera} style={{ justifyContent: "space-between", gap: amplia ? 20 : 12, paddingBottom: m.bottom + (amplia ? 36 : 22) }}>
      <Aparecer orden={1}><View style={{ gap: amplia ? 14 : 8 }}><Logo ancho={amplia ? 148 : 116} />
        <View><Letra t="titulo" style={{ textAlign: "center", fontSize: letra, lineHeight: Math.round(letra * 1.08) }}>Tu terapia visual,{"\n"}<Azul>en casa</Azul></Letra><View style={{ marginTop: 4 }}><Pincelada ancho={amplia ? 100 : 84} /></View></View>
        <Letra style={{ textAlign: "center", fontSize: estrecha ? 15 : 17 }}>A tu ritmo y con tu <Letra style={{ fontFamily: F.eb, fontSize: estrecha ? 15 : 17 }}>equipo de siempre</Letra></Letra></View></Aparecer>
      {!baja && <Aparecer orden={3}><View style={{ flexDirection: "row", gap: 10 }}>{DENTRO.map(([n, t, c]) => (
        <Tarjeta key={n} style={{ flex: 1, alignItems: "center", gap: 8, paddingTop: amplia ? 13 : 10, paddingBottom: amplia ? 14 : 10, paddingHorizontal: 3 }}>
          <LinearGradient colors={c} style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }}>{n === "huella" ? <Huella t={23} /> : <Icono n={n} c="#fff" t={23} />}</LinearGradient>
          <Letra t="nota" maxFontSizeMultiplier={1.3} style={{ textAlign: "center", fontFamily: F.eb, fontSize: 14, lineHeight: 16.500, color: "#2E1650" }}>{t}</Letra></Tarjeta>))}</View></Aparecer>}
      <Aparecer orden={5}><View style={{ gap: amplia ? 14 : 10 }}><Pildora flecha onPress={() => router.push("/entrar")}>Iniciar sesión</Pildora><Pildora tipo="linea" onPress={() => router.push("/registro")}>Crear mi cuenta</Pildora></View></Aparecer>
    </Entrada>
  );
}
