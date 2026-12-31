import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { AtkinsonHyperlegibleNext_600SemiBold } from "@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold";
import { AtkinsonHyperlegibleNext_700Bold } from "@expo-google-fonts/atkinson-hyperlegible-next/700Bold";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { Dosis_700Bold } from "@expo-google-fonts/dosis/700Bold";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { Figtree_800ExtraBold } from "@expo-google-fonts/figtree/800ExtraBold";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { color } from "@augevision/core";
import { Clinica } from "@/lib/clinica";
import { Sesion, useSesion } from "@/lib/sesion";
import { F } from "@/ui/base";
import { CIELO_CLARO } from "@/ui/fondo";

void SplashScreen.preventAutoHideAsync();

function Rutas() {
  const { sesion, recargar, elegir } = useSesion(), router = useRouter(), dentro = !!sesion;
  useEffect(() => {
    if (Platform.OS === "web" || !dentro) return;
    const llega = Notifications.addNotificationReceivedListener(() => void recargar());
    const abre = Notifications.addNotificationResponseReceivedListener(({ notification }) => {
      const { paciente } = notification.request.content.data ?? {};
      if (typeof paciente === "string") elegir(paciente);
      void recargar(); router.navigate("/ejercicios");
    });
    return () => { llega.remove(); abre.remove(); };
  }, [dentro, recargar, elegir, router]);
  return (
    <Stack screenOptions={{ headerTintColor: color.morado, headerTitleStyle: { fontFamily: F.tm }, headerShadowVisible: false, headerStyle: { backgroundColor: CIELO_CLARO }, headerBackTitle: "Volver", contentStyle: { backgroundColor: CIELO_CLARO } }}>
      <Stack.Protected guard={dentro} redirectTo="(cuenta)">
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Inicio" }} />
        <Stack.Screen name="ejercicio/[id]" options={{ title: "" }} />
        <Stack.Screen name="practica/[id]" options={{ title: "", headerTransparent: true, headerStyle: { backgroundColor: "transparent" } }} />
        <Stack.Screen name="apartado/[seccion]" options={{ title: "" }} />
        <Stack.Screen name="contenido/[seccion]/[slug]" options={{ title: "" }} />
        <Stack.Screen name="avatar" options={{ title: "" }} />
        <Stack.Screen name="mascota" options={{ title: "" }} />
        <Stack.Screen name="juego" options={{ headerShown: false, title: "Misión Visión", gestureEnabled: false }} />
        <Stack.Screen name="premios" options={{ title: "" }} />
        <Stack.Screen name="recordatorio" options={{ title: "" }} />
        <Stack.Screen name="persona-nueva" options={{ title: "" }} />
        <Stack.Screen name="contacto" options={{ title: "Contacto" }} />
        <Stack.Screen name="cambiar-clave" options={{ title: "Cambiar contraseña" }} />
        <Stack.Screen name="mis-datos" options={{ title: "Privacidad y datos" }} />
      </Stack.Protected>
      <Stack.Protected guard={!dentro} redirectTo="(tabs)">
        <Stack.Screen name="(cuenta)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="aviso-privacidad" options={{ title: "Privacidad", presentation: "modal" }} />
    </Stack>
  );
}
function Contenido() {
  const [letras, error] = useFonts({ AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_600SemiBold, AtkinsonHyperlegibleNext_700Bold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold, Dosis_700Bold, Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold });
  const { lista } = useSesion(), preparado = lista && (letras || !!error);
  useEffect(() => { if (preparado) SplashScreen.hide(); }, [preparado]);
  return preparado ? <Rutas /> : null;
}
export default function Raiz() {
  return <SafeAreaProvider><Sesion><Clinica><StatusBar style="auto" /><Contenido /></Clinica></Sesion></SafeAreaProvider>;
}
