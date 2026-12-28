import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, fechaClinica, fechaLegible } from "@augevision/core";
import { puedePreguntar, registrarMovil } from "@/lib/avisos";
import { useHoy, useSesion } from "@/lib/sesion";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Boton, FONDO_OSCURO, Hoja, Iris, T } from "@/ui/base";
import { TarjetaCita } from "@/ui/cita";
import { FilaEjercicio } from "@/ui/ejercicio";

export default function Inicio() {
  const { datos, fallo, recargar } = useSesion(), hoy = useHoy(), router = useRouter(), m = useSafeAreaInsets(), { width } = useWindowDimensions();
  const [tirando, setTirando] = useState(false), [preguntar, setPreguntar] = useState(false);
  useEffect(() => { void puedePreguntar().then(setPreguntar); }, []);
  if (!datos || !hoy) return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>{fallo ? <><Aviso>No hay conexión. Comprueba tu red y vuelve a intentarlo.</Aviso><Boton onPress={() => void recargar()}>Reintentar</Boton></> : <ActivityIndicator color={color.morado} size="large" />}</View>;

  const { vigentes, total, hecho, activos, pausados } = hoy, pendientes = vigentes.filter((e) => e.situacion === "pendiente"), lado = Math.min(width * 0.66, 300);
  const ultima = datos.hechas[0], titulo = ultima && datos.ejercicios.find((e) => e.id === ultima.ejercicio_id)?.titulo;
  const mensaje = total ? (hecho >= total ? "Has terminado por hoy" : `${total - hecho === 1 ? "Te queda 1 sesión" : `Te quedan ${total - hecho} sesiones`} hoy`) : activos.length ? "Hoy toca descansar" : pausados.length ? "Tu plan está en pausa" : "Tu plan está en camino";
  return (
    <ScrollView style={{ backgroundColor: color.azul50 }} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl tintColor="#fff" refreshing={tirando} onRefresh={() => { setTirando(true); void recargar().finally(() => setTirando(false)); }} />}>
      <StatusBar style="light" />
      <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ paddingTop: m.top + 22, paddingBottom: 30, paddingHorizontal: 22, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, alignItems: "center", gap: 18 }}>
        <View style={{ alignSelf: "stretch" }}><T c="#D2E2EA">Hola, {datos.paciente!.nombre}</T><T t="titulo" c="#fff">{mensaje}</T></View>
        <Aparecer escala>
          <Iris lado={lado} fibras={210} pupila={0.42} progreso={total ? hecho / total : 0} claro="#A9D0E3" oscuro="#D69BD0" apagado="#456A7E">
            {total ? <View accessible accessibilityLabel={`${hecho} de ${total} completados hoy`} style={{ alignItems: "center" }}><T c="#fff" maxFontSizeMultiplier={1.2} style={{ fontSize: 44, lineHeight: 48, fontFamily: "AtkinsonHyperlegibleNext_700Bold" }}>{hecho}/{total}</T></View> : null}
          </Iris>
        </Aparecer>
        {pendientes[0] && <Boton tipo="claro" style={{ alignSelf: "stretch" }} onPress={() => router.push({ pathname: "/ejercicio/[id]", params: { id: pendientes[0]!.id } })}>{hecho ? "Seguir con los ejercicios" : "Empezar"}</Boton>}
      </LinearGradient>
      <View style={{ padding: 20, gap: 24, width: "100%", maxWidth: 640, alignSelf: "center" }}>
        {fallo && <Aviso>Sin conexión. Estás viendo la última información cargada.</Aviso>}
        <TarjetaCita citas={datos.citas} soloSiHay />
        {preguntar && <Hoja><T t="seccion">Entérate cuando cambie tu plan</T><T>Te avisaremos solo si la clínica te asigna o modifica ejercicios.</T><Boton tipo="suave" onPress={() => void registrarMovil(true).finally(() => setPreguntar(false))}>Activar avisos</Boton></Hoja>}
        {!!vigentes.filter((e) => e.total).length && <View style={{ gap: 12 }}><T t="seccion">Para hoy</T>{[...pendientes, ...vigentes.filter((e) => e.situacion === "hecho")].map((e, i) => <Aparecer key={e.id} orden={i}><FilaEjercicio e={e} /></Aparecer>)}</View>}
        {!activos.length && !pausados.length && <Hoja><T t="seccion">Todavía no tienes ejercicios</T><T>La clínica ya puede ver tu cuenta. Dales tu número de paciente si te lo piden: {datos.paciente!.numero}.</T></Hoja>}
        {[...activos, ...pausados].map((p) => <Hoja key={p.id}><T t="nota">{p.estado === "pausado" ? "Tratamiento en pausa" : "Tratamiento activo"}</T><T t="seccion">{p.titulo}</T>{!!p.indicaciones && <T>{p.indicaciones}</T>}</Hoja>)}
        {ultima && <View><T t="seccion">Última actividad</T><T>{titulo}, {fechaLegible(fechaClinica(ultima.completado_en), datos.hoy).toLowerCase()}</T></View>}
      </View>
    </ScrollView>
  );
}
