"use client";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Turnstile = { render: (caja: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };
declare global { interface Window { turnstile?: Turnstile } }

const Clave = createContext("");
/** Clave pública del captcha. Vacía: apagado, y los formularios funcionan como si no existiera. */
export const ClaveRobots = ({ clave, children }: { clave: string; children: ReactNode }) => <Clave value={clave}>{children}</Clave>;

let carga: Promise<Turnstile> | null = null;
const cargar = () => carga ??= new Promise<Turnstile>((bien, mal) => {
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "";
  s.onload = () => window.turnstile ? bien(window.turnstile) : mal(new Error("captcha"));
  s.onerror = () => { carga = null; s.remove(); mal(new Error("captcha")); };
  document.head.append(s);
});

/** Comprueba que quien envía el formulario es una persona. Va dentro del formulario y no se ve salvo que haga falta marcar la casilla. */
export function Robots() {
  const clave = use(Clave), caja = useRef<HTMLDivElement>(null), marco = useRef<HTMLDivElement>(null), { pending } = useFormStatus();
  const [visible, setVisible] = useState(false), [espera, setEspera] = useState(false);
  const renovar = useRef<(() => void) | null>(null), enviado = useRef(false);

  useEffect(() => {
    const formulario = marco.current?.closest("form");
    if (!clave || !formulario || !caja.current) return;
    let vivo = true, api: Turnstile | null = null, id = "", ficha = "", parado = false, reloj: ReturnType<typeof setTimeout> | undefined;
    const soltar = () => { clearTimeout(reloj); setEspera(false); if (parado) formulario.requestSubmit(); };
    const poner = (f: string) => { ficha = f; if (f) { setVisible(false); soltar(); } };
    const pintar = () => cargar().then((t) => {
      if (!vivo || id || !caja.current) return;
      api = t;
      id = t.render(caja.current, { sitekey: clave, language: "es", theme: "light", size: "flexible", appearance: "interaction-only", callback: poner,
        "expired-callback": () => poner(""), "error-callback": () => { poner(""); if (parado) soltar(); return true; }, "before-interactive-callback": () => setVisible(true) });
    }, () => { if (parado) soltar(); });
    void pintar();
    // Si se envía antes de tener el resultado, se espera y se envía solo. Si no llega, decide el servidor, que lo rechaza.
    const frenar = (e: SubmitEvent) => {
      if (ficha || parado) { parado = false; return; }
      e.preventDefault(); e.stopImmediatePropagation();
      parado = true; setEspera(true); reloj = setTimeout(soltar, 20000); if (!id) void pintar();
    };
    formulario.addEventListener("submit", frenar, true);
    // Cada resultado vale para un solo envío.
    renovar.current = () => { ficha = ""; if (id) api?.reset(id); };
    return () => { vivo = false; clearTimeout(reloj); renovar.current = null; formulario.removeEventListener("submit", frenar, true); if (id) api?.remove(id); };
  }, [clave]);
  useEffect(() => { if (pending) enviado.current = true; else if (enviado.current) { enviado.current = false; renovar.current?.(); } }, [pending]);

  if (!clave) return null;
  return (
    <div ref={marco} className="robots" data-visible={visible || undefined}>
      <p role="status">{visible ? "Marca la casilla para seguir." : espera ? "Comprobando que eres una persona…" : ""}</p>
      <div ref={caja} />
    </div>
  );
}
