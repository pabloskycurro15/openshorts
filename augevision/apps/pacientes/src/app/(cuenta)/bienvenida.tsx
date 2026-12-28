import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Boton, FONDO_OSCURO, Iris, T } from "@/ui/base";
import { Aparecer } from "@/ui/aparecer";
export default function Bienvenida() {
  const router = useRouter(), m = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const lado = Math.round(Math.min(Math.max(width * 1.25, height * 0.62), 900));
  return (
    <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.5, 1]} style={{ flex: 1, overflow: "hidden" }}>
      <StatusBar style="light" />
      <View style={{ position: "absolute", top: height * 0.35 - lado / 2, left: width * 0.66 - lado / 2 }}><Aparecer escala><Iris lado={lado} fibras={300} pupila={0.34} semilla={11} claro="#9CC6DB" oscuro="#C077B8" /></Aparecer></View>
      <LinearGradient colors={["#0F2733", "rgba(15,39,51,0.85)", "rgba(15,39,51,0)"]} locations={[0, 0.5, 1]} style={{ position: "absolute", top: 0, left: 0, right: 0, height: m.top + 130 }} />
      <T t="seccion" c="#fff" style={{ position: "absolute", top: m.top + 18, left: 24, fontSize: 24 }}>Augevisión</T>
      <LinearGradient colors={["rgba(15,39,51,0)", "rgba(36,24,48,0.94)", "#2A1838"]} locations={[0, 0.4, 1]} style={{ marginTop: "auto", paddingTop: 110, paddingHorizontal: 24, paddingBottom: m.bottom + 24 }}>
        <View style={{ gap: 12, width: "100%", maxWidth: 520, alignSelf: "center" }}>
          <T t="titulo" c="#fff" style={{ fontSize: 38, lineHeight: 42 }}>Tu terapia visual, en casa</T>
          <T c="#E3EEF3" style={{ marginBottom: 12 }}>Los ejercicios que te ha preparado la clínica, con vídeo y paso a paso.</T>
          <Boton tipo="claro" onPress={() => router.push("/registro")}>Crear mi cuenta</Boton>
          <Boton tipo="noche" onPress={() => router.push("/entrar")}>Ya tengo cuenta</Boton>
        </View>
      </LinearGradient>
    </LinearGradient>
  );
}
