import { useState } from "react";
import { Pressable, View } from "react-native";
import { AVATARES, color, esAvatar, type IdAvatar } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { supabase } from "@/lib/supabase";
import { Entrar } from "@/ui/aparecer";
import { Aviso, F, Icono, Pantalla, T, Titular } from "@/ui/base";
import { Avatar, Marco } from "@/ui/ojos";
import { Vaiven } from "@/ui/vivo";

export default function ElegirAvatar() {
  const { datos, recargar } = useSesion(), p = datos?.paciente, [elegido, setElegido] = useState<IdAvatar | null>(null), [fallo, setFallo] = useState(false);
  if (!p) return null;
  const actual = elegido ?? (esAvatar(p.avatar) ? p.avatar : "ojo-azul");
  async function elegir(id: IdAvatar) {
    if (id === actual) return;
    setElegido(id); setFallo(false);
    const { error } = await supabase.from("pacientes").update({ avatar: id }).eq("id", p!.id);
    if (error) { setElegido(null); setFallo(true); } else await recargar();
  }
  return (
    <Pantalla arriba={false}>
      <Marco style={{ alignItems: "center", gap: 8, paddingVertical: 18 }}><Vaiven segundos={2.8} escala={1.05} giro={3}><Avatar id={actual} lado={124} /></Vaiven>
        <View style={{ alignItems: "center" }}><T t="saludo">Elige tu avatar</T><Titular grande accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>{AVATARES[actual]}</Titular></View><T t="nota" style={{ textAlign: "center" }}>Saldrá en tu inicio y sellará cada día completo de tu calendario.</T></Marco>
      <Aviso>{fallo ? "No se ha podido guardar. Inténtalo de nuevo." : null}</Aviso>
      <View accessibilityRole="radiogroup" accessibilityLabel="Avatares" style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 }}>{(Object.keys(AVATARES) as IdAvatar[]).map((id, i) => { const si = id === actual; return (
        <View key={id} style={{ width: "33.33%", paddingHorizontal: 5 }}><Entrar orden={i % 6}><Pressable accessibilityRole="radio" accessibilityState={{ checked: si }} aria-checked={si} accessibilityLabel={AVATARES[id]} onPress={() => void elegir(id)} style={({ pressed }) => ({ alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 4, borderRadius: 20, backgroundColor: color.blanco, borderWidth: 2.500, borderColor: si ? color.morado : "transparent", transform: [{ scale: pressed ? 0.95 : 1 }] })}>
          <Avatar id={id} lado={72} />{si && <View style={{ position: "absolute", right: 8, top: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: color.morado, alignItems: "center", justifyContent: "center" }}><Icono n="hecho" c="#fff" t={16} /></View>}
          <T t="nota" c={si ? color.morado : color.tinta} style={{ textAlign: "center", fontFamily: si ? F.b : F.n, minHeight: 38 }}>{AVATARES[id]}</T></Pressable></Entrar></View>); })}</View>
    </Pantalla>
  );
}
