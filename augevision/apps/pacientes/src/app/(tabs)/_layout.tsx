import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color } from "@augevision/core";
import { useHoy } from "@/lib/sesion";
import { F, Icono } from "@/ui/base";
const P = [["index", "Inicio", "inicio"], ["ejercicios", "Ejercicios", "ejercicios"], ["progreso", "Progreso", "progreso"], ["clinica", "Clínica", "clinica"], ["perfil", "Perfil", "perfil"]] as const;
export default function Pestanas() {
  const { bottom } = useSafeAreaInsets(), pendientes = useHoy()?.vigentes.filter((e) => e.situacion === "pendiente").length ?? 0;
  return (
    <Tabs screenOptions={{ headerShown: false, lazy: false, tabBarActiveTintColor: color.morado, tabBarInactiveTintColor: color.tinta2, tabBarLabelStyle: { fontFamily: F.s, fontSize: 12, lineHeight: 16, flexShrink: 0 }, tabBarStyle: { height: 58 + bottom, paddingTop: 4, paddingBottom: bottom + 4, backgroundColor: color.blanco, borderTopColor: color.linea } }}>
      {P.map(([name, title, icono]) => <Tabs.Screen key={name} name={name} options={{ title, ...(name === "ejercicios" && pendientes ? { tabBarBadge: pendientes, tabBarBadgeStyle: { backgroundColor: color.morado500, color: "#fff", fontFamily: F.b, fontSize: 12 } } : {}), tabBarIcon: ({ color: c }) => <Icono n={icono} c={String(c)} t={23} /> }} />)}
    </Tabs>
  );
}
