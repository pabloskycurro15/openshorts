import type { Metadata } from "next";
import Link from "next/link";
import { enlaceTelefono } from "@augevision/core";
import { exigirPersonal } from "@/lib/sesion";
import { Imagen } from "@/components/marca";
import { Icono } from "@/components/iconos";
import { EditarContacto } from "./editar";
export const metadata: Metadata = { title: "Contacto" };
export default async function Contacto() {
  const { bd, admin } = await exigirPersonal();
  const { data: c } = await bd.from("clinica").select("*").single();
  if (!c) throw new Error("No se han podido cargar los datos de contacto");
  const V = [["contacto", "Teléfono", c.telefono, enlaceTelefono(c.telefono)], ["contacto", "Móvil", c.movil, c.movil && enlaceTelefono(c.movil)], ["correo", "Correo para citas", c.correo, `mailto:${c.correo}`],
    ["mapa", "Dirección", c.direccion, c.mapa], ["enlace", "Web", c.web?.replace(/^https:\/\/(www\.)?/, ""), c.web], ["enlace", "Facebook", c.facebook?.replace(/^https:\/\/(www\.)?/, ""), c.facebook], ["enlace", "Instagram", c.instagram?.replace(/^https:\/\/(www\.)?/, ""), c.instagram]] as const;
  return (
    <>
      <Link className="miga" href="/clinica"><Icono n="volver" />La clínica</Link>
      <header className="cabecera"><div><h1>Contacto</h1><p>Los mismos datos que ven los pacientes en la app.</p></div></header>
      <section className="contacto"><Imagen n="fachada" alt="Fachada de Augevisión en la calle Eslava" urgente />
        <ul>{V.map(([icono, nombre, valor, href]) => valor && <li key={nombre}><Icono n={icono} /><span><small>{nombre}</small>{href ? <a href={href} {...(href.startsWith("https:") && { target: "_blank", rel: "noopener noreferrer" })}>{valor}</a> : valor}</span></li>)}</ul></section>
      {admin && <details className="hoja"><summary>Cambiar estos datos</summary><EditarContacto c={c} /></details>}
    </>
  );
}
