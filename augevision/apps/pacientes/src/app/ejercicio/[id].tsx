import { useEventListener } from "expo";
import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { color, describirFrecuencia, uuid } from "@augevision/core";
import { useHoy, useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Boton, Estado, Hoja, Iris, Pantalla, T } from "@/ui/base";

// Punto en el que se quedó cada vídeo, solo en memoria.
const posiciones = new Map<string, number>();

function Video({ ruta }: { ruta: string }) {
  const [fallo, setFallo] = useState(false), [listo, setListo] = useState(false), reintentos = useRef(0);
  const jugador = useVideoPlayer(null, (j) => { j.timeUpdateEventInterval = 1; j.staysActiveInBackground = false; });
  const cargar = useCallback(async () => {
    setFallo(false);
    // El enlace caduca a los 30 minutos y solo se firma si el ejercicio sigue en el plan.
    const { data } = await supabase.storage.from("videos").createSignedUrl(ruta, 1800);
    if (!data) { setFallo(true); return; }
    try { await jugador.replaceAsync({ uri: data.signedUrl, useCaching: false }); } catch { setFallo(true); }
  }, [ruta, jugador]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);
  useEventListener(jugador, "statusChange", ({ status }) => {
    if (status === "readyToPlay") { setListo(true); const p = posiciones.get(ruta); if (p && jugador.currentTime < 1) jugador.currentTime = p; }
    if (status === "error") { if (reintentos.current++ < 1) void cargar(); else setFallo(true); }
  });
  useEventListener(jugador, "timeUpdate", ({ currentTime }) => { if (currentTime > 1) posiciones.set(ruta, currentTime); });
  useEventListener(jugador, "playToEnd", () => { posiciones.delete(ruta); });
  return (
    <View style={{ aspectRatio: 16 / 9, borderRadius: 16, overflow: "hidden", backgroundColor: color.noche }}>
      <VideoView player={jugador} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }} allowsPictureInPicture={false} accessibilityLabel="Vídeo del ejercicio" style={{ width: "100%", height: "100%" }} />
      {(!listo || fallo) && <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: color.noche, gap: 12, padding: 16 }}>{fallo ? <><T c="#fff">No se ha podido cargar el vídeo.</T><Boton tipo="claro" onPress={() => { reintentos.current = 0; void cargar(); }}>Reintentar</Boton></> : <ActivityIndicator color="#fff" />}</View>}
    </View>
  );
}

export default function Ejercicio() {
  const { id } = useLocalSearchParams<{ id: string }>(), { recargar } = useSesion(), hoy = useHoy(), router = useRouter();
  const [espera, setEspera] = useState(false), [aviso, setAviso] = useState<string | null>(null), [recien, setRecien] = useState(false);
  const intento = useRef<string | null>(null);
  const e = uuid.safeParse(id).success ? hoy?.vigentes.find((x) => x.id === id) : undefined;
  if (!hoy) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={color.morado} /></View>;
  if (!e) return <Pantalla arriba={false}><T t="titulo">Este ejercicio ya no está en tu plan</T><Boton onPress={() => router.navigate("/ejercicios")}>Ver mis ejercicios</Boton></Pantalla>;

  async function completar() {
    setEspera(true); setAviso(null);
    // Mismo identificador en los reintentos: si el primero llegó, no se cuenta dos veces.
    intento.current ??= Crypto.randomUUID();
    const { error } = await supabase.rpc("registrar_realizacion", { p_ejercicio: e!.id, p_id: intento.current });
    if (error) setAviso(error.code === "22023" || error.code === "P0002" ? error.message : "No se ha podido guardar. Comprueba la conexión y vuelve a intentarlo.");
    else { intento.current = null; if (Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await recargar(); setRecien(true); }
    setEspera(false);
  }
  const siguiente = hoy.vigentes.find((x) => x.situacion === "pendiente" && x.id !== e.id), pasos = e.instrucciones.split("\n").map((x) => x.trim()).filter(Boolean);
  if (recien) return (
    <Pantalla arriba={false} contenido={{ alignItems: "stretch", paddingTop: 24 }}><Stack.Screen options={{ title: "" }} />
      <View style={{ alignItems: "center", gap: 16 }}><Aparecer escala><Iris lado={176} fibras={150} pupila={0.42} progreso={hoy.total ? hoy.hecho / hoy.total : 1} claro={color.azul} oscuro={color.morado} apagado="#BACCD5"><T t="titulo">{hoy.hecho}/{hoy.total}</T></Iris></Aparecer>
        <T t="titulo" style={{ textAlign: "center" }} accessibilityLiveRegion="polite">{hoy.hecho >= hoy.total ? "Has terminado por hoy" : "Ejercicio completado"}</T><T style={{ textAlign: "center" }}>La clínica ya puede ver que lo has hecho.</T></View>
      {siguiente && <Boton onPress={() => router.replace({ pathname: "/ejercicio/[id]", params: { id: siguiente.id } })}>{`Siguiente: ${siguiente.titulo}`}</Boton>}<Boton tipo="suave" onPress={() => router.dismissTo("/")}>Ir al inicio</Boton></Pantalla>
  );
  return (
    <Pantalla arriba={false}><Stack.Screen options={{ title: "" }} />
      {e.videos && e.plan.estado === "activo" && <Video key={e.id} ruta={e.videos.ruta} />}
      <View style={{ gap: 6 }}><Estado s={e.situacion} texto={e.situacion === "pendiente" && e.total > 1 ? `Pendiente, ${e.hecho} de ${e.total}` : undefined} /><T t="titulo">{e.titulo}</T>{!!e.descripcion && <T>{e.descripcion}</T>}</View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{[[`${e.duracion_min}`, e.duracion_min === 1 ? "minuto" : "minutos"], [`${e.repeticiones}`, e.repeticiones === 1 ? "repetición" : "repeticiones"], [`${e.hecho}/${e.total}`, "hoy"]].map(([n, l]) => <Hoja key={l} style={{ flexGrow: 1, gap: 0, paddingVertical: 10, paddingHorizontal: 12 }}><T t="titulo" style={{ fontSize: 21, lineHeight: 26 }}>{n}</T><T t="nota">{l}</T></Hoja>)}</View>
      {!!e.indicaciones && <View style={{ backgroundColor: color.morado100, borderRadius: 18, padding: 16, gap: 4 }}><T t="mano">Indicación para ti</T><T>{e.indicaciones}</T></View>}
      {!!pasos.length && <View style={{ gap: 10 }}><T t="seccion">Cómo se hace</T>{pasos.map((x, i) => <View key={i} style={{ flexDirection: "row", gap: 12 }}>{pasos.length > 1 && <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color.azul100, alignItems: "center", justifyContent: "center" }}><T t="fuerte" maxFontSizeMultiplier={1.2}>{i + 1}</T></View>}<T style={{ flex: 1, paddingTop: 3 }}>{x}</T></View>)}</View>}
      <T t="nota">{describirFrecuencia(e.dias_semana, e.veces_dia)}.</T><Aviso>{aviso}</Aviso>
      {e.situacion === "pendiente" ? <Boton onPress={completar} ocupado={espera}>{e.total > 1 ? `Completar sesión ${e.hecho + 1} de ${e.total}` : "Marcar como completado"}</Boton> : <Aviso bien>{e.situacion === "hecho" ? "Ya lo has completado hoy." : e.plan.estado === "pausado" ? "El tratamiento está en pausa." : "Hoy no toca este ejercicio."}</Aviso>}
    </Pantalla>
  );
}
