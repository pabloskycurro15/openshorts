import { Stack } from "expo-router";
import { color } from "@augevision/core";
import { LogoBarra } from "@/ui/acceso";
import { CIELO_CLARO } from "@/ui/fondo";
export const unstable_settings = { anchor: "bienvenida" };
const CON_LOGO = { headerTitle: () => <LogoBarra /> };
export default function Cuenta() {
  return (
    <Stack screenOptions={{ title: "", headerTitleAlign: "center", headerTintColor: color.morado, headerShadowVisible: false, headerStyle: { backgroundColor: CIELO_CLARO }, headerBackTitle: "Volver", headerBackButtonDisplayMode: "minimal", contentStyle: { backgroundColor: CIELO_CLARO } }}>
      <Stack.Screen name="bienvenida" options={{ headerShown: false }} /><Stack.Screen name="registro" /><Stack.Screen name="entrar" options={CON_LOGO} /><Stack.Screen name="recuperar" options={CON_LOGO} />
    </Stack>
  );
}
