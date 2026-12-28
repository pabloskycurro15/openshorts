import { Stack } from "expo-router";
import { color } from "@augevision/core";
export const unstable_settings = { anchor: "bienvenida" };
export default function Cuenta() {
  return (
    <Stack screenOptions={{ title: "", headerTintColor: color.morado, headerShadowVisible: false, headerStyle: { backgroundColor: color.azul50 }, headerBackTitle: "Volver", contentStyle: { backgroundColor: color.azul50 } }}>
      <Stack.Screen name="bienvenida" options={{ headerShown: false }} /><Stack.Screen name="registro" /><Stack.Screen name="entrar" /><Stack.Screen name="recuperar" />
    </Stack>
  );
}
