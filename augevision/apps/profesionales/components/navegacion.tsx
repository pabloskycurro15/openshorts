"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { salir } from "@/app/(acceso)/acciones";
import { Icono } from "./iconos";
const RUTAS = [["/", "panel", "Panel"], ["/pacientes", "pacientes", "Pacientes"], ["/tratamientos", "tratamientos", "Tratamientos"], ["/videos", "videos", "Vídeos"]];
const ADMIN = [["/equipo", "equipo", "Equipo"], ["/registro", "registro", "Registro"], ["/privacidad", "privacidad", "Privacidad"]];
export function Navegacion({ admin, nombre, rol }: { admin: boolean; nombre: string; rol: string }) {
  const ruta = usePathname();
  return (
    <>
      <nav aria-label="Principal">
        {[...RUTAS, ...(admin ? ADMIN : [])].map(([href, icono, texto]) => (
          <Link key={href} href={href!} aria-current={(href === "/" ? ruta === "/" : ruta.startsWith(href!)) ? "page" : undefined}><Icono n={icono!} /><span>{texto}</span></Link>
        ))}
      </nav>
      <div className="yo">
        <Link href="/cuenta"><b>{nombre}</b><small>{rol}</small></Link>
        <form action={salir}><button aria-label="Cerrar sesión" title="Cerrar sesión"><Icono n="salir" /></button></form>
      </div>
    </>
  );
}
