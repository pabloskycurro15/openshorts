import { Redirect } from "expo-router";
import { useRef, useState } from "react";
import { claveNueva, correo as esquema, falloRobots, ROBOTS } from "@augevision/core";
import { clienteAislado, SIN_CORREO, supabase } from "@/lib/supabase";
import { Azul, Entrada, Letra, Logo, Pildora, Tarjeta, useCabecera } from "@/ui/acceso";
import { Aviso, Campo, CampoClave, CampoCodigo } from "@/ui/base";
import { useRobots } from "@/ui/robots";
export default function Recuperar() {
  const [correo, setCorreo] = useState(""), [enviado, setEnviado] = useState(false), [codigo, setCodigo] = useState(""), [clave, setClave] = useState("");
  const [err, setErr] = useState<string>(), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false), cabecera = useCabecera(190, 420), { robots, ficha } = useRobots();
  const aislado = useRef<ReturnType<typeof clienteAislado> | null>(null), verificado = useRef(false);
  async function pedir() {
    const c = esquema.safeParse(correo);
    if (!c.success) { setErr("Escribe un correo válido"); return; }
    setErr(undefined); setAviso(null); setEspera(true);
    const { error } = await supabase.auth.resetPasswordForEmail(c.data, await ficha()); setEspera(false);
    if (falloRobots(error)) { setAviso(ROBOTS); return; }
    setCorreo(c.data); setEnviado(true);
  }
  async function cambiar() {
    const k = claveNueva.safeParse(clave);
    if (!k.success) { setErr(k.error.issues[0]!.message); return; }
    setErr(undefined); setEspera(true); setAviso(null);
    const c = (aislado.current ??= clienteAislado());
    // El código solo vale una vez: si luego falla la contraseña, no se vuelve a pedir.
    if (!verificado.current) { const { error } = await c.auth.verifyOtp({ email: correo, token: codigo, type: "recovery" }); if (error) { setAviso("El código no es correcto o ha caducado."); setEspera(false); return; } verificado.current = true; }
    const { error } = await c.auth.updateUser({ password: k.data });
    if (error) { setAviso(error.code === "same_password" ? "Elige una contraseña distinta de la anterior." : "No se ha podido cambiar la contraseña."); setEspera(false); return; }
    await c.auth.signOut({ scope: "global" });
    const r = await supabase.auth.signInWithPassword({ email: correo, password: k.data, options: await ficha() });
    if (r.error) setAviso("Contraseña cambiada. Vuelve atrás y entra con ella."); setEspera(false);
  }
  if (SIN_CORREO) return <Redirect href="/entrar" />;
  return (
    <Entrada volver foto="ojo" {...cabecera}><Logo ancho={116} /><Letra t="titulo" style={{ textAlign: "center", fontSize: 32, lineHeight: 36 }}>Cambia <Azul>tu contraseña</Azul></Letra><Tarjeta>
      {!enviado ? <><Letra>Te enviaremos un código a tu correo.</Letra><Campo entrada icono="correo" etiqueta="Correo electrónico" placeholder="nombre@correo.com" value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" error={err} /></>
        : <><Letra>Si hay una cuenta con ese correo, ya tienes un código en {correo}.</Letra><CampoCodigo entrada valor={codigo} cambiar={setCodigo} />
          <CampoClave entrada icono="clave" etiqueta="Contraseña nueva" value={clave} onChangeText={setClave} autoComplete="new-password" textContentType="newPassword" ayuda="Al menos 8 caracteres, con letras y números." error={err} /></>}</Tarjeta>
      <Aviso>{aviso}</Aviso>{robots}
      {!enviado ? <Pildora onPress={pedir} ocupado={espera}>Enviar código</Pildora> : <Pildora onPress={cambiar} ocupado={espera} desactivado={codigo.length !== 6 || !clave}>Cambiar y entrar</Pildora>}</Entrada>
  );
}
