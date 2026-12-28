import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { color } from "@augevision/core";
import { clienteAislado, SIN_CORREO, supabase } from "@/lib/supabase";
import { Aviso, Boton, CabeceraOjo, Campo, CampoClave, LeerMas, Lente, Marca, Pantalla, T, Titular } from "@/ui/base";
export default function Entrar() {
  const router = useRouter(), { width } = useWindowDimensions();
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
    <Pantalla blanco arriba={false} contenido={{ paddingTop: 0, paddingHorizontal: 0, maxWidth: undefined, gap: 0 }}><StatusBar style="light" />
      <CabeceraOjo foto="equipo" alto={232} lado={204} ancho={width} descrita="El equipo de Augevisión" />
      <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 20, paddingTop: 18, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><View style={{ flex: 1 }}><T t="mano">Nos alegra verte</T><Titular grande>Hola de nuevo</Titular></View><Marca ancho={96} /></View>
        <Campo icono="correo" etiqueta="Correo electrónico" placeholder="nombre@correo.com" value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
        <CampoClave icono="clave" value={clave} onChangeText={setClave} autoComplete="current-password" textContentType="password" onSubmitEditing={entrar} />
        <Aviso>{aviso}</Aviso><Boton onPress={entrar} ocupado={espera} desactivado={!correo || !clave}>Entrar</Boton>
        {!SIN_CORREO && <Boton tipo="suave" onPress={() => router.push("/recuperar")}>He olvidado la contraseña</Boton>}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: color.morado100, borderRadius: 20, padding: 14 }}>
          <View style={{ flexDirection: "row" }}>{(["sala-de-terapia", "flippers"] as const).map((n, i) => <View key={n} style={{ marginLeft: i ? -18 : 0 }}><Lente n={n} lado={52} /></View>)}</View>
          <View style={{ flex: 1, gap: 6 }}><T t="fuerte">¿Es tu primera vez?</T><Pressable accessibilityRole="button" onPress={() => router.replace("/registro")} style={{ minHeight: 44, marginVertical: -5, justifyContent: "center" }}><LeerMas>Crear mi cuenta</LeerMas></Pressable></View></View>
      </View></Pantalla>
  );
}
