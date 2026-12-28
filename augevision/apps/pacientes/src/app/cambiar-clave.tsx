import { useState } from "react";
import { claveNueva } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, Pantalla } from "@/ui/base";
export default function CambiarClave() {
  const { datos } = useSesion();
  const [actual, setActual] = useState(""), [nueva, setNueva] = useState(""), [err, setErr] = useState<{ actual?: string; nueva?: string }>({}), [res, setRes] = useState<{ bien: boolean; t: string } | null>(null), [espera, setEspera] = useState(false);
  async function cambiar() {
    const k = claveNueva.safeParse(nueva);
    if (!k.success) { setErr({ nueva: k.error.issues[0]!.message }); return; }
    setErr({}); setRes(null); setEspera(true);
    const v = await supabase.auth.signInWithPassword({ email: datos!.paciente!.correo, password: actual });
    if (v.error) { setErr({ actual: "No es correcta" }); setEspera(false); return; }
    const { error } = await supabase.auth.updateUser({ password: k.data });
    if (error) setRes({ bien: false, t: error.code === "same_password" ? "Elige una contraseña distinta de la actual." : "No se ha podido cambiar." });
    else { await supabase.auth.signOut({ scope: "others" }); setActual(""); setNueva(""); setRes({ bien: true, t: "Contraseña cambiada. Hemos cerrado tu sesión en otros dispositivos." }); }
    setEspera(false);
  }
  return <Pantalla arriba={false}><Campo etiqueta="Contraseña actual" value={actual} onChangeText={setActual} secureTextEntry autoCapitalize="none" autoComplete="current-password" error={err.actual} /><Campo etiqueta="Contraseña nueva" value={nueva} onChangeText={setNueva} secureTextEntry autoCapitalize="none" autoComplete="new-password" ayuda="Al menos 12 caracteres, con letras y números." error={err.nueva} /><Aviso bien={res?.bien}>{res?.t}</Aviso><Boton onPress={cambiar} ocupado={espera} desactivado={!actual || !nueva}>Cambiar contraseña</Boton></Pantalla>;
}
