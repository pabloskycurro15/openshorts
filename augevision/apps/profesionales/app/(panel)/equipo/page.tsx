import type { Metadata } from "next";
import { fechaClinica, fechaLegible } from "@augevision/core";
import { exigirAdmin } from "@/lib/sesion";
import { BotonAccion } from "@/components/formulario";
import { anularInvitacion, cambiarAcceso, invitar, reiniciarAcceso } from "../acciones";
import { ConEnlace, Invitar } from "./invitar";
export const metadata: Metadata = { title: "Equipo" };
export default async function Equipo() {
  const { bd, yo } = await exigirAdmin();
  const [{ data: gente }, { data: inv }] = await Promise.all([bd.from("personal").select("*").order("activo", { ascending: false }).order("nombre"), bd.rpc("listar_invitaciones")]);
  return (
    <>
      <header className="cabecera"><h1>Equipo</h1></header>
      <Invitar accion={invitar} />
      {!!inv?.length && <section className="hoja"><h2>Invitaciones pendientes</h2><ul className="lista">{inv.map((i) => <li key={i.id}><div><span><b>{i.correo}</b><small>{i.rol === "administrador" ? "Administración" : "Profesional"}. Caduca: {fechaLegible(fechaClinica(i.caduca_en)).toLowerCase()}</small></span><BotonAccion accion={anularInvitacion} datos={{ id: i.id }}>Anular</BotonAccion></div></li>)}</ul></section>}
      <section className="hoja"><h2>Personas</h2><ul className="lista">{gente?.map((p) => (
        <li key={p.id}><div><span><b>{p.nombre} {p.apellidos}</b><small>{p.correo}. {p.rol === "administrador" ? "Administración" : "Profesional"}{!p.activo && ", sin acceso"}</small></span>
          {p.id === yo.id ? <small className="tenue">Eres tú</small> : <span className="acciones">
            {p.activo && <BotonAccion accion={cambiarAcceso} datos={{ id: p.id, rol: p.rol === "administrador" ? "profesional" : "administrador", activo: "si" }} confirmar={`¿Cambiar el rol de ${p.nombre}?`}>{p.rol === "administrador" ? "Quitar administración" : "Hacer administrador"}</BotonAccion>}
            <ConEnlace accion={reiniciarAcceso} id={p.id} nombre={p.nombre} activo={p.activo} />
            {p.activo && <BotonAccion accion={cambiarAcceso} datos={{ id: p.id, rol: p.rol, activo: "no" }} confirmar={`${p.nombre} perderá el acceso de inmediato. ¿Continuar?`} clase="boton peligro">Retirar acceso</BotonAccion>}
          </span>}</div></li>))}</ul></section>
    </>
  );
}
