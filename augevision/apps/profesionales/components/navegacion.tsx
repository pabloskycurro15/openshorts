"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SECCIONES, seccionesOrden } from "@augevision/core";
import { salir } from "@/app/(acceso)/acciones";
import { Icono } from "./iconos";

type Ruta = [href: string, icono: string, texto: string];
export const ICONO_SECCION = { optometria: "optometria", problemas: "problemas", tratamientos: "servicios", cuestionarios: "cuestionarios", preguntas: "preguntas", blog: "blog", equipo: "personas", instalaciones: "instalaciones" } as const;
const TRABAJO: Ruta[] = [["/", "panel", "Panel"], ["/pacientes", "pacientes", "Pacientes"], ["/tratamientos", "tratamientos", "Tratamientos"], ["/videos", "videos", "Vídeos"], ["/citas", "citas", "Citas"]];
const CLINICA: Ruta[] = [...seccionesOrden.map((s): Ruta => [`/clinica/${s}`, ICONO_SECCION[s], SECCIONES[s].corto]), ["/clinica/contacto", "contacto", "Contacto"]];
const ADMIN: Ruta[] = [["/equipo", "equipo", "Cuentas del equipo"], ["/registro", "registro", "Registro"], ["/privacidad", "privacidad", "Privacidad"]];
const dentro = (ruta: string, href: string) => (href === "/" ? ruta === "/" : ruta === href || ruta.startsWith(`${href}/`));

type Props = { admin: boolean; nombre: string; rol: string; pendientes: number };
function Enlaces({ rutas, pendientes = 0, exacta }: { rutas: Ruta[]; pendientes?: number; exacta?: boolean }) {
  const ruta = usePathname();
  return rutas.map(([href, icono, texto]) => (
    <Link key={href} href={href} aria-current={(exacta ? ruta === href : dentro(ruta, href)) ? "page" : undefined}><Icono n={icono} /><span>{texto}</span>
      {href === "/citas" && pendientes > 0 && <em aria-label={`${pendientes} por responder`}>{pendientes}</em>}</Link>
  ));
}
const Cuenta = ({ nombre, rol }: Pick<Props, "nombre" | "rol">) => (
  <div className="yo"><Link href="/cuenta"><b>{nombre}</b><small>{rol}</small></Link>
    <form action={salir}><button aria-label="Cerrar sesión" title="Cerrar sesión"><Icono n="salir" /></button></form></div>
);
/** Menú lateral. Los apartados de la clínica se despliegan al entrar en ella. */
export function Navegacion({ admin, pendientes, ...yo }: Props) {
  const enClinica = dentro(usePathname(), "/clinica");
  return (
    <>
      <nav aria-label="Principal">
        <Enlaces rutas={TRABAJO} pendientes={pendientes} />
        <Enlaces rutas={[["/clinica", "clinica", "La clínica"]]} exacta />
        {enClinica && <div className="sub"><Enlaces rutas={CLINICA} /></div>}
        {admin && <><p>Administración</p><Enlaces rutas={ADMIN} /></>}
      </nav>
      <Cuenta {...yo} />
    </>
  );
}
/** Barra inferior para móvil y tableta, con el resto de destinos en una hoja. */
export function Pestanas({ admin, pendientes, ...yo }: Props) {
  const ruta = usePathname(), hoja = useRef<HTMLDialogElement>(null);
  useEffect(() => hoja.current?.close(), [ruta]);
  const principales = [TRABAJO[0]!, TRABAJO[1]!, TRABAJO[4]!, ["/clinica", "clinica", "La clínica"] as Ruta];
  return (
    <>
      <nav className="pestanas" aria-label="Principal"><Enlaces rutas={principales} pendientes={pendientes} />
        <button type="button" aria-haspopup="dialog" data-activa={!principales.some(([h]) => dentro(ruta, h)) || undefined} onClick={() => hoja.current?.showModal()}><Icono n="menu" /><span>Más</span></button></nav>
      <dialog ref={hoja} className="mas" aria-label="Todos los apartados" onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).closest("a")) hoja.current?.close(); }}>
        <button className="redondo cerrar" aria-label="Cerrar" onClick={() => hoja.current?.close()}><Icono n="cerrar" /></button>
        <h2>Trabajo diario</h2><nav aria-label="Trabajo diario"><Enlaces rutas={TRABAJO} pendientes={pendientes} /></nav>
        <h2>La clínica</h2><nav aria-label="La clínica"><Enlaces rutas={CLINICA} /></nav>
        {admin && <><h2>Administración</h2><nav aria-label="Administración"><Enlaces rutas={ADMIN} /></nav></>}
        <Cuenta {...yo} />
      </dialog>
    </>
  );
}
