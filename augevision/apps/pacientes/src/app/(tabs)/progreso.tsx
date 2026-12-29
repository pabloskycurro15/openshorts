import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { color, cumplimiento, dias, diaSemana, fechaLegible, INICIALES, mesDe, nombreMes, previstas, racha, sumarDias } from "@augevision/core";
import { useHoy, useMascota, useSesion } from "@/lib/sesion";
import { Aparecer, Entrar } from "@/ui/aparecer";
import { Avance, DEGRADADO, F, Hoja, Icono, LeerMas, Pantalla, T, Titular } from "@/ui/base";
import { Lineas } from "@/ui/fondo";
import { Mascota } from "@/ui/mascota";
import { Avatar, Marco } from "@/ui/ojos";
import { Personas } from "@/ui/personas";
import { Vaiven } from "@/ui/vivo";

const hora = (f: string) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(f)), PUNTO = "#9A2F92";
/** El título, con Auge al lado: crece con los días completos y lleva a su pantalla. */
function Cabecera() {
  const m = useMascota(), router = useRouter(), ancho = Math.min(useWindowDimensions().width, 640) - 40, estrecho = ancho < 320, lado = Math.min(Math.round(ancho * 0.5), 200);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
      <View style={{ flex: 1, gap: 8 }}><View><T t="saludo">Así vas</T><Titular grande style={estrecho ? { fontSize: 22, lineHeight: 28 } : undefined}>Mi progreso</Titular></View>
        {m && <><Avance parte={m.parte} alto={10} /><T t="nota" c={color.tinta}>{m.meta}</T><Pressable accessibilityRole="button" accessibilityLabel="Ver cómo crece Auge, tu mascota" onPress={() => router.push("/mascota")}><LeerMas>Ver a Auge</LeerMas></Pressable></>}</View>
      {m && <Pressable accessible={false} tabIndex={-1} onPress={() => router.push("/mascota")} style={{ marginTop: m.etapa === 5 ? 0 : -14 }}><Aparecer escala><Mascota nivel={m.etapa} lado={lado} {...m.viste} /></Aparecer></Pressable>}
    </View>
  );
}
export default function Progreso() {
  const { datos } = useSesion(), hoy = useHoy(), [paso, setPaso] = useState(0), [elegido, setElegido] = useState<string | null>(null);
  const v = useMemo(() => {
    if (!datos) return null;
    const desde = mesDe(datos.hoy, paso), hasta = sumarDias(mesDe(datos.hoy, paso + 1), -1), calcular = (a: string, b: string) => dias(datos.ejercicios, datos.planes, datos.hechas, a, b);
    // Hoy solo cuenta cuando está completo: a media mañana no baja el porcentaje, ni lo sube de más.
    const ds = calcular(desde, hasta), pasados = ds.filter((d) => d.fecha < datos.hoy || (d.fecha === datos.hoy && d.hechas >= d.previstas));
    return { desde, ds, pct: cumplimiento(pasados), completos: ds.filter((d) => d.hechas > 0 && d.hechas >= d.previstas).length, previstos: ds.filter((d) => d.previstas > 0 || d.hechas > 0).length, racha: racha(calcular(sumarDias(datos.hoy, -60), datos.hoy)) };
  }, [datos, paso]);
  if (!datos || !v || !hoy) return null;
  const titulo = new Map(datos.ejercicios.map((e) => [e.id, e.titulo])), plan = new Map(datos.planes.map((p) => [p.id, p])), avatar = datos.paciente.avatar, dia = elegido && elegido.startsWith(v.desde.slice(0, 7)) ? elegido : paso === 0 ? datos.hoy : null;
  const tocan = dia ? datos.ejercicios.map((e) => ({ e, n: previstas(e, plan.get(e.tratamiento_id), dia), h: datos.hechas.filter((x) => x.ejercicio_id === e.id && x.fecha === dia) })).filter((x) => x.n || x.h.length) : [];
  const mover = (n: number) => { setPaso(paso + n); setElegido(null); };
  const Flecha = ({ n, nombre, puede }: { n: -1 | 1; nombre: string; puede: boolean }) => <Pressable accessibilityRole="button" accessibilityLabel={nombre} accessibilityState={{ disabled: !puede }} disabled={!puede} onPress={() => mover(n)} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)", opacity: puede ? 1 : 0.35 }}><Icono n={n < 0 ? "volver" : "ir"} c="#fff" t={20} /></Pressable>;
  return (
    <Pantalla><Personas /><Cabecera />
      <View style={{ flexDirection: "row", gap: 8 }}>{([[String(v.racha), v.racha === 1 ? "día seguido" : "días seguidos"], [String(v.completos), v.completos === 1 ? "día completo" : "días completos"], [v.pct === null ? "–" : `${v.pct} %`, "de lo previsto"]] as const).map(([n, t], i) => (
        <Entrar key={i} orden={i} style={{ flex: 1 }}><LinearGradient colors={i === 1 ? ["#4B4B86", color.morado500] : i ? [color.morado500, color.morado] : [color.azul700, "#4B6FA0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 18, paddingVertical: 12, paddingHorizontal: 8, alignItems: "center" }}><T c="#fff" maxFontSizeMultiplier={1.2} style={{ fontFamily: F.t, fontSize: 27, lineHeight: 32 }}>{n}</T><T t="nota" c="#F2E6F1" style={{ fontSize: 13, lineHeight: 16, textAlign: "center" }}>{t}</T></LinearGradient></Entrar>))}</View>
      <Entrar orden={3}><Marco style={{ padding: 0, gap: 0, overflow: "hidden" }}>
        <LinearGradient colors={[color.azul900, "#4B2F63", color.morado]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingVertical: 14, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, overflow: "hidden" }}>
          <Lineas ancho={360} alto={78} claras />
          <Flecha n={-1} nombre="Mes anterior" puede={paso > -1} /><View style={{ flex: 1, alignItems: "center" }}><T t="saludo" c={color.cielo}>Tu calendario</T><Titular claro accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>{nombreMes(v.desde)}</Titular></View><Flecha n={1} nombre="Mes siguiente" puede={paso < 1} /></LinearGradient>
        <View style={{ padding: 10, gap: 8 }}>
          <View style={{ flexDirection: "row" }}>{INICIALES.map((l) => <T key={l} t="nota" style={{ width: "14.28%", textAlign: "center", fontFamily: F.b }}>{l}</T>)}</View>
          <View key={v.desde} style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 4 }}>
            {Array.from({ length: diaSemana(v.desde) - 1 }, (_, i) => <View key={`h${i}`} style={{ width: "14.28%" }} />)}
            {v.ds.map((d, i) => { const todo = d.hechas > 0 && d.hechas >= d.previstas, parte = d.hechas > 0 && !todo, esHoy = d.fecha === datos.hoy, futuro = d.fecha >= datos.hoy, sel = d.fecha === dia; return (
              <Entrar key={d.fecha} orden={Math.floor(i / 7)} style={{ width: "14.28%", padding: 1.500 }}><Pressable accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={`${fechaLegible(d.fecha, datos.hoy)}: ${d.previstas || d.hechas ? `${d.hechas} de ${d.previstas}` : "descanso"}`} onPress={() => setElegido(d.fecha)} style={{ height: 56, borderRadius: 13, alignItems: "center", paddingTop: 4, gap: 2, backgroundColor: esHoy ? color.morado100 : d.previstas || d.hechas ? color.azul50 : "transparent", borderWidth: 2, borderColor: sel ? color.morado : "transparent" }}>
                <T c={esHoy ? color.morado : d.previstas || d.hechas ? color.tinta : color.tinta2} maxFontSizeMultiplier={1.1} style={{ fontSize: 13, lineHeight: 16, fontFamily: esHoy || todo ? F.b : F.n }}>{Number(d.fecha.slice(8))}</T>
                <View style={{ height: 28, alignItems: "center", justifyContent: "center" }}>{todo ? <Avatar id={avatar} lado={28} />
                  : parte ? <View style={{ width: 26, height: 26, borderRadius: 13, overflow: "hidden", backgroundColor: color.morado300, alignItems: "center", justifyContent: "center" }}><LinearGradient colors={DEGRADADO} style={[StyleSheet.absoluteFill, { top: `${100 - Math.round((d.hechas / d.previstas) * 100)}%` }]} /><T c="#fff" maxFontSizeMultiplier={1} style={{ fontSize: 11, lineHeight: 14, fontFamily: F.b }}>{d.hechas}/{d.previstas}</T></View>
                  : d.previstas ? futuro ? <Vaiven segundos={1.3} retraso={i * 0.2} escala={1.4}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PUNTO }} /></Vaiven> : <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#8DA6B2" }} /> : null}</View>
              </Pressable></Entrar>); })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 14, rowGap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><Avatar id={avatar} lado={18} /><T t="nota" style={{ fontSize: 13 }}>Completo</T></View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><LinearGradient colors={["#CFA3CB", color.morado]} locations={[0.5, 0.5]} style={{ width: 16, height: 16, borderRadius: 8 }} /><T t="nota" style={{ fontSize: 13 }}>A medias</T></View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PUNTO }} /><T t="nota" style={{ fontSize: 13 }}>Por hacer</T></View>
          </View>
          {!!v.previstos && <View style={{ gap: 5, paddingHorizontal: 4, paddingBottom: 4 }}><Avance parte={v.completos / v.previstos} /><T t="nota" style={{ textAlign: "center" }}>{v.completos} de {v.previstos} días del mes completos</T></View>}
        </View></Marco></Entrar>
      {dia && <Hoja style={{ gap: 6 }}><T t="saludo">{fechaLegible(dia, datos.hoy)}</T>{tocan.length ? tocan.map(({ e, n, h }) => <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 34 }}>
        <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: h.length && h.length >= n ? color.morado : color.azul100 }}>{h.length && h.length >= n ? <Icono n="hecho" c="#fff" t={16} /> : <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: PUNTO }} />}</View>
        <View style={{ flex: 1 }}><T t="fuerte">{e.titulo}</T><T t="nota">{h.length ? `Hecho a las ${h.map((x) => hora(x.completado_en)).reverse().join(" y ")}` : dia < datos.hoy ? "No se hizo" : "Por hacer"}</T></View></View>) : <T>Día de descanso. No hay ejercicios.</T>}</Hoja>}
      {!!datos.hechas.length && <View style={{ gap: 10 }}><Titular>Historial</Titular><Hoja style={{ gap: 12 }}>{datos.hechas.slice(0, 12).map((h) => <View key={h.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Avatar id={avatar} lado={30} /><View style={{ flex: 1 }}><T t="fuerte">{titulo.get(h.ejercicio_id) ?? "Ejercicio"}</T><T t="nota">{fechaLegible(h.fecha, datos.hoy)}, {hora(h.completado_en)}</T></View></View>)}</Hoja></View>}
    </Pantalla>
  );
}
