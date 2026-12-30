import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { altaPaciente, color, errores, falloRobots, ROBOTS, VERSION_PRIVACIDAD } from "@augevision/core";
import { SIN_CORREO, supabase } from "@/lib/supabase";
import { Azul, Entrada, Letra, Logo, Pildora, Pincelada, Tarjeta, useCabecera } from "@/ui/acceso";
import { Aviso, Campo, CampoClave, CampoCodigo, Icono, Opcion, TINTA_ENTRADA, VIOLETA } from "@/ui/base";
import { useRobots } from "@/ui/robots";

/** Tarjeta para elegir entre dos opciones. */
const Quien = ({ marcada, onPress, icono, children }: { marcada: boolean; onPress: () => void; icono: string; children: string }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={children} onPress={onPress} style={{ flex: 1, gap: 8, borderRadius: 16, borderWidth: 2, padding: 12, borderColor: marcada ? VIOLETA : "#C9C1E8", backgroundColor: marcada ? "#EDE4FB" : color.blanco }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}><View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: marcada ? VIOLETA : "#E3E9FA", alignItems: "center", justifyContent: "center" }}><Icono n={icono} c={marcada ? "#fff" : TINTA_ENTRADA} t={22} /></View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: marcada ? 7 : 2, borderColor: marcada ? VIOLETA : "#8A80B4", backgroundColor: color.blanco }} /></View>
    <Letra t="nota" style={{ color: TINTA_ENTRADA }}>{children}</Letra></Pressable>
);
const Falta = ({ children }: { children?: string }) => children ? <Letra t="nota" accessibilityLiveRegion="polite" style={{ color: color.morado900 }}>{children}</Letra> : null;
const CERRADO = "Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.";
export default function Registro() {
  const router = useRouter(), cabecera = useCabecera(168, 480), { robots, ficha } = useRobots();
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
    const { data, error } = await supabase.auth.signUp({ email: d.data.correo, password: d.data.clave, options: { ...await ficha(), data: { nombre: d.data.nombre, apellidos: d.data.apellidos, titular: d.data.titular, version_privacidad: VERSION_PRIVACIDAD } } });
    setEspera(false);
    if (error) setAviso(falloRobots(error) ? ROBOTS : error.status === 429 ? "Demasiados intentos. Espera unos minutos." : error.code === "user_already_exists" ? "Ya hay una cuenta con ese correo. Entra con tu contraseña." : SIN_CORREO && error.name !== "AuthRetryableFetchError" ? CERRADO : "No se ha podido crear la cuenta. Revisa la conexión y vuelve a intentarlo.");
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
    const { error } = await supabase.auth.resend({ type: "signup", email: v.correo.trim().toLowerCase(), options: await ficha() });
    setAviso(falloRobots(error) ? ROBOTS : "Si el correo es correcto, recibirás otro código.");
  }
  if (paso === "codigo") return (
    <Entrada volver foto="ojo" {...cabecera}><Logo ancho={116} /><Letra t="titulo" style={{ textAlign: "center", fontSize: 32, lineHeight: 36 }}>Revisa <Azul>tu correo</Azul></Letra>
      <Tarjeta><Letra>Hemos enviado un código a {v.correo.trim()}. Si ya tenías cuenta con ese correo, no llegará ninguno: entra con tu contraseña.</Letra><CampoCodigo entrada valor={codigo} cambiar={setCodigo} /></Tarjeta><Aviso>{aviso}</Aviso>{robots}
      <Pildora onPress={verificar} ocupado={espera} desactivado={codigo.length !== 6}>Verificar</Pildora><Pildora tipo="linea" onPress={() => void reenviar()}>Enviar otro código</Pildora></Entrada>
  );
  const cumple = [["Al menos 8 caracteres", v.clave.length >= 8], ["Una letra", /\p{L}/u.test(v.clave)], ["Un número", /\d/.test(v.clave)]] as const;
  return (
    <Entrada volver foto="ojo" {...cabecera}>
      <View style={{ gap: 6 }}><Logo ancho={116} /><Letra style={{ textAlign: "center", fontSize: 18, marginTop: 6 }}>Bienvenida, bienvenido</Letra>
        <View><Letra t="titulo" style={{ textAlign: "center", fontSize: 37, lineHeight: 41 }}>Crea tu <Azul>cuenta</Azul></Letra><Pincelada ancho={78} /></View><Letra style={{ textAlign: "center" }}>Crea tu cuenta y comienza tus ejercicios visuales.</Letra></View>
      <Tarjeta><Letra t="seccion">Sobre ti</Letra>
        <Campo entrada icono="perfil" etiqueta="Nombre" placeholder="Escribe tu nombre" value={v.nombre} onChangeText={(nombre) => poner({ nombre })} autoComplete="given-name" textContentType="givenName" maxLength={80} error={err.nombre} />
        <Campo entrada icono="perfil" etiqueta="Apellidos" placeholder="Escribe tus apellidos" value={v.apellidos} onChangeText={(apellidos) => poner({ apellidos })} autoComplete="family-name" textContentType="familyName" maxLength={120} error={err.apellidos} /></Tarjeta>
      <Tarjeta><Letra t="seccion">Para entrar</Letra>
        <Campo entrada icono="correo" etiqueta="Correo electrónico" placeholder="Escribe tu correo" value={v.correo} onChangeText={(correo) => poner({ correo })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" error={err.correo} />
        <CampoClave entrada icono="clave" placeholder="Crea una contraseña" value={v.clave} onChangeText={(clave) => poner({ clave })} autoComplete="new-password" textContentType="newPassword" error={err.clave} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{cumple.map(([t, si]) => <View key={t} accessible accessibilityLabel={`${t}: ${si ? "cumplido" : "falta"}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10, backgroundColor: si ? "#DCE9FA" : "#F0EEFA" }}>{si ? <Icono n="hecho" c={VIOLETA} t={15} /> : <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: "#6B6090" }} />}<Letra t="nota" style={si && { color: TINTA_ENTRADA }}>{t}</Letra></View>)}</View></Tarjeta>
      <Tarjeta><Letra t="seccion">¿Quién crea la cuenta?</Letra><View accessibilityRole="radiogroup" accessibilityLabel="¿Quién crea la cuenta?" style={{ flexDirection: "row", gap: 10 }}>
        <Quien icono="perfil" marcada={v.titular === "adulto"} onPress={() => poner({ titular: "adulto" })}>Es para mí y soy mayor de 18 años</Quien>
        <Quien icono="familia" marcada={v.titular === "representante"} onPress={() => poner({ titular: "representante" })}>Es para un menor o persona a mi cargo</Quien></View>
        <Falta>{err.titular}</Falta></Tarjeta>
      <Tarjeta><Letra t="seccion">Tus datos, protegidos</Letra><Opcion entrada marcada={v.privacidad} onPress={() => poner({ privacidad: !v.privacidad })}>Consiento que la clínica trate mis datos, incluidos los de salud, para mi terapia visual</Opcion>
        <Link href="/aviso-privacidad" style={{ paddingVertical: 8 }}><Letra style={{ color: VIOLETA, textDecorationLine: "underline" }}>Leer la información de privacidad</Letra></Link>
        <Falta>{err.privacidad}</Falta></Tarjeta>
      <Aviso>{aviso}</Aviso>{robots}
      <Pildora onPress={crear} ocupado={espera}>Crear mi cuenta</Pildora>
      <Pildora tipo="linea" onPress={() => router.replace("/entrar")}>Ya tengo cuenta</Pildora>
    </Entrada>
  );
}
