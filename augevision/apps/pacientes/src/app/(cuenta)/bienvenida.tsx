import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Hola, Loma } from "@/ui/acceso";
import { Aparecer } from "@/ui/aparecer";
import { Boton, Marca, T, Titular } from "@/ui/base";
import { CIELO_CLARO, Fondo } from "@/ui/fondo";
import { Mascota } from "@/ui/mascota";
import { Marco } from "@/ui/ojos";

const SOBRE_COLOR = { backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.75)" } as const;
export default function Bienvenida() {
  // Los dos botones deben verse sin desplazar: Auge ocupa lo que sobra.
  const router = useRouter(), m = useSafeAreaInsets(), { width, height } = useWindowDimensions(), bajo = height < 640;
  const logo = Math.min(Math.round(width * 0.54), bajo ? 150 : 230), marco = Math.round(logo * 0.4764) + 30, lado = Math.round(Math.min(Math.max(height - m.top - m.bottom - marco - (bajo ? 306 : 372), 130), 330, width * 0.86));
  return (
    <View style={{ flex: 1, backgroundColor: CIELO_CLARO }}><Fondo /><StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: m.top + (bajo ? 14 : 24) }}>
        <Aparecer escala style={{ alignSelf: "center" }}><Marco radio={24} borde={3} segundos={11} style={{ paddingVertical: 12, paddingHorizontal: 14 }}><Marca ancho={logo} /></Marco></Aparecer>
        <View style={{ flexGrow: 1, minHeight: 8 }} />
        <Aparecer orden={2} style={{ zIndex: 1, width: lado, height: lado, alignSelf: "center", marginBottom: -Math.round(lado * 0.045) - 8 }}><Mascota nivel={1} lado={lado} />
          <View style={{ position: "absolute", left: Math.max(lado * 0.3 - 98, 16 - (width - lado) / 2), top: lado * 0.1 }}><Hola /></View></Aparecer>
        <Loma ancho={width}><View style={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 24, paddingTop: bajo ? 2 : 10, paddingBottom: m.bottom + (bajo ? 18 : 28), gap: bajo ? 14 : 20 }}>
          <Aparecer orden={3}><View style={{ gap: 4 }}><Titular grande claro style={{ textAlign: "center", fontSize: bajo ? 28 : 34, lineHeight: bajo ? 32 : 38 }}>Tu terapia visual,{"\n"}en casa</Titular><T t="saludo" c="#fff" style={{ textAlign: "center" }}>a tu ritmo y con tu equipo de siempre</T></View></Aparecer>
          <Aparecer orden={5}><View style={{ gap: 10 }}><Boton tipo="claro" onPress={() => router.push("/registro")}>Crear mi cuenta</Boton><Boton tipo="noche" style={SOBRE_COLOR} onPress={() => router.push("/entrar")}>Iniciar sesión</Boton></View></Aparecer>
        </View></Loma>
      </ScrollView></View>
  );
}
