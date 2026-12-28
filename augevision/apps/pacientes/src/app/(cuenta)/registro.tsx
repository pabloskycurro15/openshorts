import { Link, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { altaPaciente, color, errores, VERSION_PRIVACIDAD } from "@augevision/core";
import { SIN_CORREO, supabase } from "@/lib/supabase";
import { Aviso, Boton, CabeceraOjo, Campo, CampoClave, CampoCodigo, Hoja, Icono, Pantalla, T, Titular } from "@/ui/base";

function Opcion({ marcada, onPress, children }: { marcada: boolean; onPress: () => void; children: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={children} onPress={onPress} style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: marcada ? 0 : 1.5, borderColor: "#8AA3B0", backgroundColor: marcada ? color.morado : color.blanco, alignItems: "center", justifyContent: "center" }}>{marcada && <Icono n="hecho" c="#fff" t={17} />}</View>
      <T style={{ flex: 1 }}>{children}</T>
    </Pressable>
  );
}
/** Tarjeta para elegir entre dos opciones. */
const Quien = ({ marcada, onPress, icono, children }: { marcada: boolean; onPress: () => void; icono: string; children: string }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={children} onPress={onPress} style={{ flex: 1, gap: 8, borderRadius: 16, borderWidth: 2, padding: 12, borderColor: marcada ? color.morado : color.linea, backgroundColor: marcada ? color.morado100 : color.blanco }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}><View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: marcada ? color.morado : color.azul100, alignItems: "center", justifyContent: "center" }}><Icono n={icono} c={marcada ? "#fff" : color.azul900} t={22} /></View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: marcada ? 7 : 2, borderColor: marcada ? color.morado : "#7F98A5", backgroundColor: color.blanco }} /></View>
    <T t="nota" c={color.tinta}>{children}</T></Pressable>
);
const CERRADO = "Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.";
export default function Registro() {
  const router = useRouter(), { width } = useWindowDimensions();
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
    <Pantalla arriba={false} contenido={{ paddingTop: 72 }}><T t="titulo">Revisa tu correo</T><T>Hemos enviado un código a {v.correo.trim()}. Si ya tenías cuenta con ese correo, no llegará ninguno: entra con tu contraseña.</T>
      <CampoCodigo valor={codigo} cambiar={setCodigo} /><Aviso>{aviso}</Aviso>
      <Boton onPress={verificar} ocupado={espera} desactivado={codigo.length !== 6}>Verificar</Boton><Boton tipo="suave" onPress={reenviar}>Enviar otro código</Boton></Pantalla>
  );
  const cumple = [["Al menos 8 caracteres", v.clave.length >= 8], ["Una letra", /\p{L}/u.test(v.clave)], ["Un número", /\d/.test(v.clave)]] as const;
  return (
    <Pantalla arriba={false} contenido={{ paddingTop: 0, paddingHorizontal: 0, maxWidth: undefined, gap: 0 }}><StatusBar style="light" />
      <CabeceraOjo foto="ojo" alto={196} lado={168} ancho={width} />
      <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 20, paddingTop: 16, gap: 14 }}>
        <View style={{ paddingHorizontal: 4 }}><T t="saludo">Bienvenida, bienvenido</T><Titular grande>Crea tu cuenta</Titular><T c={color.tinta2}>Es un momento. Después, la clínica te asigna los ejercicios.</T></View>
        <Hoja><T t="seccion">Sobre ti</T>
          <Campo icono="perfil" etiqueta="Nombre" value={v.nombre} onChangeText={(nombre) => poner({ nombre })} autoComplete="given-name" textContentType="givenName" maxLength={80} error={err.nombre} />
          <Campo icono="perfil" etiqueta="Apellidos" value={v.apellidos} onChangeText={(apellidos) => poner({ apellidos })} autoComplete="family-name" textContentType="familyName" maxLength={120} error={err.apellidos} /></Hoja>
        <Hoja><T t="seccion">Para entrar</T>
          <Campo icono="correo" etiqueta="Correo electrónico" value={v.correo} onChangeText={(correo) => poner({ correo })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" error={err.correo} />
          <CampoClave icono="clave" value={v.clave} onChangeText={(clave) => poner({ clave })} autoComplete="new-password" textContentType="newPassword" error={err.clave} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{cumple.map(([t, si]) => <View key={t} accessible accessibilityLabel={`${t}: ${si ? "cumplido" : "falta"}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 14, paddingVertical: 4, paddingHorizontal: 9, backgroundColor: si ? color.azul100 : color.azul50 }}>{si ? <Icono n="hecho" c={color.azul} t={14} /> : <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: color.tinta2 }} />}<T t="nota" c={si ? color.azul900 : color.tinta2}>{t}</T></View>)}</View></Hoja>
        <Hoja><T t="seccion">¿Quién crea la cuenta?</T><View accessibilityRole="radiogroup" accessibilityLabel="¿Quién crea la cuenta?" style={{ flexDirection: "row", gap: 10 }}>
          <Quien icono="perfil" marcada={v.titular === "adulto"} onPress={() => poner({ titular: "adulto" })}>Es para mí y soy mayor de 18 años</Quien>
          <Quien icono="familia" marcada={v.titular === "representante"} onPress={() => poner({ titular: "representante" })}>Es para un menor o persona a mi cargo</Quien></View>
          {err.titular && <T t="nota" c={color.morado900}>{err.titular}</T>}</Hoja>
        <Hoja><T t="seccion">Tus datos, protegidos</T><Opcion marcada={v.privacidad} onPress={() => poner({ privacidad: !v.privacidad })}>Consiento que la clínica trate mis datos, incluidos los de salud, para mi terapia visual</Opcion>
          <Link href="/aviso-privacidad" style={{ paddingVertical: 8 }}><T c={color.morado} style={{ textDecorationLine: "underline" }}>Leer la información de privacidad</T></Link>
          {err.privacidad && <T t="nota" c={color.morado900}>{err.privacidad}</T>}</Hoja>
        <Aviso>{aviso}</Aviso>
        <Boton onPress={crear} ocupado={espera}>Crear cuenta</Boton>
        <Boton tipo="suave" onPress={() => router.replace("/entrar")}>Ya tengo cuenta</Boton>
      </View>
    </Pantalla>
  );
}
