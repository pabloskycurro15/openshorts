import { useEffect, useImperativeHandle, useRef, type ComponentRef, type Ref } from "react";
import { View } from "react-native";

export type Manejo = { renovar: () => void };
export type Datos = { ref: Ref<Manejo>; clave: string; visible: boolean; llega: (f: string) => void; falla: () => void; interviene: () => void };
type Turnstile = { render: (caja: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };

let carga: Promise<Turnstile> | null = null;
const cargar = () => carga ??= new Promise<Turnstile>((bien, mal) => {
  const s = document.createElement("script"), api = () => (window as unknown as { turnstile?: Turnstile }).turnstile;
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.onload = () => { const t = api(); if (t) bien(t); else mal(new Error("captcha")); };
  s.onerror = () => { carga = null; s.remove(); mal(new Error("captcha")); };
  document.head.append(s);
});

/** Cloudflare Turnstile en la web. En iOS y Android, `cuadro.native.tsx`. */
export function Cuadro({ ref, clave, llega, falla, interviene }: Datos) {
  const caja = useRef<ComponentRef<typeof View>>(null), renovar = useRef<(() => void) | null>(null);
  useImperativeHandle(ref, () => ({ renovar: () => renovar.current?.() }), []);
  useEffect(() => {
    let vivo = true, api: Turnstile | null = null, id = "";
    const pintar = () => cargar().then((t) => {
      const el = caja.current as unknown as HTMLElement | null;
      if (!vivo || id || !el) return;
      api = t;
      id = t.render(el, { sitekey: clave, language: "es", theme: "light", size: "flexible", appearance: "interaction-only", "response-field": false, callback: llega,
        "expired-callback": () => llega(""), "error-callback": () => { falla(); return true; }, "before-interactive-callback": interviene });
    }, () => { if (vivo) falla(); });
    renovar.current = () => { if (id) api?.reset(id); else void pintar(); };
    void pintar();
    return () => { vivo = false; renovar.current = null; if (id) api?.remove(id); };
  }, [clave, llega, falla, interviene]);
  return <View ref={caja} />;
}
