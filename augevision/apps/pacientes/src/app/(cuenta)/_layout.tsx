import { Stack } from "expo-router";
import { color } from "@augevision/core";
export const unstable_settings = { anchor: "bienvenida" };
// La flecha de volver va encima de la cabecera con el ojo.
const SOBRE = { headerTransparent: true, headerTintColor: color.blanco, headerStyle: { backgroundColor: "transparent" } } as const;
export default function Cuenta() {
  return (
    <Stack screenOptions={{ title: "", headerTintColor: color.morado, headerShadowVisible: false, headerStyle: { backgroundColor: color.blanco }, headerBackTitle: "Volver", contentStyle: { backgroundColor: color.blanco } }}>
      <Stack.Screen name="bienvenida" options={{ headerShown: false }} /><Stack.Screen name="registro" options={SOBRE} /><Stack.Screen name="entrar" options={SOBRE} /><Stack.Screen name="recuperar" />
    </Stack>
  );
}
