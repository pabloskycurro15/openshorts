import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import { color } from "@augevision/core";
import { Icono, T, Titular } from "./base";
// Muestras dibujadas por ordenador (scripts/videos-ejemplo.mjs), sin datos de nadie. Solo salen en la versión de pruebas.
const VER = Platform.OS === "web" && process.env.EXPO_PUBLIC_EJEMPLOS === "1";
const LISTA = [["cordon-de-brock", "Cordón de Brock"], ["seguimiento-en-ocho", "Seguimiento en ocho"]] as const;
function Reproductor({ ruta, titulo }: { ruta: string; titulo: string }) {
  const j = useVideoPlayer(ruta);
  // Cuando el reproductor ya está en pantalla: antes, el navegador ignora la orden.
  useEffect(() => { j.play(); }, [j]);
  return <VideoView player={j} nativeControls contentFit="contain" allowsPictureInPicture={false} accessibilityLabel={`Vídeo de ejemplo: ${titulo}`} style={{ width: "100%", height: "100%" }} />;
}
export function Ejemplos() {
  const [abierto, setAbierto] = useState<string | null>(null);
  if (!VER) return null;
  return (
    <View style={{ gap: 12 }}><View><T t="mano">Echa un vistazo</T><Titular>Así son los vídeos</Titular></View>
      {LISTA.map(([id, titulo]) => <View key={id} style={{ backgroundColor: color.blanco, borderRadius: 22, overflow: "hidden", boxShadow: "0 10px 24px -16px rgba(15,39,51,0.35)" }}>
        <View style={{ aspectRatio: 16 / 9, backgroundColor: color.noche }}>{abierto === id ? <Reproductor ruta={`/ejemplos/${id}.mp4`} titulo={titulo} /> :
          <Pressable accessibilityRole="button" accessibilityLabel={`Ver el vídeo de ejemplo: ${titulo}`} onPress={() => setAbierto(id)} style={{ width: "100%", height: "100%" }}><Image source={{ uri: `/ejemplos/${id}.jpg` }} resizeMode="cover" style={{ width: "100%", height: "100%" }} /></Pressable>}</View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}><View style={{ flex: 1 }}><T t="fuerte">{titulo}</T><T t="nota">Vídeo de ejemplo, 1 min</T></View>
          {abierto !== id && <Pressable accessible={false} tabIndex={-1} aria-hidden onPress={() => setAbierto(id)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: color.morado }}><Icono n="video" c="#fff" t={20} /><T t="fuerte" c="#fff">Ver vídeo</T></Pressable>}</View></View>)}
    </View>
  );
}
