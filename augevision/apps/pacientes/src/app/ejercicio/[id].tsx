import { useEventListener } from "expo";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { color, describirFrecuencia, modoPractica, uuid } from "@augevision/core";
import { useCompletar } from "@/lib/completar";
import { CON_EJEMPLOS } from "@/lib/ejemplo";
import { useHoy } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Estado, Hoja, Pantalla, T } from "@/ui/base";
import { Terminado } from "@/ui/terminado";

// Punto en el que se quedó cada vídeo, solo en memoria.
const posiciones = new Map<string, number>();

function Video({ ruta, solo }: { ruta: string; solo: boolean }) {
  const [fallo, setFallo] = useState(false), [listo, setListo] = useState(false), reintentos = useRef(0);
  const jugador = useVideoPlayer(null, (j) => { j.timeUpdateEventInterval = 1; j.staysActiveInBackground = false; });
  const cargar = useCallback(async () => {
    setFallo(false);
    if (CON_EJEMPLOS && ruta.startsWith("/ejemplos/")) { await jugador.replaceAsync({ uri: ruta }).catch(() => setFallo(true)); return; }
    // El enlace caduca a los 30 minutos y solo se firma si el ejercicio sigue en el plan.
    // El servidor responde con un enlace si el vídeo está en Cloudflare; si no, sigue en Supabase.
    const uri = (await supabase.rpc("enlace_video", { p_ruta: ruta })).data ?? (await supabase.storage.from("videos").createSignedUrl(ruta, 1800)).data?.signedUrl;
    if (!uri) { setFallo(true); return; }
    try { await jugador.replaceAsync({ uri, useCaching: false }); } catch { setFallo(true); }
  }, [ruta, jugador]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);
  useEventListener(jugador, "statusChange", ({ status }) => {
    if (status === "readyToPlay") { setListo(true); const p = posiciones.get(ruta); if (p && jugador.currentTime < 1) jugador.currentTime = p; }
    if (status === "error") { if (reintentos.current++ < 1) void cargar(); else setFallo(true); }
  });
  // Desde «Ver vídeo» arranca solo, y ya con el reproductor en pantalla: antes, el navegador ignora la orden.
  useEffect(() => { if (!solo || !listo) return; const t = setTimeout(() => jugador.play(), 150); return () => clearTimeout(t); }, [solo, listo, jugador]);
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
  const { id, ver } = useLocalSearchParams<{ id: string; ver?: string }>(), hoy = useHoy(), router = useRouter();
  const e = uuid.safeParse(id).success ? hoy?.vigentes.find((x) => x.id === id) : undefined;
  const { completar, ocupado, aviso, hecho } = useCompletar(e?.id);
  if (!hoy) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={color.morado} /></View>;
  if (!e) return <Pantalla arriba={false}><T t="titulo">Este ejercicio ya no está en tu plan</T><Boton onPress={() => router.navigate("/ejercicios")}>Ver mis ejercicios</Boton></Pantalla>;

  if (hecho) return <Terminado id={e.id} />;
  const pasos = e.instrucciones.split("\n").map((x) => x.trim()).filter(Boolean), porTiempo = modoPractica(e) === "tiempo", conVideo = !!e.videos && e.plan.estado === "activo";
  const datos = [porTiempo ? [`${e.duracion_min}`, e.duracion_min === 1 ? "minuto" : "minutos"] : [`${e.repeticiones}`, "repeticiones"], porTiempo ? null : [`${e.duracion_min}`, "min aprox."], [`${e.hecho}/${e.total}`, "hoy"]].filter((x) => !!x);
  return (
    <Pantalla arriba={false}><Stack.Screen options={{ title: "" }} />
      {conVideo && <View style={{ gap: 8 }}><T t="saludo">Primero, mira cómo se hace</T><Video key={e.id} ruta={e.videos!.ruta} solo={ver === "1"} /></View>}
      <View style={{ gap: 6 }}>{e.situacion !== "pendiente" && <Estado s={e.situacion} />}<T t="titulo">{e.titulo}</T>{!!e.descripcion && <T>{e.descripcion}</T>}</View>
      {e.situacion === "pendiente" && <Boton onPress={() => router.push({ pathname: "/practica/[id]", params: { id: e.id } })}>Hacer el ejercicio</Boton>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{datos.map(([n, l]) => <Hoja key={l} style={{ flexGrow: 1, gap: 0, paddingVertical: 10, paddingHorizontal: 12 }}><T t="titulo" style={{ fontSize: 21, lineHeight: 26 }}>{n}</T><T t="nota">{l}</T></Hoja>)}</View>
      {!!e.indicaciones && <View style={{ backgroundColor: color.morado100, borderRadius: 18, padding: 16, gap: 4 }}><T t="saludo">Indicación para ti</T><T>{e.indicaciones}</T></View>}
      {!!pasos.length && <View style={{ gap: 10 }}><T t="seccion">Cómo se hace</T>{pasos.map((x, i) => <View key={i} style={{ flexDirection: "row", gap: 12 }}>{pasos.length > 1 && <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color.azul100, alignItems: "center", justifyContent: "center" }}><T t="fuerte" maxFontSizeMultiplier={1.2}>{i + 1}</T></View>}<T style={{ flex: 1, paddingTop: 3 }}>{x}</T></View>)}</View>}
      <T t="nota">{describirFrecuencia(e.dias_semana, e.veces_dia)}.</T><Aviso>{aviso}</Aviso>
      {e.situacion === "pendiente" ? <Boton tipo="suave" onPress={() => void completar()} ocupado={ocupado}>{e.total > 1 ? `Completar sesión ${e.hecho + 1} de ${e.total}` : "Marcar como completado"}</Boton> : <Aviso bien>{e.situacion === "hecho" ? "Ya lo has completado hoy." : e.plan.estado === "pausado" ? "El tratamiento está en pausa." : "Hoy no toca este ejercicio."}</Aviso>}
    </Pantalla>
  );
}
