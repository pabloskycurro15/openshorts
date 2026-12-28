import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color } from "@augevision/core";
import { Aparecer } from "@/ui/aparecer";
import { Boton, CabeceraOjo, Icono, Placa, T, Titular } from "@/ui/base";
import { Fondo } from "@/ui/fondo";

const DENTRO = [["video", "Vídeos paso a paso", color.morado500], ["progreso", "Tu progreso diario", "#5D62A8"], ["fuerza", "Una mascota que crece contigo", color.azul]] as const;
export default function Bienvenida() {
  // Los dos botones deben verse sin desplazar: la cabecera ocupa lo que sobra.
  const router = useRouter(), m = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const bajo = height < 610, alto = Math.round(Math.min(Math.max(height - m.top - m.bottom - (bajo ? 352 : 452), 184), 420)), lado = Math.min(alto - 24, width * 0.8);
  return (
    <View style={{ flex: 1 }}><Fondo /><ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: m.bottom + 18 }}>
      <StatusBar style="light" />
      <CabeceraOjo foto="cordon-de-brock" alto={alto} lado={lado} ancho={width} descrita="Una terapeuta de Augevisión trabajando con el cordón de Brock" />
      <View style={{ flex: 1, justifyContent: "space-between", gap: 14, width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 20, paddingTop: 16 }}>
        <Aparecer orden={1}><View style={{ gap: 6 }}><Placa ancho={124} />
          <Titular grande style={{ fontSize: 33, lineHeight: 37, marginTop: 4 }}>Tu terapia visual,{"\n"}en casa</Titular><T t="saludo">a tu ritmo y con tu equipo de siempre</T></View></Aparecer>
        {!bajo && <Aparecer orden={3}><View style={{ flexDirection: "row", gap: 8 }}>{DENTRO.map(([n, t, c]) => <View key={n} style={{ flex: 1, alignItems: "center", gap: 6, backgroundColor: color.blanco, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 4 }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, alignItems: "center", justifyContent: "center" }}><Icono n={n} c="#fff" t={20} /></View><T t="nota" c={color.tinta} style={{ textAlign: "center", lineHeight: 17 }}>{t}</T></View>)}</View></Aparecer>}
        <Aparecer orden={5}><View style={{ gap: 10 }}><Boton onPress={() => router.push("/entrar")}>Iniciar sesión</Boton><Boton tipo="suave" onPress={() => router.push("/registro")}>Crear mi cuenta</Boton></View></Aparecer>
      </View>
    </ScrollView></View>
  );
}
