import { LinearGradient } from "expo-linear-gradient";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, modoPractica, reloj, uuid } from "@augevision/core";
import { fin, preparar, toque } from "@/lib/campana";
import { useCompletar } from "@/lib/completar";
import { useHoy, type EjercicioHoy } from "@/lib/sesion";
import { Aviso, Boton, F, FONDO_OSCURO, OjoDoble, Pantalla, T, Titular } from "@/ui/base";
import { Terminado } from "@/ui/terminado";

// Lo contado se guarda en memoria: si se vuelve atrás a mirar el vídeo, no se pierde.
const contado = new Map<string, number>();

function Practica({ e, id }: { e: EjercicioHoy; id: string }) {
  const m = useSafeAreaInsets(), { width, height } = useWindowDimensions(), router = useRouter(), { completar, ocupado, aviso, hecho } = useCompletar(id);
  const modo = modoPractica(e), meta = modo === "tiempo" ? e.duracion_min * 60 : e.repeticiones, clave = `${id}:${e.hecho}`;
  const [valor, setValor] = useState(() => contado.get(clave) ?? 0), [corre, setCorre] = useState(false), sonado = useRef(valor >= meta);
  const poner = (v: number) => { contado.set(clave, v); setValor(v); };
  // El tiempo se mide con la hora real: aunque el móvil frene la pantalla, no se atrasa.
  useEffect(() => {
    if (!corre) return;
    const inicio = Date.now() - (contado.get(clave) ?? 0) * 1000;
    const t = setInterval(() => { const v = Math.min(meta, (Date.now() - inicio) / 1000); contado.set(clave, v); setValor(v); if (v >= meta) setCorre(false); }, 200);
    void activateKeepAwakeAsync("practica").catch(() => {});
    return () => { clearInterval(t); void deactivateKeepAwake("practica").catch(() => {}); };
  }, [corre, clave, meta]);
  const lleno = valor >= meta;
  useEffect(() => { if (lleno && !sonado.current) fin(); sonado.current = lleno; }, [lleno]);
  if (hecho) return <Terminado id={id} />;

  const sumar = () => { preparar(); if (!lleno) { poner(valor + 1); if (valor + 1 < meta) toque(); } }, alternar = () => { preparar(); if (!lleno) setCorre(!corre); };
  const lado = Math.round(Math.min(width - 48, height * 0.4, 330)), guardar = () => { setCorre(false); contado.delete(clave); void completar(); };
  const frase = lleno ? "¡Conseguido!" : modo === "repeticiones" ? (valor ? "Muy bien, sigue así" : "Toca el ojo cada vez que lo hagas") : corre ? "Sigue, sin prisa" : valor ? "En pausa" : "Cuando quieras, empieza";
  return (
    <LinearGradient colors={FONDO_OSCURO} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}><StatusBar style="light" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, width: "100%", maxWidth: 520, alignSelf: "center", justifyContent: "space-between", alignItems: "center", gap: 14, paddingTop: m.top + 56, paddingBottom: m.bottom + 22, paddingHorizontal: 20 }}>
        <View style={{ alignItems: "center" }}><T t="mano" c={color.ambar}>Ahora te toca a ti</T><Titular grande claro style={{ textAlign: "center" }}>{e.titulo}</Titular></View>
        <Pressable accessibilityRole="button" accessibilityLabel={modo === "repeticiones" ? `Sumar una repetición. Llevas ${valor} de ${meta}` : `${corre ? "Pausar" : "Empezar"} el cronómetro. Quedan ${reloj(meta - valor)}`} onPress={modo === "repeticiones" ? sumar : alternar} style={({ pressed }) => ({ width: lado, height: lado, flexShrink: 0, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
          <OjoDoble lado={lado} hueco={0.7} progreso={valor / meta} girando={modo === "repeticiones" || corre}>
            <T c="#fff" maxFontSizeMultiplier={1} style={{ fontFamily: F.t, fontSize: Math.round(lado * (modo === "tiempo" ? 0.15 : meta > 99 ? 0.17 : 0.21)), lineHeight: Math.round(lado * 0.23), fontVariant: ["tabular-nums"] }}>{modo === "tiempo" ? reloj(meta - valor) : valor}</T>
            <T c="#C9DCE6" maxFontSizeMultiplier={1} style={{ fontFamily: F.s, fontSize: 15, lineHeight: 19 }}>{modo === "tiempo" ? (lleno ? "terminado" : "te queda") : `de ${meta}`}</T>
          </OjoDoble>
        </Pressable>
        <T t="mano" c={lleno ? color.ambar : "#F0D3EC"} accessibilityLiveRegion="polite" style={{ textAlign: "center", paddingLeft: 6 }}>{frase}</T>
        <View style={{ alignSelf: "stretch", gap: 10 }}><Aviso>{aviso}</Aviso>
          {lleno ? <Boton tipo="claro" ocupado={ocupado} onPress={guardar}>Guardar como hecho</Boton>
            : modo === "repeticiones" ? <Boton tipo="claro" onPress={sumar}>Una más</Boton> : <Boton tipo="claro" onPress={alternar}>{corre ? "Pausar" : valor ? "Seguir" : "Empezar"}</Boton>}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {modo === "repeticiones" ? <Boton tipo="noche" style={{ flex: 1 }} desactivado={!valor} onPress={() => poner(Math.max(0, valor - 1))}>Quitar una</Boton> : <Boton tipo="noche" style={{ flex: 1 }} desactivado={!valor} onPress={() => { setCorre(false); poner(0); }}>Volver a cero</Boton>}
            <Boton tipo="noche" style={{ flex: 1 }} onPress={() => { setCorre(false); if (router.canGoBack()) router.back(); else router.replace({ pathname: "/ejercicio/[id]", params: { id } }); }}>{e.videos ? "Ver el vídeo" : "Ver los pasos"}</Boton></View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}
export default function Pagina() {
  const { id } = useLocalSearchParams<{ id: string }>(), hoy = useHoy(), router = useRouter(), [inicial, setInicial] = useState<EjercicioHoy | null>(null);
  const e = uuid.safeParse(id).success ? hoy?.vigentes.find((x) => x.id === id) : undefined;
  // Se queda con la sesión con la que se empezó: al guardarla, el plan se recarga y ya no estaría pendiente.
  if (e?.situacion === "pendiente" && inicial?.id !== e.id) setInicial(e);
  if (!hoy) return <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator color={color.morado} /></View>;
  if (!inicial || inicial.id !== id) return <Pantalla arriba={false}><Stack.Screen options={{ headerTransparent: false, headerTintColor: color.morado, headerStyle: { backgroundColor: color.azul50 } }} /><T t="titulo">Hoy no te queda este ejercicio</T><Boton onPress={() => router.navigate("/ejercicios")}>Ver mis ejercicios</Boton></Pantalla>;
  return <Practica key={inicial.id} e={inicial} id={inicial.id} />;
}
