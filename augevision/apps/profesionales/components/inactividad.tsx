"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { salir } from "@/app/(acceso)/acciones";
const LIMITE = 15 * 60_000;
/** Cierra la sesión en un puesto desatendido y trae los registros nuevos mientras se usa. */
export function Inactividad() {
  const router = useRouter();
  useEffect(() => {
    let ultima = Date.now(), cerrando = false;
    const mover = () => { ultima = Date.now(); };
    const revisar = () => {
      if (Date.now() - ultima > LIMITE) {
        if (cerrando) return;
        cerrando = true;
        void salir().finally(() => location.replace("/acceso?motivo=inactividad"));
      } else if (document.visibilityState === "visible" && !document.querySelector("form[data-edicion], dialog[open]")) router.refresh();
    };
    const eventos = ["pointerdown", "keydown", "scroll"] as const;
    eventos.forEach((e) => addEventListener(e, mover, { passive: true, capture: true }));
    const t = setInterval(revisar, 30_000);
    return () => { clearInterval(t); eventos.forEach((e) => removeEventListener(e, mover, { capture: true })); };
  }, [router]);
  return null;
}
