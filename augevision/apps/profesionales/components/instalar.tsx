"use client";
import { useEffect, useState } from "react";
import { Icono } from "./iconos";
type Peticion = Event & { prompt: () => Promise<unknown> };
/** Ofrece instalar la aplicación cuando el navegador lo permite. En iPhone y iPad no existe este aviso: se explica en Mi cuenta. */
export function Instalar({ clase = "boton suave" }: { clase?: string }) {
  const [p, setP] = useState<Peticion | null>(null);
  useEffect(() => {
    const oir = (e: Event) => { e.preventDefault(); setP(e as Peticion); }, fin = () => setP(null);
    addEventListener("beforeinstallprompt", oir); addEventListener("appinstalled", fin);
    return () => { removeEventListener("beforeinstallprompt", oir); removeEventListener("appinstalled", fin); };
  }, []);
  return p && <button type="button" className={clase} onClick={() => void p.prompt().then(() => setP(null))}><Icono n="instalar" />Instalar</button>;
}
