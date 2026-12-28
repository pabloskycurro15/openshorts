import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Platform, Pressable, Switch, View } from "react-native";
import Constants from "expo-constants";
import { apellidos as eA, color, nombre as eN } from "@augevision/core";
import { registrarMovil } from "@/lib/avisos";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, Hoja, Icono, Pantalla, T } from "@/ui/base";

export default function Perfil() {
  const { datos, recargar, salir } = useSesion(), router = useRouter(), p = datos?.paciente;
  const [edita, setEdita] = useState(false), [n, setN] = useState(""), [a, setA] = useState(""), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false), [movil, setMovil] = useState(true);
  if (!p) return null;
  async function guardar() {
    if (!p || !eN.safeParse(n).success || !eA.safeParse(a).success) { setAviso("Escribe tu nombre y tus apellidos."); return; }
    setEspera(true); const { error } = await supabase.from("pacientes").update({ nombre: n.trim(), apellidos: a.trim() }).eq("id", p.id); setEspera(false);
    if (error) setAviso("No se ha podido guardar. Inténtalo de nuevo."); else { setEdita(false); setAviso(null); await recargar(); }
  }
  async function avisos(v: boolean) {
    if (v && Platform.OS !== "web") setMovil(await registrarMovil(true));
    await supabase.from("pacientes").update({ notificaciones: v }).eq("id", p!.id); await recargar();
  }
  const Fila = ({ t, href }: { t: string; href: "/cambiar-clave" | "/mis-datos" | "/aviso-privacidad" }) => <Pressable accessibilityRole="button" onPress={() => router.push(href)} style={{ flexDirection: "row", minHeight: 52, alignItems: "center", justifyContent: "space-between" }}><T t="fuerte">{t}</T><Icono n="ir" c={color.tinta2} t={20} /></Pressable>;
  return (
    <Pantalla><T t="titulo">{p.nombre} {p.apellidos}</T>
      <Hoja><T t="nota">Número de paciente</T><T selectable t="seccion" style={{ fontSize: 28, lineHeight: 34, letterSpacing: 0.5 }}>{p.numero}</T><T t="nota">Correo electrónico</T><T selectable>{p.correo}</T>
        {edita ? <><Campo etiqueta="Nombre" value={n} onChangeText={setN} maxLength={80} /><Campo etiqueta="Apellidos" value={a} onChangeText={setA} maxLength={120} /><Aviso>{aviso}</Aviso><Boton onPress={guardar} ocupado={espera}>Guardar</Boton></>
          : <Boton tipo="suave" onPress={() => { setN(p.nombre); setA(p.apellidos); setEdita(true); }}>Editar mis datos</Boton>}</Hoja>
      <Hoja><View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><View style={{ flex: 1 }}><T t="fuerte">Avisos</T><T t="nota">Cuando cambie tu plan de ejercicios</T></View><Switch accessibilityLabel="Avisos" value={p.notificaciones} onValueChange={(v) => void avisos(v)} trackColor={{ true: color.morado, false: "#9FB5C0" }} thumbColor="#fff" {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})} /></View>
        {!movil && <><T t="nota">Los avisos están desactivados en los ajustes del móvil.</T><Boton tipo="suave" onPress={() => void Linking.openSettings()}>Abrir ajustes</Boton></>}</Hoja>
      <Hoja style={{ gap: 0, paddingVertical: 8 }}><Fila t="Cambiar contraseña" href="/cambiar-clave" /><Fila t="Privacidad y eliminación de datos" href="/mis-datos" /><Fila t="Información de privacidad" href="/aviso-privacidad" /></Hoja>
      <Boton tipo="peligro" onPress={() => void salir()}>Cerrar sesión</Boton><T t="nota" style={{ textAlign: "center" }}>Versión {Constants.expoConfig?.version}</T>
    </Pantalla>
  );
}
