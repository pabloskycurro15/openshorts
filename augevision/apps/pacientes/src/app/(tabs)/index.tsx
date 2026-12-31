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
import { Avance, Aviso, Boton, DEGRADADO, F, Foto, Icono, LeerMas, Lente, Marca, T, Titular } from "@/ui/base";
import { ProximaCita } from "@/ui/cita";
import { CIELO_CLARO, Fondo } from "@/ui/fondo";
import { Mascota } from "@/ui/mascota";
import { Marco } from "@/ui/ojos";
import { Personas } from "@/ui/personas";
import { Vaiven } from "@/ui/vivo";

const DESCUBRE = ["tratamientos", "preguntas", "blog", "equipo", "instalaciones"] as const;
const MORADO_PUNTO = "#9A2F92";
/** Auge saluda desde el primer cuadro. Al pulsarla se ve cómo va creciendo; al pulsar el aviso, los ejercicios que faltan. */
function Saludo({ nombre, numero, total, hecho, sinPendientes }: { nombre: string; numero: string; total: number; hecho: number; sinPendientes: string }) {
  const m = useMascota(), router = useRouter(), estrecho = useWindowDimensions().width < 360, faltan = hecho < total;
  const texto = <Titular grande style={{ fontSize: estrecho ? 20 : 23, lineHeight: estrecho ? 25 : 28 }}>{faltan ? "Tienes ejercicios pendientes" : sinPendientes}</Titular>;
  return (
    <Marco style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
        {m && <Pressable accessibilityRole="button" accessibilityLabel="Ver cómo crece Auge, tu mascota" onPress={() => router.push("/mascota")} style={({ pressed }) => ({ marginLeft: -10, marginVertical: -4, transform: [{ scale: pressed ? 0.94 : 1 }] })}><Mascota nivel={m.etapa} lado={estrecho ? 104 : 132} {...m.viste} /></Pressable>}
        <View style={{ flex: 1, gap: 2 }}><T t="saludo" style={{ fontSize: 21, lineHeight: 26 }}>Hola, {nombre}</T>
          {faltan ? <Pressable accessibilityRole="button" accessibilityLabel="Tienes ejercicios pendientes. Ir a mis ejercicios" onPress={() => router.navigate("/ejercicios")} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{texto}<LeerMas>Ver ejercicios</LeerMas></Pressable> : texto}
          <T t="nota" style={{ marginTop: 2 }}>Paciente {numero}</T></View></View>
      {!!total && <View style={{ gap: 5 }}><Avance parte={hecho / total} /><T t="nota" style={{ textAlign: "center" }}>{hecho} de {total} hechos hoy</T></View>}
    </Marco>
  );
}
/** El tratamiento que ha asignado la clínica. Los ejercicios están en su pestaña. */
function Tratamiento({ p, ejercicios }: { p: Datos["planes"][number]; ejercicios: number }) {
  return (
    <Entrar orden={2}><Marco style={{ gap: 4 }}>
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
/** Puerta del juego: la foto real del equipo y el título. */
function EntradaJuego() {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Jugar a Misión Visión, un día en Augevisión" onPress={() => router.push("/juego")} style={({ pressed }) => ({ borderRadius: 26, overflow: "hidden", transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <Foto n="equipo" style={{ width: "100%", height: 240 }} />
      <LinearGradient colors={["rgba(63,16,59,0)", "rgba(63,16,59,0.94)"]} locations={[0.3, 0.82]} style={StyleSheet.absoluteFill} />
      <View style={{ position: "absolute", left: 18, right: 18, bottom: 16, flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
        <View style={{ flex: 1 }}><T t="saludo" c="#fff">El juego de tu clínica</T><T c="#fff" style={{ fontFamily: F.t, fontSize: 30, lineHeight: 35 }}>Misión Visión</T></View>
        <View style={{ backgroundColor: "#fff", borderRadius: 22, paddingHorizontal: 20, paddingVertical: 10 }}><T c={color.morado} style={{ fontFamily: F.b }}>Jugar</T></View></View>
    </Pressable>
  );
}
export default function Inicio() {
  const { width } = useWindowDimensions();
  const { datos, fallo, recargar } = useSesion(), hoy = useHoy(), router = useRouter(), m = useSafeAreaInsets();
  const [tirando, setTirando] = useState(false), [preguntar, setPreguntar] = useState(false);
  useEffect(() => { void puedePreguntar().then(setPreguntar); }, []);
  if (!datos || !hoy) return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>{fallo ? <><Aviso>No hay conexión. Comprueba tu red y vuelve a intentarlo.</Aviso><Boton onPress={() => void recargar()}>Reintentar</Boton></> : <ActivityIndicator color={color.morado} size="large" />}</View>;

  const { vigentes, total, hecho, activos, pausados } = hoy, planes = [...activos, ...pausados];
  const lunes = sumarDias(datos.hoy, 1 - diaSemana(datos.hoy)), semana = dias(datos.ejercicios, datos.planes, datos.hechas, lunes, sumarDias(lunes, 6));
  const sinPendientes = total ? "Has terminado por hoy" : activos.length ? "Hoy toca descansar" : pausados.length ? "Tu plan está en pausa" : "Tu plan está en camino";
  const logo = Math.min(Math.round(width * 0.54), 250);
  return (
    <View style={{ flex: 1, backgroundColor: CIELO_CLARO }}><StatusBar style="dark" /><Fondo />
      <ScrollView contentContainerStyle={{ paddingTop: m.top + 24, paddingBottom: 32, paddingHorizontal: 20, gap: 24, width: "100%", maxWidth: 640, alignSelf: "center" }} refreshControl={<RefreshControl tintColor={color.morado} refreshing={tirando} onRefresh={() => { setTirando(true); void recargar().finally(() => setTirando(false)); }} />}>
        <View style={{ gap: 20 }}>
          <View style={{ gap: 20 }}><Aparecer escala style={{ alignSelf: "center" }}><Marco radio={24} borde={3} segundos={11} style={{ paddingVertical: 12, paddingHorizontal: 14 }}><Marca ancho={logo} /></Marco></Aparecer>
            <Personas />
            <Saludo nombre={datos.paciente.nombre} numero={datos.paciente.numero} total={total} hecho={hecho} sinPendientes={sinPendientes} /></View>
          <Semana dias={semana} hoy={datos.hoy} />
        </View>
        <Entrar orden={2}><EntradaJuego /></Entrar>
        {planes.length ? planes.map((p) => <Tratamiento key={p.id} p={p} ejercicios={vigentes.filter((e) => e.tratamiento_id === p.id).length} />)
          : <Entrar orden={2}><Marco style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}><Lente n="cordon-de-brock" lado={84} /><View style={{ flex: 1 }}><T t="saludo">Ya casi está</T><Titular>Todavía no tienes ejercicios</Titular></View></View>
            <T>La clínica ya puede ver tu cuenta. En cuanto te asigne tu plan, aparecerá aquí.</T>
            <View style={{ backgroundColor: color.morado100, borderRadius: 16, padding: 12, alignItems: "center" }}><T t="saludo">Tu número de paciente</T><T selectable c={color.morado} style={{ fontFamily: F.t, fontSize: 25, lineHeight: 30 }}>{datos.paciente.numero}</T></View></Marco></Entrar>}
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
