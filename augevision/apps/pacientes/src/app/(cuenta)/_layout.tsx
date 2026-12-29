import { Stack } from "expo-router";
export const unstable_settings = { anchor: "bienvenida" };
// Sin barra: cada pantalla lleva su flecha de volver sobre la cabecera con la foto.
export default function Cuenta() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#DED5F8" } }}><Stack.Screen name="bienvenida" /><Stack.Screen name="registro" /><Stack.Screen name="entrar" /><Stack.Screen name="recuperar" /></Stack>;
}
