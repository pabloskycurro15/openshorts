import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clienteServidor } from "@/lib/supabase";
import { Marca } from "@/components/marca";
import { Icono } from "@/components/iconos";
import { Instalar } from "@/components/instalar";
export const metadata: Metadata = { title: { absolute: "Augevisión Profesionales" } };
export default async function Bienvenida() {
  if ((await (await clienteServidor()).auth.getUser()).data.user) redirect("/");
  return (
    <div className="bienvenida">
      <Marca clase="logo enfocar" />
      <h1>La habilidad de ver se aprende, como se aprende a andar o a hablar.</h1>
      <p>Centro dedicado a la optometría y la terapia visual en Málaga.</p>
      <div className="acciones"><Link className="boton grande" href="/acceso">Iniciar sesión <Icono n="ir" /></Link><Instalar clase="boton suave grande" /></div>
      <small>Área privada para el equipo de Augevisión.</small>
    </div>
  );
}
