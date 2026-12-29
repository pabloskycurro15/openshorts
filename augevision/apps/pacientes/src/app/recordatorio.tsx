import { useState } from "react";
import { Linking, Platform, Pressable, Switch, View } from "react-native";
import { color, horaCorta, moverHora } from "@augevision/core";
import { registrarMovil, TEXTO_RECORDATORIO } from "@/lib/avisos";
import { useMascota, useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Boton, F, Hoja, Icono, Pantalla, T, Titular } from "@/ui/base";
import { Mascota } from "@/ui/mascota";
import { Marco } from "@/ui/ojos";

const Paso = ({ n, etiqueta, mover }: { n: "arriba" | "abajo"; etiqueta: string; mover: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} onPress={mover} style={({ pressed }) => ({ width: 76, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "#B9CFE0" : "#CFE0EC" })}><Icono n={n} c={color.azul900} t={22} /></Pressable>
);
/** La hora a la que Auge avisa. Se guarda con la ficha; el aviso lo da el móvil que tenga la app instalada. */
export default function RecordatorioDiario() {
  const { datos, personas, recargar } = useSesion(), m = useMascota(), p = datos?.paciente, guardada = horaCorta(p?.recordatorio);
  const [hora, setHora] = useState(guardada ?? "18:00"), [activo, setActivo] = useState(!!guardada), [espera, setEspera] = useState(false), [permiso, setPermiso] = useState(true), [aviso, setAviso] = useState<{ bien: boolean; t: string } | null>(null);
  if (!p || !m) return null;
  const nuevo = activo ? hora : null, cambia = nuevo !== guardada, mover = (h: number, min: number) => { setHora(moverHora(hora, h, min)); setAviso(null); };
  async function guardar() {
    setEspera(true); setAviso(null);
    if (nuevo && Platform.OS !== "web") setPermiso(await registrarMovil(true).catch(() => false));
    const { error } = await supabase.from("pacientes").update({ recordatorio: nuevo }).eq("id", p!.id);
    if (!error) await recargar();
    setAviso(error ? { bien: false, t: "No se ha podido guardar. Inténtalo de nuevo." } : { bien: true, t: nuevo ? `Guardado. Auge te avisará a las ${nuevo}.` : "Guardado. Auge no te avisará." });
    setEspera(false);
  }
  return (
    <Pantalla arriba={false}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: m.etapa === 5 ? 0 : -24 }}><Aparecer escala style={{ marginLeft: -8 }}><Mascota nivel={m.etapa} lado={136} {...m.viste} /></Aparecer>
        <View style={{ flex: 1 }}><T t="saludo">{personas.length > 1 ? `Para ${p.nombre}` : "Que no se te pase"}</T><Titular grande style={{ fontSize: 25, lineHeight: 30 }}>Auge te avisa cada día</Titular></View></View>
      <Marco style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><View style={{ flex: 1 }}><T t="fuerte">Recordatorio diario</T><T t="nota">Solo los días con ejercicios por hacer</T></View><Switch accessibilityLabel="Recordatorio diario" value={activo} onValueChange={(v) => { setActivo(v); setAviso(null); }} trackColor={{ true: color.morado, false: "#9FB5C0" }} thumbColor="#fff" {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})} /></View>
        {activo && <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 }}>
          <View style={{ alignItems: "center", gap: 4 }}><Paso n="arriba" etiqueta="Una hora más" mover={() => mover(1, 0)} /><T c={color.morado} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.t, fontSize: 52, lineHeight: 60 }}>{hora.slice(0, 2)}</T><Paso n="abajo" etiqueta="Una hora menos" mover={() => mover(-1, 0)} /></View>
          <T c={color.morado} accessible={false} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.t, fontSize: 48, lineHeight: 56 }}>:</T>
          <View style={{ alignItems: "center", gap: 4 }}><Paso n="arriba" etiqueta="Cinco minutos más" mover={() => mover(0, 5)} /><T c={color.morado} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.t, fontSize: 52, lineHeight: 60 }}>{hora.slice(3)}</T><Paso n="abajo" etiqueta="Cinco minutos menos" mover={() => mover(0, -5)} /></View>
        </View>}
        <Aviso bien={aviso?.bien}>{aviso?.t}</Aviso>
        <Boton onPress={() => void guardar()} ocupado={espera} desactivado={!cambia}>Guardar</Boton>
      </Marco>
      {!permiso && <Hoja><T>Los avisos están desactivados en los ajustes del móvil.</T><Boton tipo="suave" onPress={() => void Linking.openSettings()}>Abrir ajustes</Boton></Hoja>}
      {activo && <View style={{ gap: 8 }}><T t="fuerte">Así te llegará</T>
        <View accessible accessibilityLabel={`Aviso de Auge a las ${hora}: ${TEXTO_RECORDATORIO}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(255,255,255,0.86)", borderRadius: 22, padding: 12, boxShadow: "0 10px 26px -16px rgba(15,39,51,0.5)" }}>
          <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: color.morado100, alignItems: "center", justifyContent: "center", overflow: "hidden" }}><Mascota nivel={Math.min(m.etapa, 3)} lado={46} quieta {...m.viste} /></View>
          <View style={{ flex: 1 }}><T t="fuerte">Auge</T><T>{TEXTO_RECORDATORIO}</T></View><T t="nota">{hora}</T></View></View>}
      {Platform.OS === "web" && <Hoja><T t="fuerte">Sonará en el móvil</T><T>Desde esta página web no se pueden dar avisos. La hora queda guardada y el aviso sonará cuando tengas la app instalada en el móvil.</T></Hoja>}
    </Pantalla>
  );
}
