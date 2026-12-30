import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { falloRobots, ROBOTS } from "@augevision/core";
import { clienteAislado, SIN_CORREO, supabase } from "@/lib/supabase";
import { Entrada, Letra, Logo, Pildora, Tarjeta, useCabecera } from "@/ui/acceso";
import { Aviso, Campo, CampoClave, Lente } from "@/ui/base";
import { useRobots } from "@/ui/robots";
import { Letras } from "@/ui/vivo";
export default function Entrar() {
  const router = useRouter(), cabecera = useCabecera(246, 560), { robots, ficha } = useRobots();
  const [correo, setCorreo] = useState(""), [clave, setClave] = useState(""), [aviso, setAviso] = useState<string | null>(null), [espera, setEspera] = useState(false);
  async function entrar() {
    setEspera(true); setAviso(null);
    // Se comprueba aparte y solo se abre sesión en la app si es una cuenta de paciente.
    const c = clienteAislado();
    const { data, error } = await c.auth.signInWithPassword({ email: correo.trim().toLowerCase(), password: clave, options: await ficha() });
    if (error) { setAviso(falloRobots(error) ? ROBOTS : error.status === 429 ? "Demasiados intentos. Espera 15 minutos y vuelve a probar." : error.name === "AuthRetryableFetchError" ? "No hay conexión. Inténtalo de nuevo." : "El correo o la contraseña no son correctos. Tras cinco fallos hay que esperar 15 minutos."); setEspera(false); return; }
    const { data: equipo, error: fallo } = await c.rpc("pertenezco_al_equipo");
    if (fallo) setAviso("No hay conexión. Inténtalo de nuevo.");
    else if (equipo) { await c.auth.signOut({ scope: "local" }); setAviso("Esta cuenta es del equipo de la clínica. Entra desde el área de profesionales."); }
    else await supabase.auth.setSession(data.session);
    setEspera(false);
  }
  return (
    <Entrada volver foto="equipo" descrita="El equipo de Augevisión" {...cabecera}>
      <Logo ancho={126} />
      <View style={{ paddingLeft: 6 }}><Letra t="fuerte" style={{ fontSize: 20, lineHeight: 25 }}>Nos alegra verte</Letra><Letra t="titulo" style={{ fontSize: 38, lineHeight: 42 }}><Letras tonos={["#4F2C80", "#4A55A8", "#4F2C80"]}>Hola de nuevo</Letras></Letra></View>
      <Campo entrada icono="correo" etiqueta="Correo electrónico" placeholder="nombre@correo.com" value={correo} onChangeText={setCorreo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
      <CampoClave entrada icono="clave" value={clave} onChangeText={setClave} autoComplete="current-password" textContentType="password" onSubmitEditing={entrar} />
      <Aviso>{aviso}</Aviso>{robots}<Pildora onPress={entrar} ocupado={espera} desactivado={!correo || !clave} style={{ marginTop: 4 }}>Entrar</Pildora>
      {!SIN_CORREO && <Pildora tipo="cielo" onPress={() => router.push("/recuperar")}>He olvidado la contraseña</Pildora>}
      <Tarjeta style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 4 }}>
        <View style={{ flexDirection: "row" }}>{(["sala-de-terapia", "gafas"] as const).map((n, i) => <View key={n} style={{ marginLeft: i ? -16 : 0 }}><Lente n={n} lado={58} /></View>)}</View>
        <View style={{ flex: 1, gap: 6 }}><Letra t="fuerte" style={{ fontSize: 17 }}>¿Es tu primera vez?</Letra><Pildora baja flecha onPress={() => router.replace("/registro")} style={{ alignSelf: "flex-start", marginLeft: -4 }}>Crear mi cuenta</Pildora></View></Tarjeta>
    </Entrada>
  );
}
