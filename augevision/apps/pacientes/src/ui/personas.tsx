import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { color } from "@augevision/core";
import { useSesion } from "@/lib/sesion";
import { DEGRADADO, F, T } from "./base";

/** Para cambiar de persona. Solo sale cuando la cuenta lleva a más de una. */
export function Personas() {
  const { personas, datos, elegir } = useSesion();
  if (personas.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel="¿Quién practica ahora?" style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, flexGrow: 1, justifyContent: "center" }}>
      {personas.map((p) => { const si = p.id === datos?.paciente.id; return (
        <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: si }} aria-checked={si} accessibilityLabel={p.nombre} onPress={() => elegir(p.id)} style={({ pressed }) => ({ height: 44, borderRadius: 22, overflow: "hidden", flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6, paddingRight: 16, backgroundColor: color.blanco, borderWidth: si ? 0 : 1.5, borderColor: "#B9CBD6", transform: [{ scale: pressed ? 0.96 : 1 }] })}>
          {si && <LinearGradient colors={DEGRADADO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
          <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: si ? "rgba(255,255,255,0.22)" : color.azul100 }}><T c={si ? "#fff" : color.azul900} maxFontSizeMultiplier={1.2} style={{ fontFamily: F.b, fontSize: 16, lineHeight: 20 }}>{p.nombre.trim().slice(0, 1).toUpperCase()}</T></View>
          <T t="fuerte" c={si ? "#fff" : color.tinta} numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ maxWidth: 160 }}>{p.nombre}</T></Pressable>); })}
    </ScrollView>
  );
}
