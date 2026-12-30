import { useState } from "react";
import { claveNueva, falloRobots, ROBOTS } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, CampoClave, Pantalla } from "@/ui/base";
import { useRobots } from "@/ui/robots";
export default function CambiarClave() {
  const { datos } = useSesion(), { robots, ficha } = useRobots();
  const [actual, setActual] = useState(""), [nueva, setNueva] = useState(""), [err, setErr] = useState<{ actual?: string; nueva?: string }>({}), [res, setRes] = useState<{ bien: boolean; t: string } | null>(null), [espera, setEspera] = useState(false);
  async function cambiar() {
    const k = claveNueva.safeParse(nueva);
    if (!k.success) { setErr({ nueva: k.error.issues[0]!.message }); return; }
    setErr({}); setRes(null); setEspera(true);
    const v = await supabase.auth.signInWithPassword({ email: datos!.paciente!.correo, password: actual, options: await ficha() });
    if (falloRobots(v.error)) { setRes({ bien: false, t: ROBOTS }); setEspera(false); return; }
    if (v.error) { setErr({ actual: "No es correcta" }); setEspera(false); return; }
    const { error } = await supabase.auth.updateUser({ password: k.data });
    if (error) setRes({ bien: false, t: error.code === "same_password" ? "Elige una contraseña distinta de la actual." : "No se ha podido cambiar." });
    else { await supabase.auth.signOut({ scope: "others" }); setActual(""); setNueva(""); setRes({ bien: true, t: "Contraseña cambiada. Hemos cerrado tu sesión en otros dispositivos." }); }
    setEspera(false);
  }
  return <Pantalla arriba={false}><CampoClave etiqueta="Contraseña actual" value={actual} onChangeText={setActual} autoComplete="current-password" error={err.actual} /><CampoClave etiqueta="Contraseña nueva" value={nueva} onChangeText={setNueva} autoComplete="new-password" ayuda="Al menos 8 caracteres, con letras y números." error={err.nueva} /><Aviso bien={res?.bien}>{res?.t}</Aviso>{robots}<Boton onPress={cambiar} ocupado={espera} desactivado={!actual || !nueva}>Cambiar contraseña</Boton></Pantalla>;
}
