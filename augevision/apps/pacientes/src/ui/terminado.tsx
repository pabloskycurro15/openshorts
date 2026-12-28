import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { color } from "@augevision/core";
import { useHoy } from "@/lib/sesion";
import { Aparecer } from "./aparecer";
import { Boton, Iris, Pantalla, T, Titular } from "./base";
/** Lo que se ve al guardar una sesión. */
export function Terminado({ id }: { id: string }) {
  const hoy = useHoy(), router = useRouter();
  if (!hoy) return null;
  const siguiente = hoy.vigentes.find((x) => x.situacion === "pendiente" && x.id !== id);
  return (
    <Pantalla arriba={false} contenido={{ alignItems: "stretch", paddingTop: 24 }}><Stack.Screen options={{ title: "", headerTransparent: false, headerTintColor: color.morado, headerStyle: { backgroundColor: color.azul50 } }} />
      <View style={{ alignItems: "center", gap: 16 }}><Aparecer escala><Iris lado={176} fibras={150} pupila={0.46} progreso={hoy.total ? hoy.hecho / hoy.total : 1} claro={color.azul} oscuro={color.morado} apagado="#BACCD5"><T t="titulo">{hoy.hecho}/{hoy.total}</T></Iris></Aparecer>
        <View style={{ alignItems: "center" }}><T t="mano">Muy bien</T><Titular grande style={{ textAlign: "center" }} accessibilityLiveRegion="polite">{hoy.hecho >= hoy.total ? "Has terminado por hoy" : "Ejercicio completado"}</Titular></View><T style={{ textAlign: "center" }}>La clínica ya puede ver que lo has hecho.</T></View>
      {siguiente && <Boton onPress={() => router.replace({ pathname: "/ejercicio/[id]", params: { id: siguiente.id } })}>{`Siguiente: ${siguiente.titulo}`}</Boton>}<Boton tipo="suave" onPress={() => router.dismissTo("/")}>Ir al inicio</Boton></Pantalla>
  );
}
