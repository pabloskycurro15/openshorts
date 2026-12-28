import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color } from "@augevision/core";
import { F, Icono } from "@/ui/base";
const P = [["index", "Inicio", "inicio"], ["ejercicios", "Ejercicios", "ejercicios"], ["progreso", "Progreso", "progreso"], ["clinica", "Clínica", "clinica"], ["perfil", "Perfil", "perfil"]] as const;
export default function Pestanas() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{ headerShown: false, lazy: false, tabBarActiveTintColor: color.morado, tabBarInactiveTintColor: color.tinta2, tabBarLabelStyle: { fontFamily: F.s, fontSize: 13, lineHeight: 18, flexShrink: 0 }, tabBarStyle: { height: 70 + bottom, paddingTop: 6, paddingBottom: bottom + 6, backgroundColor: color.blanco, borderTopColor: color.linea } }}>
      {P.map(([name, title, icono]) => <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color: c }) => <Icono n={icono} c={String(c)} t={26} /> }} />)}
    </Tabs>
  );
}
