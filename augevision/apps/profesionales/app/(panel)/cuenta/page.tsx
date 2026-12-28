import type { Metadata } from "next";
import { exigirPersonal } from "@/lib/sesion";
import { BotonAccion } from "@/components/formulario";
import { cerrarOtras } from "../acciones";
import { Clave } from "./clave";
export const metadata: Metadata = { title: "Mi cuenta" };
export default async function Cuenta() {
  const { yo, admin } = await exigirPersonal();
  return (
    <><header className="cabecera"><div><h1>{yo.nombre} {yo.apellidos}</h1><p>{yo.correo}. {admin ? "Administración" : "Profesional"}</p></div></header>
      <div className="columnas"><section className="hoja"><h2>Cambiar contraseña</h2><Clave /></section>
        <section className="hoja"><h2>Sesiones</h2><p>Si has entrado desde otro ordenador y no recuerdas haber salido, cierra aquí las demás sesiones.</p><BotonAccion accion={cerrarOtras} datos={{}}>Cerrar las demás sesiones</BotonAccion></section></div></>
  );
}
