import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color } from "@augevision/core";
import { Boton, FONDO_OSCURO, Foto, Iris, Marca, T } from "@/ui/base";
import { Aparecer } from "@/ui/aparecer";
export default function Bienvenida() {
  const router = useRouter(), m = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  // Un objetivo con la foto dentro: el mismo motivo que recibe al equipo en su aplicación.
  const lado = Math.round(Math.min(width * 1.18, height * 0.66, 860)), foto = lado * 0.62;
  return (
    <View style={{ flex: 1, overflow: "hidden", backgroundColor: color.blanco }}>
      <StatusBar style="light" />
      <View style={{ position: "absolute", top: -lado * 0.3, left: width - lado * 0.74 }}><Aparecer escala>
        <LinearGradient colors={FONDO_OSCURO} style={{ width: lado, height: lado, borderRadius: lado / 2, alignItems: "center", justifyContent: "center" }}>
          <Iris lado={Math.round(lado * 0.97)} fibras={300} pupila={0.63} semilla={11} claro="#9CC6DB" oscuro="#C077B8"><Foto n="cordon-de-brock" style={{ width: foto, height: foto, borderRadius: foto / 2, borderWidth: 4, borderColor: color.noche }} /></Iris>
        </LinearGradient></Aparecer></View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", paddingTop: Math.max(lado * 0.74, m.top + 120), paddingHorizontal: 24, paddingBottom: m.bottom + 24 }}>
        <View style={{ gap: 12, width: "100%", maxWidth: 520, alignSelf: "center" }}>
          <Aparecer orden={4}><Marca ancho={Math.min(width * 0.62, 280)} /></Aparecer>
          <Aparecer orden={7}><T t="titulo" style={{ fontSize: 34, lineHeight: 38, marginTop: 8 }}>Tu terapia visual,{"\n"}en casa</T></Aparecer>
          <Aparecer orden={9}><T c={color.tinta2} style={{ marginBottom: 10 }}>Los ejercicios que te ha preparado la clínica, con vídeo y paso a paso.</T></Aparecer>
          <Aparecer orden={11}><View style={{ gap: 12 }}><Boton onPress={() => router.push("/entrar")}>Iniciar sesión</Boton>
            <Boton tipo="suave" onPress={() => router.push("/registro")}>Crear mi cuenta</Boton></View></Aparecer>
        </View>
      </ScrollView>
    </View>
  );
}
