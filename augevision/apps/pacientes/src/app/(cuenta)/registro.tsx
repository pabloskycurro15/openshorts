import { Link, Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { BackHandler, Platform, Pressable, View } from "react-native";
import { altaPaciente, color, errores, VERSION_PRIVACIDAD } from "@augevision/core";
import { SIN_CORREO, supabase } from "@/lib/supabase";
import { AugeDice, Enlace, Pasos } from "@/ui/acceso";
import { Aparecer } from "@/ui/aparecer";
import { Aviso, Boton, Campo, CampoClave, CampoCodigo, Icono, Opcion, Pantalla, T } from "@/ui/base";
import { Marco } from "@/ui/ojos";

/** Para quién es la cuenta: una de las dos, a todo lo ancho. */
const Quien = ({ marcada, onPress, icono, titulo, children }: { marcada: boolean; onPress: () => void; icono: string; titulo: string; children: string }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ checked: marcada }} aria-checked={marcada} accessibilityLabel={`${titulo}. ${children}`} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 20, borderWidth: 2, padding: 14, borderColor: marcada ? color.morado : color.linea, backgroundColor: marcada ? color.morado100 : color.blanco, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
    <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: marcada ? color.morado : color.azul100, alignItems: "center", justifyContent: "center" }}><Icono n={icono} c={marcada ? "#fff" : color.azul900} t={28} /></View>
    <View style={{ flex: 1 }}><T t="seccion" accessibilityRole="none" c={marcada ? color.morado : color.tinta}>{titulo}</T><T t="nota" c={color.tinta}>{children}</T></View>
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: marcada ? 7 : 2, borderColor: marcada ? color.morado : "#7F98A5", backgroundColor: color.blanco }} /></Pressable>
);
/** Qué se comprueba antes de pasar de cada paso. */
const DE_PASO = [["titular"], ["nombre", "apellidos"], ["correo", "clave", "privacidad"]] as const;
const CERRADO = "Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.";
export default function Registro() {
  const router = useRouter(), [n, setN] = useState(0), [tapada, setTapada] = useState(false);
  const [v, setV] = useState({ nombre: "", apellidos: "", correo: "", clave: "", titular: undefined as "adulto" | "representante" | undefined, privacidad: false });
  const [err, setErr] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [espera, setEspera] = useState(false);
  const [paso, setPaso] = useState<"datos" | "codigo">("datos");
  const [codigo, setCodigo] = useState("");
  const poner = (x: Partial<typeof v>) => { setV((a) => ({ ...a, ...x })); setErr((a) => { const b = { ...a }; Object.keys(x).forEach((k) => delete b[k]); return b; }); };

  const volver = () => { setN((x) => x - 1); setErr({}); setAviso(null); };
  // En Android, el botón de atrás del móvil retrocede un paso en vez de salir y perder lo escrito.
  useEffect(() => {
    if (Platform.OS !== "android" || !n) return;
    const s = BackHandler.addEventListener("hardwareBackPress", () => { setN((x) => x - 1); return true; });
    return () => s.remove();
  }, [n]);
  function seguir() {
    const d = altaPaciente.safeParse(v), todos = d.success ? {} : errores(d.error), suyos = Object.fromEntries(Object.entries(todos).filter(([k]) => (DE_PASO[n] as readonly string[]).includes(k)));
    setErr(suyos);
    if (Object.keys(suyos).length) return;
    if (n < 2) setN(n + 1); else void crear();
  }
  async function crear() {
    const d = altaPaciente.safeParse(v);
    if (!d.success) return;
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
    <Pantalla arriba={false} contenido={{ maxWidth: 520 }}><AugeDice nivel={4} saludo="¡Último paso!">Revisa tu correo</AugeDice>
      <Marco style={{ gap: 14 }}><T>Hemos enviado un código a {v.correo.trim()}. Si ya tenías cuenta con ese correo, no llegará ninguno: entra con tu contraseña.</T>
        <CampoCodigo valor={codigo} cambiar={setCodigo} /><Aviso>{aviso}</Aviso>
        <Boton onPress={verificar} ocupado={espera} desactivado={codigo.length !== 6}>Verificar</Boton><Enlace onPress={() => void reenviar()}>Enviar otro código</Enlace></Marco></Pantalla>
  );
  const cumple = [["8 caracteres", v.clave.length >= 8], ["Una letra", /\p{L}/u.test(v.clave)], ["Un número", /\d/.test(v.clave)]] as const, otro = v.titular === "representante";
  return (
    <Pantalla arriba={false} contenido={{ maxWidth: 520 }}><StatusBar style="dark" />
      <Stack.Screen options={{ headerTitle: () => <Pasos paso={n} de={3} />, gestureEnabled: !n, headerLeft: n ? () => <Pressable accessibilityRole="button" accessibilityLabel="Paso anterior" onPress={volver} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icono n={Platform.OS === "ios" ? "volver" : "atras"} c={color.morado} t={26} /></Pressable> : undefined }} />
      <AugeDice key={`a${n}`} nivel={n + 1} cerrado={n === 2 && tapada} saludo={["Empezamos", "Muy bien", "Ya casi está"][n]!}>{n === 0 ? "¿Quién va a practicar?" : n === 2 ? "¿Con qué vas a entrar?" : otro ? "¿Cómo se llama?" : "¿Cómo te llamas?"}</AugeDice>
      <Aparecer key={n} orden={1}><Marco style={{ gap: 14 }}>
        {n === 0 && <View accessibilityRole="radiogroup" accessibilityLabel="¿Quién va a practicar?" style={{ gap: 10 }}>
          <Quien icono="perfil" titulo="Yo" marcada={v.titular === "adulto"} onPress={() => poner({ titular: "adulto" })}>Es para mí y soy mayor de 18 años</Quien>
          <Quien icono="familia" titulo="Mi hijo u otra persona" marcada={otro} onPress={() => poner({ titular: "representante" })}>Es para un menor o alguien a mi cargo, y soy su representante legal</Quien>
          {err.titular && <T t="nota" c={color.morado900} accessibilityLiveRegion="polite">{err.titular}</T>}</View>}
        {n === 1 && <>{otro && <T>Escribe los datos de quien va a hacer los ejercicios.</T>}
          <Campo icono="perfil" etiqueta="Nombre" value={v.nombre} onChangeText={(nombre) => poner({ nombre })} autoComplete={otro ? "off" : "given-name"} textContentType={otro ? "none" : "givenName"} maxLength={80} error={err.nombre} />
          <Campo icono="perfil" etiqueta="Apellidos" value={v.apellidos} onChangeText={(apellidos) => poner({ apellidos })} autoComplete={otro ? "off" : "family-name"} textContentType={otro ? "none" : "familyName"} maxLength={120} error={err.apellidos} onSubmitEditing={seguir} /></>}
        {n === 2 && <><Campo icono="correo" etiqueta={otro ? "Tu correo electrónico" : "Correo electrónico"} placeholder="nombre@correo.com" value={v.correo} onChangeText={(correo) => poner({ correo })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" error={err.correo} />
          <CampoClave icono="clave" value={v.clave} onChangeText={(clave) => poner({ clave })} alTapar={setTapada} autoComplete="new-password" textContentType="newPassword" error={err.clave} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{cumple.map(([t, si]) => <View key={t} accessible accessibilityLabel={`${t}: ${si ? "cumplido" : "falta"}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 14, paddingVertical: 4, paddingHorizontal: 9, backgroundColor: si ? color.azul100 : color.azul50 }}>{si ? <Icono n="hecho" c={color.azul} t={14} /> : <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: color.tinta2 }} />}<T t="nota" c={si ? color.azul900 : color.tinta2}>{t}</T></View>)}</View>
          <View><Opcion marcada={v.privacidad} onPress={() => poner({ privacidad: !v.privacidad })}>{otro ? "Consiento que la clínica trate mis datos y los de quien represento, incluidos los de salud, para su terapia visual" : "Consiento que la clínica trate mis datos, incluidos los de salud, para mi terapia visual"}</Opcion>
            <Link href="/aviso-privacidad" style={{ paddingVertical: 8, marginLeft: 34 }}><T c={color.morado} style={{ textDecorationLine: "underline" }}>Leer la información de privacidad</T></Link>
            {err.privacidad && <T t="nota" c={color.morado900}>{err.privacidad}</T>}</View></>}
        <Aviso>{aviso}</Aviso><Boton onPress={seguir} ocupado={espera}>{n < 2 ? "Continuar" : "Crear cuenta"}</Boton></Marco></Aparecer>
      <View style={{ alignItems: "center" }}><T>¿Ya tienes cuenta?</T><Enlace onPress={() => router.replace("/entrar")}>Iniciar sesión</Enlace></View>
    </Pantalla>
  );
}
