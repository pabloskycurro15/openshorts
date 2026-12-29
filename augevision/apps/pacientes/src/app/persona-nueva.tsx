import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { altaPersona, color, errores, VERSION_PRIVACIDAD } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, Hoja, Opcion, Pantalla, T, Titular } from "@/ui/base";
import { Mascota } from "@/ui/mascota";

const VACIA = { nombre: "", apellidos: "", representante: false, privacidad: false };
/** Otra ficha dentro de la misma cuenta: un hijo, una hija o alguien a cargo. */
export default function PersonaNueva() {
  const { recargar, elegir } = useSesion(), router = useRouter();
  const [v, setV] = useState(VACIA), [err, setErr] = useState<Record<string, string>>({}), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false);
  const poner = (x: Partial<typeof v>) => { setV((a) => ({ ...a, ...x })); setErr((a) => { const b = { ...a }; Object.keys(x).forEach((k) => delete b[k]); return b; }); };
  async function anadir() {
    const d = altaPersona.safeParse(v);
    if (!d.success) { setErr(errores(d.error)); return; }
    setEspera(true); setAviso(null);
    const { data, error } = await supabase.rpc("anadir_persona", { p_nombre: d.data.nombre, p_apellidos: d.data.apellidos, p_version: VERSION_PRIVACIDAD });
    if (error) { setEspera(false); setAviso(error.code === "22023" ? error.message : "No se ha podido añadir. Revisa la conexión y vuelve a intentarlo."); return; }
    await recargar(); elegir(data); router.dismissTo("/");
  }
  return (
    <Pantalla arriba={false}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: -24 }}><Mascota nivel={1} lado={120} /><View style={{ flex: 1 }}><T t="saludo">Una Auge para cada uno</T><Titular grande style={{ fontSize: 25, lineHeight: 30 }}>Añadir a otra persona</Titular></View></View>
      <T>Tendrá sus propios ejercicios, su progreso y su Auge. Cambiarás de una persona a otra sin cerrar sesión.</T>
      <Hoja><T t="seccion">¿A quién añades?</T>
        <Campo icono="perfil" etiqueta="Nombre" value={v.nombre} onChangeText={(nombre) => poner({ nombre })} autoComplete="off" maxLength={80} error={err.nombre} />
        <Campo icono="perfil" etiqueta="Apellidos" value={v.apellidos} onChangeText={(apellidos) => poner({ apellidos })} autoComplete="off" maxLength={120} error={err.apellidos} /></Hoja>
      <Hoja><T t="seccion">Sus datos, protegidos</T>
        <Opcion marcada={v.representante} onPress={() => poner({ representante: !v.representante })}>Soy su madre, su padre o su representante legal</Opcion>{err.representante && <T t="nota" c={color.morado900}>{err.representante}</T>}
        <Opcion marcada={v.privacidad} onPress={() => poner({ privacidad: !v.privacidad })}>Consiento que la clínica trate sus datos, incluidos los de salud, para su terapia visual</Opcion>{err.privacidad && <T t="nota" c={color.morado900}>{err.privacidad}</T>}
        <Link href="/aviso-privacidad" style={{ paddingVertical: 8 }}><T c={color.morado} style={{ textDecorationLine: "underline" }}>Leer la información de privacidad</T></Link></Hoja>
      <Aviso>{aviso}</Aviso><Boton onPress={() => void anadir()} ocupado={espera}>Añadir</Boton>
      <T t="nota" style={{ textAlign: "center" }}>Si ya tiene su propia cuenta, no la añadas: habla con la clínica.</T>
    </Pantalla>
  );
}
