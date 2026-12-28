import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { color, ETAPAS } from "@augevision/core";
import { esEjemplo } from "@/lib/ejemplo";
import { useHoy, useMascota } from "@/lib/sesion";
import { Aparecer } from "./aparecer";
import { Avance, Boton, Pantalla, T, Titular } from "./base";
import { CIELO_CLARO } from "./fondo";
import { Mascota } from "./mascota";
/** Lo que se ve al guardar una sesión. */
export function Terminado({ id }: { id: string }) {
  const hoy = useHoy(), m = useMascota(), router = useRouter();
  if (!hoy || !m) return null;
  const todo = hoy.hecho >= hoy.total, siguiente = hoy.vigentes.find((x) => x.situacion === "pendiente" && x.id !== id);
  return (
    <Pantalla arriba={false} contenido={{ alignItems: "stretch", paddingTop: 24 }}><Stack.Screen options={{ title: "", headerTransparent: false, headerTintColor: color.morado, headerStyle: { backgroundColor: CIELO_CLARO } }} />
      <View style={{ alignItems: "center", gap: 14 }}><Aparecer escala style={{ marginTop: m.etapa === 5 ? 0 : -34 }}><Mascota nivel={m.etapa} lado={220} /></Aparecer>
        <View style={{ alignItems: "center" }}><T t="saludo">Muy bien</T><Titular grande style={{ textAlign: "center" }} accessibilityLiveRegion="polite">{todo ? "Has terminado por hoy" : "Ejercicio completado"}</Titular></View><View style={{ alignSelf: "stretch", gap: 6 }}><Avance parte={hoy.total ? hoy.hecho / hoy.total : 1} /><T t="nota" style={{ textAlign: "center" }}>{hoy.hecho} de {hoy.total} hechos hoy</T></View><T t="fuerte" c={color.morado} style={{ textAlign: "center" }}>{!todo ? "Termina los de hoy y Auge ganará fuerza." : m.subeHoy ? `¡Auge ha crecido y ${ETAPAS[m.etapa]!.estrena}!` : `${m.seguidos}. ${m.meta}.`}</T><T style={{ textAlign: "center" }}>{esEjemplo(id) ? "Es un tratamiento de prueba: esto no se envía a la clínica." : "La clínica ya puede ver que lo has hecho."}</T></View>
      {siguiente && <Boton onPress={() => router.replace({ pathname: "/ejercicio/[id]", params: { id: siguiente.id } })}>{`Siguiente: ${siguiente.titulo}`}</Boton>}<Boton tipo="suave" onPress={() => router.dismissTo("/")}>Ir al inicio</Boton></Pantalla>
  );
}
