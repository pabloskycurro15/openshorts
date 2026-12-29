import { View } from "react-native";
import { color } from "@augevision/core";
import { useHoy } from "@/lib/sesion";
import { F, Hoja, Pantalla, T, Titular } from "@/ui/base";
import { TarjetaEjercicio } from "@/ui/ejercicio";
import { Personas } from "@/ui/personas";
export default function Ejercicios() {
  const hoy = useHoy();
  if (!hoy) return null;
  const pendientes = hoy.vigentes.filter((e) => e.situacion === "pendiente").length, hechos = hoy.vigentes.filter((e) => e.situacion === "hecho").length;
  const grupos = [["Para hoy", "pendiente"], ["Hechos hoy", "hecho"], ["Otros días", "descanso"]] as const;
  return (
    <Pantalla><Personas /><View><T t="saludo">{pendientes ? "Vamos a por ellos" : hoy.total ? "Todo hecho por hoy" : "Tu plan"}</T><Titular grande>Mis ejercicios</Titular></View>
      {!!hoy.total && <View style={{ flexDirection: "row", gap: 10 }}>{([[pendientes, "por hacer", "#EBCFE8", color.morado], [hechos, hechos === 1 ? "hecho" : "hechos", "#CFE0EC", color.azul900]] as const).map(([n, t, f, c]) => <View key={t} style={{ flex: 1, backgroundColor: f, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }}><T c={c} style={{ fontFamily: F.t, fontSize: 32, lineHeight: 36 }}>{n}</T><T t="fuerte" c={c}>{t}</T></View>)}</View>}
      {!hoy.vigentes.length && <Hoja><T>Cuando la clínica te asigne un tratamiento, tus ejercicios aparecerán aquí.</T></Hoja>}
      {!!hoy.pausados.length && <Hoja><T>{hoy.activos.length ? `«${hoy.pausados[0]!.titulo}» está en pausa.` : "Tu tratamiento está en pausa. No tienes que hacer ejercicios hasta que la clínica lo reanude."}</T></Hoja>}
      {grupos.map(([titulo, s]) => { const l = hoy.vigentes.filter((e) => e.situacion === s); return l.length ? <View key={s} style={{ gap: 10 }}><Titular>{titulo}</Titular>{l.map((e, i) => <TarjetaEjercicio key={e.id} e={e} n={i + 1} />)}</View> : null; })}
    </Pantalla>
  );
}
