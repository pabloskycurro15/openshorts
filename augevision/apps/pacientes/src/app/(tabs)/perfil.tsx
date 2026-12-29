import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Platform, Pressable, Switch, View } from "react-native";
import Constants from "expo-constants";
import { apellidos as eA, color, horaCorta, nombre as eN } from "@augevision/core";
import { registrarMovil } from "@/lib/avisos";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, F, Hoja, Icono, Pantalla, T, Titular } from "@/ui/base";
import { Avatar } from "@/ui/ojos";

export default function Perfil() {
  const { datos, personas, elegir, recargar, salir } = useSesion(), router = useRouter(), p = datos?.paciente, varias = personas.length > 1, hora = horaCorta(p?.recordatorio);
  const [edita, setEdita] = useState(false), [n, setN] = useState(""), [a, setA] = useState(""), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false), [movil, setMovil] = useState(true);
  if (!p) return null;
  async function guardar() {
    if (!p || !eN.safeParse(n).success || !eA.safeParse(a).success) { setAviso("Escribe el nombre y los apellidos."); return; }
    setEspera(true); const { error } = await supabase.from("pacientes").update({ nombre: n.trim(), apellidos: a.trim() }).eq("id", p.id); setEspera(false);
    if (error) setAviso("No se ha podido guardar. Inténtalo de nuevo."); else { setEdita(false); setAviso(null); await recargar(); }
  }
  async function avisos(v: boolean) {
    if (v && Platform.OS !== "web") setMovil(await registrarMovil(true));
    await supabase.from("pacientes").update({ notificaciones: v }).eq("id", p!.id); await recargar();
  }
  const Fila = ({ t, href, v }: { t: string; v?: string; href: "/cambiar-clave" | "/mis-datos" | "/aviso-privacidad" | "/recordatorio" }) => <Pressable accessibilityRole="button" onPress={() => router.push(href)} style={{ flexDirection: "row", minHeight: 48, alignItems: "center", justifyContent: "space-between", gap: 10 }}><T t="fuerte" style={{ flex: 1 }}>{t}</T>{!!v && <T t="nota" c={color.morado} style={{ fontFamily: F.s }}>{v}</T>}<Icono n="ir" c={color.tinta2} t={18} /></Pressable>;
  return (
    <Pantalla><View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><Avatar id={p.avatar} lado={84} /><View style={{ flex: 1, gap: 8 }}><View><T t="saludo">{varias ? "Perfil" : "Tu perfil"}</T><Titular grande style={{ fontSize: 24, lineHeight: 29 }}>{p.nombre} {p.apellidos}</Titular></View><Boton tipo="suave" style={{ alignSelf: "flex-start", minHeight: 44 }} onPress={() => router.push("/avatar")}>Cambiar avatar</Boton></View></View>
      <Hoja style={{ gap: 6 }}><T t="seccion">{varias ? "¿Quién practica ahora?" : "¿Hay alguien más?"}</T>
        {varias ? <View accessibilityRole="radiogroup" accessibilityLabel="¿Quién practica ahora?">{personas.map((x) => { const si = x.id === p.id; return (
          <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: si }} aria-checked={si} accessibilityLabel={`${x.nombre} ${x.apellidos}`} onPress={() => { setEdita(false); elegir(x.id); }} style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 }}><Avatar id={x.avatar} lado={40} />
            <View style={{ flex: 1 }}><T t="fuerte" c={si ? color.morado : color.tinta}>{x.nombre} {x.apellidos}</T><T t="nota">{x.numero}</T></View>{si && <Icono n="hecho" c={color.morado} />}</Pressable>); })}</View>
          : <T>Añade a un hijo, a una hija o a alguien a tu cargo. Cada uno tendrá sus ejercicios y su propia Auge.</T>}
        <Boton tipo="suave" onPress={() => router.push("/persona-nueva")}>Añadir a otra persona</Boton></Hoja>
      <Hoja><T t="nota">Número de paciente</T><T selectable t="seccion" style={{ fontSize: 22, lineHeight: 27, letterSpacing: 0.5 }}>{p.numero}</T><T t="nota">Correo electrónico</T><T selectable>{p.correo}</T>
        {edita ? <><Campo etiqueta="Nombre" value={n} onChangeText={setN} maxLength={80} /><Campo etiqueta="Apellidos" value={a} onChangeText={setA} maxLength={120} /><Aviso>{aviso}</Aviso><Boton onPress={guardar} ocupado={espera}>Guardar</Boton></>
          : <Boton tipo="suave" onPress={() => { setN(p.nombre); setA(p.apellidos); setEdita(true); }}>{varias ? "Editar sus datos" : "Editar mis datos"}</Boton>}</Hoja>
      <Hoja><View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}><View style={{ flex: 1 }}><T t="fuerte">Avisos</T><T t="nota">Cuando cambie {varias ? `el plan de ${p.nombre}` : "tu plan de ejercicios"}</T></View><Switch accessibilityLabel="Avisos" value={p.notificaciones} onValueChange={(v) => void avisos(v)} trackColor={{ true: color.morado, false: "#9FB5C0" }} thumbColor="#fff" {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})} /></View>
        {!movil && <><T t="nota">Los avisos están desactivados en los ajustes del móvil.</T><Boton tipo="suave" onPress={() => void Linking.openSettings()}>Abrir ajustes</Boton></>}<Fila t="Recordatorio diario" v={hora ? `A las ${hora}` : "Apagado"} href="/recordatorio" /></Hoja>
      <Hoja style={{ gap: 0, paddingVertical: 8 }}><Fila t="Cambiar contraseña" href="/cambiar-clave" /><Fila t="Privacidad y eliminación de datos" href="/mis-datos" /><Fila t="Información de privacidad" href="/aviso-privacidad" /></Hoja>
      <Boton tipo="peligro" onPress={() => void salir()}>Cerrar sesión</Boton><T t="nota" style={{ textAlign: "center" }}>Versión {Constants.expoConfig?.version}</T>
    </Pantalla>
  );
}
