import { View } from "react-native";
import { color } from "@augevision/core";
import { useHoy } from "@/lib/sesion";
import { F, Hoja, Pantalla, T, Titular } from "@/ui/base";
import { Ejemplos } from "@/ui/ejemplos";
import { FilaEjercicio } from "@/ui/ejercicio";
export default function Ejercicios() {
  const hoy = useHoy();
  if (!hoy) return null;
  const pendientes = hoy.vigentes.filter((e) => e.situacion === "pendiente").length, hechos = hoy.vigentes.filter((e) => e.situacion === "hecho").length;
  const grupos = [["Pendientes hoy", "pendiente"], ["Completados hoy", "hecho"], ["Otros días", "descanso"]] as const;
  return (
    <Pantalla><View><T t="mano">{pendientes ? "Vamos a por ellos" : hoy.total ? "Todo hecho por hoy" : "Tu plan"}</T><Titular grande>Mis ejercicios</Titular></View>
      {!!hoy.total && <View style={{ flexDirection: "row", gap: 10 }}>{([[pendientes, pendientes === 1 ? "pendiente" : "pendientes", color.ambarSuave, color.ambarTinta], [hechos, hechos === 1 ? "hecho" : "hechos", color.verdeSuave, "#1B5539"]] as const).map(([n, t, f, c]) => <View key={t} style={{ flex: 1, backgroundColor: f, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }}><T c={c} style={{ fontFamily: F.t, fontSize: 32, lineHeight: 36 }}>{n}</T><T t="fuerte" c={c}>{t}</T></View>)}</View>}
      {!hoy.vigentes.length && <Hoja><T>Cuando la clínica te asigne un tratamiento, tus ejercicios aparecerán aquí.</T></Hoja>}
      {!!hoy.pausados.length && <Hoja><T>{hoy.activos.length ? `«${hoy.pausados[0]!.titulo}» está en pausa.` : "Tu tratamiento está en pausa. No tienes que hacer ejercicios hasta que la clínica lo reanude."}</T></Hoja>}
      {grupos.map(([titulo, s]) => { const l = hoy.vigentes.filter((e) => e.situacion === s); return l.length ? <View key={s} style={{ gap: 10 }}><T t="seccion">{titulo}</T>{l.map((e) => <FilaEjercicio key={e.id} e={e} />)}</View> : null; })}
      {!hoy.vigentes.length && <Ejemplos />}
    </Pantalla>
  );
}
