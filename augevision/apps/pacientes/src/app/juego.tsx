import { useRouter } from "expo-router";
import { lazy, Suspense } from "react";
import { ActivityIndicator, View } from "react-native";
import { color } from "@augevision/core";

// Se descarga solo al entrar: quien no juega no carga el 3D
const Pantalla = lazy(() => import("@/juego/pantalla"));
export default function Juego() {
  const router = useRouter(), salir = async () => { if (router.canGoBack()) router.back(); else router.replace("/"); };
  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <Suspense fallback={<View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={color.morado} size="large" accessibilityLabel="Cargando el juego" /></View>}>
        <Pantalla salir={salir} dom={{ scrollEnabled: false, bounces: false, contentInsetAdjustmentBehavior: "never", style: { flex: 1 } }} />
      </Suspense>
    </View>
  );
}
