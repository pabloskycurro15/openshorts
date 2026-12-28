import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { color, CUESTIONARIO_DE, cuestionario, fechaClinica, fechaLegible, SECCIONES } from "@augevision/core";
import { useClinica, type Contenido } from "@/lib/clinica";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Foto, Hoja, Icono, Pantalla, T } from "@/ui/base";
import { Cuerpo, Espera } from "@/ui/clinica";

function Cuestionario({ x }: { x: Contenido }) {
  const { datos, recargar } = useSesion(), router = useRouter(), { grupos, orientacion, total } = cuestionario(x.cuerpo);
  const [marcados, setMarcados] = useState<string[]>([]), [espera, setEspera] = useState(false), [aviso, setAviso] = useState<string | null>(null), [enviado, setEnviado] = useState<number | null>(null);
  const previos = datos?.cuestionarios.filter((c) => c.contenido_id === x.id) ?? [];
  async function enviar() {
    setEspera(true); setAviso(null);
    const { error } = await supabase.rpc("registrar_cuestionario", { p_contenido: x.id, p_marcados: marcados });
    // 22023 y P0002 son mensajes escritos para el paciente.
    if (error) setAviso(error.code === "22023" || error.code === "P0002" ? error.message : "No se ha podido enviar. Inténtalo de nuevo."); else { setEnviado(marcados.length); setMarcados([]); await recargar(); }
    setEspera(false);
  }
  if (enviado !== null) return (
    <Hoja style={{ gap: 16 }}><T t="seccion">Enviado a tu clínica</T><T>Has marcado {enviado} de {total} signos.</T>{!!orientacion && <T>{orientacion}</T>}<T t="nota">Esto es una orientación, no un diagnóstico.</T>
      <Boton onPress={() => router.push("/pedir-cita")}>Pedir cita</Boton><Boton tipo="suave" onPress={() => setEnviado(null)}>Responder otra vez</Boton></Hoja>
  );
  return (
    <>
      <T>Marca lo que te ocurra a ti o a la persona que cuidas. Lo verá quien te atiende en la clínica.</T>
      {grupos.map((g) => <View key={g.titulo} style={{ gap: 8 }}>{!!g.titulo && <T t="seccion">{g.titulo}</T>}{g.opciones.map((o) => { const si = marcados.includes(o); return (
        <Pressable key={o} accessibilityRole="checkbox" accessibilityState={{ checked: si }} aria-checked={si} accessibilityLabel={o} onPress={() => setMarcados((m) => (si ? m.filter((y) => y !== o) : [...m, o]))}
          style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5, borderColor: si ? color.morado : color.linea, backgroundColor: si ? "#F2E6F1" : color.blanco }}>
          <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: si ? color.morado : "#7F98A5", backgroundColor: si ? color.morado : color.blanco, alignItems: "center", justifyContent: "center" }}>{si && <Icono n="hecho" c="#fff" t={18} />}</View><T style={{ flex: 1 }}>{o}</T></Pressable>); })}</View>)}
      <Aviso>{aviso}</Aviso>
      <Boton onPress={enviar} ocupado={espera}>{marcados.length === 1 ? "Enviar 1 signo" : `Enviar ${marcados.length} signos`}</Boton>
      {previos.length > 0 && <Hoja><T t="seccion">Tus respuestas anteriores</T>{previos.slice(0, 5).map((c) => <View key={c.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><T>{fechaLegible(fechaClinica(c.creado_en))}</T><T t="fuerte">{c.marcados.length} de {c.total}</T></View>)}</Hoja>}
    </>
  );
}
export default function Pagina() {
  const { seccion, slug } = useLocalSearchParams<{ seccion: string; slug: string }>(), { clinica } = useClinica(), router = useRouter();
  if (!clinica) return <Espera />;
  const x = clinica.contenidos.find((c) => c.seccion === seccion && c.slug === slug);
  if (!x) return <Pantalla arriba={false}><Aviso>Esta página ya no está disponible.</Aviso></Pantalla>;
  const test = CUESTIONARIO_DE[`${seccion}/${slug}`], hayTest = test && clinica.contenidos.some((c) => c.seccion === "cuestionarios" && c.slug === test), esTest = x.seccion === "cuestionarios";
  return (
    <Pantalla arriba={false}><Stack.Screen options={{ title: SECCIONES[x.seccion].corto }} />
      {!esTest && (x.imagen || x.seccion !== "preguntas") && <Foto n={x.imagen} semilla={x.titulo.length} lado={200} descrita={x.seccion === "equipo" ? `Retrato de ${x.titulo}` : undefined} style={{ width: "100%", borderRadius: 24, aspectRatio: x.seccion === "equipo" ? 1 : 16 / 10 }} />}
      <View style={{ gap: 8 }}><T t="titulo">{x.titulo}</T>{!!x.resumen && <T c={color.tinta2} style={{ fontSize: 19, lineHeight: 27 }}>{x.resumen}</T>}</View>
      {esTest ? <Cuestionario key={x.id} x={x} /> : <>
        {!!x.cuerpo && <View style={{ gap: 12 }}><Cuerpo texto={x.cuerpo} /></View>}
        {hayTest && <Boton onPress={() => router.push(`/contenido/cuestionarios/${test}`)}>Responder el cuestionario</Boton>}
        {(x.seccion === "problemas" || x.seccion === "tratamientos") && <Boton tipo="suave" onPress={() => router.push("/pedir-cita")}>Pedir cita</Boton>}</>}
    </Pantalla>
  );
}
