import { View } from "react-native";
import { useHoy } from "@/lib/sesion";
import { Hoja, Pantalla, T } from "@/ui/base";
import { FilaEjercicio } from "@/ui/ejercicio";
export default function Ejercicios() {
  const hoy = useHoy();
  if (!hoy) return null;
  const grupos = [["Pendientes hoy", "pendiente"], ["Completados hoy", "hecho"], ["Otros días", "descanso"]] as const;
  return (
    <Pantalla><T t="titulo">Mis ejercicios</T>
      {!hoy.vigentes.length && <Hoja><T>Cuando la clínica te asigne un tratamiento, tus ejercicios aparecerán aquí.</T></Hoja>}
      {!!hoy.pausados.length && <Hoja><T>{hoy.activos.length ? `«${hoy.pausados[0]!.titulo}» está en pausa.` : "Tu tratamiento está en pausa. No tienes que hacer ejercicios hasta que la clínica lo reanude."}</T></Hoja>}
      {grupos.map(([titulo, s]) => { const l = hoy.vigentes.filter((e) => e.situacion === s); return l.length ? <View key={s} style={{ gap: 10 }}><T t="seccion">{titulo}</T>{l.map((e) => <FilaEjercicio key={e.id} e={e} />)}</View> : null; })}
    </Pantalla>
  );
}
