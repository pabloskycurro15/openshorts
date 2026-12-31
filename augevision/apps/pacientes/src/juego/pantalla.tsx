"use dom";
// En la web se dibuja tal cual; en iPhone y Android, Expo lo mete en una vista web propia. Por eso el juego solo recibe «salir».
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { Dosis_700Bold } from "@expo-google-fonts/dosis/700Bold";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { Figtree_800ExtraBold } from "@expo-google-fonts/figtree/800ExtraBold";
import { useFonts } from "expo-font";
import { useEffect, useRef } from "react";
import { fotos } from "@augevision/core/fotos";
import { LOGO_SIN_FONDO, SIMBOLO } from "@augevision/core/marca";
import { iniciar, type Juego } from "./motor";

const ruta = (x: unknown) => (typeof x === "string" ? x : ((x as { uri?: string; default?: string }).uri ?? (x as { default: string }).default));
export default function Pantalla({ salir }: { salir: () => Promise<void>; dom?: import("expo/dom").DOMProps }) {
  const caja = useRef<HTMLDivElement>(null), fuera = useRef(salir), [letras, error] = useFonts({ BricolageGrotesque_800ExtraBold, Dosis_700Bold, Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold }), listo = letras || !!error;
  useEffect(() => { fuera.current = salir; }, [salir]);
  useEffect(() => {
    if (!listo || !caja.current) return;
    let juego: Juego | undefined, ido = false;
    void iniciar(caja.current, { logo: ruta(LOGO_SIN_FONDO.archivo), simbolo: ruta(SIMBOLO.archivo), equipo: ruta(fotos.equipo), salir: () => void fuera.current() }).then((j) => { if (ido) j.parar(); else juego = j; }).catch(() => { if (!ido) void fuera.current(); });
    return () => { ido = true; juego?.parar(); };
  }, [listo]);
  return <div ref={caja} style={{ position: "fixed", inset: 0, background: "#fff" }} />;
}
