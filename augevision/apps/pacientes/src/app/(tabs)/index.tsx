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
import { Aviso, Boton, Estado, F, FONDO_OSCURO, Foto, Hoja, Icono, LeerMas, Lente, OjoDoble, Ondas, T, Titular } from "@/ui/base";
import { Ejemplos } from "@/ui/ejemplos";
import { TarjetaCita } from "@/ui/cita";
import { CordonDeHoy, Siguiente } from "@/ui/ejercicio";

const DESCUBRE = ["tratamientos", "preguntas", "blog", "equipo", "instalaciones"] as const;
const MORADO_PUNTO = "#9A2F92";
export default function Inicio() {
  const { width } = useWindowDimensions();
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
      <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ paddingTop: m.top + 14, paddingBottom: 92, paddingHorizontal: 16, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" }}>
        <Ondas ancho={width} alto={78} />
        <View style={{ width: "100%", maxWidth: 608, alignSelf: "center", alignItems: "center", gap: 14 }}>
          <Aparecer escala><OjoDoble lado={width < 360 ? 148 : 168} progreso={total ? hecho / total : 1}>
            {total ? <View accessible accessibilityLabel={`${hecho} de ${total} completados hoy`}><T c="#fff" maxFontSizeMultiplier={1.1} style={{ fontSize: total > 9 ? 20 : 27, lineHeight: 32, fontFamily: F.t }}>{hecho}/{total}</T></View> : <Icono n="reloj" c={color.ambar} t={34} />}
          </OjoDoble></Aparecer>
          <View style={{ alignItems: "center" }}><T t="mano" c={color.ambar} style={{ fontSize: 28, lineHeight: 32, textAlign: "center" }}>Hola, {datos.paciente!.nombre}</T><Titular grande claro style={{ textAlign: "center", fontSize: 27 }}>{mensaje}</Titular></View>
          <View style={{ alignSelf: "stretch", backgroundColor: color.blanco, borderRadius: 20, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 10, gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>{semana.map((d, i) => { const esHoy = d.fecha === datos.hoy, hecho_ = d.hechas > 0 && d.hechas >= d.previstas, toca = d.previstas > 0 && !hecho_; return (
              <View key={d.fecha} accessible accessibilityLabel={`${fechaLegible(d.fecha, datos.hoy)}: ${d.previstas || d.hechas ? `${d.hechas} de ${d.previstas} sesiones` : "sin ejercicios"}`} style={{ alignItems: "center", gap: 3 }}>
                <T t="nota" c={esHoy ? color.morado : color.tinta2} maxFontSizeMultiplier={1.2} style={{ fontSize: 13, lineHeight: 16, fontFamily: esHoy ? F.b : F.n }}>{INICIALES[i]}</T>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: hecho_ ? color.verde : esHoy ? color.azul900 : color.azul50 }}>
                  {hecho_ ? <Icono n="hecho" c="#fff" t={18} /> : <T maxFontSizeMultiplier={1.2} c={esHoy ? "#fff" : color.tinta} style={{ fontSize: 15, lineHeight: 19, fontFamily: F.s }}>{Number(d.fecha.slice(8))}</T>}</View>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: toca ? MORADO_PUNTO : "transparent" }} />
              </View>); })}</View>
            {semana.some((d) => d.previstas > d.hechas) && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: MORADO_PUNTO }} /><T t="nota" style={{ fontSize: 13, lineHeight: 17 }}>Día con ejercicios por hacer</T></View>}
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
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Titular>Para hoy</Titular><Estado s={pendientes.length ? "pendiente" : "hecho"} texto={pendientes.length ? `${pendientes.length} ${pendientes.length === 1 ? "pendiente" : "pendientes"}` : "Todo hecho"} /></View>
          <CordonDeHoy lista={[...pendientes, ...vigentes.filter((e) => e.situacion === "hecho")]} /></View>}
        <Ejemplos />
        <TarjetaCita citas={datos.citas} soloSiHay />
        {preguntar && <Hoja><T t="seccion">Entérate cuando cambie tu plan</T><T>Te avisaremos solo si la clínica te asigna o modifica ejercicios.</T><Boton tipo="suave" onPress={() => void registrarMovil(true).finally(() => setPreguntar(false))}>Activar avisos</Boton></Hoja>}
        {[...activos, ...pausados].map((p) => <View key={p.id} style={{ backgroundColor: color.morado100, borderRadius: 20, padding: 16, gap: 4 }}><T t="mano">{p.estado === "pausado" ? "Tratamiento en pausa" : "Tu tratamiento"}</T><T t="seccion">{p.titulo}</T>{!!p.indicaciones && <T>{p.indicaciones}</T>}{ultima && titulo && <T t="nota">Último ejercicio: {titulo}, {fechaLegible(fechaClinica(ultima.completado_en), datos.hoy).toLowerCase()}</T>}</View>)}
        <View style={{ gap: 10 }}><Titular>Descubre tu clínica</Titular>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}>{DESCUBRE.map((s) => (
            <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Leer más: ${SECCIONES[s].titulo}`} onPress={() => router.push(`/apartado/${s}`)} style={({ pressed }) => [{ width: 206, height: 190, borderRadius: 22, overflow: "hidden", justifyContent: "flex-end" }, pressed && { opacity: 0.88 }]}>
              <Foto n={SECCIONES[s].foto} style={StyleSheet.absoluteFill} /><LinearGradient colors={["rgba(15,39,51,0)", "rgba(15,39,51,0.92)"]} locations={[0.15, 0.75]} style={StyleSheet.absoluteFill} />
              <View style={{ padding: 14, gap: 8 }}><T t="seccion" c="#fff">{SECCIONES[s].titulo}</T><LeerMas claro /></View></Pressable>))}</ScrollView></View>
      </View>
    </ScrollView>
  );
}
