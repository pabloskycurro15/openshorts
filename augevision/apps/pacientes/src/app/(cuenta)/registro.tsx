import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { altaPaciente, color, errores, VERSION_PRIVACIDAD } from "@augevision/core";
import { SIN_CORREO, supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo, CampoClave, CampoCodigo, Icono, Pantalla, T } from "@/ui/base";

function Opcion({ marcada, onPress, children, radio }: { marcada: boolean; onPress: () => void; children: string; radio?: boolean }) {
  return (
    <Pressable accessibilityRole={radio ? "radio" : "checkbox"} accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={children} onPress={onPress} style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: radio ? 12 : 7, borderWidth: marcada ? 0 : 1.5, borderColor: "#8AA3B0", backgroundColor: marcada ? color.morado : color.blanco, alignItems: "center", justifyContent: "center" }}>{marcada && <Icono n="hecho" c="#fff" t={17} />}</View>
      <T style={{ flex: 1 }}>{children}</T>
    </Pressable>
  );
}
const CERRADO = "Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.";
export default function Registro() {
  const router = useRouter();
  const [v, setV] = useState({ nombre: "", apellidos: "", correo: "", clave: "", titular: undefined as "adulto" | "representante" | undefined, privacidad: false });
  const [err, setErr] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [espera, setEspera] = useState(false);
  const [paso, setPaso] = useState<"datos" | "codigo">("datos");
  const [codigo, setCodigo] = useState("");
  const poner = (x: Partial<typeof v>) => { setV((a) => ({ ...a, ...x })); setErr((a) => { const b = { ...a }; Object.keys(x).forEach((k) => delete b[k]); return b; }); };

  async function crear() {
    const d = altaPaciente.safeParse(v);
    if (!d.success) { setErr(errores(d.error)); return; }
    setEspera(true); setAviso(null);
    const { data, error } = await supabase.auth.signUp({ email: d.data.correo, password: d.data.clave, options: { data: { nombre: d.data.nombre, apellidos: d.data.apellidos, titular: d.data.titular, version_privacidad: VERSION_PRIVACIDAD } } });
    setEspera(false);
    if (error) setAviso(error.status === 429 ? "Demasiados intentos. Espera unos minutos." : error.code === "user_already_exists" ? "Ya hay una cuenta con ese correo. Entra con tu contraseña." : SIN_CORREO && error.name !== "AuthRetryableFetchError" ? CERRADO : "No se ha podido crear la cuenta. Revisa la conexión y vuelve a intentarlo.");
    // Con sesión, el servidor no pide confirmar el correo y la app ya está abierta.
    else if (data.session) return;
    else if (SIN_CORREO) setAviso(CERRADO);
    else setPaso("codigo");
  }
  async function verificar() {
    setEspera(true); setAviso(null);
    const { error } = await supabase.auth.verifyOtp({ email: v.correo.trim().toLowerCase(), token: codigo, type: "signup" });
    setEspera(false);
    if (error) setAviso("El código no es correcto o ha caducado.");
  }
  async function reenviar() {
    await supabase.auth.resend({ type: "signup", email: v.correo.trim().toLowerCase() });
    setAviso("Si el correo es correcto, recibirás otro código.");
  }
  if (paso === "codigo") return (
    <Pantalla blanco arriba={false}><T t="titulo">Revisa tu correo</T><T>Hemos enviado un código a {v.correo.trim()}. Si ya tenías cuenta con ese correo, no llegará ninguno: entra con tu contraseña.</T>
      <CampoCodigo valor={codigo} cambiar={setCodigo} /><Aviso>{aviso}</Aviso>
      <Boton onPress={verificar} ocupado={espera} desactivado={codigo.length !== 6}>Verificar</Boton><Boton tipo="suave" onPress={reenviar}>Enviar otro código</Boton></Pantalla>
  );
  return (
    <Pantalla blanco arriba={false}>
      <T t="titulo">Crea tu cuenta</T>
      <Campo etiqueta="Nombre" value={v.nombre} onChangeText={(nombre) => poner({ nombre })} autoComplete="given-name" textContentType="givenName" maxLength={80} error={err.nombre} />
      <Campo etiqueta="Apellidos" value={v.apellidos} onChangeText={(apellidos) => poner({ apellidos })} autoComplete="family-name" textContentType="familyName" maxLength={120} error={err.apellidos} />
      <Campo etiqueta="Correo electrónico" value={v.correo} onChangeText={(correo) => poner({ correo })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" error={err.correo} />
      <CampoClave value={v.clave} onChangeText={(clave) => poner({ clave })} autoComplete="new-password" textContentType="newPassword" error={err.clave} ayuda="Al menos 8 caracteres, con letras y números." />
      <View accessibilityRole="radiogroup"><T t="fuerte">¿Quién crea la cuenta?</T>
        <Opcion radio marcada={v.titular === "adulto"} onPress={() => poner({ titular: "adulto" })}>Es para mí y soy mayor de 18 años</Opcion>
        <Opcion radio marcada={v.titular === "representante"} onPress={() => poner({ titular: "representante" })}>Es para un menor o persona a mi cargo</Opcion>
        {err.titular && <T t="nota" c={color.error}>{err.titular}</T>}</View>
      <View><Opcion marcada={v.privacidad} onPress={() => poner({ privacidad: !v.privacidad })}>Consiento que la clínica trate mis datos, incluidos los de salud, para mi terapia visual</Opcion>
        <Link href="/aviso-privacidad" style={{ paddingVertical: 10 }}><T c={color.morado} style={{ textDecorationLine: "underline" }}>Leer la información de privacidad</T></Link>
        {err.privacidad && <T t="nota" c={color.error}>{err.privacidad}</T>}</View>
      <Aviso>{aviso}</Aviso>
      <Boton onPress={crear} ocupado={espera}>Crear cuenta</Boton>
      <Boton tipo="suave" onPress={() => router.replace("/entrar")}>Ya tengo cuenta</Boton>
    </Pantalla>
  );
}
