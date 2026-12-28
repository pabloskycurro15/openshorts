import { useRouter } from "expo-router";
import { useState } from "react";
import { clienteAislado, SIN_CORREO, supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, CampoClave, Marca, Pantalla, T } from "@/ui/base";
export default function Entrar() {
  const router = useRouter();
  const [correo, setCorreo] = useState(""), [clave, setClave] = useState(""), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false);
  async function entrar() {
    setEspera(true); setAviso(null);
    // Se comprueba aparte y solo se abre sesión en la app si es una cuenta de paciente.
    const c = clienteAislado();
    const { data, error } = await c.auth.signInWithPassword({ email: correo.trim().toLowerCase(), password: clave });
    if (error) { setAviso(error.status === 429 ? "Demasiados intentos. Espera 15 minutos y vuelve a probar." : error.name === "AuthRetryableFetchError" ? "No hay conexión. Inténtalo de nuevo." : "El correo o la contraseña no son correctos. Tras cinco fallos hay que esperar 15 minutos."); setEspera(false); return; }
    const { data: equipo, error: fallo } = await c.rpc("pertenezco_al_equipo");
    if (fallo) setAviso("No hay conexión. Inténtalo de nuevo.");
    else if (equipo) { await c.auth.signOut({ scope: "local" }); setAviso("Esta cuenta es del equipo de la clínica. Entra desde el área de profesionales."); }
    else await supabase.auth.setSession(data.session);
    setEspera(false);
  }
  return (
    <Pantalla blanco arriba={false}><Marca ancho={150} /><T t="titulo">Hola de nuevo</T>
      <Campo etiqueta="Correo electrónico" value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
      <CampoClave value={clave} onChangeText={setClave} autoComplete="current-password" textContentType="password" onSubmitEditing={entrar} />
      <Aviso>{aviso}</Aviso><Boton onPress={entrar} ocupado={espera} desactivado={!correo || !clave}>Entrar</Boton>{!SIN_CORREO && <Boton tipo="suave" onPress={() => router.push("/recuperar")}>He olvidado la contraseña</Boton>}</Pantalla>
  );
}
