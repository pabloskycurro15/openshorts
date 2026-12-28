import { useMemo } from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { color, cumplimiento, dias, diaSemana, fechaLegible, INICIALES, sumarDias } from "@augevision/core";
import { useHoy, useSesion } from "@/lib/sesion";
import { DEGRADADO, F, Hoja, Pantalla, T } from "@/ui/base";
export default function Progreso() {
  const { datos } = useSesion(), hoy = useHoy();
  const v = useMemo(() => {
    if (!datos) return null;
    const inicio = sumarDias(datos.hoy, -27 - (diaSemana(datos.hoy) - 1) + 6), ds = dias(datos.ejercicios, datos.planes, datos.hechas, inicio, datos.hoy);
    const porDia = Map.groupBy ? Map.groupBy(datos.hechas, (h) => h.fecha) : datos.hechas.reduce((m, h) => m.set(h.fecha, [...(m.get(h.fecha) ?? []), h]), new Map<string, typeof datos.hechas>());
    return { ds, pct: cumplimiento(ds.map((d) => (d.fecha === datos.hoy ? { ...d, previstas: Math.min(d.previstas, d.hechas) } : d))), porDia: [...porDia].slice(0, 21) };
  }, [datos]);
  if (!datos || !v || !hoy) return null;
  const titulo = new Map(datos.ejercicios.map((e) => [e.id, e.titulo])), hueco = diaSemana(v.ds[0]!.fecha) - 1;
  return (
    <Pantalla><T t="titulo">Mi progreso</T>
      <Hoja><T t="seccion">{v.pct === null ? "Tu calendario empieza con el primer ejercicio" : `Has hecho el ${v.pct} % de lo previsto`}</T><T t="nota">Últimas semanas. {hoy.total - hoy.hecho > 0 ? `Hoy ${hoy.total - hoy.hecho === 1 ? "te queda 1 sesión" : `te quedan ${hoy.total - hoy.hecho} sesiones`}.` : hoy.total ? "Hoy lo has completado todo." : "Hoy no tienes nada pendiente."}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8 }}>
          {INICIALES.map((l) => <View key={l} style={{ width: "14.28%", alignItems: "center" }}><T t="nota">{l}</T></View>)}
          {Array.from({ length: hueco }, (_, i) => <View key={`h${i}`} style={{ width: "14.28%" }} />)}
          {v.ds.map((d) => { const todo = d.hechas > 0 && d.hechas >= d.previstas, parte = d.hechas > 0 && !todo, esHoy = d.fecha === datos.hoy, n = String(Number(d.fecha.slice(8))); return (
            <View key={d.fecha} accessible accessibilityLabel={`${fechaLegible(d.fecha, datos.hoy)}: ${d.previstas || d.hechas ? `${d.hechas} de ${d.previstas}` : "descanso"}`} style={{ width: "14.28%", alignItems: "center" }}>
              <LinearGradient colors={todo ? DEGRADADO : parte ? ["#D9C3DD", "#D9C3DD"] : [color.blanco, color.blanco]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: todo || parte ? 0 : esHoy ? 2 : d.previstas ? 1.5 : 0, borderColor: esHoy ? color.morado : "#9FB5C0" }}>
                <T c={todo ? "#fff" : d.previstas || parte ? color.tinta : color.tinta2} maxFontSizeMultiplier={1.2} style={{ fontSize: 16, fontFamily: todo || esHoy ? F.b : F.n }}>{n}</T></LinearGradient></View>); })}
        </View></Hoja>
      {v.porDia.length ? <View style={{ gap: 12 }}><T t="seccion">Historial</T>{v.porDia.map(([f, l]) => <Hoja key={f} style={{ gap: 4 }}><T t="fuerte">{fechaLegible(f, datos.hoy)}</T>{l.map((h) => <T key={h.id} t="nota" style={{ fontSize: 16 }}>{titulo.get(h.ejercicio_id) ?? "Ejercicio"}, {new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(h.completado_en))}</T>)}</Hoja>)}</View> : null}
    </Pantalla>
  );
}
