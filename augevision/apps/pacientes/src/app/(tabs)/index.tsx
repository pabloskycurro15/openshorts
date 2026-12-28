import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, dias, diaSemana, fechaClinica, fechaLegible, INICIALES, SECCIONES, sumarDias } from "@augevision/core";
import { puedePreguntar, registrarMovil } from "@/lib/avisos";
import { useHoy, useSesion } from "@/lib/sesion";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Boton, Estado, F, FONDO_OSCURO, Foto, Hoja, Icono, Iris, LeerMas, Lente, T } from "@/ui/base";
import { TarjetaCita } from "@/ui/cita";
import { CordonDeHoy, Siguiente } from "@/ui/ejercicio";

const DESCUBRE = ["tratamientos", "preguntas", "blog", "equipo", "instalaciones"] as const;
export default function Inicio() {
  const LADO = useWindowDimensions().width < 360 ? 104 : 128;
  const { datos, fallo, recargar } = useSesion(), hoy = useHoy(), router = useRouter(), m = useSafeAreaInsets();
  const [tirando, setTirando] = useState(false), [preguntar, setPreguntar] = useState(false);
  useEffect(() => { void puedePreguntar().then(setPreguntar); }, []);
  if (!datos || !hoy) return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>{fallo ? <><Aviso>No hay conexión. Comprueba tu red y vuelve a intentarlo.</Aviso><Boton onPress={() => void recargar()}>Reintentar</Boton></> : <ActivityIndicator color={color.morado} size="large" />}</View>;

  const { vigentes, total, hecho, activos, pausados } = hoy, pendientes = vigentes.filter((e) => e.situacion === "pendiente");
  const lunes = sumarDias(datos.hoy, 1 - diaSemana(datos.hoy)), semana = dias(datos.ejercicios, datos.planes, datos.hechas, lunes, sumarDias(lunes, 6));
  const ultima = datos.hechas[0], titulo = ultima && datos.ejercicios.find((e) => e.id === ultima.ejercicio_id)?.titulo;
  const mensaje = total ? (hecho >= total ? "Has terminado por hoy" : `${total - hecho === 1 ? "Te queda 1 sesión" : `Te quedan ${total - hecho} sesiones`} hoy`) : activos.length ? "Hoy toca descansar" : pausados.length ? "Tu plan está en pausa" : "Tu plan está en camino";
  return (
    <ScrollView style={{ backgroundColor: color.azul50 }} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl tintColor="#fff" refreshing={tirando} onRefresh={() => { setTirando(true); void recargar().finally(() => setTirando(false)); }} />}>
      <StatusBar style="light" />
      <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ paddingTop: m.top + 18, paddingBottom: 84, paddingHorizontal: 18, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" }}>
        <View style={{ position: "absolute", right: -150, top: -110, width: 460, height: 460, opacity: 0.14 }}><Iris lado={460} fibras={150} pupila={0.42} anillo={false} semilla={4} claro="#A9D0E3" oscuro="#D69BD0" /></View>
        <View style={{ width: "100%", maxWidth: 604, alignSelf: "center", gap: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: LADO }}>
            <View style={{ flex: 1, gap: 2 }}><T t="mano" c={color.ambar} style={{ fontSize: 29, lineHeight: 32 }}>Hola, {datos.paciente!.nombre}</T><T t="titulo" c="#fff" style={{ fontSize: 30, lineHeight: 33 }}>{mensaje}</T></View>
            <Aparecer escala style={{ width: LADO, height: LADO, minHeight: LADO, flexShrink: 0 }}>
              <Iris lado={LADO} fibras={120} pupila={0.46} progreso={total ? hecho / total : 1} claro="#A9D0E3" oscuro="#E3A3DB" apagado="#4B7186">
                {total ? <View accessible accessibilityLabel={`${hecho} de ${total} completados hoy`} style={{ alignItems: "center" }}><T c="#fff" maxFontSizeMultiplier={1.2} style={{ fontSize: 28, lineHeight: 32, fontFamily: F.t }}>{hecho}/{total}</T></View> : <Icono n="reloj" c={color.ambar} t={34} />}
              </Iris>
            </Aparecer>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 18, paddingVertical: 10, paddingHorizontal: 10 }}>
            {semana.map((d, i) => { const esHoy = d.fecha === datos.hoy, futuro = d.fecha > datos.hoy, hecho_ = d.hechas > 0 && d.hechas >= d.previstas, parte = d.hechas > 0 && !hecho_; return (
              <View key={d.fecha} accessible accessibilityLabel={`${fechaLegible(d.fecha, datos.hoy)}: ${d.previstas || d.hechas ? `${d.hechas} de ${d.previstas}` : "sin ejercicios"}`} style={{ alignItems: "center", gap: 4 }}>
                <T t="nota" c={esHoy ? "#fff" : "#C9DCE6"} maxFontSizeMultiplier={1.2} style={{ fontSize: 13, lineHeight: 16, fontFamily: esHoy ? F.b : F.n }}>{INICIALES[i]}</T>
                <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: hecho_ ? "#4FB286" : parte ? color.ambar : esHoy ? color.blanco : "rgba(255,255,255,0.1)" }}>
                  {hecho_ ? <Icono n="hecho" c={color.noche} t={18} /> : <T maxFontSizeMultiplier={1.2} c={parte || esHoy ? color.noche : futuro ? "#9DB9C6" : "#DCE8EE"} style={{ fontSize: 14, lineHeight: 18, fontFamily: F.s }}>{Number(d.fecha.slice(8))}</T>}</View>
              </View>); })}
          </View>
        </View>
      </LinearGradient>
      <View style={{ paddingHorizontal: 16, marginTop: -64, gap: 22, width: "100%", maxWidth: 640, alignSelf: "center" }}>
        {pendientes[0] ? <Aparecer orden={1}><Siguiente e={pendientes[0]} seguir={hecho > 0} /></Aparecer>
          : !activos.length && !pausados.length ? <Aparecer orden={1}><Hoja style={{ borderRadius: 24, gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}><Lente n="cordon-de-brock" lado={84} /><View style={{ flex: 1 }}><T t="mano">Ya casi está</T><T t="seccion">Todavía no tienes ejercicios</T></View></View>
            <T>La clínica ya puede ver tu cuenta. En cuanto te asigne tu plan, aparecerá aquí.</T>
            <View style={{ backgroundColor: color.ambarSuave, borderRadius: 16, padding: 12, alignItems: "center" }}><T t="nota" c={color.ambarTinta}>Tu número de paciente</T><T selectable c={color.ambarTinta} style={{ fontFamily: F.t, fontSize: 25, lineHeight: 30 }}>{datos.paciente!.numero}</T></View></Hoja></Aparecer>
          : <Aparecer orden={1}><Hoja style={{ borderRadius: 24, flexDirection: "row", gap: 14, alignItems: "center" }}><Lente n="ojo" lado={76} /><View style={{ flex: 1, gap: 2 }}><T t="mano">{pausados.length && !activos.length ? "Un respiro" : "Buen trabajo"}</T><T>{pausados.length && !activos.length ? "La clínica te avisará cuando toque seguir." : total ? "Has hecho todo lo de hoy. Descansa la vista." : "Hoy no hay ejercicios. Vuelve mañana."}</T></View></Hoja></Aparecer>}
        {fallo && <Aviso>Sin conexión. Estás viendo la última información cargada.</Aviso>}
        {!!vigentes.filter((e) => e.total).length && <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><T t="seccion" style={{ fontSize: 22, lineHeight: 27 }}>Para hoy</T><Estado s={pendientes.length ? "pendiente" : "hecho"} texto={pendientes.length ? `${pendientes.length} ${pendientes.length === 1 ? "pendiente" : "pendientes"}` : "Todo hecho"} /></View>
          <CordonDeHoy lista={[...pendientes, ...vigentes.filter((e) => e.situacion === "hecho")]} /></View>}
        <TarjetaCita citas={datos.citas} soloSiHay />
        {preguntar && <Hoja><T t="seccion">Entérate cuando cambie tu plan</T><T>Te avisaremos solo si la clínica te asigna o modifica ejercicios.</T><Boton tipo="suave" onPress={() => void registrarMovil(true).finally(() => setPreguntar(false))}>Activar avisos</Boton></Hoja>}
        {[...activos, ...pausados].map((p) => <View key={p.id} style={{ backgroundColor: color.morado100, borderRadius: 20, padding: 16, gap: 4 }}><T t="mano">{p.estado === "pausado" ? "Tratamiento en pausa" : "Tu tratamiento"}</T><T t="seccion">{p.titulo}</T>{!!p.indicaciones && <T>{p.indicaciones}</T>}{ultima && titulo && <T t="nota">Último ejercicio: {titulo}, {fechaLegible(fechaClinica(ultima.completado_en), datos.hoy).toLowerCase()}</T>}</View>)}
        <View style={{ gap: 10 }}><T t="seccion" style={{ fontSize: 22, lineHeight: 27 }}>Descubre tu clínica</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}>{DESCUBRE.map((s) => (
            <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Leer más: ${SECCIONES[s].titulo}`} onPress={() => router.push(`/apartado/${s}`)} style={({ pressed }) => [{ width: 206, height: 190, borderRadius: 22, overflow: "hidden", justifyContent: "flex-end" }, pressed && { opacity: 0.88 }]}>
              <Foto n={SECCIONES[s].foto} style={StyleSheet.absoluteFill} /><LinearGradient colors={["rgba(15,39,51,0)", "rgba(15,39,51,0.92)"]} locations={[0.15, 0.75]} style={StyleSheet.absoluteFill} />
              <View style={{ padding: 14, gap: 8 }}><T t="seccion" c="#fff">{SECCIONES[s].titulo}</T><LeerMas claro /></View></Pressable>))}</ScrollView></View>
      </View>
    </ScrollView>
  );
}
