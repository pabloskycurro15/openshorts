import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { color } from "@augevision/core";
import { esEjemplo } from "@/lib/ejemplo";
import { useHoy } from "@/lib/sesion";
import { Aparecer } from "./aparecer";
import { Avance, Boton, Marca, Pantalla, T, Titular } from "./base";
import { CIELO_CLARO } from "./fondo";
import { Marco } from "./ojos";
/** Lo que se ve al guardar una sesión. */
export function Terminado({ id }: { id: string }) {
  const hoy = useHoy(), router = useRouter();
  if (!hoy) return null;
  const siguiente = hoy.vigentes.find((x) => x.situacion === "pendiente" && x.id !== id);
  return (
    <Pantalla arriba={false} contenido={{ alignItems: "stretch", paddingTop: 24 }}><Stack.Screen options={{ title: "", headerTransparent: false, headerTintColor: color.morado, headerStyle: { backgroundColor: CIELO_CLARO } }} />
      <View style={{ alignItems: "center", gap: 16 }}><Aparecer escala><Marco radio={26} borde={4} style={{ padding: 16 }}><Marca ancho={150} /></Marco></Aparecer>
        <View style={{ alignItems: "center" }}><T t="mano">Muy bien</T><Titular grande style={{ textAlign: "center" }} accessibilityLiveRegion="polite">{hoy.hecho >= hoy.total ? "Has terminado por hoy" : "Ejercicio completado"}</Titular></View><View style={{ alignSelf: "stretch", gap: 6 }}><Avance parte={hoy.total ? hoy.hecho / hoy.total : 1} /><T t="nota" style={{ textAlign: "center" }}>{hoy.hecho} de {hoy.total} hechos hoy</T></View><T style={{ textAlign: "center" }}>{esEjemplo(id) ? "Es un tratamiento de prueba: esto no se envía a la clínica." : "La clínica ya puede ver que lo has hecho."}</T></View>
      {siguiente && <Boton onPress={() => router.replace({ pathname: "/ejercicio/[id]", params: { id: siguiente.id } })}>{`Siguiente: ${siguiente.titulo}`}</Boton>}<Boton tipo="suave" onPress={() => router.dismissTo("/")}>Ir al inicio</Boton></Pantalla>
  );
}
