import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Letra } from "../acceso";
import { Cuadro, type Manejo } from "./cuadro";

/** Clave pública del captcha. Vacía: apagado, y no se carga nada. */
const CLAVE = process.env.EXPO_PUBLIC_CLAVE_CAPTCHA ?? "", ESPERA = 20000;

/** Comprueba que hay una persona. `robots` va en la pantalla y no se ve salvo que haga falta marcar la casilla; `ficha()` da lo que se manda al servidor y vale para una sola petición. */
export function useRobots() {
  const cuadro = useRef<Manejo>(null), lista = useRef(""), roto = useRef(false), espera = useRef<((f: string) => void) | null>(null), [visible, setVisible] = useState(false);
  const llega = useCallback((f: string) => {
    roto.current = false; if (f) setVisible(false);
    if (espera.current) espera.current(f); else lista.current = f;
  }, []);
  const falla = useCallback(() => { llega(""); roto.current = true; }, [llega]);
  const interviene = useCallback(() => setVisible(true), []);
  useEffect(() => () => espera.current?.(""), []);
  const ficha = useCallback(async (): Promise<{ captchaToken?: string }> => {
    if (!CLAVE) return {};
    let f = lista.current; lista.current = "";
    if (!f) {
      if (roto.current) cuadro.current?.renovar();
      f = await new Promise<string>((ok) => { const fin = (x: string) => { clearTimeout(t); espera.current = null; ok(x); }, t = setTimeout(() => fin(""), ESPERA); espera.current = fin; });
    }
    cuadro.current?.renovar();
    // Sin ficha se pregunta igualmente: quien decide es el servidor, que la rechaza.
    return f ? { captchaToken: f } : {};
  }, []);
  const robots = useMemo(() => !CLAVE ? null : (
    <View style={visible ? { gap: 8 } : { position: "absolute", left: 0, right: 0, bottom: 0, height: 1, overflow: "hidden" }}>
      {visible && <Letra accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>Marca la casilla para seguir.</Letra>}
      <Cuadro ref={cuadro} clave={CLAVE} visible={visible} llega={llega} falla={falla} interviene={interviene} /></View>
  ), [visible, llega, falla, interviene]);
  return { robots, ficha };
}
