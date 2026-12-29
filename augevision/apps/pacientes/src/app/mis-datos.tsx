import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { color, fechaClinica, fechaLegible, TIPO_SOLICITUD } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, Hoja, Icono, Pantalla, T } from "@/ui/base";
type Tipo = keyof typeof TIPO_SOLICITUD;
const ESTADO = { recibida: "Recibida", en_curso: "En curso", resuelta: "Resuelta", denegada: "No procede" };
export default function MisDatos() {
  const { datos, personas } = useSesion(), id = datos?.paciente.id, varias = personas.length > 1;
  const [tipo, setTipo] = useState<Tipo | null>(null), [detalle, setDetalle] = useState(""), [res, setRes] = useState<{ bien: boolean; t: string } | null>(null), [espera, setEspera] = useState(false);
  const [lista, setLista] = useState<{ id: string; tipo: Tipo; estado: keyof typeof ESTADO; respuesta: string | null; creada_en: string }[]>([]);
  const cargar = useCallback(async () => { if (!id) return; const { data } = await supabase.from("solicitudes_privacidad").select("id, tipo, estado, respuesta, creada_en").eq("paciente_id", id).order("creada_en", { ascending: false }); setLista(data ?? []); }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);
  async function enviar() {
    if (!tipo || !id) return;
    setEspera(true); const { error } = await supabase.from("solicitudes_privacidad").insert({ paciente_id: id, tipo, detalle: detalle.trim().slice(0, 2000) }); setEspera(false);
    setRes(error ? { bien: false, t: error.code === "23505" ? "Ya tienes una solicitud igual en trámite." : "No se ha podido enviar. Inténtalo de nuevo." } : { bien: true, t: "Solicitud enviada. La clínica te responderá aquí en un plazo máximo de un mes." });
    if (!error) { setTipo(null); setDetalle(""); await cargar(); }
  }
  return (
    <Pantalla arriba={false}><T>Elige qué quieres hacer con {varias ? `los datos de ${datos?.paciente.nombre}` : "tus datos"}. La clínica responde a cada solicitud.</T>
      <Hoja style={{ gap: 0, paddingVertical: 8 }}>{(Object.keys(TIPO_SOLICITUD) as Tipo[]).map((t) => <Pressable key={t} accessibilityRole="radio" accessibilityState={{ checked: tipo === t }} onPress={() => { setTipo(t); setRes(null); }} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}><T t={tipo === t ? "fuerte" : "normal"} c={tipo === t ? color.morado : undefined} style={{ flex: 1 }}>{TIPO_SOLICITUD[t]}</T>{tipo === t && <Icono n="hecho" c={color.morado} />}</Pressable>)}</Hoja>
      {tipo === "supresion" && <T t="nota">{varias ? `Se borrará la ficha de ${datos?.paciente.nombre}. Las demás personas de tu cuenta seguirán igual.` : "Perderás el acceso a la app."} La clínica puede tener que conservar parte del historial, bloqueado, durante el plazo que marca la ley.</T>}
      {tipo && <Campo etiqueta="Detalles (opcional)" value={detalle} onChangeText={setDetalle} multiline maxLength={2000} style={{ minHeight: 100, textAlignVertical: "top" }} />}
      <Aviso bien={res?.bien}>{res?.t}</Aviso>
      {tipo && <Boton onPress={enviar} ocupado={espera} tipo={tipo === "supresion" ? "peligro" : "lleno"}>Enviar solicitud</Boton>}
      {!!lista.length && <View style={{ gap: 12 }}><T t="seccion">Tus solicitudes</T>{lista.map((s) => <Hoja key={s.id} style={{ gap: 4 }}><T t="fuerte">{TIPO_SOLICITUD[s.tipo]}</T><T t="nota">{ESTADO[s.estado]}. Enviada: {fechaLegible(fechaClinica(s.creada_en)).toLowerCase()}</T>{s.respuesta && <T>{s.respuesta}</T>}</Hoja>)}</View>}
    </Pantalla>
  );
}
