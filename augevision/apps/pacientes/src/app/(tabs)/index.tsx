import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, dias, diaSemana, fechaLegible, INICIALES, SECCIONES, sumarDias, type Dia } from "@augevision/core";
import { puedePreguntar, registrarMovil } from "@/lib/avisos";
import { esEjemplo } from "@/lib/ejemplo";
import { useHoy, useMascota, useSesion, type Datos } from "@/lib/sesion";
import { Aparecer, Entrar } from "@/ui/aparecer";
import { Avance, Aviso, Boton, DEGRADADO, F, Foto, Icono, LeerMas, Lente, Marca, OjoEsquina, T, Titular } from "@/ui/base";
import { ProximaCita } from "@/ui/cita";
import { CIELO_CLARO, Fondo } from "@/ui/fondo";
import { MascotaAsomada } from "@/ui/mascota";
import { Avatar, Marco } from "@/ui/ojos";
import { Vaiven } from "@/ui/vivo";

const DESCUBRE = ["tratamientos", "preguntas", "blog", "equipo", "instalaciones"] as const;
const MORADO_PUNTO = "#9A2F92";
/** Auge se asoma por encima del tratamiento y avisa. Solo sale si queda algo por hacer hoy. */
function AugeAvisa() {
  const m = useMascota(), router = useRouter(), ancho = Math.min(useWindowDimensions().width, 640) - 40, estrecho = ancho < 320;
  if (!m) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Auge te avisa: tienes ejercicios pendientes. Ir a mis ejercicios" onPress={() => router.navigate("/ejercicios")} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, zIndex: 1, paddingRight: 14, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: color.blanco, borderRadius: 20, paddingVertical: 12, paddingLeft: 16, paddingRight: 8, boxShadow: "0 6px 16px rgba(74,47,99,0.16)" }}>
        <View style={{ position: "absolute", right: -6, top: "50%", marginTop: -8, width: 16, height: 16, borderRadius: 4, backgroundColor: color.blanco, transform: [{ rotate: "45deg" }] }} />
        <Titular style={{ flex: 1, fontSize: estrecho ? 16 : 19, lineHeight: estrecho ? 21 : 25 }}>Tienes ejercicios pendientes</Titular>{!estrecho && <Icono n="ir" c={color.morado} t={16} />}</View>
      <MascotaAsomada nivel={m.etapa} lado={estrecho ? 136 : 164} />
    </Pressable>
  );
}
/** El tratamiento que ha asignado la clínica. Los ejercicios están en su pestaña. */
function Tratamiento({ p, ejercicios, avisa }: { p: Datos["planes"][number]; ejercicios: number; avisa: boolean }) {
  return (
    <Entrar orden={2}>{avisa && <AugeAvisa />}<Marco style={{ gap: 4 }}>
      <T t="saludo">{p.estado === "pausado" ? "Tratamiento en pausa" : "Tu tratamiento"}</T><Titular grande style={{ fontSize: 24, lineHeight: 29 }}>{p.titulo}</Titular>
      {!!p.indicaciones && <T>{p.indicaciones}</T>}
      <T t="nota">{ejercicios} {ejercicios === 1 ? "ejercicio" : "ejercicios"}{esEjemplo(p.id) ? ". Tratamiento de prueba" : ""}</T></Marco></Entrar>
  );
}
/** Los siete días. Entran uno detrás de otro, hoy respira y el punto morado late en los días con ejercicios por hacer. */
function Semana({ dias: ds, hoy }: { dias: Dia[]; hoy: string }) {
  const porHacer = (d: Dia) => d.previstas > d.hechas && d.fecha >= hoy;
  return (
    <Marco radio={22} style={{ paddingTop: 12, paddingBottom: 10, paddingHorizontal: 8, gap: 6 }}>
      <View style={{ flexDirection: "row" }}>{ds.map((d, i) => { const esHoy = d.fecha === hoy, hecho = d.hechas > 0 && d.hechas >= d.previstas; return (
        <Entrar key={d.fecha} orden={i} style={{ flex: 1 }}><View accessible accessibilityLabel={`${fechaLegible(d.fecha, hoy)}: ${d.previstas || d.hechas ? `${d.hechas} de ${d.previstas} sesiones` : "sin ejercicios"}`} style={{ alignItems: "center", gap: 4 }}>
          <T t="nota" c={esHoy ? color.morado : color.tinta2} maxFontSizeMultiplier={1.2} style={{ fontSize: 13, lineHeight: 16, fontFamily: esHoy ? F.b : F.n }}>{INICIALES[i]}</T>
          <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
            {esHoy && <Vaiven segundos={1.5} escala={1.2} brillo={0.15} style={{ position: "absolute", left: 0, top: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: color.morado300 }} />}
            <LinearGradient colors={hecho || esHoy ? DEGRADADO : [color.azul50, color.azul50]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" }}>
              {hecho ? <Icono n="hecho" c="#fff" t={19} /> : <T maxFontSizeMultiplier={1.2} c={esHoy ? "#fff" : color.tinta} style={{ fontSize: 15, lineHeight: 19, fontFamily: F.s }}>{Number(d.fecha.slice(8))}</T>}</LinearGradient></View>
          {porHacer(d) ? <Vaiven segundos={1.1} retraso={i * 0.25} escala={1.45} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MORADO_PUNTO }} /> : <View style={{ height: 8 }} />}
        </View></Entrar>); })}</View>
      {ds.some(porHacer) && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MORADO_PUNTO }} /><T t="nota" style={{ fontSize: 13, lineHeight: 17 }}>Día con ejercicios por hacer</T></View>}
    </Marco>
  );
}
export default function Inicio() {
  const { width } = useWindowDimensions();
  const { datos, fallo, recargar } = useSesion(), hoy = useHoy(), router = useRouter(), m = useSafeAreaInsets();
  const [tirando, setTirando] = useState(false), [preguntar, setPreguntar] = useState(false);
  useEffect(() => { void puedePreguntar().then(setPreguntar); }, []);
  if (!datos || !hoy) return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>{fallo ? <><Aviso>No hay conexión. Comprueba tu red y vuelve a intentarlo.</Aviso><Boton onPress={() => void recargar()}>Reintentar</Boton></> : <ActivityIndicator color={color.morado} size="large" />}</View>;

  const { vigentes, total, hecho, activos, pausados } = hoy, planes = [...activos, ...pausados], conPendientes = planes.find((p) => vigentes.some((e) => e.tratamiento_id === p.id && e.situacion === "pendiente"))?.id;
  const lunes = sumarDias(datos.hoy, 1 - diaSemana(datos.hoy)), semana = dias(datos.ejercicios, datos.planes, datos.hechas, lunes, sumarDias(lunes, 6));
  const mensaje = total ? (hecho >= total ? "Has terminado por hoy" : `${total - hecho === 1 ? "Te queda 1 sesión" : `Te quedan ${total - hecho} sesiones`}\u00a0hoy`) : activos.length ? "Hoy toca descansar" : pausados.length ? "Tu plan está en pausa" : "Tu plan está en camino";
  const logo = Math.min(Math.round(width * 0.54), 250);
  return (
    <View style={{ flex: 1, backgroundColor: CIELO_CLARO }}><StatusBar style="dark" /><Fondo />
      <ScrollView contentContainerStyle={{ paddingTop: m.top + 24, paddingBottom: 32, paddingHorizontal: 20, gap: 24, width: "100%", maxWidth: 640, alignSelf: "center" }} refreshControl={<RefreshControl tintColor={color.morado} refreshing={tirando} onRefresh={() => { setTirando(true); void recargar().finally(() => setTirando(false)); }} />}>
        <OjoEsquina arriba={m.top + 8} />
        <View style={{ gap: 20 }}>
          <View style={{ gap: 20 }}><Aparecer escala style={{ alignSelf: "center" }}><Marco radio={24} borde={3} segundos={11} style={{ paddingVertical: 12, paddingHorizontal: 14 }}><Marca ancho={logo} /></Marco></Aparecer>
            <Marco style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Elegir mi avatar" onPress={() => router.push("/avatar")} style={({ pressed }) => ({ alignItems: "center", gap: 3, transform: [{ scale: pressed ? 0.94 : 1 }] })}><Avatar id={datos.paciente!.avatar} lado={68} /><T t="nota" c={color.morado} style={{ fontSize: 13, lineHeight: 17, fontFamily: F.s }}>Mi avatar</T></Pressable>
                <View style={{ flex: 1 }}><T t="saludo" style={{ fontSize: 21, lineHeight: 26 }}>Hola, {datos.paciente!.nombre}</T><Titular grande style={{ fontSize: 23, lineHeight: 27 }}>{mensaje}</Titular><T t="nota">Paciente {datos.paciente!.numero}</T></View></View>
              {!!total && <View style={{ gap: 5 }}><Avance parte={hecho / total} /><T t="nota" style={{ textAlign: "center" }}>{hecho} de {total} hechos hoy</T></View>}
            </Marco></View>
          <Semana dias={semana} hoy={datos.hoy} />
        </View>
        {planes.length ? planes.map((p) => <Tratamiento key={p.id} p={p} ejercicios={vigentes.filter((e) => e.tratamiento_id === p.id).length} avisa={p.id === conPendientes} />)
          : <Entrar orden={2}><Marco style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}><Lente n="cordon-de-brock" lado={84} /><View style={{ flex: 1 }}><T t="saludo">Ya casi está</T><Titular>Todavía no tienes ejercicios</Titular></View></View>
            <T>La clínica ya puede ver tu cuenta. En cuanto te asigne tu plan, aparecerá aquí.</T>
            <View style={{ backgroundColor: color.morado100, borderRadius: 16, padding: 12, alignItems: "center" }}><T t="saludo">Tu número de paciente</T><T selectable c={color.morado} style={{ fontFamily: F.t, fontSize: 25, lineHeight: 30 }}>{datos.paciente!.numero}</T></View></Marco></Entrar>}
        {fallo && <Aviso>Sin conexión. Estás viendo la última información cargada.</Aviso>}
        <ProximaCita citas={datos.citas} />
        {preguntar && <Entrar orden={3}><Marco><T t="saludo">No te pierdas nada</T><Titular>Entérate cuando cambie tu plan</Titular><T>Te avisaremos solo si la clínica te asigna o modifica ejercicios.</T><Boton tipo="suave" onPress={() => void registrarMovil(true).finally(() => setPreguntar(false))}>Activar avisos</Boton></Marco></Entrar>}
        <View style={{ gap: 12 }}><View><T t="saludo">Echa un vistazo</T><Titular>Descubre tu clínica</Titular></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12, paddingBottom: 6 }}>{DESCUBRE.map((s, i) => (
            <Entrar key={s} orden={3 + i}><Pressable accessibilityRole="button" accessibilityLabel={`Leer más: ${SECCIONES[s].titulo}`} onPress={() => router.push(`/apartado/${s}`)} style={({ pressed }) => [{ width: 206, height: 190, borderRadius: 22, overflow: "hidden", justifyContent: "flex-end" }, pressed && { opacity: 0.88 }]}>
              <Vaiven segundos={9 + i} escala={1.09} style={StyleSheet.absoluteFill}><Foto n={SECCIONES[s].foto} style={{ width: "100%", height: "100%" }} /></Vaiven><LinearGradient colors={["rgba(15,39,51,0)", "rgba(15,39,51,0.92)"]} locations={[0.15, 0.75]} style={StyleSheet.absoluteFill} />
              <View style={{ padding: 14, gap: 8 }}><T t="seccion" c="#fff">{SECCIONES[s].titulo}</T><LeerMas claro /></View></Pressable></Entrar>))}</ScrollView></View>
      </ScrollView>
    </View>
  );
}
