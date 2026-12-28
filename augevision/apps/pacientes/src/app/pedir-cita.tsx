import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { color, errores, FRANJA_CITA, MOTIVO_CITA, peticionCita } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, Pantalla, T } from "@/ui/base";
import { TarjetaCita } from "@/ui/cita";

function Opciones<K extends string>({ titulo, opciones, valor, elegir, error }: { titulo: string; opciones: Record<K, string>; valor: K | null; elegir: (k: K) => void; error?: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={titulo} style={{ gap: 8 }}><T t="fuerte">{titulo}</T>{(Object.keys(opciones) as K[]).map((k) => { const si = valor === k; return (
      <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: si }} aria-checked={si} accessibilityLabel={opciones[k]} onPress={() => elegir(k)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: si ? color.morado : color.linea, backgroundColor: si ? "#F2E6F1" : color.blanco }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: si ? 7 : 2, borderColor: si ? color.morado : "#7F98A5", backgroundColor: color.blanco }} /><T style={{ flex: 1 }}>{opciones[k]}</T></Pressable>); })}
      {!!error && <T t="nota" c={color.morado900} accessibilityLiveRegion="polite">{error}</T>}</View>
  );
}
export default function PedirCita() {
  const { datos, recargar } = useSesion(), router = useRouter();
  const [motivo, setMotivo] = useState<keyof typeof MOTIVO_CITA | null>(null), [franja, setFranja] = useState<keyof typeof FRANJA_CITA | null>(null), [telefono, setTelefono] = useState(""), [comentario, setComentario] = useState("");
  const [err, setErr] = useState<Record<string, string>>({}), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false);
  if (!datos?.paciente) return null;
  if (datos.citas.some((c) => c.estado === "pendiente")) return <Pantalla arriba={false}><TarjetaCita citas={datos.citas} /><Boton tipo="suave" onPress={() => router.navigate("/clinica")}>Volver a la clínica</Boton></Pantalla>;
  async function pedir() {
    const d = peticionCita.safeParse({ motivo, franja, telefono, comentario });
    if (!d.success) { setErr(errores(d.error)); return; }
    setErr({}); setAviso(null); setEspera(true);
    const { error } = await supabase.from("solicitudes_cita").insert({ ...d.data, paciente_id: datos!.paciente!.id });
    // 23505: la petición anterior llegó aunque se perdiera la respuesta.
    if (error && error.code !== "23505") setAviso("No se ha podido enviar. Inténtalo de nuevo o llama a la clínica."); else await recargar();
    setEspera(false);
  }
  return (
    <Pantalla arriba={false}><T t="titulo">¿Qué necesitas?</T>
      <Opciones titulo="Motivo" opciones={MOTIVO_CITA} valor={motivo} elegir={setMotivo} error={err.motivo} />
      <Opciones titulo="¿Cuándo te viene mejor?" opciones={FRANJA_CITA} valor={franja} elegir={setFranja} error={err.franja} />
      <Campo etiqueta="Teléfono" value={telefono} onChangeText={setTelefono} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={20} error={err.telefono} ayuda="Solo lo usaremos para esta cita." />
      <Campo etiqueta="Algo que debamos saber (opcional)" value={comentario} onChangeText={setComentario} multiline maxLength={500} error={err.comentario} style={{ minHeight: 90, textAlignVertical: "top" }} />
      <Aviso>{aviso}</Aviso><Boton onPress={pedir} ocupado={espera}>Enviar petición</Boton>
    </Pantalla>
  );
}
